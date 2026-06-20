import { useRef, useEffect, useState, useCallback } from 'react';

interface AudioWaveformEditorProps {
  /** Blob URL of the audio to render. */
  audioUrl: string;
  /** Current trim start in seconds. */
  startTime: number;
  /** Current trim end in seconds. */
  endTime: number;
  /** Called when user drags trim handles. */
  onChange: (start: number, end: number) => void;
  /** Total duration in seconds (auto-detected if not provided). */
  duration?: number;
}

/**
 * Audio waveform editor using Web Audio API.
 * Renders a waveform canvas with draggable start/end trim handles.
 */
export default function AudioWaveformEditor({
  audioUrl,
  startTime,
  endTime,
  onChange,
  duration: propDuration,
}: AudioWaveformEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(propDuration || 0);
  const [dragging, setDragging] = useState<'start' | 'end' | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [audioCtx, setAudioCtx] = useState<AudioContext | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playPos, setPlayPos] = useState(0);
  const animFrameRef = useRef<number>(0);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const analyzerRef = useRef<AnalyserNode | null>(null);

  // Decode audio and extract waveform peaks
  useEffect(() => {
    let cancelled = false;
    const ctx = new AudioContext();
    setAudioCtx(ctx);

    const load = async () => {
      try {
        const res = await fetch(audioUrl);
        const buf = await res.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(buf);
        if (cancelled) return;
        const ch = audioBuf.getChannelData(0);
        const d = audioBuf.duration;
        setDuration(d);

        // Downsample to ~2000 samples for rendering
        const sampleStep = Math.max(1, Math.floor(ch.length / 2000));
        const pks: number[] = [];
        let maxVal = 0;
        for (let i = 0; i < ch.length; i += sampleStep) {
          const val = Math.abs(ch[i]);
          pks.push(val);
          if (val > maxVal) maxVal = val;
        }
        // Normalize
        if (maxVal > 0) {
          for (let i = 0; i < pks.length; i++) pks[i] /= maxVal;
        }
        if (!cancelled) setPeaks(pks);
      } catch (err) {
        console.warn('[WaveformEditor] Failed to decode audio:', err);
      }
    };
    load();
    return () => { cancelled = true; ctx.close(); };
  }, [audioUrl]);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const zero = H / 2;

    // Clear
    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, 0, W, H);

    // Waveform
    const step = W / peaks.length;
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < peaks.length; i++) {
      const x = i * step;
      const h = peaks[i] * (H * 0.4);
      ctx.moveTo(x, zero - h);
      ctx.lineTo(x, zero + h);
    }
    ctx.stroke();

    // Trim highlight (green tint)
    const startX = duration > 0 ? (startTime / duration) * W : 0;
    const endX = duration > 0 ? (endTime / duration) * W : W;
    if (endX > startX) {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.12)';
      ctx.fillRect(startX, 0, endX - startX, H);
    }

    // Start handle
    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX, H);
    ctx.stroke();
    ctx.setLineDash([]);

    // End handle
    ctx.strokeStyle = '#FF0080';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(endX, 0);
    ctx.lineTo(endX, H);
    ctx.stroke();
    ctx.setLineDash([]);

    // Playback position
    if (playPos > 0 && duration > 0) {
      const posX = (playPos / duration) * W;
      ctx.strokeStyle = '#FFB300';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(posX, 0);
      ctx.lineTo(posX, H);
      ctx.stroke();
    }

    // Hover time indicator
    if (hoverTime !== null && duration > 0 && !dragging) {
      const hx = (hoverTime / duration) * W;
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '8px monospace';
      ctx.fillText(`${hoverTime.toFixed(1)}s`, hx + 4, 10);
    }

    // Time labels at start/end
    ctx.fillStyle = 'rgba(0,229,255,0.7)';
    ctx.font = '7px monospace';
    ctx.fillText(`${startTime.toFixed(1)}s`, Math.max(0, startX - 14), H - 4);
    ctx.fillStyle = 'rgba(255,0,128,0.7)';
    ctx.fillText(`${endTime.toFixed(1)}s`, Math.min(W - 20, endX + 2), H - 4);
  }, [peaks, duration, startTime, endTime, playPos, hoverTime, dragging]);

  // Convert mouse X to time
  const xToTime = useCallback((clientX: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return 0;
    const x = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(duration, x * duration));
  }, [duration]);

  // Mouse handlers for dragging trim handles
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const t = xToTime(e.clientX);
    const distStart = Math.abs(t - startTime);
    const distEnd = Math.abs(t - endTime);
    if (distStart < distEnd && distStart < (duration * 0.05)) {
      setDragging('start');
    } else if (distEnd < (duration * 0.05)) {
      setDragging('end');
    }
  }, [xToTime, startTime, endTime, duration]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const t = xToTime(e.clientX);
    if (dragging === 'start') {
      onChange(Math.max(0, Math.min(t, endTime)), endTime);
    } else if (dragging === 'end') {
      onChange(startTime, Math.max(startTime, Math.min(t, duration)));
    } else {
      setHoverTime(t);
    }
  }, [dragging, xToTime, startTime, endTime, duration, onChange]);

  const handleMouseUp = useCallback(() => {
    setDragging(null);
  }, []);

  // Play/Pause
  const togglePlay = useCallback(async () => {
    if (!audioCtx || !audioUrl) return;
    if (isPlaying) {
      sourceRef.current?.stop();
      setIsPlaying(false);
      setPlayPos(0);
      cancelAnimationFrame(animFrameRef.current);
      return;
    }
    try {
      const res = await fetch(audioUrl);
      const buf = await res.arrayBuffer();
      const audioBuf = await audioCtx.decodeAudioData(buf);

      // Create source from startTime
      const offset = startTime;
      const srcLen = Math.max(0.1, endTime - startTime || audioBuf.duration - offset);
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuf;

      const gain = audioCtx.createGain();
      gain.gain.value = 0.7;
      src.connect(gain);
      gain.connect(audioCtx.destination);
      src.start(0, offset, srcLen);
      sourceRef.current = src;
      gainRef.current = gain;
      setIsPlaying(true);

      const startTimeMs = audioCtx.currentTime;
      const animate = () => {
        const elapsed = audioCtx.currentTime - startTimeMs;
        const pos = offset + elapsed;
        setPlayPos(pos);
        if (pos < offset + srcLen) {
          animFrameRef.current = requestAnimationFrame(animate);
        } else {
          setIsPlaying(false);
          setPlayPos(0);
        }
      };
      animate();
    } catch (err) {
      console.warn('[WaveformEditor] Playback error:', err);
    }
  }, [audioCtx, audioUrl, startTime, endTime, isPlaying]);

  /** Auto-detect silence at start and end of audio, set trim markers. */
  const autoTrimSilence = useCallback(() => {
    if (peaks.length === 0 || duration <= 0) return;

    // Find first non-silent sample (threshold: 2% of max peak)
    const threshold = 0.02;
    let firstNonSilent = 0;
    for (let i = 0; i < peaks.length; i++) {
      if (peaks[i] > threshold) {
        firstNonSilent = i;
        break;
      }
    }

    // Find last non-silent sample
    let lastNonSilent = peaks.length - 1;
    for (let i = peaks.length - 1; i >= 0; i--) {
      if (peaks[i] > threshold) {
        lastNonSilent = i;
        break;
      }
    }

    // Add 0.2s padding at start and end
    const paddingSamples = Math.floor((0.2 / duration) * peaks.length);
    const startIdx = Math.max(0, firstNonSilent - paddingSamples);
    const endIdx = Math.min(peaks.length - 1, lastNonSilent + paddingSamples);

    const newStart = (startIdx / peaks.length) * duration;
    const newEnd = (endIdx / peaks.length) * duration;

    // Only apply if it actually trims something meaningful
    if (newEnd - newStart > 1.0) {
      onChange(newStart, newEnd);
    }
  }, [peaks, duration, onChange]);

  // Listen for Ctrl+L to auto-trim silence
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'l') {
        e.preventDefault();
        autoTrimSilence();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [autoTrimSilence]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      sourceRef.current?.stop();
    };
  }, []);

  const handleAutoTrimClick = useCallback(() => {
    autoTrimSilence();
  }, [autoTrimSilence]);

  if (peaks.length === 0) {
    return (
      <div className="h-12 flex items-center justify-center text-[9px] text-white/30 bg-black/20 rounded">
        Loading waveform...
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label className="text-[9px] text-white/45 font-mono">Waveform Trim Editor</label>
        <div className="flex items-center gap-2">
          <span className="text-[8px] text-white/30">{duration.toFixed(1)}s total</span>
          <button
            onClick={handleAutoTrimClick}
            className="text-[9px] text-accent-lime/70 hover:text-accent-lime transition-colors"
            title="Auto-trim silence (Ctrl+L)"
          >
            ✂️ Auto
          </button>
          <button
            onClick={togglePlay}
            className="text-[9px] text-accent-cyan hover:text-accent-cyan/80 transition-colors"
            title={isPlaying ? 'Stop' : 'Preview trimmed range'}
          >
            {isPlaying ? '⏹' : '▶'}
          </button>
        </div>
      </div>
      <div
        ref={containerRef}
        className="relative cursor-ew-resize rounded overflow-hidden border border-surface-border/40"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <canvas
          ref={canvasRef}
          width={400}
          height={60}
          className="w-full h-[60px] block"
        />
      </div>
      <div className="flex items-center justify-between text-[8px] text-white/30 font-mono">
        <span>Start: {startTime.toFixed(1)}s</span>
        <span>Duration: {Math.max(0, (endTime - startTime)).toFixed(1)}s</span>
        <span>End: {endTime.toFixed(1)}s</span>
      </div>
    </div>
  );
}
