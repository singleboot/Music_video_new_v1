import { useMemo, useCallback } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { NODE_REGISTRY } from '../nodes/registry';
import {
  type PortDefinition,
  type MvsNodeType,
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  PORT_COLORS,
  type NodeCategory,
} from '../types';

// ─── PropertiesPanel ───────────────────────────────────────────────────────────

export default function PropertiesPanel() {
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
  const removeNode = useWorkflowStore((s) => s.removeNode);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId),
    [nodes, selectedNodeId],
  );

  const registration = useMemo(() => {
    if (!selectedNode) return null;
    return NODE_REGISTRY[selectedNode.type as MvsNodeType] ?? null;
  }, [selectedNode]);

  const connectedInputs = useMemo(() => {
    if (!selectedNodeId) return new Set<string>();
    return new Set(
      edges
        .filter((e) => e.target === selectedNodeId)
        .map((e) => e.targetHandle ?? ''),
    );
  }, [edges, selectedNodeId]);

  const connectedOutputs = useMemo(() => {
    if (!selectedNodeId) return new Set<string>();
    return new Set(
      edges
        .filter((e) => e.source === selectedNodeId)
        .map((e) => e.sourceHandle ?? ''),
    );
  }, [edges, selectedNodeId]);

  const handleDataChange = useCallback(
    (key: string, value: any) => {
      if (selectedNodeId) {
        updateNodeData(selectedNodeId, { [key]: value });
      }
    },
    [selectedNodeId, updateNodeData],
  );

  // ── No selection state ─────────────────────────────────────────────

  if (!selectedNode || !registration) {
    return (
      <div className="w-80 h-full glass-dark border-l border-surface-border/50 flex flex-col items-center justify-center">
        <div className="text-center px-6">
          <div className="text-3xl mb-3 opacity-20">🎯</div>
          <p className="text-[11px] text-white/20 leading-relaxed">
            Select a node on the canvas to view and edit its properties
          </p>
        </div>
      </div>
    );
  }

  // ── Selected node ──────────────────────────────────────────────────

  const category = registration.category as NodeCategory;
  const catColor = CATEGORY_COLORS[category] ?? '#888';
  const catIcon = CATEGORY_ICONS[category] ?? '⚙️';
  const inputs = registration.inputs;
  const outputs = registration.outputs;

  // Build editable data keys (exclude internal fields)
  const internalKeys = new Set(['label', 'category', 'description', 'inputs', 'outputs']);
  const editableKeys = Object.keys(selectedNode.data).filter((k) => !internalKeys.has(k));

  return (
    <div className="w-80 h-full glass-dark border-l border-surface-border/50 flex flex-col select-none">
      {/* ── Header ─────────────────────────────────────────────── */}
      <div className="px-4 pt-3 pb-2 border-b border-surface-border/30">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm">{catIcon}</span>
          <h2
            className="text-[12px] font-mono font-bold tracking-wide truncate"
            style={{ color: catColor }}
          >
            {registration.label}
          </h2>
        </div>
        <p className="text-[10px] text-white/30 leading-tight">
          {registration.description}
        </p>
        <div className="flex items-center gap-1.5 mt-2">
          <span
            className="inline-block h-1.5 rounded-full flex-1"
            style={{ background: `linear-gradient(90deg, ${catColor}, transparent)` }}
          />
        </div>
      </div>

      {/* ── Properties ─────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        <div className="text-[10px] uppercase tracking-widest text-white/25 font-semibold mb-1">
          Parameters
        </div>

        {editableKeys.length === 0 && (
          <p className="text-[10px] text-white/20 italic">No editable parameters</p>
        )}

        {editableKeys.map((key) => {
          const value = selectedNode.data[key];
          return (
            <PropertyField
              key={key}
              label={key}
              value={value}
              onChange={(v) => handleDataChange(key, v)}
            />
          );
        })}

        {/* ── Ports ─────────────────────────────────────────────── */}
        {inputs.length > 0 && (
          <div className="mt-4">
            <div className="text-[10px] uppercase tracking-widest text-white/25 font-semibold mb-2">
              Inputs
            </div>
            <div className="space-y-1">
              {inputs.map((port) => (
                <PortRow
                  key={port.id}
                  port={port}
                  connected={connectedInputs.has(port.id)}
                />
              ))}
            </div>
          </div>
        )}

        {outputs.length > 0 && (
          <div className="mt-3">
            <div className="text-[10px] uppercase tracking-widest text-white/25 font-semibold mb-2">
              Outputs
            </div>
            <div className="space-y-1">
              {outputs.map((port) => (
                <PortRow
                  key={port.id}
                  port={port}
                  connected={connectedOutputs.has(port.id)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Footer actions ─────────────────────────────────────── */}
      <div className="px-4 py-3 border-t border-surface-border/30">
        <button
          onClick={() => {
            if (selectedNodeId) removeNode(selectedNodeId);
          }}
          className="w-full py-1.5 rounded-lg bg-red-500/10 border border-red-500/20
                     text-red-400 text-[11px] font-medium
                     hover:bg-red-500/20 hover:border-red-500/30
                     transition-all duration-200"
        >
          Delete Node
        </button>
      </div>
    </div>
  );
}

// ─── Property field renderer ───────────────────────────────────────────────────

/** Clamp a number between min and max, defaulting to fallback on NaN. */
function clamp(value: number, min: number, max: number, fallback: number): number {
  if (Number.isNaN(value) || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/** Known numeric field bounds for type-safe clamping. */
const NUMERIC_BOUNDS: Record<string, { min: number; max: number; fallback: number; step?: number }> = {
  steps: { min: 1, max: 200, fallback: 30, step: 1 },
  duration: { min: 1, max: 600, fallback: 60, step: 1 },
  fps: { min: 1, max: 120, fallback: 24, step: 1 },
  width: { min: 64, max: 8192, fallback: 1280, step: 8 },
  height: { min: 64, max: 8192, fallback: 720, step: 8 },
  cfg: { min: 0.0, max: 30.0, fallback: 7.0, step: 0.1 },
  cfgScale: { min: 0.0, max: 30.0, fallback: 7.0, step: 0.1 },
  guidanceScale: { min: 0.0, max: 30.0, fallback: 7.0, step: 0.1 },
  denoise: { min: 0.0, max: 1.0, fallback: 1.0, step: 0.01 },
  shift: { min: 0.0, max: 20.0, fallback: 3.0, step: 0.1 },
  temperature: { min: 0.0, max: 2.0, fallback: 0.7, step: 0.05 },
  topP: { min: 0.0, max: 1.0, fallback: 0.95, step: 0.01 },
  volume: { min: 0.0, max: 1.0, fallback: 0.8, step: 0.01 },
  seed: { min: -1, max: 2147483647, fallback: -1, step: 1 },
  bpm: { min: 20, max: 300, fallback: 120, step: 1 },
  brollPercentage: { min: 0, max: 100, fallback: 20, step: 1 },
  motionStrength: { min: 0.0, max: 2.0, fallback: 0.7, step: 0.05 },
  motionIntensity: { min: 0.0, max: 1.0, fallback: 0.6, step: 0.05 },
  loraStrength: { min: 0.0, max: 2.0, fallback: 1.0, step: 0.05 },
  imgCompression: { min: 0, max: 100, fallback: 85, step: 1 },
  batchSize: { min: 1, max: 16, fallback: 1, step: 1 },
  maxTokens: { min: 64, max: 32768, fallback: 2048, step: 64 },
  maxTokensPerScene: { min: 64, max: 4096, fallback: 200, step: 32 },
  crossfadeDuration: { min: 0.0, max: 5.0, fallback: 0.3, step: 0.1 },
  beatSensitivity: { min: 0.0, max: 1.0, fallback: 0.5, step: 0.05 },
  minSceneDuration: { min: 0.5, max: 60.0, fallback: 2.0, step: 0.5 },
  minDuration: { min: 0.5, max: 60.0, fallback: 2.0, step: 0.5 },
  maxDuration: { min: 0.5, max: 120.0, fallback: 8.0, step: 0.5 },
  durationBias: { min: -1.0, max: 1.0, fallback: 0.0, step: 0.05 },
};

function getBounds(name: string): { min: number; max: number; fallback: number; step?: number } | null {
  return NUMERIC_BOUNDS[name] ?? null;
}

function PropertyField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: any;
  onChange: (v: any) => void;
}) {
  const displayLabel = label
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .trim();

  // Boolean → toggle
  if (typeof value === 'boolean') {
    return (
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-white/50 capitalize">{displayLabel}</span>
        <button
          onClick={() => onChange(!value)}
          className={`relative w-8 h-4 rounded-full transition-colors duration-200 ${
            value ? 'bg-accent-cyan/40' : 'bg-surface-border'
          }`}
        >
          <span
            className={`absolute top-0.5 w-3 h-3 rounded-full transition-all duration-200 ${
              value ? 'left-4 bg-accent-cyan' : 'left-0.5 bg-white/40'
            }`}
          />
        </button>
      </div>
    );
  }

  // Number → input with slider for 0-1 ranges
  if (typeof value === 'number') {
    const bounds = getBounds(label);
    const isFloat = !Number.isInteger(value) || label.includes('cfg') || label.includes('denoise') || label.includes('temperature');
    const isSmallRange =
      (value >= 0 && value <= 1) ||
      label.includes('Sensitivity') ||
      label.includes('Intensity') ||
      label.includes('Strength');

    const handleChange = (raw: string) => {
      const parsed = isFloat ? parseFloat(raw) : parseInt(raw, 10);
      if (bounds) {
        onChange(clamp(parsed, bounds.min, bounds.max, bounds.fallback));
      } else if (isSmallRange) {
        onChange(clamp(parsed, 0, 1, 0.5));
      } else {
        onChange(Number.isNaN(parsed) ? 0 : parsed);
      }
    };

    const currentValue = bounds ? clamp(value, bounds.min, bounds.max, bounds.fallback) : value;

    // Extract bounds early to avoid TypeScript narrowing issues
    const rangeMin = bounds?.min ?? 0;
    const rangeMax = bounds?.max ?? 1;
    const rangeStep = bounds?.step ?? (isFloat ? 0.1 : 1);
    const showSlider = isSmallRange || bounds !== null;

    return (
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] text-white/50 capitalize">{displayLabel}</span>
          <span className="text-[10px] text-white/40 font-mono">
            {isFloat ? currentValue.toFixed(2) : currentValue}
          </span>
        </div>
        {showSlider ? (
          <input
            type="range"
            min={rangeMin}
            max={rangeMax}
            step={rangeStep}
            value={currentValue}
            onChange={(e) => handleChange(e.target.value)}
            className="w-full h-1 appearance-none bg-surface-border rounded-full cursor-pointer
                       [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3
                       [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full
                       [&::-webkit-slider-thumb]:bg-accent-cyan [&::-webkit-slider-thumb]:cursor-pointer
                       [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-125"
          />
        ) : (
          <input
            type="number"
            value={currentValue}
            min={rangeMin}
            max={rangeMax}
            step={rangeStep}
            onChange={(e) => handleChange(e.target.value)}
            className="w-full bg-surface/60 border border-surface-border rounded-md px-2 py-1
                       text-[11px] text-white/70 font-mono outline-none
                       focus:border-accent-cyan/40 transition-colors duration-150"
          />
        )}
      </div>
    );
  }

  // Long text → textarea
  if (typeof value === 'string' && (value.length > 60 || label === 'lyrics' || label === 'story' || label === 'negativePrompt')) {
    return (
      <div>
        <span className="text-[10px] text-white/50 capitalize block mb-1">{displayLabel}</span>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          className="w-full bg-surface/60 border border-surface-border rounded-md px-2 py-1.5
                     text-[11px] text-white/70 font-mono outline-none resize-none
                     focus:border-accent-cyan/40 transition-colors duration-150"
        />
      </div>
    );
  }

  // Select for known enum-like fields
  if (typeof value === 'string' && isSelectField(label)) {
    const options = getSelectOptions(label);
    return (
      <div>
        <span className="text-[10px] text-white/50 capitalize block mb-1">{displayLabel}</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-surface/60 border border-surface-border rounded-md px-2 py-1
                     text-[11px] text-white/70 font-mono outline-none
                     focus:border-accent-cyan/40 transition-colors duration-150"
        >
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    );
  }

  // Object / unknown → read-only JSON
  if (typeof value === 'object') {
    return (
      <div>
        <span className="text-[10px] text-white/50 capitalize block mb-1">{displayLabel}</span>
        <div className="bg-surface/40 border border-surface-border rounded-md px-2 py-1.5
                        text-[10px] text-white/30 font-mono max-h-20 overflow-auto">
          {JSON.stringify(value, null, 2)}
        </div>
      </div>
    );
  }

  // String → text input
  return (
    <div>
      <span className="text-[10px] text-white/50 capitalize block mb-1">{displayLabel}</span>
      <input
        type="text"
        value={String(value)}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-surface/60 border border-surface-border rounded-md px-2 py-1
                   text-[11px] text-white/70 font-mono outline-none
                   focus:border-accent-cyan/40 transition-colors duration-150"
      />
    </div>
  );
}

// ─── Port row ──────────────────────────────────────────────────────────────────

function PortRow({ port, connected }: { port: PortDefinition; connected: boolean }) {
  const portColor = PORT_COLORS[port.type] ?? '#888';

  return (
    <div className="flex items-center gap-2 py-0.5">
      <span
        className={`w-2 h-2 rounded-full flex-shrink-0 transition-all duration-200 ${
          connected ? 'ring-2 ring-offset-1 ring-offset-surface' : 'opacity-50'
        }`}
        style={{
          background: portColor,
        }}
      />
      <span className="text-[10px] text-white/50 flex-1 truncate">{port.label}</span>
      <span className="text-[9px] text-white/20 font-mono">{port.type}</span>
      {connected && (
        <span className="w-1.5 h-1.5 rounded-full bg-accent-green flex-shrink-0" />
      )}
    </div>
  );
}

// ─── Select field helpers ──────────────────────────────────────────────────────

function isSelectField(key: string): boolean {
  const selectKeys = [
    'format', 'codec', 'sampler', 'scheduler', 'model', 'quality',
    'language', 'splitMode', 'style', 'artStyle', 'colorPalette',
    'cameraMotion', 'tempo', 'genre',
  ];
  return selectKeys.includes(key);
}

function getSelectOptions(key: string): string[] {
  const optionsMap: Record<string, string[]> = {
    format: ['wav', 'mp3', 'flac', 'ogg', 'mp4', 'webm', 'mov'],
    codec: ['h264', 'h265', 'vp9', 'av1'],
    sampler: ['euler', 'euler_a', 'dpmpp_2m', 'dpmpp_sde', 'ddim'],
    scheduler: ['normal', 'karras', 'exponential', 'sgm_uniform'],
    model: ['htdemucs', 'large-v3', 'flux_dev', 'wan_2.1', 'wan_2.1_i2v', 'gpt-4o'],
    quality: ['draft', 'normal', 'high', 'ultra'],
    language: ['auto', 'en', 'es', 'fr', 'de', 'ja', 'ko', 'zh'],
    splitMode: ['2-stem', '4-stem', '6-stem'],
    style: ['abstract', 'realistic', 'anime', 'watercolor', 'cinematic'],
    artStyle: ['realistic', 'cinematic', 'anime', 'watercolor', 'illustration', 'oil_painting'],
    colorPalette: ['match_main', 'warm', 'cool', 'neon', 'pastel', 'monochrome'],
    cameraMotion: ['auto', 'static', 'pan_left', 'pan_right', 'zoom_in', 'zoom_out', 'orbit'],
    tempo: ['slow', 'medium', 'fast', 'variable'],
    genre: ['pop', 'rock', 'hip-hop', 'electronic', 'jazz', 'classical', 'r&b', 'folk', 'metal'],
  };
  return optionsMap[key] ?? [String(key)];
}
