import { useCallback, useRef, useMemo, useState, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
  useStore,
  type ReactFlowInstance,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import WorkflowNode from './WorkflowNode';
import ConnectionSuggestionMenu from './ConnectionSuggestionMenu';
import ShortcutsPanel from './ShortcutsPanel';
import ValidationPanel from './ValidationPanel';
import { useWorkflowStore } from '../store/workflowStore';
import { NODE_REGISTRY, getRegistrationsByCategory } from '../nodes/registry';
import { MvsNodeType, PortType, CATEGORY_COLORS, CATEGORY_ICONS, type NodeRegistration, type NodeGroup } from '../types';
import { getMergedSuggestions } from '../utils/workflowSuggestions';

// ─── Build a single node-type map pointing all MvsNodeTypes → WorkflowNode ──

const nodeTypes: Record<string, typeof WorkflowNode> = {};
for (const t of Object.values(MvsNodeType)) {
  nodeTypes[t] = WorkflowNode;
}

interface SuggestionMenuState {
  visible: boolean;
  position: { x: number; y: number };
  sourceNodeId: string;
  sourceHandleId: string;
  portType: PortType;
  direction: 'source' | 'target';
  /** When true, the menu auto-chains to show next-step suggestions after a selection. */
  chainMode?: boolean;
  /** Pre-computed merged suggestions from all output ports (multi-port support). */
  overrideNodes?: NodeRegistration[];
}

const INITIAL_MENU_STATE: SuggestionMenuState = {
  visible: false,
  position: { x: 0, y: 0 },
  sourceNodeId: '',
  sourceHandleId: '',
  portType: PortType.AUDIO,
  direction: 'source',
};

// ─── Canvas ────────────────────────────────────────────────────────────────────

export default function Canvas() {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const reactFlowInstance = useRef<ReactFlowInstance | null>(null);

  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
  const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
  const onConnect = useWorkflowStore((s) => s.onConnect);
  const addNode = useWorkflowStore((s) => s.addNode);
  const addTemplate = useWorkflowStore((s) => s.addTemplate);
  const setSelectedNodeId = useWorkflowStore((s) => s.setSelectedNodeId);
  const duplicateNode = useWorkflowStore((s) => s.duplicateNode);
  const importWorkflowFromJson = useWorkflowStore((s) => s.importWorkflowFromJson);
  const pushUndoSnapshot = useWorkflowStore((s) => s.pushUndoSnapshot);

  const [suggestionMenu, setSuggestionMenu] = useState<SuggestionMenuState>(INITIAL_MENU_STATE);
  const [groupContextMenu, setGroupContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    group: NodeGroup | null;
  }>({ visible: false, x: 0, y: 0, group: null });

  // Memoize nodeTypes so React Flow doesn't re-render on every store change
  const memoizedNodeTypes = useMemo(() => nodeTypes, []);

  // ── Drag & Drop from palette ────────────────────────────────────────────

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = event.dataTransfer.types.includes('Files') ? 'copy' : 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      // Check if user dropped a file (workflow JSON)
      const files = event.dataTransfer?.files;
      if (files && files.length > 0) {
        const file = files[0];
        if (file.name.endsWith('.json')) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            const content = evt.target?.result as string;
            try {
              const parsed = JSON.parse(content);
              if (parsed.nodes && parsed.edges) {
                useWorkflowStore.getState().pushUndoSnapshot();
                useWorkflowStore.getState().importWorkflowFromJson(parsed);
              } else {
                alert('Invalid workflow file: missing nodes or edges.');
              }
            } catch {
              alert('Invalid JSON file.');
            }
          };
          reader.readAsText(file);
          return;
        }
      }

      const rfInstance = reactFlowInstance.current;
      if (!rfInstance || !reactFlowWrapper.current) return;

      const bounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = rfInstance.screenToFlowPosition({
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      });

      // Check for template drop
      const templateId = event.dataTransfer.getData('application/mvs-template-id');
      if (templateId) {
        addTemplate(templateId, position);
        return;
      }

      // Check for node drop
      const type = event.dataTransfer.getData('application/mvs-node-type');
      if (type) {
        addNode(type as MvsNodeType, position);

        // ── Show NextStep suggestions merging ALL output ports ──
        showNextStepMenu(event.clientX, event.clientY);
      }
    },
    [addNode, addTemplate, setSuggestionMenu],
  );

  // Keep track of the active connection source details
  const connectingHandleRef = useRef<{ nodeId: string; handleId: string; handleType: 'source' | 'target' } | null>(null);

  const setDraggingState = useWorkflowStore((s) => s.setDraggingState);

  const onConnectStart = useCallback(
    (_event: any, params: any) => {
      if (params?.nodeId && params?.handleId && params?.handleType) {
        connectingHandleRef.current = {
          nodeId: params.nodeId,
          handleId: params.handleId,
          handleType: params.handleType,
        };
        // Extract PortType from handle ID and set dragging state for highlighting
        const parts = params.handleId.split('__');
        const rawPortType = parts[parts.length - 1];
        if (Object.values(PortType).includes(rawPortType as PortType)) {
          setDraggingState(rawPortType as PortType, params.handleType);
        }
      }
    },
    [setDraggingState],
  );

  // ── Connection end — show suggestion menu ──────────────────────────────

  const onConnectEnd = useCallback(
    (event: any, connectionState?: any) => {
      // Clear drag highlighting state
      setDraggingState(null, null);

      if (!connectingHandleRef.current) return;

      // If connection state is valid (connected successfully to another port), do NOT show menu
      if (connectionState && connectionState.isValid) {
        connectingHandleRef.current = null;
        return;
      }

      const target = event.target as HTMLElement;
      // Also check if we dropped directly on another handle (extra safety check)
      const isHandle = 
        target?.classList?.contains('react-flow__handle') || 
        target?.closest?.('.react-flow__handle') !== null;
      
      if (isHandle) {
        connectingHandleRef.current = null;
        return;
      }

      const { nodeId: sourceNodeId, handleId: sourceHandleId, handleType } = connectingHandleRef.current;

      // Extract PortType from handle ID
      const parts = sourceHandleId.split('__');
      const rawPortType = parts[parts.length - 1];
      if (!Object.values(PortType).includes(rawPortType as PortType)) return;

      const portType = rawPortType as PortType;

      // Get mouse position from connection end event (can be mouse or touch)
      let clientX = 0;
      let clientY = 0;
      
      if (event) {
        if ('clientX' in event && event.clientX !== undefined) {
          clientX = event.clientX;
          clientY = event.clientY;
        } else if ('touches' in event && event.touches?.[0]) {
          clientX = event.touches[0].clientX;
          clientY = event.touches[0].clientY;
        } else if ('changedTouches' in event && event.changedTouches?.[0]) {
          clientX = event.changedTouches[0].clientX;
          clientY = event.changedTouches[0].clientY;
        }
      }

      // Fallback to coordinates from last screen move if event coordinates are missing/zero
      if (!clientX && !clientY) {
        // Fallback to cursor position
        clientX = window.innerWidth / 2;
        clientY = window.innerHeight / 2;
      }

      setSuggestionMenu({
        visible: true,
        position: { x: clientX, y: clientY },
        sourceNodeId,
        sourceHandleId,
        portType,
        direction: handleType,
      });
      justOpenedRef.current = true;

      // Reset ref state
      connectingHandleRef.current = null;
    },
    [],
  );

  // ── Helper: show NextStep suggestions merging ALL output ports ─────────
  const showNextStepMenu = useCallback((clientX: number, clientY: number) => {
    const store = useWorkflowStore.getState();
    const allNodes = store.nodes;
    const newNode = allNodes[allNodes.length - 1];
    if (!newNode) return;

    const type = newNode.type as MvsNodeType;
    const result = getMergedSuggestions(type);
    if (!result) return;

    setSuggestionMenu({
      visible: true,
      position: { x: clientX, y: clientY },
      sourceNodeId: newNode.id,
      sourceHandleId: result.firstPort.id,
      portType: result.firstPort.type,
      direction: 'source',
      chainMode: true,
      overrideNodes: result.list,
    });
  }, [setSuggestionMenu]);

  // ── Suggestion menu handlers ──────────────────────────────────────────

  const closeSuggestionMenu = useCallback(() => {
    setSuggestionMenu(INITIAL_MENU_STATE);
  }, []);

  const onSuggestionSelect = useCallback(
    (reg: NodeRegistration, targetHandleId: string) => {
      const rfInstance = reactFlowInstance.current;
      if (!rfInstance || !reactFlowWrapper.current) return;

      const bounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = rfInstance.screenToFlowPosition({
        x: suggestionMenu.position.x - bounds.left,
        y: suggestionMenu.position.y - bounds.top,
      });

      // Create the node
      addNode(reg.type, position);

      // After addNode, the new node is the last one. Get its ID.
      // Since Zustand updates synchronously we can read the latest state.
      const storeNodes = useWorkflowStore.getState().nodes;
      const newNode = storeNodes[storeNodes.length - 1];
      if (!newNode) {
        closeSuggestionMenu();
        return;
      }

      // Create the edge connecting the source to this new node
      // If we dragged out from a 'source' (output), it connects source node -> new node target handle
      // If we dragged out from a 'target' (input), it connects new node source handle -> source node target handle
      if (suggestionMenu.direction === 'source') {
        onConnect({
          source: suggestionMenu.sourceNodeId,
          sourceHandle: suggestionMenu.sourceHandleId,
          target: newNode.id,
          targetHandle: targetHandleId,
        });
      } else {
        onConnect({
          source: newNode.id,
          sourceHandle: targetHandleId,
          target: suggestionMenu.sourceNodeId,
          targetHandle: suggestionMenu.sourceHandleId,
        });
      }

      // ── Chain to next suggestion (multi-port merge) ─────────────────
      if (suggestionMenu.chainMode) {
        const result = getMergedSuggestions(reg.type);
        if (result) {
          const newMenuPos = {
            x: suggestionMenu.position.x + 220,
            y: suggestionMenu.position.y,
          };
          setSuggestionMenu({
            visible: true,
            position: newMenuPos,
            sourceNodeId: newNode.id,
            sourceHandleId: result.firstPort.id,
            portType: result.firstPort.type,
            direction: 'source',
            chainMode: true,
            overrideNodes: result.list,
          });
          return; // Don't close — keep chaining
        }
      }

      closeSuggestionMenu();
    },
    [suggestionMenu, addNode, onConnect, closeSuggestionMenu, setSuggestionMenu],
  );

  // ── Selection ───────────────────────────────────────────────────────────

  const onNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      setSelectedNodeId(node.id);
    },
    [setSelectedNodeId],
  );

  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      setSelectedNodeId(node.id);
      setNodeContextMenu({ visible: true, x: event.clientX, y: event.clientY, nodeId: node.id });
    },
    [setSelectedNodeId],
  );

  const justOpenedRef = useRef<boolean>(false);

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null);
    setGroupContextMenu((prev) => ({ ...prev, visible: false }));
    setNodeContextMenu((prev) => ({ ...prev, visible: false }));
    if (justOpenedRef.current) {
      justOpenedRef.current = false;
      return;
    }
    closeSuggestionMenu();
  }, [setSelectedNodeId, closeSuggestionMenu]);

  const removeEdge = useWorkflowStore((s) => s.removeEdge);
  const removeNode = useWorkflowStore((s) => s.removeNode);
  const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
  const undo = useWorkflowStore((s) => s.undo);
  const redo = useWorkflowStore((s) => s.redo);
  const saveWorkflow = useWorkflowStore((s) => s.saveWorkflow);

  const onEdgeDoubleClick = useCallback(
    (_event: React.MouseEvent, edge: any) => {
      removeEdge(edge.id);
    },
    [removeEdge],
  );

  const groups = useWorkflowStore((s) => s.groups);
  const createGroup = useWorkflowStore((s) => s.createGroup);
  const removeGroup = useWorkflowStore((s) => s.removeGroup);
  const toggleGroupCollapse = useWorkflowStore((s) => s.toggleGroupCollapse);
  const renameGroup = useWorkflowStore((s) => s.renameGroup);
  const setGroupColor = useWorkflowStore((s) => s.setGroupColor);

  // ── Compute group rects based on node positions (minimapNodeColor is defined below after matchingNodeIds) ─
  const groupData = useMemo(() => {
    const result: Array<{
      group: NodeGroup;
      x: number; y: number; w: number; h: number;
      visibleNodes: Node[];
    }> = [];
    for (const g of Object.values(groups)) {
      const visibleNodes = nodes.filter(n => g.nodeIds.includes(n.id));
      if (visibleNodes.length === 0) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const n of visibleNodes) {
        if (n.position.x < minX) minX = n.position.x;
        if (n.position.y < minY) minY = n.position.y;
        if (n.position.x + (n.width || 200) > maxX) maxX = n.position.x + (n.width || 200);
        if (n.position.y + (n.height || 120) > maxY) maxY = n.position.y + (n.height || 120);
      }
      const padding = 20;
      result.push({
        group: g,
        x: minX - padding,
        y: minY - padding - 18,
        w: maxX - minX + padding * 2,
        h: maxY - minY + padding * 2 + 18,
        visibleNodes,
      });
    }
    return result;
  }, [groups, nodes]);

  // ── Node context menu state ────────────────────────────────────────
  const [nodeContextMenu, setNodeContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    nodeId: string;
  }>({ visible: false, x: 0, y: 0, nodeId: '' });

  // ── Shortcuts panel state ───────────────────────────────────────────
  const [showShortcuts, setShowShortcuts] = useState(false);

  // ── Validation panel state ──────────────────────────────────────────
  const [showValidation, setShowValidation] = useState(false);

  // Listen for validation toggle from Toolbar
  useEffect(() => {
    const handler = () => setShowValidation(p => !p);
    window.addEventListener('mvs-toggle-validation', handler);
    return () => window.removeEventListener('mvs-toggle-validation', handler);
  }, []);

  // ── Node search state ────────────────────────────────────────────────
  const [showNodeSearch, setShowNodeSearch] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState('');
  const nodeSearchRef = useRef<HTMLInputElement>(null);

  // Filtered list of matching node IDs for the search overlay
  const matchingNodeIds = useMemo(() => {
    if (!nodeSearchQuery.trim()) return null;
    const q = nodeSearchQuery.toLowerCase();
    return new Set(
      nodes
        .filter(n => {
          const label = String(n.data?.label || n.type || '').toLowerCase();
          const desc = String(n.data?.description || '').toLowerCase();
          return label.includes(q) || desc.includes(q);
        })
        .map(n => n.id)
    );
  }, [nodes, nodeSearchQuery]);

  // ── MiniMap color helper (uses matchingNodeIds) ───────────────────
  const minimapNodeColor = useCallback((node: Node) => {
    if (matchingNodeIds && !matchingNodeIds.has(node.id)) {
      return '#222';
    }
    return '#333';
  }, [matchingNodeIds]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Z / Cmd+Z → undo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      // Ctrl+Shift+Z / Cmd+Shift+Z → redo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        redo();
        return;
      }
      // Ctrl+Y / Cmd+Y → redo (alternative)
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      // Ctrl+S / Cmd+S → save
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveWorkflow();
        return;
      }
      // Ctrl+G / Cmd+G → group selected nodes
      if ((e.ctrlKey || e.metaKey) && e.key === 'g') {
        e.preventDefault();
        const selectedIds = nodes.filter(n => n.selected).map(n => n.id);
        if (selectedIds.length >= 2) {
          createGroup(selectedIds);
        }
        return;
      }
      // Ctrl+D / Cmd+D → duplicate selected node
      if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
        e.preventDefault();
        const selected = nodes.find(n => n.selected);
        if (selected) {
          duplicateNode(selected.id);
        }
        return;
      }
      // Ctrl+F / Cmd+F → toggle node search
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        setShowNodeSearch(p => {
          if (!p) {
            setNodeSearchQuery('');
            setTimeout(() => nodeSearchRef.current?.focus(), 50);
          }
          return !p;
        });
        return;
      }
      // Escape → close search
      if (e.key === 'Escape' && showNodeSearch) {
        setShowNodeSearch(false);
        setNodeSearchQuery('');
        return;
      }
      // Ctrl+/ / Cmd+/ → toggle shortcuts panel
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setShowShortcuts(p => !p);
        return;
      }
      // Ctrl+Shift+V / Cmd+Shift+V → toggle validation panel
      if ((e.ctrlKey || e.metaKey) && e.key === 'V' && e.shiftKey) {
        e.preventDefault();
        setShowValidation(p => !p);
        return;
      }
      // Ctrl+R / Cmd+R → toggle resize on selected node
      if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
        e.preventDefault();
        const selected = nodes.find(n => n.selected);
        if (selected) {
          const current = selected.data?.resizable !== false;
          updateNodeData(selected.id, { resizable: !current });
        }
        return;
      }
      // Tab → show NextStep suggestion menu for selected node (if not already visible)
      if (e.key === 'Tab') {
        e.preventDefault();
        const selected = nodes.find(n => n.selected);
        if (selected && !suggestionMenu.visible) {
          const result = getMergedSuggestions(selected.type as MvsNodeType);
          if (result) {
            const rfInstance = reactFlowInstance.current;
            if (rfInstance) {
              const screenPos = rfInstance.flowToScreenPosition(selected.position);
              setSuggestionMenu({
                visible: true,
                position: { x: screenPos.x + 100, y: screenPos.y },
                sourceNodeId: selected.id,
                sourceHandleId: result.firstPort.id,
                portType: result.firstPort.type,
                direction: 'source',
                chainMode: true,
                overrideNodes: result.list,
              });
            }
          }
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, saveWorkflow, nodes, createGroup, duplicateNode, showNodeSearch, updateNodeData, suggestionMenu.visible, setSuggestionMenu]);

  // ── Push undo snapshot when nodes are dragged (position changes) ───
  const onNodeDragStart = useCallback(() => {
    pushUndoSnapshot();
  }, [pushUndoSnapshot]);

  // ── Read the viewport transform to make group overlays track pan/zoom ─
  const viewportTransform = useStore((s) => s.transform, (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);

  return (
    <div ref={reactFlowWrapper} className="flex-1 h-full relative">
      {/* ── Group overlays (inside ReactFlow wrapper, follow viewport) ── */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          transform: `translate(${viewportTransform[0]}px, ${viewportTransform[1]}px) scale(${viewportTransform[2]})`,
          transformOrigin: '0 0',
          zIndex: 5,
        }}
      >
        {groupData.map((g) => (
          <div
            key={g.group.id}
            className="absolute"
            style={{
              left: g.x,
              top: g.y,
              width: g.w,
              height: g.h,
              borderRadius: 12,
              border: `2px solid ${g.group.color}44`,
              background: `linear-gradient(135deg, ${g.group.color}11, ${g.group.color}08)`,
              pointerEvents: 'none',
            }}
          >
            {/* Group label */}
            <div
              className="absolute -top-[14px] left-3 px-2 py-0.5 rounded-t-md text-[9px] font-mono font-semibold whitespace-nowrap"
              style={{
                background: g.group.color,
                color: '#111',
                pointerEvents: 'auto',
              }}
              onClick={(e) => {
                e.stopPropagation();
                toggleGroupCollapse(g.group.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setGroupContextMenu({ visible: true, x: e.clientX, y: e.clientY, group: g.group });
              }}
              title={`${g.group.collapsed ? 'Expand' : 'Collapse'} group (right-click for menu)`}
            >
              {g.group.collapsed ? '▶' : '▼'} {g.group.label}
              <span className="ml-1 opacity-60 text-[8px]">({g.visibleNodes.length})</span>
            </div>
            {/* Collapse hint */}
            {g.group.collapsed && (
              <div className="absolute inset-0 flex items-center justify-center text-[10px] text-white/30 font-mono pointer-events-none">
                {g.visibleNodes.length} nodes collapsed
              </div>
            )}
          </div>
        ))}
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        onInit={(instance) => {
          reactFlowInstance.current = instance;
        }}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onNodeClick={onNodeClick}
        onNodeContextMenu={onNodeContextMenu}
        onNodeDragStart={onNodeDragStart}
        onPaneClick={onPaneClick}
        onEdgeDoubleClick={onEdgeDoubleClick}
        nodeTypes={memoizedNodeTypes}
        fitView
        selectionKeyCode={['Control', 'Meta']}
        multiSelectionKeyCode={['Shift']}
        panOnScroll
        snapToGrid
        snapGrid={[20, 20]}
        deleteKeyCode={['Backspace', 'Delete']}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{
          type: 'smoothstep',
          animated: true,
          style: {
            stroke: '#3a3a3a',
            strokeWidth: 2,
            filter: 'drop-shadow(0 0 3px rgba(0, 229, 255, 0.2))',
          },
          labelStyle: { fontSize: 8, fill: '#888' },
        }}
        className="bg-canvas-bg"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#1A1A1A"
        />
        <Controls
          showInteractive={false}
          className="!bg-surface !border-surface-border !rounded-lg"
        />
        <MiniMap
          nodeColor={minimapNodeColor}
          maskColor="rgba(0, 0, 0, 0.7)"
          className="!bg-surface !border-surface-border !rounded-lg"
          pannable
          zoomable
        />
      </ReactFlow>

      {/* ── Group context menu ──────────────────────────────────────── */}
      {groupContextMenu.visible && groupContextMenu.group && (
        <div
          className="fixed z-[100] bg-surface border border-surface-border/60 rounded-lg shadow-xl py-1 min-w-[140px]"
          style={{ left: groupContextMenu.x, top: groupContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1 text-[9px] text-white/40 font-mono border-b border-surface-border/20 mb-1 truncate">
            {groupContextMenu.group.label}
          </div>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-cyan/10 hover:text-accent-cyan transition-colors flex items-center gap-2"
            onClick={() => {
              const label = prompt('Group name:', groupContextMenu.group!.label);
              if (label) renameGroup(groupContextMenu.group!.id, label);
              setGroupContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            ✏️ Rename
          </button>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-pink/10 hover:text-accent-pink transition-colors flex items-center gap-2"
            onClick={() => {
              const colors = ['#00E5FF', '#FF0080', '#FFB300', '#00FF88', '#AA88FF', '#FF4444', '#88FF44', '#DD88FF'];
              const current = groupContextMenu.group!.color;
              const nextIdx = (colors.indexOf(current) + 1) % colors.length;
              const newColor = colors[nextIdx];
              setGroupColor(groupContextMenu.group!.id, newColor);
              setGroupContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            🎨 Change Color
          </button>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-lime/10 hover:text-accent-lime transition-colors flex items-center gap-2"
            onClick={() => {
              toggleGroupCollapse(groupContextMenu.group!.id);
              setGroupContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            {groupContextMenu.group.collapsed ? '▶ Expand' : '▼ Collapse'}
          </button>
          <div className="border-t border-surface-border/20 my-1" />
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-red-400/70 hover:bg-red-500/10 hover:text-red-400 transition-colors flex items-center gap-2"
            onClick={() => {
              if (confirm('Remove this group?')) {
                removeGroup(groupContextMenu.group!.id);
              }
              setGroupContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            🗑️ Ungroup
          </button>
        </div>
      )}

      {/* ── Node context menu ──────────────────────────────────────── */}
      {nodeContextMenu.visible && (
        <div
          className="fixed z-[100] bg-surface border border-surface-border/60 rounded-lg shadow-xl py-1 min-w-[140px]"
          style={{ left: nodeContextMenu.x, top: nodeContextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1 text-[9px] text-white/40 font-mono border-b border-surface-border/20 mb-1 truncate">
            Node Actions
          </div>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-cyan/10 hover:text-accent-cyan transition-colors flex items-center gap-2"
            onClick={() => {
              duplicateNode(nodeContextMenu.nodeId);
              setNodeContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            📋 Duplicate
            <span className="ml-auto text-[8px] text-white/20">Ctrl+D</span>
          </button>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-lime/10 hover:text-accent-lime transition-colors flex items-center gap-2"
            onClick={() => {
              const node = nodes.find(n => n.id === nodeContextMenu.nodeId);
              if (node) {
                updateNodeData(nodeContextMenu.nodeId, { locked: !node.data?.locked });
              }
              setNodeContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            {nodes.find(n => n.id === nodeContextMenu.nodeId)?.data?.locked ? '🔓 Unlock' : '🔒 Lock'}
            <span className="ml-auto text-[8px] text-white/20">Pin</span>
          </button>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-cyan/10 hover:text-accent-cyan transition-colors flex items-center gap-2"
            onClick={() => {
              const node = nodes.find(n => n.id === nodeContextMenu.nodeId);
              const current = node?.data?.resizable !== false;
              updateNodeData(nodeContextMenu.nodeId, { resizable: !current });
              setNodeContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            {nodes.find(n => n.id === nodeContextMenu.nodeId)?.data?.resizable !== false ? '📏 Disable Resize' : '📏 Enable Resize'}
            <span className="ml-auto text-[8px] text-white/20">Ctrl+R</span>
          </button>
          {/* ── Preset Sizes ── */}
          <div className="px-3 py-1 mt-1 text-[8px] text-white/30 font-mono uppercase tracking-wider border-t border-surface-border/10 pt-1.5">
            Fit to Content
          </div>
          <div className="flex gap-1 px-3 pb-1">
            {[
              { label: 'S', w: 200 },
              { label: 'M', w: 300 },
              { label: 'L', w: 440 },
              { label: 'XL', w: 600 },
            ].map((size) => (
              <button
                key={size.label}
                className="flex-1 py-1 rounded text-[9px] font-mono font-bold
                           bg-surface/40 border border-surface-border/30
                           text-white/50 hover:bg-accent-cyan/10 hover:text-accent-cyan
                           hover:border-accent-cyan/30 active:scale-95 transition-all"
                onClick={() => {
                  pushUndoSnapshot();
                  const store = useWorkflowStore.getState();
                  store.onNodesChange([{
                    type: 'dimensions',
                    id: nodeContextMenu.nodeId,
                    dimensions: { width: size.w, height: undefined } as any,
                    updateStyle: true,
                  } as any]);
                  setNodeContextMenu((prev) => ({ ...prev, visible: false }));
                }}
                title={`Set width to ${size.w}px`}
              >
                {size.label}
              </button>
            ))}
          </div>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-amber/10 hover:text-accent-amber transition-colors flex items-center gap-2"
            onClick={() => {
              const node = nodes.find(n => n.id === nodeContextMenu.nodeId);
              const currentNote = typeof node?.data?.notes === 'string' ? node.data.notes : '';
              const note = prompt('Add a note for this node:', currentNote);
              if (note !== null) {
                updateNodeData(nodeContextMenu.nodeId, { notes: note });
              }
              setNodeContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            💬 {nodes.find(n => n.id === nodeContextMenu.nodeId)?.data?.notes ? 'Edit Note' : 'Add Note'}
          </button>
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-accent-cyan/10 hover:text-accent-cyan transition-colors flex items-center gap-2"
            onClick={() => {
              const selected = nodes.find(n => n.id === nodeContextMenu.nodeId);
              if (selected) {
                const result = getMergedSuggestions(selected.type as MvsNodeType);
                if (result) {
                  const rfInstance = reactFlowInstance.current;
                  if (rfInstance) {
                    const screenPos = rfInstance.flowToScreenPosition(selected.position);
                    setSuggestionMenu({
                      visible: true,
                      position: { x: screenPos.x + 100, y: screenPos.y },
                      sourceNodeId: selected.id,
                      sourceHandleId: result.firstPort.id,
                      portType: result.firstPort.type,
                      direction: 'source',
                      chainMode: true,
                      overrideNodes: result.list,
                    });
                  }
                }
              }
              setNodeContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            ➡️ Suggest Next Step
            <span className="ml-auto text-[8px] text-white/20">Tab</span>
          </button>
          <div className="border-t border-surface-border/20 my-1" />
          <button
            className="w-full text-left px-3 py-1.5 text-[10px] text-white/70 hover:bg-red-500/10 hover:text-red-400 transition-colors flex items-center gap-2"
            onClick={() => {
              removeNode(nodeContextMenu.nodeId);
              setNodeContextMenu((prev) => ({ ...prev, visible: false }));
            }}
          >
            🗑️ Delete
            <span className="ml-auto text-[8px] text-white/20">Del</span>
          </button>
        </div>
      )}

      {/* Smart connection suggestion popup */}
      <ConnectionSuggestionMenu
        visible={suggestionMenu.visible}
        position={suggestionMenu.position}
        portType={suggestionMenu.portType}
        sourceNodeId={suggestionMenu.sourceNodeId}
        sourceHandleId={suggestionMenu.sourceHandleId}
        direction={suggestionMenu.direction}
        onSelect={onSuggestionSelect}
        onClose={closeSuggestionMenu}
        overrideNodes={suggestionMenu.overrideNodes}
      />

      {/* ── Node Search Overlay ─────────────────────────────────────── */}
      {showNodeSearch && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2">
          <div className="flex items-center gap-2 bg-surface border border-surface-border/60 rounded-lg px-3 py-1.5 shadow-xl">
            <svg className="w-3.5 h-3.5 text-white/30 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              ref={nodeSearchRef}
              type="text"
              value={nodeSearchQuery}
              onChange={(e) => setNodeSearchQuery(e.target.value)}
              placeholder="Search nodes by name..."
              className="bg-transparent text-[11px] text-white/80 outline-none placeholder-white/25 w-[200px]"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setShowNodeSearch(false);
                  setNodeSearchQuery('');
                }
              }}
            />
            {nodeSearchQuery && (
              <span className="text-[9px] text-white/30 flex-shrink-0">
                {matchingNodeIds ? matchingNodeIds.size : nodes.length} / {nodes.length}
              </span>
            )}
            <button
              onClick={() => { setShowNodeSearch(false); setNodeSearchQuery(''); }}
              className="text-white/30 hover:text-white/70 transition-colors text-xs leading-none flex-shrink-0"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── Shortcuts Panel ──────────────────────────────────────────── */}
      <ShortcutsPanel
        visible={showShortcuts}
        onClose={() => setShowShortcuts(false)}
      />

      {/* ── Validation Panel ───────────────────────────────────────── */}
      <ValidationPanel
        visible={showValidation}
        onClose={() => setShowValidation(false)}
      />

      {/* ── Minimap Legend ───────────────────────────────────────── */}
      <div className="absolute bottom-16 left-3 z-50 bg-surface/80 backdrop-blur-md border border-surface-border/50 rounded-lg px-2.5 py-2 shadow-xl pointer-events-auto max-w-[140px]">
        <div className="text-[8px] uppercase tracking-widest text-white/30 font-semibold mb-1.5">Legend</div>
        {(() => {
          const entries = Array.from(getRegistrationsByCategory());
          return entries.map(([cat]) => {
            const color = CATEGORY_COLORS[cat];
            const icon = CATEGORY_ICONS[cat];
            const label = String(cat);
            return (
              <div key={cat} className="flex items-center gap-1.5 py-0.5">
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ background: color }}
                />
                <span className="text-[8px] text-white/50 truncate leading-tight">
                  {icon} {label}
                </span>
              </div>
            );
          });
        })()}
      </div>
    </div>
  );
}
