import { useState, useEffect } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { ExecutionStatus } from '../types';
import { comfyui } from '../services/comfyuiApi';

// ─── StatusBar ─────────────────────────────────────────────────────────────────

export default function StatusBar() {
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const globalStatus = useWorkflowStore((s) => s.globalStatus);
  const executionStates = useWorkflowStore((s) => s.executionStates);

  // Connection states
  const [comfyConnected, setComfyConnected] = useState(comfyui.isConnected());
  const [ollamaConnected, setOllamaConnected] = useState(false);

  // Poll ComfyUI Status
  useEffect(() => {
    const handleConn = (data: { connected: boolean }) => {
      setComfyConnected(data.connected);
    };
    comfyui.on('connection', handleConn);

    const checkComfy = async () => {
      const isOnline = await comfyui.checkHealth();
      setComfyConnected(isOnline);
    };

    checkComfy();
    const interval = setInterval(checkComfy, 5000);

    return () => {
      comfyui.off('connection', handleConn);
      clearInterval(interval);
    };
  }, []);

  // Poll Ollama Status
  useEffect(() => {
    const checkOllama = async () => {
      try {
        const res = await fetch('http://127.0.0.1:11434/api/tags');
        setOllamaConnected(res.ok);
      } catch {
        setOllamaConnected(false);
      }
    };
    checkOllama();
    const interval = setInterval(checkOllama, 5000);
    return () => clearInterval(interval);
  }, []);

  // Calculate overall progress from running nodes
  const progressInfo = (() => {
    if (globalStatus !== ExecutionStatus.RUNNING) return null;
    const states = Object.values(executionStates);
    const running = states.filter((s) => s.status === ExecutionStatus.RUNNING);
    const completed = states.filter((s) => s.status === ExecutionStatus.COMPLETED);
    const total = states.length || 1;
    const pct = ((completed.length / total) * 100).toFixed(0);
    return {
      percentage: Number(pct),
      runningCount: running.length,
      completedCount: completed.length,
      totalCount: total,
    };
  })();

  const statusLabel = {
    [ExecutionStatus.IDLE]: 'Ready',
    [ExecutionStatus.QUEUED]: 'Queued…',
    [ExecutionStatus.RUNNING]: 'Running…',
    [ExecutionStatus.COMPLETED]: 'Completed',
    [ExecutionStatus.ERROR]: 'Error',
  }[globalStatus];

  const statusColor = {
    [ExecutionStatus.IDLE]: 'text-white/30',
    [ExecutionStatus.QUEUED]: 'text-accent-amber',
    [ExecutionStatus.RUNNING]: 'text-accent-cyan',
    [ExecutionStatus.COMPLETED]: 'text-accent-green',
    [ExecutionStatus.ERROR]: 'text-red-400',
  }[globalStatus];

  return (
    <div className="h-8 w-full glass-dark border-t border-surface-border/50 flex items-center px-4 gap-4 text-[10px] select-none z-50">
      {/* ── Left: Status & Service Connections ──────────────────── */}
      <div className="flex items-center gap-4 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
              globalStatus === ExecutionStatus.RUNNING ? 'animate-pulse' : ''
            }`}
            style={{
              background:
                globalStatus === ExecutionStatus.IDLE
                  ? '#555'
                  : globalStatus === ExecutionStatus.RUNNING
                    ? '#00E5FF'
                    : globalStatus === ExecutionStatus.COMPLETED
                      ? '#00FF88'
                      : globalStatus === ExecutionStatus.QUEUED
                        ? '#FFB300'
                        : '#FF4444',
            }}
          />
          <span className={`font-medium ${statusColor}`}>{statusLabel}</span>
        </div>

        <span className="w-px h-3 bg-surface-border/50" />

        {/* ComfyUI Service Connection status badge */}
        <div className="flex items-center gap-1.5 bg-white/5 px-2 py-0.5 rounded border border-white/5">
          <span className={`w-1.5 h-1.5 rounded-full ${comfyConnected ? 'bg-accent-green' : 'bg-red-400 animate-pulse'}`} />
          <span className="text-white/60 font-mono text-[9px]">ComfyUI: {comfyConnected ? 'CONNECTED' : 'OFFLINE'}</span>
        </div>

        {/* Ollama Service Connection status badge */}
        <div className="flex items-center gap-1.5 bg-white/5 px-2 py-0.5 rounded border border-white/5">
          <span className={`w-1.5 h-1.5 rounded-full ${ollamaConnected ? 'bg-accent-green' : 'bg-red-400 animate-pulse'}`} />
          <span className="text-white/60 font-mono text-[9px]">Ollama: {ollamaConnected ? 'CONNECTED' : 'OFFLINE'}</span>
        </div>
      </div>

      {/* ── Center: Progress bar ───────────────────────────────── */}
      <div className="flex-grow flex justify-center">
        {progressInfo && (
          <div className="flex items-center gap-2 w-full max-w-[200px]">
            <div className="flex-1 h-1 bg-surface-border rounded-full overflow-hidden">
              <div
                className="h-full bg-accent-cyan rounded-full transition-all duration-500 ease-out"
                style={{ width: `${progressInfo.percentage}%` }}
              />
            </div>
            <span className="text-white/30 font-mono text-[9px] whitespace-nowrap">
              {progressInfo.completedCount}/{progressInfo.totalCount}
            </span>
          </div>
        )}
      </div>

      {/* ── Right: Stats ───────────────────────────────────────── */}
      <div className="flex items-center gap-3 flex-1 justify-end text-white/25 font-mono">
        <span>
          <span className="text-white/40">{nodes.length}</span> nodes
        </span>
        <span className="w-px h-3 bg-surface-border/50" />
        <span>
          <span className="text-white/40">{edges.length}</span> edges
        </span>
      </div>
    </div>
  );
}
