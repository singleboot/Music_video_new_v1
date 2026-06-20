import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import {
  type Node,
  type Edge,
  type OnNodesChange,
  type OnEdgesChange,
  type OnConnect,
  type Connection,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
} from '@xyflow/react';
import { v4 as uuidv4 } from 'uuid';
import { ExecutionStatus,
  type NodeExecutionState,
  type MvsNodeType,
  PortType,
} from '../types';
import { NODE_REGISTRY } from '../nodes/registry';
import { WORKFLOW_TEMPLATES } from '../nodes/templates';
import { validateWorkflowSchema } from '../utils/workflowSchema';
import { safeClone } from '../utils/safeClone';
import { saveProject, createProject, saveProjectFile } from './projectsStore';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Maximum number of undo steps kept in memory. */
const MAX_UNDO_DEPTH = 50;

/** Debounce timer for updateNodeData undo snapshots. */
let _updateNodeDataTimer: ReturnType<typeof setTimeout> | null = null;

/** Autosave timer — saves 5 seconds after the last mutation. */
let _autosaveTimer: ReturnType<typeof setTimeout> | null = null;
const AUTOSAVE_DELAY_MS = 5_000;

function scheduleAutosave(): void {
  if (_autosaveTimer) clearTimeout(_autosaveTimer);
  _autosaveTimer = setTimeout(async () => {
    _autosaveTimer = null;
    const state = useWorkflowStore.getState();
    if (state.currentProjectId && state.currentPage === 'editor') {
      await state.saveWorkflow();
    }
  }, AUTOSAVE_DELAY_MS);
}

/**
 * Extract the PortType encoded in a handle id.
 * Handle ids follow the pattern  `<portId>__<PortType>`  (e.g. `audio_out__AUDIO`).
 */
function portTypeFromHandleId(handleId: string | null | undefined): PortType | null {
  if (!handleId) return null;
  const parts = handleId.split('__');
  if (parts.length < 2) return null;
  const raw = parts[parts.length - 1];
  return Object.values(PortType).includes(raw as PortType)
    ? (raw as PortType)
    : null;
}

// ─── Store interface ────────────────────────────────────────────────────────

/** Snapshot of (nodes, edges) used by undo/redo. */
interface UndoEntry {
  nodes: Node[];
  edges: Edge[];
}

interface WorkflowState {
  // Page routing
  currentPage: 'landing' | 'editor';
  setCurrentPage: (page: 'landing' | 'editor') => void;

  // Project management
  currentProjectId: string | null;
  /** The FileSystemDirectoryHandle for the current folder-based project, if any. */
  projectDir: FileSystemDirectoryHandle | null;
  setProjectDir: (dir: FileSystemDirectoryHandle | null) => void;
  openProject: (id: string) => void;
  closeProject: () => void;
  markDirty: () => void;

  // React Flow state
  nodes: Node[];
  edges: Edge[];
  onNodesChange: OnNodesChange;
  onEdgesChange: OnEdgesChange;
  onConnect: OnConnect;

  // Node operations
  addNode: (type: MvsNodeType, position: { x: number; y: number }) => void;
  addTemplate: (templateId: string, position: { x: number; y: number }) => void;
  removeNode: (id: string) => void;
  removeEdge: (edgeId: string) => void;
  updateNodeData: (id: string, data: Partial<any>) => void;
  duplicateNode: (id: string) => void;
  clearAllNodes: () => void;

  // Selection
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;

  // Execution
  executionStates: Record<string, NodeExecutionState>;
  setNodeExecutionState: (nodeId: string, state: Partial<NodeExecutionState>) => void;
  globalStatus: ExecutionStatus;
  setGlobalStatus: (status: ExecutionStatus) => void;

  // Workflow management
  workflowName: string;
  setWorkflowName: (name: string) => void;
  saveWorkflow: () => void;
  loadWorkflow: () => void;
  importWorkflowFromJson: (data: { workflowName?: string; nodes?: any[]; edges?: any[] }) => void;

  // Undo / Redo
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  undo: () => void;
  redo: () => void;
  /** Push current (nodes, edges) as an undo snapshot. */
  pushUndoSnapshot: () => void;

  // Node groups (visual clustering)
  groups: Record<string, import('../types').NodeGroup>;
  createGroup: (nodeIds: string[], label?: string) => void;
  removeGroup: (groupId: string) => void;
  renameGroup: (groupId: string, label: string) => void;
  toggleGroupCollapse: (groupId: string) => void;
  setGroupColor: (groupId: string, color: string) => void;
  addNodeToGroup: (groupId: string, nodeId: string) => void;
  removeNodeFromGroup: (nodeId: string) => void;

  // Abort controllers for cancelling in-progress node execution
  abortControllers: Record<string, AbortController>;
  registerAbortController: (nodeId: string, controller: AbortController) => void;
  abortNodeExecution: (nodeId: string) => void;

  // Drag state (for highlighting compatible handles during connection drag)
  draggingPortType: PortType | null;
  draggingDirection: 'source' | 'target' | null;
  setDraggingState: (portType: PortType | null, direction: 'source' | 'target' | null) => void;

  // ComfyUI connection
  isConnected: boolean;
  setIsConnected: (connected: boolean) => void;
}

// ─── localStorage key ───────────────────────────────────────────────────────

const STORAGE_KEY = 'mvs-workflow';

// ─── Store implementation ───────────────────────────────────────────────────

export const useWorkflowStore = create<WorkflowState>()(
  immer((set, get) => ({
  // ── Page routing & project management ─────────────────────────────────

  currentPage: 'landing' as const,
  currentProjectId: null as string | null,
  projectDir: null as FileSystemDirectoryHandle | null,
  setProjectDir: (dir) => set({ projectDir: dir }),
  setCurrentPage: (page) => set({ currentPage: page }),

  openProject: (id) => {
    const { projectDir } = get();

    if (projectDir) {
      // ── Folder-based project: read from project.json ──
      (async () => {
        try {
          const { readProjectFile, getAssetUrl } = await import('../store/projectsStore');
          const data = await readProjectFile(projectDir);
          if (data) {
            const nodes = (data.nodes ?? []) as any[];

            // Rebuild blob URLs from stored relative paths so playback works after reload.
            // Scan nodes for fileName fields containing relative paths (e.g. "audio/song.mp3")
            // and recreate the corresponding blob URLs.
            const rebuiltNodes = await Promise.all(nodes.map(async (node) => {
              if (!node.data) return node;
              const fileName = node.data.fileName;
              if (fileName && typeof fileName === 'string' &&
                  (fileName.startsWith('audio/') || fileName.startsWith('images/') ||
                   fileName.startsWith('videos/') || fileName.startsWith('lyrics/') ||
                   fileName.startsWith('prompts/'))) {
                try {
                  const blobUrl = await getAssetUrl(projectDir, fileName);
                  return {
                    ...node,
                    data: { ...node.data, filePath: blobUrl },
                  };
                } catch {
                  // File may have been deleted or moved — keep the old filePath
                  console.warn(`[WorkflowStore] Could not rebuild blob URL for: ${fileName}`);
                  return node;
                }
              }
              return node;
            }));

            set({
              currentProjectId: data.id,
              currentPage: 'editor',
              workflowName: data.workflowName ?? data.name ?? 'Untitled Workflow',
              nodes: rebuiltNodes,
              edges: data.edges ?? [],
              selectedNodeId: null,
              executionStates: {},
              globalStatus: ExecutionStatus.IDLE,
              undoStack: [],
              redoStack: [],
            });
            console.log(`[WorkflowStore] Opened folder project: ${data.name}`);
          } else {
            // project.json not found yet — start fresh
            set({
              currentProjectId: id,
              currentPage: 'editor',
              workflowName: 'Untitled Workflow',
              nodes: [],
              edges: [],
              selectedNodeId: null,
            });
          }
        } catch (err) {
          console.error('[WorkflowStore] Failed to read project folder:', err);
          set({ currentProjectId: id, currentPage: 'editor' });
        }
      })();
    } else {
      // ── Legacy localStorage fallback ──
      const raw = localStorage.getItem(`mvs-project-${id}`);
      if (raw) {
        try {
          const validation = validateWorkflowSchema(raw);
          if (validation.valid) {
            const parsed = JSON.parse(raw);
            set({
              currentProjectId: id,
              currentPage: 'editor',
              workflowName: parsed.workflowName ?? 'Untitled Workflow',
              nodes: parsed.nodes ?? [],
              edges: parsed.edges ?? [],
              selectedNodeId: null,
              executionStates: {},
              globalStatus: ExecutionStatus.IDLE,
              undoStack: [],
              redoStack: [],
            });
            console.log(`[WorkflowStore] Opened localStorage project: ${id}`);
          } else {
            console.warn(`[WorkflowStore] Invalid project data: ${validation.error}`);
            set({ currentProjectId: id, currentPage: 'editor' });
          }
        } catch {
          set({ currentProjectId: id, currentPage: 'editor' });
        }
      } else {
        // New/empty project
        set({ currentProjectId: id, currentPage: 'editor' });
      }
    }
  },

  closeProject: () => {
    // Save before navigating back to avoid losing changes
    void get().saveWorkflow();
    set({ currentPage: 'landing', currentProjectId: null, projectDir: null });
  },

  /** Mark the workflow as needing autosave (called on every mutation). */
  markDirty: () => {
    scheduleAutosave();
  },

  // ── React Flow state ──────────────────────────────────────────────────

  nodes: [],
  edges: [],
  undoStack: [],
  redoStack: [],

  /** Push a snapshot before mutating operations. */
  pushUndoSnapshot: () => {
    // Cancel any pending debounced snapshot to avoid duplicates
    if (_updateNodeDataTimer) {
      clearTimeout(_updateNodeDataTimer);
      _updateNodeDataTimer = null;
    }

    const { nodes, edges, undoStack } = get();
    const entry: UndoEntry = {
      nodes: safeClone(nodes),
      edges: safeClone(edges),
    };
    const newStack = [...undoStack, entry].slice(-MAX_UNDO_DEPTH);
    set({ undoStack: newStack, redoStack: [] });
  },

  undo: () => {
    const { undoStack, nodes, edges } = get();
    if (undoStack.length === 0) return;

    const previous = undoStack[undoStack.length - 1];
    const currentSnapshot: UndoEntry = {
      nodes: safeClone(nodes),
      edges: safeClone(edges),
    };

    set({
      nodes: previous.nodes,
      edges: previous.edges,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...get().redoStack, currentSnapshot],
    });
  },

  redo: () => {
    const { redoStack, nodes, edges } = get();
    if (redoStack.length === 0) return;

    const next = redoStack[redoStack.length - 1];
    const currentSnapshot: UndoEntry = {
      nodes: safeClone(nodes),
      edges: safeClone(edges),
    };

    set({
      nodes: next.nodes,
      edges: next.edges,
      redoStack: redoStack.slice(0, -1),
      undoStack: [...get().undoStack, currentSnapshot],
    });
  },

  onNodesChange: (changes) => {
    // Filter out position changes for locked nodes
    const filtered = changes.filter(c => {
      if (c.type === 'position' || c.type === 'dimensions') {
        // Allow dimensions changes but skip position for locked nodes
        if (c.type === 'position') {
          const node = get().nodes.find(n => n.id === c.id);
          if (node?.data?.locked) return false;
        }
      }
      return true;
    });

    // Sync selectedNodeId from React Flow's select changes so the store
    // stays in sync with React Flow's internal selection state.
    let newSelectedNodeId: string | null | undefined = undefined;
    for (const change of filtered) {
      if (change.type === 'select') {
        if (change.selected) {
          newSelectedNodeId = change.id;
        } else if (newSelectedNodeId === undefined || newSelectedNodeId === change.id) {
          newSelectedNodeId = null;
        }
      }
    }

    set((state) => ({
      nodes: applyNodeChanges(filtered, state.nodes),
      ...(newSelectedNodeId !== undefined ? { selectedNodeId: newSelectedNodeId } : {}),
    }));
    get().markDirty();
  },

  onEdgesChange: (changes) => {
    set((state) => ({ edges: applyEdgeChanges(changes, state.edges) }));
    get().markDirty();
  },

  onConnect: (connection: Connection) => {
    // Validate that source and target port types match
    const sourcePortType = portTypeFromHandleId(connection.sourceHandle);
    const targetPortType = portTypeFromHandleId(connection.targetHandle);

    if (sourcePortType === null || targetPortType === null) {
      console.warn('[WorkflowStore] Connection rejected — missing port type metadata.');
      return;
    }

    if (sourcePortType !== targetPortType) {
      console.warn(
        `[WorkflowStore] Connection rejected — type mismatch: ${sourcePortType} → ${targetPortType}`,
      );
      return;
    }

    // Push snapshot before adding a connection
    get().pushUndoSnapshot();

    const edge: Edge = {
      ...connection,
      id: `e-${uuidv4()}`,
      data: { portType: sourcePortType },
    } as Edge;

    set((state) => ({ edges: addEdge(edge, state.edges) }));
    get().markDirty();
  },

  // ── Node operations ───────────────────────────────────────────────────

  addNode: (type, position) => {
    const registration = NODE_REGISTRY[type];
    if (!registration) {
      console.error(`[WorkflowStore] Unknown node type: ${type}`);
      return;
    }

    get().pushUndoSnapshot();

    const newNode: Node = {
      id: uuidv4(),
      type: registration.type,
      position,
      data: {
        type: registration.type,
        label: registration.label,
        category: registration.category,
        description: registration.description,
        inputs: registration.inputs,
        outputs: registration.outputs,
        groupIds: [] as string[],
        notes: '',
        ...safeClone(registration.defaultData),
      },
    };

    set((state) => ({ nodes: [...state.nodes, newNode] }));
    get().markDirty();
  },

  addTemplate: (templateId, position) => {
    const template = WORKFLOW_TEMPLATES.find((t) => t.id === templateId);
    if (!template) {
      console.error(`[WorkflowStore] Unknown template: ${templateId}`);
      return;
    }

    get().pushUndoSnapshot();

    // Create all nodes, mapping template index → generated UUID
    const nodeIdMap: string[] = [];
    const newNodes: Node[] = [];

    for (const tNode of template.nodes) {
      const registration = NODE_REGISTRY[tNode.type];
      if (!registration) {
        console.error(`[WorkflowStore] Unknown node type in template: ${tNode.type}`);
        nodeIdMap.push('');
        continue;
      }

      const id = uuidv4();
      nodeIdMap.push(id);

      newNodes.push({
        id,
        type: registration.type,
        position: {
          x: position.x + tNode.relativePosition.x,
          y: position.y + tNode.relativePosition.y,
        },
        data: {
          type: registration.type,
          label: registration.label,
          category: registration.category,
          description: registration.description,
          inputs: registration.inputs,
          outputs: registration.outputs,
          ...safeClone(registration.defaultData),
        },
      });
    }

    // Create all edges using the index → UUID map
    const newEdges: Edge[] = [];

    for (const tEdge of template.edges) {
      const sourceId = nodeIdMap[tEdge.sourceNodeIndex];
      const targetId = nodeIdMap[tEdge.targetNodeIndex];
      if (!sourceId || !targetId) continue;

      // Extract port type from the source handle
      const parts = tEdge.sourceHandle.split('__');
      const portType = parts[parts.length - 1] as PortType;

      newEdges.push({
        id: `e-${uuidv4()}`,
        source: sourceId,
        sourceHandle: tEdge.sourceHandle,
        target: targetId,
        targetHandle: tEdge.targetHandle,
        data: { portType },
      });
    }

    set((state) => ({
      nodes: [...state.nodes, ...newNodes],
      edges: [...state.edges, ...newEdges],
    }));
    get().markDirty();
  },

  duplicateNode: (id) => {
    const { nodes } = get();
    const sourceNode = nodes.find(n => n.id === id);
    if (!sourceNode) return;

    get().pushUndoSnapshot();

    const newId = uuidv4();
    const offset = 40;
    const clonedNode: Node = {
      ...sourceNode,
      id: newId,
      position: {
        x: sourceNode.position.x + offset,
        y: sourceNode.position.y + offset,
      },
      selected: false,
      data: {
        ...sourceNode.data,
        groupIds: [],
        filePath: '',
        fileObject: undefined,
        fileBlob: undefined,
      },
    };

    set((state) => ({
      nodes: [...state.nodes, clonedNode],
      selectedNodeId: newId,
    }));
    get().markDirty();
  },

  removeNode: (id) => {
    get().pushUndoSnapshot();
    set((state) => ({
      nodes: state.nodes.filter((n) => n.id !== id),
      edges: state.edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: state.selectedNodeId === id ? null : state.selectedNodeId,
    }));
    get().markDirty();
  },

  removeEdge: (edgeId) => {
    get().pushUndoSnapshot();
    set((state) => ({
      edges: state.edges.filter((e) => e.id !== edgeId),
    }));
    get().markDirty();
  },

  updateNodeData: (id, data) => {
    // Debounce undo snapshot for rapid-fire param edits (e.g. slider dragging)
    if (_updateNodeDataTimer) clearTimeout(_updateNodeDataTimer);
    _updateNodeDataTimer = setTimeout(() => {
      _updateNodeDataTimer = null;
      get().pushUndoSnapshot();
    }, 400);

    set((state) => ({
      nodes: state.nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...data } } : n,
      ),
    }));
    get().markDirty();
  },

  clearAllNodes: () => {
    get().pushUndoSnapshot();
    set({
      nodes: [],
      edges: [],
      selectedNodeId: null,
      executionStates: {},
      groups: {},
    });
    get().markDirty();
    console.log('[WorkflowStore] All nodes cleared');
  },

  // ── Selection ─────────────────────────────────────────────────────────

  selectedNodeId: null,
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),

  // ── Execution ─────────────────────────────────────────────────────────

  executionStates: {},

  setNodeExecutionState: (nodeId, partial) => {
    // Immer lets us mutate the draft directly
    set((state) => {
      if (!state.executionStates[nodeId]) {
        state.executionStates[nodeId] = { status: ExecutionStatus.IDLE };
      }
      Object.assign(state.executionStates[nodeId], partial);
    });
  },

  globalStatus: ExecutionStatus.IDLE,
  setGlobalStatus: (status) => set({ globalStatus: status }),

  // ── Workflow management ───────────────────────────────────────────────

  workflowName: 'Untitled Workflow',
  setWorkflowName: (name) => set({ workflowName: name }),

  saveWorkflow: async () => {
    const { nodes, edges, workflowName, currentProjectId, projectDir } = get();

    const payload = JSON.stringify({ version: 1, workflowName, nodes, edges });

    try {
      if (projectDir && currentProjectId) {
        // ── Folder-based project: write project.json directly ──
        await saveProjectFile(projectDir, {
          id: currentProjectId,
          name: workflowName,
          workflowName,
          nodes: nodes as any[],
          edges: edges as any[],
        });
        console.log('[WorkflowStore] Workflow saved to project folder');
      } else {
        // ── Legacy localStorage fallback ──
        if (new Blob([payload]).size > 4_500_000) {
          console.warn('[WorkflowStore] Workflow is very large (>4.5MB), saving may fail.');
        }
        localStorage.setItem(STORAGE_KEY, payload);

        if (currentProjectId) {
          localStorage.setItem(`mvs-project-${currentProjectId}`, payload);
          saveProject(currentProjectId, workflowName, payload, nodes.length, edges.length);
        }
        console.log('[WorkflowStore] Workflow saved to localStorage');
      }
    } catch (err) {
      console.error('[WorkflowStore] Failed to save workflow', err);
    }
  },

  loadWorkflow: () => {
    // Cancel any pending debounced snapshot
    if (_updateNodeDataTimer) {
      clearTimeout(_updateNodeDataTimer);
      _updateNodeDataTimer = null;
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        console.log('[WorkflowStore] No saved workflow found');
        return;
      }

      // Parse and validate the schema
      const validation = validateWorkflowSchema(raw);
      if (!validation.valid) {
        console.warn(`[WorkflowStore] Invalid workflow schema: ${validation.error}. Resetting.`);
        localStorage.removeItem(STORAGE_KEY);
        return;
      }

      const parsed = JSON.parse(raw);
      set({
        workflowName: parsed.workflowName ?? 'Untitled Workflow',
        nodes: parsed.nodes ?? [],
        edges: parsed.edges ?? [],
        selectedNodeId: null,
        executionStates: {},
        globalStatus: ExecutionStatus.IDLE,
        undoStack: [],
        redoStack: [],
      });
      console.log('[WorkflowStore] Workflow loaded');
    } catch (err) {
      console.error('[WorkflowStore] Failed to load workflow', err);
    }
  },

  importWorkflowFromJson: (data) => {
    set({
      workflowName: data.workflowName ?? 'Imported Workflow',
      nodes: data.nodes ?? [],
      edges: data.edges ?? [],
      selectedNodeId: null,
      executionStates: {},
      globalStatus: ExecutionStatus.IDLE,
      undoStack: [],
      redoStack: [],
    });
    console.log('[WorkflowStore] Workflow imported from JSON');
  },

  // ── Node groups ──────────────────────────────────────────────────────

  groups: {},

  createGroup: (nodeIds, label) => {
    get().pushUndoSnapshot();
    const id = `group-${uuidv4()}`;
    const colors = ['#00E5FF', '#FF0080', '#FFB300', '#00FF88', '#AA88FF', '#FF4444', '#88FF44', '#DD88FF'];
    const color = colors[Object.keys(get().groups).length % colors.length];
    const newGroup: import('../types').NodeGroup = {
      id,
      label: label || `Group ${Object.keys(get().groups).length + 1}`,
      color,
      nodeIds,
      collapsed: false,
    };
    // Update each node's data.groupIds to include the new group
    set((state) => {
      state.groups[id] = newGroup;
      for (const nid of nodeIds) {
        const node = state.nodes.find(n => n.id === nid);
        if (node) {
          const gids: string[] = Array.isArray(node.data.groupIds) ? [...node.data.groupIds] : [];
          if (!gids.includes(id)) gids.push(id);
          node.data = { ...node.data, groupIds: gids };
        }
      }
    });
    get().markDirty();
  },

  removeGroup: (groupId) => {
    get().pushUndoSnapshot();
    // Clean up groupIds from all nodes in the group
    set((state) => {
      const g = state.groups[groupId];
      if (g) {
        for (const nid of g.nodeIds) {
          const node = state.nodes.find(n => n.id === nid);
          if (node) {
            const gids: string[] = Array.isArray(node.data.groupIds) ? [...node.data.groupIds] : [];
            const idx = gids.indexOf(groupId);
            if (idx >= 0) gids.splice(idx, 1);
            node.data = { ...node.data, groupIds: gids };
          }
        }
      }
      delete state.groups[groupId];
    });
    get().markDirty();
  },

  renameGroup: (groupId, label) => {
    set((state) => {
      if (state.groups[groupId]) state.groups[groupId].label = label;
    });
    get().markDirty();
  },

  setGroupColor: (groupId, color) => {
    set((state) => {
      if (state.groups[groupId]) state.groups[groupId].color = color;
    });
    get().markDirty();
  },

  toggleGroupCollapse: (groupId) => {
    set((state) => {
      const g = state.groups[groupId];
      if (g) g.collapsed = !g.collapsed;
    });
    get().markDirty();
  },

  addNodeToGroup: (groupId, nodeId) => {
    set((state) => {
      const g = state.groups[groupId];
      if (g && !g.nodeIds.includes(nodeId)) {
        g.nodeIds.push(nodeId);
        // Also update the node's data
        const node = state.nodes.find(n => n.id === nodeId);
        if (node) {
          const gids: string[] = Array.isArray(node.data.groupIds) ? [...node.data.groupIds] : [];
          if (!gids.includes(groupId)) gids.push(groupId);
          node.data = { ...node.data, groupIds: gids };
        }
      }
    });
    get().markDirty();
  },

  removeNodeFromGroup: (nodeId) => {
    set((state) => {
      for (const g of Object.values(state.groups)) {
        const idx = g.nodeIds.indexOf(nodeId);
        if (idx >= 0) {
          g.nodeIds.splice(idx, 1);
          // Also clean up the node's data
          const node = state.nodes.find(n => n.id === nodeId);
          if (node) {
            const gids: string[] = Array.isArray(node.data.groupIds) ? [...node.data.groupIds] : [];
            const gidx = gids.indexOf(g.id);
            if (gidx >= 0) gids.splice(gidx, 1);
            node.data = { ...node.data, groupIds: gids };
          }
        }
      }
    });
    get().markDirty();
  },

  // ── Abort controllers ────────────────────────────────────────────────

  abortControllers: {} as Record<string, AbortController>,

  registerAbortController: (nodeId, controller) => {
    // Abort any existing controller for this node first
    const existing = get().abortControllers[nodeId];
    if (existing && !existing.signal.aborted) {
      existing.abort();
    }
    set((state) => {
      state.abortControllers[nodeId] = controller;
    });
  },

  abortNodeExecution: (nodeId) => {
    const controller = get().abortControllers[nodeId];
    if (controller && !controller.signal.aborted) {
      controller.abort();
    }
    // Clean up and reset execution state
    set((state) => {
      delete state.abortControllers[nodeId];
      state.executionStates[nodeId] = { status: ExecutionStatus.IDLE };
    });
  },

  // ── Drag state (for highlighting compatible handles) ─────────────────

  draggingPortType: null,
  draggingDirection: null,
  setDraggingState: (portType, direction) =>
    set({ draggingPortType: portType, draggingDirection: direction }),

  // ── ComfyUI connection ────────────────────────────────────────────────

  isConnected: false,
  setIsConnected: (connected) => set({ isConnected: connected }),
  })),
);
