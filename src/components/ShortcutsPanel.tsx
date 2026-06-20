// ─── ShortcutsPanel ─────────────────────────────────────────────────────────

interface ShortcutsPanelProps {
  visible: boolean;
  onClose: () => void;
}

export default function ShortcutsPanel({ visible, onClose }: ShortcutsPanelProps) {
  if (!visible) return null;

  const shortcuts = [
    { keys: 'Ctrl+Z', label: 'Undo' },
    { keys: 'Ctrl+Shift+Z / Ctrl+Y', label: 'Redo' },
    { keys: 'Ctrl+S', label: 'Save workflow' },
    { keys: 'Ctrl+G', label: 'Group selected nodes' },
    { keys: 'Ctrl+D', label: 'Duplicate selected node' },
    { keys: 'Ctrl+L', label: 'Auto-trim silence (waveform)' },
    { keys: 'Ctrl+/', label: 'Toggle this shortcuts panel' },
    { keys: 'Delete / Backspace', label: 'Delete selected node / edge' },
    { keys: 'Drag from port', label: 'Create connection' },
    { keyLabel: 'Right-click on node', label: 'Node context menu (Duplicate / Delete)' },
    { keyLabel: 'Right-click on group', label: 'Group menu (Rename / Color / Collapse / Ungroup)' },
    { keyLabel: 'Drag node', label: 'Move node' },
    { keyLabel: 'Click canvas', label: 'Deselect all' },
    { keyLabel: 'Drag .json onto canvas', label: 'Import workflow from file' },
  ];

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-[#1B1B1F] border border-white/10 rounded-2xl p-6 w-[420px] max-h-[80vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-white/90 text-sm font-semibold flex items-center gap-2">
            <span>⌨️</span>
            Keyboard Shortcuts
          </h3>
          <button
            onClick={onClose}
            className="text-white/30 hover:text-white/70 transition-colors text-lg leading-none"
          >
            ✕
          </button>
        </div>

        {/* Shortcuts list */}
        <div className="space-y-0.5">
          {shortcuts.map((s, i) => (
            <div
              key={i}
              className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-white/5 transition-colors"
            >
              <span className="text-[11px] text-white/60">{s.label}</span>
              <span className="text-[10px] font-mono bg-white/5 px-2 py-0.5 rounded border border-white/5 text-accent-cyan/80">
                {s.keys || s.keyLabel}
              </span>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-white/5 text-[9px] text-white/20 text-center">
          Close this panel with <span className="font-mono text-white/40">Ctrl+/</span> or click outside
        </div>
      </div>
    </div>
  );
}
