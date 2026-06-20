import { useMemo } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { type PortDefinition } from '../types';
import { NODE_REGISTRY } from '../nodes/registry';
import { MvsNodeType, CATEGORY_COLORS, CATEGORY_ICONS } from '../types';

// ─── Types ─────────────────────────────────────────────────────────────────────

interface ValidationIssue {
  type: 'error' | 'warning' | 'info';
  nodeId: string;
  nodeLabel: string;
  nodeType: MvsNodeType;
  message: string;
  detail: string;
}

// ─── ValidationPanel ────────────────────────────────────────────────────────────

export default function ValidationPanel({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const setSelectedNodeId = useWorkflowStore((s) => s.setSelectedNodeId);

  const issues = useMemo(() => {
    const result: ValidationIssue[] = [];

    for (const node of nodes) {
      const type = node.type as MvsNodeType;
      const registration = NODE_REGISTRY[type];
      if (!registration) continue;

      const label = String(node.data?.label || registration.label || type);

      // 1. Check unconnected required inputs
      for (const input of registration.inputs) {
        if (!input.required) continue;

        const isConnected = edges.some(
          (e) => e.target === node.id && e.targetHandle === input.id
        );

        if (!isConnected) {
          result.push({
            type: 'error',
            nodeId: node.id,
            nodeLabel: label,
            nodeType: type,
            message: `Missing required input: ${input.label}`,
            detail: `"${label}" needs a "${input.label}" connection to function. Drag a connection from a compatible output.`,
          });
        }
      }

      // 2. Check unconnected outputs (info only)
      for (const output of registration.outputs) {
        const isConnected = edges.some(
          (e) => e.source === node.id && e.sourceHandle === output.id
        );

        if (!isConnected) {
          result.push({
            type: 'info',
            nodeId: node.id,
            nodeLabel: label,
            nodeType: type,
            message: `Unused output: ${output.label}`,
            detail: `"${output.label}" from "${label}" is not connected anywhere.`,
          });
        }
      }

      // 3. Check nodes with no inputs and no outputs (dead end)
      if (registration.inputs.length === 0 && registration.outputs.length === 0) {
        result.push({
          type: 'warning',
          nodeId: node.id,
          nodeLabel: label,
          nodeType: type,
          message: 'Node has no inputs or outputs',
          detail: `"${label}" has no ports. It will not participate in the workflow.`,
        });
      }
    }

    // 4. Check for disconnected nodes (no edges at all)
    const connectedNodeIds = new Set<string>();
    for (const edge of edges) {
      connectedNodeIds.add(edge.source);
      connectedNodeIds.add(edge.target);
    }

    for (const node of nodes) {
      if (!connectedNodeIds.has(node.id) && nodes.length > 1) {
        const type = node.type as MvsNodeType;
        const registration = NODE_REGISTRY[type];
        if (!registration) continue;
        const label = String(node.data?.label || registration.label || type);

        // Skip nodes that intentionally have no ports
        if (registration.inputs.length === 0 && registration.outputs.length === 0) continue;

        result.push({
          type: 'warning',
          nodeId: node.id,
          nodeLabel: label,
          nodeType: type,
          message: 'Disconnected node',
          detail: `"${label}" has no connections to any other node.`,
        });
      }
    }

    return result;
  }, [nodes, edges]);

  if (!visible) return null;

  const errorCount = issues.filter(i => i.type === 'error').length;
  const warningCount = issues.filter(i => i.type === 'warning').length;
  const infoCount = issues.filter(i => i.type === 'info').length;

  const typeIcon = { error: '🔴', warning: '🟡', info: '🔵' };
  const typeBg = { error: 'bg-red-500/8', warning: 'bg-amber-500/8', info: 'bg-cyan-500/8' };
  const typeBorder = { error: 'border-red-500/15', warning: 'border-amber-500/15', info: 'border-cyan-500/15' };

  return (
    <div className="fixed inset-0 z-[150] flex items-start justify-center pt-16" onClick={onClose}>
      <div
        className="bg-surface/95 backdrop-blur-xl border border-surface-border/60 rounded-xl shadow-2xl w-full max-w-lg max-h-[70vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border/30">
          <div className="flex items-center gap-2">
            <span className="text-sm">✓</span>
            <h2 className="text-[11px] font-semibold uppercase tracking-widest text-white/60">
              Validation
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-mono text-red-400/70">{errorCount} errors</span>
            <span className="text-[9px] font-mono text-amber-400/70">{warningCount} warnings</span>
            <span className="text-[9px] font-mono text-cyan-400/70">{infoCount} infos</span>
            <button onClick={onClose} className="text-white/30 hover:text-white/70 text-xs leading-none ml-2">✕</button>
          </div>
        </div>

        {/* Issue list */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          {issues.length === 0 && (
            <div className="text-center py-8">
              <div className="text-2xl mb-2">✅</div>
              <p className="text-[11px] text-white/30">No issues found. Workflow looks good!</p>
            </div>
          )}

          {issues.map((issue, i) => {
            const catColor = CATEGORY_COLORS[NODE_REGISTRY[issue.nodeType]?.category] || '#888';
            const catIcon = CATEGORY_ICONS[NODE_REGISTRY[issue.nodeType]?.category] || '⚙️';

            return (
              <div
                key={i}
                className={`flex items-start gap-2.5 px-3 py-2 rounded-lg cursor-pointer border transition-all duration-150 ${typeBg[issue.type]} ${typeBorder[issue.type]} hover:bg-white/5`}
                onClick={() => {
                  setSelectedNodeId(issue.nodeId);
                  onClose();
                }}
              >
                <span className="text-xs mt-0.5 flex-shrink-0">{typeIcon[issue.type]}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px]">{catIcon}</span>
                    <span className="text-[10px] font-medium text-white/70 truncate">{issue.nodeLabel}</span>
                  </div>
                  <p className="text-[9px] text-white/50 mt-0.5">{issue.message}</p>
                  <p className="text-[8px] text-white/25 mt-0.5 leading-tight">{issue.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
