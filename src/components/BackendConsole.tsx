import { useState, useEffect, useRef, useCallback } from 'react';

// ─── Types ──────────────────────────────────────────────────────────────────

interface LogEntry {
  id: number;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success' | 'debug';
  route: string;
  message: string;
  stage?: string;
}

type LogFilter = 'all' | 'info' | 'warn' | 'error' | 'success';

// ─── Constants ──────────────────────────────────────────────────────────────

const LEVEL_COLORS: Record<string, string> = {
  info: '#00E5FF',
  warn: '#FFB300',
  error: '#FF4444',
  success: '#00FF88',
  debug: '#666',
};

const LEVEL_LABELS: Record<string, string> = {
  info: 'INFO',
  warn: 'WARN',
  error: 'ERR',
  success: 'OK',
  debug: 'DBG',
};

// ─── BackendConsole ─────────────────────────────────────────────────────────

interface BackendConsoleProps {
  onClose?: () => void;
}

export default function BackendConsole({ onClose }: BackendConsoleProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [stickToBottom, setStickToBottom] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastKnownIdRef = useRef(-1);

  // Poll for new logs every 1.5 seconds
  useEffect(() => {
    const poll = async () => {
      try {
        const since = lastKnownIdRef.current;
        const res = await fetch(`/api/logs?since=${since}`, {
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.logs && data.logs.length > 0) {
            setLogs(prev => {
              const existing = new Set(prev.map(l => l.id));
              const newLogs = (data.logs as LogEntry[]).filter(l => !existing.has(l.id));
              if (newLogs.length === 0) return prev;
              const merged = [...prev, ...newLogs];
              // Keep last 500 in state
              if (merged.length > 500) return merged.slice(-500);
              return merged;
            });
          }
          if (data.latestId > lastKnownIdRef.current) {
            lastKnownIdRef.current = data.latestId;
          }
        }
      } catch {
        // Silently handle poll errors
      }
    };

    // Initial fetch
    poll();
    const interval = setInterval(poll, 1500);
    return () => clearInterval(interval);
  }, []);

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    if (stickToBottom && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs, stickToBottom]);

  const clearLogs = useCallback(async () => {
    try {
      await fetch('/api/logs', { method: 'DELETE' });
      setLogs([]);
      lastKnownIdRef.current = -1;
    } catch { /* ignore */ }
  }, []);

  const filteredLogs = filter === 'all'
    ? logs
    : logs.filter(l => l.level === filter);

  const counts = {
    all: logs.length,
    info: logs.filter(l => l.level === 'info').length,
    warn: logs.filter(l => l.level === 'warn').length,
    error: logs.filter(l => l.level === 'error').length,
    success: logs.filter(l => l.level === 'success').length,
  };

  return (
    <div className="h-64 w-full bg-[#0A0A0E] border-t border-[#1E1E28] flex flex-col font-mono text-[10px]">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-[#111118] border-b border-[#1E1E28] flex-shrink-0">
        {/* Title */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px]">🖥️</span>
          <span className="text-white/60 text-[10px] font-semibold uppercase tracking-wider">
            Backend Console
          </span>
        </div>

        {/* Filter tabs */}
        <div className="flex items-center gap-0.5 ml-3">
          {(['all', 'info', 'success', 'warn', 'error'] as LogFilter[]).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-1.5 py-0.5 rounded text-[9px] font-mono transition-all duration-150 ${
                filter === f
                  ? 'bg-white/10 text-white/80'
                  : 'text-white/25 hover:text-white/50 hover:bg-white/5'
              }`}
            >
              {f.toUpperCase()}
              <span className="ml-0.5 opacity-50">{counts[f]}</span>
            </button>
          ))}
        </div>

        <div className="flex-1" />

        {/* Stick to bottom toggle */}
        <button
          onClick={() => setStickToBottom(!stickToBottom)}
          className={`px-1.5 py-0.5 rounded text-[9px] transition-all duration-150 ${
            stickToBottom
              ? 'text-accent-cyan/70 bg-accent-cyan/10'
              : 'text-white/25 hover:text-white/50'
          }`}
          title="Auto-scroll to bottom"
        >
          {stickToBottom ? '▼ Auto' : '◉ Free'}
        </button>

        {/* Clear button */}
        <button
          onClick={clearLogs}
          className="px-1.5 py-0.5 rounded text-[9px] text-white/25 hover:text-red-400 hover:bg-red-500/10 transition-all"
          title="Clear logs"
        >
          ✕ Clear
        </button>

        {/* Close button */}
        {onClose && (
          <button
            onClick={onClose}
            className="px-1.5 py-0.5 rounded text-[9px] text-white/25 hover:text-white/60 transition-all"
            title="Close console"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* ── Log entries ──────────────────────────────────────────── */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto p-1.5 space-y-[1px] scrollbar-thin"
        style={{ scrollbarWidth: 'thin', scrollbarColor: '#1E1E28 transparent' }}
      >
        {filteredLogs.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <span className="text-white/10 text-[9px]">
              {logs.length === 0 ? 'No backend activity yet. Try running a workflow.' : 'No matching entries.'}
            </span>
          </div>
        ) : (
          filteredLogs.map((entry) => (
            <div
              key={entry.id}
              className="flex items-start gap-1.5 py-[2px] px-1 rounded hover:bg-white/[0.02] transition-colors"
            >
              {/* Level badge */}
              <span
                className="w-[22px] flex-shrink-0 text-[8px] font-bold text-center rounded px-0.5 leading-[14px]"
                style={{
                  color: LEVEL_COLORS[entry.level],
                  background: `${LEVEL_COLORS[entry.level]}11`,
                  border: `1px solid ${LEVEL_COLORS[entry.level]}22`,
                }}
              >
                {LEVEL_LABELS[entry.level]}
              </span>

              {/* Timestamp */}
              <span className="text-white/20 text-[8px] w-[60px] flex-shrink-0 leading-[14px] font-mono">
                {formatTimestamp(entry.timestamp)}
              </span>

              {/* Route tag */}
              <span className="text-accent-cyan/50 text-[8px] font-mono flex-shrink-0 leading-[14px] w-[90px] truncate">
                {entry.route}
              </span>

              {/* Stage tag */}
              {entry.stage && (
                <span
                  className="text-[8px] font-mono px-1 rounded leading-[14px] flex-shrink-0"
                  style={{
                    color: `${LEVEL_COLORS[entry.level]}88`,
                    background: `${LEVEL_COLORS[entry.level]}11`,
                  }}
                >
                  {entry.stage}
                </span>
              )}

              {/* Message */}
              <span
                className="leading-[14px] flex-1 min-w-0 truncate"
                style={{ color: LEVEL_COLORS[entry.level] || '#888' }}
              >
                {entry.message}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0').slice(0, 2);
  return `${hh}:${mm}:${ss}.${ms}`;
}
