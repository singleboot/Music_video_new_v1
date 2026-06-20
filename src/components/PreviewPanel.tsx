import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useWorkflowStore } from '../store/workflowStore';

// ─── PreviewPanel ───────────────────────────────────────────────────────────

export default function PreviewPanel() {
  const [collapsed, setCollapsed] = useState(true);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioLabel, setAudioLabel] = useState('');

  // Watch for ACE Cover nodes with generated audio, or Preview Audio nodes
  useEffect(() => {
    const store = useWorkflowStore.getState();
    const aceCovers = store.nodes.filter(n => n.type === 'ace_cover_generator');
    const previewAudios = store.nodes.filter(n => n.type === 'preview_audio');

    // Check ACE Covers for generated audio first
    for (const node of aceCovers) {
      if (node.data?.filePath) {
        setAudioUrl(String(node.data.filePath));
        setAudioLabel(String(node.data.fileName || 'Generated Cover'));
        return;
      }
    }

    // Check Preview Audio nodes
    for (const node of previewAudios) {
      const edge = store.edges.find(e => e.target === node.id && e.targetHandle?.startsWith('audio_in'));
      if (edge) {
        const sourceNode = store.nodes.find(n => n.id === edge.source);
        if (sourceNode?.data?.filePath) {
          setAudioUrl(String(sourceNode.data.filePath));
          setAudioLabel(String(sourceNode.data.fileName || 'Audio Preview'));
          return;
        }
      }
    }
  }, []);

  // Subscribe to store changes using a ref-based interval poll
  useEffect(() => {
    const interval = setInterval(() => {
      const state = useWorkflowStore.getState();
      const aceCovers = state.nodes.filter(n => n.type === 'ace_cover_generator');
      for (const node of aceCovers) {
        if (node.data?.filePath) {
          const fp = String(node.data.filePath);
          setAudioUrl(prev => {
            if (prev !== fp) return fp;
            return prev;
          });
          setAudioLabel(String(node.data.fileName || 'Generated Cover'));
          break;
        }
      }
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  // Sync volume with audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // Audio event handlers
  const handleTimeUpdate = useCallback(() => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  }, []);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const togglePlay = useCallback(() => {
    if (!audioRef.current || !audioUrl) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  }, [isPlaying, audioUrl]);

  const handleSeek = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const time = ratio * duration;
    audioRef.current.currentTime = time;
    setCurrentTime(time);
  }, [duration]);

  const formatTime = (t: number) => {
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Stable waveform bar heights — computed once per audioUrl change
  const waveformBars = useMemo(() => {
    return Array.from({ length: 120 }).map((_, i) => {
      // Deterministic pseudo-random using a seeded hash
      const seed = i * 7 + 13;
      const noise = ((seed * 16807) % 2147483647) / 2147483647; // Park-Miller LCG
      return 15 + Math.sin(i * 0.5) * 30 + noise * 15;
    });
  }, [audioUrl]);

  if (!audioUrl) {
    return (
      <div className="h-8 w-full glass-dark border-t border-surface-border/50 flex items-center px-4 z-50">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center gap-1.5 text-[10px] text-white/30 hover:text-white/60 transition-colors"
        >
          <svg className={`w-3 h-3 transition-transform ${!collapsed ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
          </svg>
          Preview Panel
        </button>
        <span className="ml-3 text-[9px] text-white/20">No audio to preview yet. Run a workflow to generate audio.</span>
      </div>
    );
  }

  return (
    <div className="w-full glass-dark border-t border-surface-border/50 flex flex-col z-50 select-none">
      {/* ── Collapsed bar ──────────────────────────────────────────── */}
      {collapsed && (
        <div className="h-8 flex items-center px-4 gap-3">
          <button
            onClick={() => setCollapsed(false)}
            className="flex items-center gap-1.5 text-[10px] text-white/40 hover:text-white/70 transition-colors"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
            </svg>
            Preview
          </button>
          <div className="flex items-center gap-2 flex-1">
            {/* Mini playback bar */}
            <button
              onClick={togglePlay}
              className="flex-shrink-0 w-5 h-5 flex items-center justify-center rounded bg-accent-cyan/20 hover:bg-accent-cyan/30 text-accent-cyan transition-colors"
            >
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                {isPlaying
                  ? <>
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </>
                  : <path d="M8 5v14l11-7z" />
                }
              </svg>
            </button>
            <div className="text-[9px] text-white/30 font-mono w-16">{formatTime(currentTime)}</div>
            <div
              className="flex-1 h-1 bg-surface-border rounded-full overflow-hidden cursor-pointer"
              onClick={handleSeek}
            >
              <div
                className="h-full bg-accent-cyan rounded-full transition-all duration-100"
                style={{ width: duration > 0 ? `${(currentTime / duration) * 100}%` : '0%' }}
              />
            </div>
            <div className="text-[9px] text-white/30 font-mono w-16 text-right">{formatTime(duration)}</div>
            <span className="text-[9px] text-white/40 truncate max-w-[120px] ml-2">{audioLabel}</span>
          </div>
        </div>
      )}

      {/* ── Expanded panel ─────────────────────────────────────────── */}
      {!collapsed && (
        <div className="h-48 flex flex-col">
          {/* Header bar */}
          <div className="h-8 flex items-center px-4 gap-3 border-b border-surface-border/30">
            <button
              onClick={() => setCollapsed(true)}
              className="flex items-center gap-1.5 text-[10px] text-white/40 hover:text-white/70 transition-colors"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
              Preview Panel
            </button>
            <span className="text-[9px] text-white/30 font-mono truncate">{audioLabel}</span>
            <div className="flex-1" />
            {/* Close (collapse) */}
            <button
              onClick={() => setCollapsed(true)}
              className="text-[9px] text-white/30 hover:text-white/60 transition-colors"
              title="Collapse"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>

          {/* Content area */}
          <div className="flex-1 flex items-center px-6 gap-6">
            {/* Play/Pause button */}
            <button
              onClick={togglePlay}
              className="flex-shrink-0 w-12 h-12 flex items-center justify-center rounded-full bg-accent-cyan/20 hover:bg-accent-cyan/30 text-accent-cyan transition-all hover:scale-105 active:scale-95"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                {isPlaying
                  ? <>
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </>
                  : <path d="M8 5v14l11-7z" />
                }
              </svg>
            </button>

            {/* Waveform / Timeline area */}
            <div className="flex-1 flex flex-col gap-2">
              <div
                className="relative h-20 bg-black/30 rounded-lg overflow-hidden cursor-pointer border border-surface-border/20"
                onClick={handleSeek}
              >
                {/* Waveform bars — stable heights via useMemo */}
                <div className="absolute inset-0 flex items-center justify-center gap-[2px] px-2 pointer-events-none">
                  {waveformBars.map((barHeight, i) => {
                    const isPast = duration > 0 ? (i / 120) < (currentTime / duration) : false;
                    return (
                      <div
                        key={i}
                        className="flex-1 rounded-t-sm"
                        style={{
                          height: `${Math.max(4, barHeight)}%`,
                          background: isPast
                            ? `linear-gradient(to top, #00E5FF, #00E5FF88)`
                            : `linear-gradient(to top, rgba(255,255,255,0.15), rgba(255,255,255,0.05))`,
                          transition: 'background 0.1s',
                        }}
                      />
                    );
                  })}
                </div>
                {/* Playhead */}
                {duration > 0 && (
                  <div
                    className="absolute top-0 bottom-0 w-px bg-accent-cyan shadow-lg shadow-accent-cyan/50"
                    style={{ left: `${(currentTime / duration) * 100}%`, transition: 'left 0.05s linear' }}
                  />
                )}
              </div>

              {/* Time display + Seek bar */}
              <div className="flex items-center gap-3 text-[10px] text-white/30 font-mono">
                <span>{formatTime(currentTime)}</span>
                <div className="flex-1 h-1.5 bg-surface-border rounded-full overflow-hidden cursor-pointer group">
                  <div
                    className="h-full bg-accent-cyan rounded-full transition-all duration-100"
                    style={{ width: duration > 0 ? `${(currentTime / duration) * 100}%` : '0%' }}
                  />
                </div>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Volume control */}
            <div className="flex-shrink-0 flex items-center gap-2">
              <button
                onClick={() => setVolume(volume > 0 ? 0 : 0.8)}
                className="text-white/40 hover:text-white/70 transition-colors"
                title={volume > 0 ? 'Mute' : 'Unmute'}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  {volume > 0 ? (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072M12 6l-4 4H4v4h4l4 4V6z" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                  )}
                </svg>
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-20 h-1 bg-surface-border rounded-lg appearance-none cursor-pointer
                           [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3
                           [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full
                           [&::-webkit-slider-thumb]:bg-accent-cyan [&::-webkit-slider-thumb]:cursor-pointer"
              />
              <span className="text-[9px] text-white/30 font-mono w-8 text-right">{Math.round(volume * 100)}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Hidden audio element */}
      <audio
        ref={audioRef}
        src={audioUrl || undefined}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        className="hidden"
      />
    </div>
  );
}
