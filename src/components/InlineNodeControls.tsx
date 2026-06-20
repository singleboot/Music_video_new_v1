import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { MvsNodeType } from '../types';
import { useWorkflowStore } from '../store/workflowStore';
import AudioWaveformEditor from './AudioWaveformEditor';

interface InlineNodeControlsProps {
  nodeId: string;
  type: MvsNodeType;
  data: any;
}

/** Track created object URLs so we can revoke them on cleanup. */
const objectUrls = new Map<string, string>();

/** Create a blob URL and register it for later cleanup. */
function createSafeObjectUrl(nodeId: string, file: File): string {
  const prev = objectUrls.get(nodeId);
  if (prev) {
    URL.revokeObjectURL(prev);
  }
  const url = URL.createObjectURL(file);
  objectUrls.set(nodeId, url);
  return url;
}

/** Revoke object URL for a specific node. */
function revokeObjectUrl(nodeId: string): void {
  const url = objectUrls.get(nodeId);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrls.delete(nodeId);
  }
}

export default function InlineNodeControls({ nodeId, type, data }: InlineNodeControlsProps) {
  const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileObjectRef = useRef<File | null>(null);
  const [ollamaModels, setOllamaModels] = useState<string[]>(['gemma4:12b', 'gemma4', 'qwen3.5:27b', 'llama3', 'mistral']);
  const [lyricsExpanded, setLyricsExpanded] = useState(false);
  const [srtExpanded, setSrtExpanded] = useState(false);

  const setVal = useCallback((key: string, val: any) => {
    updateNodeData(nodeId, { [key]: val });
  }, [nodeId, updateNodeData]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      revokeObjectUrl(nodeId);
    };
  }, [nodeId]);

  // Fetch local Ollama models dynamically
  useEffect(() => {
    if (type !== MvsNodeType.LYRICS_EXTRACTOR && type !== MvsNodeType.LYRICS_RESTYLER && type !== MvsNodeType.VISUAL_CONCEPT_GENERATOR) return;
    
    let cancelled = false;
    const fetchOllamaModels = async () => {
      try {
        const res = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(3000) });
        if (!cancelled && res.ok) {
          const json = await res.json();
          if (json.models && Array.isArray(json.models)) {
            const list = json.models.map((m: any) => m.name);
            if (list.length > 0) {
              setOllamaModels(list);
              if (data.provider === 'ollama' && !list.includes(data.model)) {
                updateNodeData(nodeId, { model: list[0] });
              }
            }
          }
        }
      } catch (err) {
        if (!cancelled) console.log('[InlineNodeControls] Ollama is offline, using default list.');
      }
    };

    fetchOllamaModels();
    return () => { cancelled = true; };
  }, [type, data.provider, data.model, nodeId, updateNodeData]);

  const dragStopProps = {
    className: 'nodrag nowheel',
  };

  const selectStyle = "w-full bg-surface/80 border border-surface-border/50 rounded px-1.5 py-0.5 text-[10px] text-white/80 font-mono outline-none focus:border-accent-cyan/60 transition-colors";
  const inputStyle = "w-full bg-surface/80 border border-surface-border/50 rounded px-1.5 py-0.5 text-[10px] text-white/80 font-mono outline-none focus:border-accent-cyan/60 transition-colors";
  const textareaStyle = "w-full bg-surface/80 border border-surface-border/50 rounded px-1.5 py-1 text-[10px] text-white/80 font-mono outline-none focus:border-accent-cyan/60 transition-colors resize-y min-h-[45px]";
  const labelStyle = "text-[9px] text-white/45 font-mono block mb-0.5 mt-1";
  const btnStyle = "w-full py-1 rounded-lg text-[10px] font-semibold hover:bg-opacity-25 active:scale-[0.97] transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed";

  // Audio Upload Helper
  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      fileObjectRef.current = file;
      setVal('fileName', file.name);
      setVal('filePath', createSafeObjectUrl(nodeId, file));
      setVal('fileObject', file);
      if (type === MvsNodeType.LOAD_AUDIO || type === MvsNodeType.PROMPT_AUDIO_LOADER) {
        setVal('duration', 180);
      }
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      fileObjectRef.current = file;
      setVal('fileName', file.name);
      setVal('filePath', createSafeObjectUrl(nodeId, file));
    }
  };

  switch (type) {
    // 🎵 AUDIO INPUTS
    case MvsNodeType.LOAD_AUDIO:
    case MvsNodeType.PROMPT_AUDIO_LOADER:
      return (
        <div {...dragStopProps} className={`${dragStopProps.className} p-2 text-center border border-dashed border-surface-border/80 rounded-lg hover:border-accent-cyan/50 transition-colors mt-1.5`}>
          <input
            type="file"
            accept="audio/*"
            ref={fileInputRef}
            className="hidden"
            onChange={handleAudioUpload}
          />
          {data.fileName ? (
            <div className="text-left space-y-1.5">
              <div className="text-[10px] font-semibold text-accent-cyan truncate">{data.fileName}</div>
              {data.filePath && (
                <audio
                  src={data.filePath}
                  controls
                  className="w-full h-6 rounded bg-surface/90 text-[10px] scale-95 origin-left mt-1"
                />
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 text-[9px] text-white/40 hover:text-white/60 underline"
              >
                Change file
              </button>
            </div>
          ) : (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="text-[10px] text-white/50 hover:text-white/80 flex flex-col items-center gap-1 py-1 w-full"
            >
              <span>📁 Select Audio File</span>
              <span className="text-[8px] text-white/30">Drag & Drop supported</span>
            </button>
          )}
        </div>
      );

    case MvsNodeType.AUDIO_INFO:
      return (
        <div {...dragStopProps} className={`${dragStopProps.className} mt-2 grid grid-cols-2 gap-1.5 border border-surface-border/40 rounded p-1.5 bg-surface/30`}>
          <div>
            <div className="text-[8px] text-white/40 uppercase">Duration</div>
            <div className="text-[10px] font-mono text-white/80">{data.duration ? `${Math.floor(data.duration)}s` : 'N/A'}</div>
          </div>
          <div>
            <div className="text-[8px] text-white/40 uppercase">Sample Rate</div>
            <div className="text-[10px] font-mono text-white/80">{data.sampleRate || 44100} Hz</div>
          </div>
          <div>
            <div className="text-[8px] text-white/40 uppercase">BPM</div>
            <div className="text-[10px] font-mono text-accent-cyan font-bold">{data.bpm || 120}</div>
          </div>
          <div>
            <div className="text-[8px] text-white/40 uppercase">Key</div>
            <div className="text-[10px] font-mono text-white/80">{data.musicalKey || 'C Major'}</div>
          </div>
        </div>
      );

    case MvsNodeType.GENRE_PROMPT:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Genre</label>
          <select value={data.genre || 'pop'} onChange={(e) => setVal('genre', e.target.value)} className={selectStyle}>
            {['pop', 'rock', 'hip-hop', 'electronic', 'jazz', 'classical', 'r&b', 'folk', 'metal'].map(g => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <label className={labelStyle}>Mood</label>
          <input type="text" value={data.mood || ''} onChange={(e) => setVal('mood', e.target.value)} placeholder="upbeat, dark, retro..." className={inputStyle} />
          <label className={labelStyle}>Instruments</label>
          <input type="text" value={data.instruments || ''} onChange={(e) => setVal('instruments', e.target.value)} placeholder="guitar, piano..." className={inputStyle} />
        </div>
      );

    // ╔══════════════════════════════════════════════════════════════════════
    // ║  MVS PROMPT & TAG — LLM-powered prompt builder
    // ╚══════════════════════════════════════════════════════════════════════
    case MvsNodeType.MVS_PROMPT:
      return (
        <MvsPromptControls nodeId={nodeId} data={data} setVal={setVal} dragStopProps={dragStopProps} labelStyle={labelStyle} inputStyle={inputStyle} selectStyle={selectStyle} textareaStyle={textareaStyle} btnStyle={btnStyle} />
      );

    case MvsNodeType.LYRICS:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Lyrics</label>
          <textarea
            value={data.lyrics || ''}
            onChange={(e) => setVal('lyrics', e.target.value)}
            placeholder="Paste or type lyrics here..."
            className={textareaStyle}
          />
          <div className="text-[8px] text-white/30 text-right mt-0.5">{(data.lyrics || '').length} chars</div>
        </div>
      );

    // 🎶 ACE STEP 1.5
    case MvsNodeType.ACE_COVER_GENERATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          {/* Generation params row 1 */}
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className={labelStyle}>Steps</label>
              <input type="number" value={data.steps ?? 30} onChange={(e) => setVal('steps', parseInt(e.target.value, 10))} className={inputStyle} />
            </div>
            <div>
              <label className={labelStyle}>Sampler</label>
              <select value={data.sampler || 'euler'} onChange={(e) => setVal('sampler', e.target.value)} className={selectStyle}>
                {['euler', 'euler_a', 'dpmpp_2m', 'ddim', 'dpmpp_sde', 'uni_pc'].map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          {/* Generation params row 2 */}
          <div className="grid grid-cols-2 gap-1.5 mt-1">
            <div>
              <label className={labelStyle}>Guider CFG</label>
              <input type="number" step="0.05" min="0.5" max="5" value={data.cfg ?? 1} onChange={(e) => setVal('cfg', parseFloat(e.target.value))} className={inputStyle} />
            </div>
            <div>
              <label className={labelStyle}>Shift</label>
              <input type="number" step="0.5" min="1" max="10" value={data.shift ?? 5} onChange={(e) => setVal('shift', parseFloat(e.target.value))} className={inputStyle} />
            </div>
          </div>
          {/* Denoise — full width */}
          <div className="mt-1">
            <label className={labelStyle}>Denoise</label>
            <input type="number" step="0.05" min="0" max="1" value={data.denoise ?? 1.0} onChange={(e) => setVal('denoise', parseFloat(e.target.value))} className={inputStyle} />
          </div>
          {/* Creativity slider */}
          <div className="flex justify-between items-center mt-1">
            <label className={labelStyle}>Creativity</label>
            <span className="text-[9px] text-white/50">{data.temperature ?? 0.85}</span>
          </div>
          <input
            type="range" min="0" max="2" step="0.05"
            value={data.temperature ?? 0.85}
            onChange={(e) => setVal('temperature', parseFloat(e.target.value))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-cyan"
          />
          {/* Seed */}
          <label className={labelStyle}>Seed (−1 = random)</label>
          <input type="number" value={data.seed ?? -1} onChange={(e) => setVal('seed', parseInt(e.target.value, 10))} className={inputStyle} />
          {/* Error message */}
          {data.errorMsg && (
            <div className="mt-1.5 px-2 py-1 rounded border text-[9px] font-mono"
              style={{
                background: 'rgba(255,0,0,0.08)',
                borderColor: 'rgba(255,0,0,0.2)',
              }}
            >
              <span className="text-red-400">{data.errorMsg}</span>
            </div>
          )}
          {/* Generated cover audio preview (set after queue completion) */}
          {data.filePath && (
            <div className="mt-2 border-t border-surface-border/20 pt-2">
              <label className={labelStyle}>Generated Cover</label>
              <div className="text-[9px] text-accent-green mb-1">{data.fileName || 'Cover audio ready'}</div>
              <audio
                src={data.filePath}
                controls
                className="w-full h-6 rounded bg-surface/90 text-[10px] scale-95 origin-left"
              />
            </div>
          )}
        </div>
      );

    // 💾 AUDIO OUTPUTS
    case MvsNodeType.SAVE_AUDIO:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>File Prefix</label>
          <input type="text" value={data.filenamePrefix || ''} onChange={(e) => setVal('filenamePrefix', e.target.value)} className={inputStyle} />
          <div className="text-[7px] text-white/30 leading-tight mt-0.5 mb-1">
            Saved as <strong className="text-accent-cyan/60">{data.filenamePrefix || 'generated_audio'}_0001.{data.format || 'wav'}</strong> in ComfyUI output dir
          </div>
          {/* Quick smart-name button: fill prefix from connected source node's genre + metadata */}
          <button
            onClick={() => {
              const store = useWorkflowStore.getState();
              const edge = store.edges.find(e => e.target === nodeId);
              const src = edge ? store.nodes.find(n => n.id === edge.source) : null;
              const srcData = src?.data || {};
              const genreTag = String(srcData.genre || srcData.genrePrompt || srcData.text_out || '').slice(0, 20).replace(/[^a-zA-Z0-9_]/g, '_');
              const bpm = Number(srcData.bpm) || '';
              const key = String(srcData.musicalKey || '').replace(/\s+/g, '');
              const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
              const smartPrefix = ['output', genreTag, bpm && `${bpm}bpm`, key, date].filter(Boolean).join('_');
              setVal('filenamePrefix', smartPrefix);
            }}
            className="text-[8px] text-accent-cyan/50 hover:text-accent-cyan/80 underline transition-colors"
          >
            ✨ Auto-generate from source
          </button>
          <label className={labelStyle}>Format</label>
          <select value={data.format || 'wav'} onChange={(e) => setVal('format', e.target.value)} className={selectStyle}>
            {['wav', 'mp3', 'flac'].map(f => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
      );

    case MvsNodeType.PREVIEW_AUDIO:
      return (
        <div {...dragStopProps} className={`${dragStopProps.className} mt-2`}>
          <audio controls className="w-full h-6 rounded bg-surface/90 text-[10px] scale-90 origin-left">
            Your browser does not support the audio element.
          </audio>
        </div>
      );

    // 📝 PROMPT CREATOR
    case MvsNodeType.STEM_SEPARATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Model</label>
          <select value={data.model || 'htdemucs'} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
            <option value="htdemucs">HTDemucs (Default)</option>
            <option value="spleeter">Spleeter</option>
          </select>
          <label className={labelStyle}>Split Mode</label>
          <select value={data.splitMode || '4-stem'} onChange={(e) => setVal('splitMode', e.target.value)} className={selectStyle}>
            <option value="2-stem">2-Stems (Vocals, Music)</option>
            <option value="4-stem">4-Stems (Vocals, Drums, Bass, Other)</option>
          </select>
        </div>
      );

    case MvsNodeType.BEAT_ANALYSIS:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <div className="flex justify-between items-center">
            <label className={labelStyle}>Sensitivity</label>
            <span className="text-[9px] text-white/50">{data.beatSensitivity || 0.5}</span>
          </div>
          <input
            type="range" min="0" max="1" step="0.05"
            value={data.beatSensitivity ?? 0.5}
            onChange={(e) => setVal('beatSensitivity', parseFloat(e.target.value))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-cyan"
          />
          <label className={labelStyle}>BPM Override</label>
          <input type="number" value={data.bpmOverride || 0} onChange={(e) => setVal('bpmOverride', parseInt(e.target.value, 10))} placeholder="Auto" className={inputStyle} />
        </div>
      );

    case MvsNodeType.LYRICS_EXTRACTOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className={labelStyle}>Provider</label>
              <select value={data.provider || 'comfyui_text_generate'} onChange={(e) => setVal('provider', e.target.value)} className={selectStyle}>
                <option value="comfyui_text_generate">🧠 ComfyUI TextGenerate — Default</option>
                <option value="whisper">🎤 Whisper Transcription (ComfyUI)</option>
                <option value="ollama">🎨 AI Generate (Ollama) — Fallback</option>
              </select>
            </div>
            <div>
              <label className={labelStyle}>Model / CLIP</label>
              {data.provider === 'comfyui_text_generate' ? (
                <input
                  type="text"
                  value={data.clipModel || 'gemma4_e4b_it_fp8_scaled.safetensors'}
                  onChange={(e) => setVal('clipModel', e.target.value)}
                  placeholder="gemma4_e4b_it_fp8_scaled.safetensors"
                  className={inputStyle}
                />
              ) : data.provider === 'ollama' ? (
                <select value={data.model || (ollamaModels[0] || 'gemma4')} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
                  {ollamaModels.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              ) : (
                <select value={data.model || 'large-v3'} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
                  {['tiny', 'base', 'small', 'medium', 'large-v3'].map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              )}
              {data.provider === 'comfyui_text_generate' && (
                <div>
                  <label className={labelStyle}>Max Length</label>
                  <select value={String(data.maxLength || 2048)} onChange={(e) => setVal('maxLength', parseInt(e.target.value, 10))} className={selectStyle}>
                    <option value="512">512</option>
                    <option value="1024">1024</option>
                    <option value="2048">2048 (default)</option>
                  </select>
                </div>
              )}

              {data.provider === 'ollama' && (
                <div className="text-[7px] text-amber-400/50 mt-0.5 leading-tight">
                  ℹ️ Generates new placeholder lyrics from song title. Pull a small model for speed: <strong>ollama pull qwen3.5:4b</strong> (2.5GB)
                </div>
              )}
            </div>
          </div>

          <label className={labelStyle}>Source Language</label>
          <select
            value={['auto', 'en', 'es', 'fr', 'hi', 'ta', 'te', 'kn', 'bn', 'ml', 'mr', 'zh', 'pt', 'it', 'ru', 'ko'].includes(data.language) ? data.language : (data.language ? 'custom' : 'auto')}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'custom') {
                setVal('language', 'custom-code');
              } else {
                setVal('language', val);
              }
            }}
            className={selectStyle}
          >
            <option value="auto">Auto Detect</option>
            <optgroup label="International">
              <option value="en">English</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="zh">Chinese</option>
              <option value="pt">Portuguese</option>
              <option value="it">Italian</option>
              <option value="ru">Russian</option>
              <option value="ko">Korean</option>
            </optgroup>
            <optgroup label="Indian Languages">
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="te">Telugu (తెలుగు)</option>
              <option value="kn">Kannada (ಕನ್ನಡ)</option>
              <option value="bn">Bengali (বাংলা)</option>
              <option value="ml">Malayalam (മലയാളം)</option>
              <option value="mr">Marathi (मराठी)</option>
            </optgroup>
            <option value="custom">Custom Code...</option>
          </select>
          {!['auto', 'en', 'es', 'fr', 'zh', 'pt', 'it', 'ru', 'ko', 'hi', 'ta', 'te', 'kn', 'bn', 'ml', 'mr'].includes(data.language) && (
            <input
              type="text"
              value={data.language === 'custom-code' ? '' : data.language}
              onChange={(e) => setVal('language', e.target.value)}
              placeholder="ISO code (e.g. ja, de, pa)"
              className={`${inputStyle} mt-1`}
            />
          )}

          {/* Lyrics Source indicator */}
          {data.lyricsSource && (
            <div className="mt-1.5 mb-1.5 px-2 py-1 rounded border text-[9px] font-mono"
              style={{
                background: data.lyricsSource.includes('error') 
                  ? 'rgba(255,0,0,0.08)' 
                  : data.lyricsSource.includes('Simulated') || data.lyricsSource.includes('simulated')
                    ? 'rgba(255,180,0,0.08)'
                    : data.lyricsSource.includes('Ollama')
                      ? 'rgba(0,229,255,0.08)'
                      : data.lyricsSource.includes('Whisper') || data.lyricsSource.includes('whisper')
                        ? 'rgba(0,255,136,0.08)'
                        : 'rgba(255,255,255,0.05)',
                borderColor: data.lyricsSource.includes('error') 
                  ? 'rgba(255,0,0,0.2)'
                  : data.lyricsSource.includes('Simulated') || data.lyricsSource.includes('simulated')
                    ? 'rgba(255,180,0,0.2)'
                    : 'rgba(255,255,255,0.1)',
              }}
            >
              <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${
                  data.lyricsSource.includes('error') ? 'bg-red-400' :
                  data.lyricsSource.includes('Simulated') || data.lyricsSource.includes('simulated') ? 'bg-amber-400' :
                  'bg-accent-green'
                }`} />
                <span className="text-white/70 truncate">{data.lyricsSource}</span>
              </div>
            </div>
          )}

          {/* Original Extracted Lyrics textarea only */}
          <div className="mt-2 space-y-1.5 border-t border-surface-border/20 pt-2">
            <div>                  <label className={labelStyle}>Extracted Lyrics</label>
              <textarea
                value={data.originalLyrics || ''}
                onChange={(e) => setVal('originalLyrics', e.target.value)}
                placeholder="Click ▶ Generate to extract lyrics..."
                className={`${textareaStyle} min-h-[200px]`}
              />
              <div className="text-[8px] text-white/30 text-right mt-0.5">
                {(data.originalLyrics || '').length} chars &nbsp;|&nbsp; Connect to <strong>Lyrics Restyler</strong> node for transformations
              </div>
            </div>

            {/* ── SRT Subtitles Preview ──────────────────────────────── */}
            {data.srt_out && (
              <div className="border-t border-surface-border/10 pt-1.5 mt-1.5">
                <button
                  onClick={() => setSrtExpanded(!srtExpanded)}
                  className="flex items-center gap-1.5 text-[9px] text-white/40 hover:text-white/60 w-full transition-colors"
                >
                  <svg
                    className={`w-2.5 h-2.5 transition-transform ${srtExpanded ? 'rotate-90' : ''}`}
                    fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <span>📝 SRT Subtitles</span>
                  <span className="text-[7px] text-white/25 ml-auto">
                    {data.srt_out.split('\n').filter((l: string) => l.trim() && !l.includes('-->') && !/^\d+$/.test(l.trim())).length} lines
                  </span>
                </button>
                {srtExpanded && (
                  <div className="mt-1">
                    <textarea
                      value={data.srt_out || ''}
                      onChange={(e) => setVal('srt_out', e.target.value)}
                      className={`${textareaStyle} text-[8px] leading-tight`}
                      placeholder="SRT subtitles will appear here after generation..."
                    />
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="text-[7px] text-accent-cyan/50">
                        ℹ️ SRT with estimated timestamps — distributed across song duration
                      </span>
                      <span className="text-[7px] text-white/25 ml-auto">
                        {(data.srt_out || '').split('\n').filter((l: string) => l.trim() && /^\d+$/.test(l.trim())).length} entries
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      );

    case MvsNodeType.LYRICS_RESTYLER:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          {/* Genre Override (Re-style) */}
          <label className={labelStyle}>Genre Override (Re-style)</label>
          <select value={['original','parody','devotional','romantic','rap-battle','rock-opera','acoustic-chill','cinematic-orchestral','electronic-dance','country','reggae','jazz-lounge','k-pop','bollywood','childrens-lullaby','rock-anthem','folk-acoustic','blues-soul','custom'].includes(data.genreStyle) ? data.genreStyle : 'original'} onChange={(e) => setVal('genreStyle', e.target.value)} className={selectStyle}>
            <option value="original">🎤 Original Lyrics (no change)</option>
            <option value="parody">😂 Parody / Humorous</option>
            <option value="devotional">🙏 Devotional / Spiritual</option>
            <option value="romantic">💕 Romantic / Love Ballad</option>
            <option value="rap-battle">🎙️ Rap / Hip-Hop Battle</option>
            <option value="rock-opera">🎸 Rock Opera / Power Ballad</option>
            <option value="acoustic-chill">🎶 Acoustic / Chill</option>
            <option value="cinematic-orchestral">🎻 Cinematic / Orchestral</option>
            <option value="electronic-dance">🪩 Electronic / Dance / EDM</option>
            <option value="country">🤠 Country / Folk</option>
            <option value="reggae">🌴 Reggae / Island Vibes</option>
            <option value="jazz-lounge">🎷 Jazz Lounge / Bossa Nova</option>
            <option value="k-pop">🫰 K-Pop / J-Pop</option>
            <option value="bollywood">🎬 Bollywood / Filmi</option>
            <option value="childrens-lullaby">🍼 Children's / Lullaby</option>
            <option value="rock-anthem">⚡ Rock Anthem / Stadium Rock</option>
            <option value="folk-acoustic">🌿 Folk / Singer-Songwriter</option>
            <option value="blues-soul">🎤 Blues / Soul / R&B</option>
            <option value="custom">✍️ Custom Instruction...</option>
          </select>

          {/* LLM Model selector */}
          <label className={labelStyle}>LLM Model</label>
          <select value={data.model || (ollamaModels[0] || 'gemma4')} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
            {ollamaModels.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          {/* Temperature slider */}
          <div className="flex justify-between items-center">
            <label className={labelStyle}>Creativity</label>
            <span className="text-[9px] text-white/50">{data.temperature ?? 0.7}</span>
          </div>
          <input
            type="range" min="0" max="1.5" step="0.05"
            value={data.temperature ?? 0.7}
            onChange={(e) => setVal('temperature', parseFloat(e.target.value))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-cyan"
          />

          {/* Theme Hints — guide the LLM with specific subjects */}
          <label className={labelStyle}>Theme Hints (optional)</label>
          <input
            type="text"
            value={data.themeHints || ''}
            onChange={(e) => setVal('themeHints', e.target.value)}
            placeholder="e.g. Lord Shiva, Ma Kaali, Radha-Krishna..."
            className={inputStyle}
          />
          <div className="text-[7px] text-white/30 mt-0.5 leading-tight">
            Keywords or subjects to incorporate into the lyrics
          </div>
          {data.genreStyle === 'custom' && (
            <div className="mt-1">
              <label className={labelStyle}>Custom Restyle Instruction</label>
              <textarea
                value={data.customRestylePrompt || ''}
                onChange={(e) => setVal('customRestylePrompt', e.target.value)}
                placeholder="e.g. Rewrite as a sad 90s grunge song in Hindi&#10;e.g. Make it a cheerful children's nursery rhyme&#10;e.g. Convert to a dramatic rock anthem with Spanish lyrics"
                className={`${textareaStyle} min-h-[50px]`}
              />
              <div className="text-[8px] text-accent-amber/60 mt-0.5">
                This instruction will be passed to the AI model along with your genre tags.
              </div>
            </div>
          )}

          {/* Translate To (single target) */}
          <label className={labelStyle}>Translate To</label>
          <select
            value={['', 'en', 'es', 'fr', 'de', 'ja', 'hi', 'ta', 'te', 'kn', 'bn', 'ml', 'mr', 'zh', 'pt', 'it', 'ru', 'ko'].includes(data.targetLanguage) ? data.targetLanguage : (data.targetLanguage ? 'custom' : '')}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'custom') {
                setVal('targetLanguage', 'custom-code');
              } else {
                setVal('targetLanguage', val);
              }
            }}
            className={selectStyle}
          >
            <option value="">🔄 No Translation</option>
            <optgroup label="International">
              <option value="en">English</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="de">German</option>
              <option value="ja">Japanese</option>
              <option value="zh">Chinese</option>
              <option value="pt">Portuguese</option>
              <option value="it">Italian</option>
              <option value="ru">Russian</option>
              <option value="ko">Korean</option>
            </optgroup>
            <optgroup label="Indian Languages">
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="te">Telugu (తెలుగు)</option>
              <option value="kn">Kannada (ಕನ್ನಡ)</option>
              <option value="bn">Bengali (বাংলা)</option>
              <option value="ml">Malayalam (മലയാളം)</option>
              <option value="mr">Marathi (मराठी)</option>
            </optgroup>
            <option value="custom">Custom Code...</option>
          </select>
          {!['', 'en', 'es', 'fr', 'de', 'ja', 'zh', 'pt', 'it', 'ru', 'ko', 'hi', 'ta', 'te', 'kn', 'bn', 'ml', 'mr'].includes(data.targetLanguage) && (
            <input
              type="text"
              value={data.targetLanguage === 'custom-code' ? '' : data.targetLanguage}
              onChange={(e) => setVal('targetLanguage', e.target.value)}
              placeholder="ISO code (e.g. pa, gu)"
              className={`${inputStyle} mt-1`}
            />
          )}

          {/* Romanization toggle */}
          <div className="flex items-center gap-2 mt-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={data.romanize ?? false}
                onChange={(e) => setVal('romanize', e.target.checked)}
                className="accent-accent-cyan w-2.5 h-2.5"
              />
              <span className="text-[9px] text-white/50 group-hover:text-white/70">🔤 Show romanization (Latin script)</span>
            </label>
          </div>

          {/* Output textarea — shows combined restyle + translation */}
          <div className="mt-2 space-y-1.5 border-t border-surface-border/20 pt-2">
            <div>
              <label className={labelStyle}>
                Output
                {data.targetLanguage && data.translatedLyrics?.[data.targetLanguage] && (
                  <span className="text-[8px] text-accent-cyan/60 ml-1">
                    (translated to {data.targetLanguage.toUpperCase()})
                  </span>
                )}
                {data.targetLanguage && !data.translatedLyrics?.[data.targetLanguage] && (
                  <span className="text-[8px] text-amber-400/60 ml-1">
                    (restyled — translation pending)
                  </span>
                )}
              </label>
              <textarea
                value={data.text_out || ''}
                onChange={(e) => setVal('text_out', e.target.value)}
                placeholder="Click ▶ Generate to apply restyle..."
                className={`${textareaStyle} min-h-[200px]`}
              />                  <div className="text-[8px] text-white/30 text-right mt-0.5">
                {(data.text_out || '').length} chars &nbsp;|&nbsp; Connects to <strong>ACE Cover Generator</strong> lyrics_in
              </div>
              {data.translationError && (
                <div className="mt-1 px-2 py-1 rounded border text-[9px] font-mono"
                  style={{
                    background: 'rgba(255,180,0,0.08)',
                    borderColor: 'rgba(255,180,0,0.2)',
                  }}
                >
                  <span className="text-amber-400">⚠️ Translate: {data.translationError}</span>
                </div>
              )}
</div>
          </div>
        </div>
      );

    case MvsNodeType.STORY_INPUT:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Story Description / Concept</label>
          <textarea
            value={data.story || ''}
            onChange={(e) => setVal('story', e.target.value)}
            placeholder="A neon cyber punk city..."
            className={textareaStyle}
          />
          <label className={labelStyle}>Art Style</label>
          <select value={data.artStyle || 'cinematic'} onChange={(e) => setVal('artStyle', e.target.value)} className={selectStyle}>
            {['cinematic', 'anime', 'watercolor', 'realistic', 'illustration'].map(style => (
              <option key={style} value={style}>{style}</option>
            ))}
          </select>
        </div>
      );

    case MvsNodeType.VISUAL_CONCEPT_GENERATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>LLM Model</label>
          <select value={data.llmModel || 'gpt-4o'} onChange={(e) => setVal('llmModel', e.target.value)} className={selectStyle}>
            {['gpt-4o', 'gemini-1.5-pro', 'claude-3-5-sonnet'].map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <div className="flex justify-between items-center mt-1">
            <label className={labelStyle}>Temperature</label>
            <span className="text-[9px] text-white/50">{data.temperature || 0.7}</span>
          </div>
          <input
            type="range" min="0" max="1.5" step="0.05"
            value={data.temperature ?? 0.7}
            onChange={(e) => setVal('temperature', parseFloat(e.target.value))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-cyan"
          />
        </div>
      );

    case MvsNodeType.PROMPT_PREVIEW:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <div className="text-[9px] text-white/30 border border-surface-border/50 rounded bg-surface/30 p-2 text-center mt-1.5">
            Prompt Batch loaded (ready for rendering)
          </div>
        </div>
      );

    // 🎞️ B-ROLL
    case MvsNodeType.BROLL_ALLOCATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <div className="flex justify-between items-center">
            <label className={labelStyle}>B-Roll ratio</label>
            <span className="text-[10px] text-accent-amber font-mono font-bold">{data.brollPercentage || 30}%</span>
          </div>
          <input
            type="range" min="10" max="60" step="1"
            value={data.brollPercentage ?? 30}
            onChange={(e) => setVal('brollPercentage', parseInt(e.target.value, 10))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-amber"
          />
          <div className="flex items-center gap-1.5 mt-2">
            <input
              type="checkbox"
              id={`${nodeId}-instr`}
              checked={data.preferInstrumentals ?? true}
              onChange={(e) => setVal('preferInstrumentals', e.target.checked)}
              className="accent-accent-amber rounded"
            />
            <label htmlFor={`${nodeId}-instr`} className="text-[9px] text-white/50 cursor-pointer">
              Prefer instrumentals for B-Roll
            </label>
          </div>
        </div>
      );

    case MvsNodeType.BROLL_STYLE:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Style Bias</label>
          <select value={data.style || 'abstract'} onChange={(e) => setVal('style', e.target.value)} className={selectStyle}>
            {['abstract', 'ambient', 'cyberpunk', 'retro'].map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <label className={labelStyle}>Motion Intensity</label>
          <input
            type="range" min="0" max="1" step="0.05"
            value={data.motionIntensity ?? 0.6}
            onChange={(e) => setVal('motionIntensity', parseFloat(e.target.value))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-amber"
          />
        </div>
      );

    // 🎨 CHARACTER
    case MvsNodeType.CHARACTER_SHEET_GENERATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Character Name</label>
          <input type="text" value={data.characterName || ''} onChange={(e) => setVal('characterName', e.target.value)} placeholder="e.g. Cyberpunk Samurai" className={inputStyle} />
          <label className={labelStyle}>Character Description</label>
          <textarea
            value={data.description || ''}
            onChange={(e) => setVal('description', e.target.value)}
            placeholder="A female warrior with neon cybernetics..."
            className={textareaStyle}
          />
        </div>
      );

    case MvsNodeType.CHARACTER_REF_UPLOAD:
      return (
        <div {...dragStopProps} className={`${dragStopProps.className} p-2 text-center border border-dashed border-surface-border/80 rounded-lg hover:border-accent-pink/50 transition-colors mt-1.5`}>
          <input
            type="file"
            accept="image/*"
            ref={fileInputRef}
            className="hidden"
            onChange={handleImageUpload}
          />
          {data.filePath ? (
            <div className="flex flex-col items-center gap-1">
              <img src={data.filePath} alt="Character Ref" className="w-16 h-16 object-cover rounded border border-surface-border" />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="text-[9px] text-white/40 hover:text-white/60 underline"
              >
                Change Image
              </button>
            </div>
          ) : (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="text-[10px] text-white/50 hover:text-white/80 flex flex-col items-center gap-1 py-1 w-full"
            >
              <span>🖼️ Upload Character Image</span>
            </button>
          )}
        </div>
      );

    // ▶️ YOUTUBE DOWNLOADER
    case MvsNodeType.YOUTUBE_DOWNLOADER:
      // Shared download handler (plain function, not a hook — inside switch/case)
      const handleYtDownload = async () => {
        if (!data.ytUrl) return;
        setVal('isDownloading', true);
        setVal('downloadProgress', 'Starting download...');
        try {
          const res = await fetch('/api/ytdl', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: data.ytUrl }),
          });
          if (!res.ok) {
            const errText = await res.text();
            throw new Error(errText);
          }
          const result = await res.json();

          // Always fetch the audio blob so we can create a File object for ComfyUI
          let audioBlob: Blob | null = null;
          if (result.filePath) {
            try {
              const audioRes = await fetch(result.filePath);
              if (audioRes.ok) {
                audioBlob = await audioRes.blob();
              }
            } catch (fetchErr) {
              console.warn('[YT Downloader] Could not fetch audio blob:', fetchErr);
            }
          }

          // Try to save audio to the project folder if available
          const store = useWorkflowStore.getState();
          const projectDir = store.projectDir;
          let playbackUrl = result.filePath;
          let storedFileName = result.fileName;

          if (projectDir && audioBlob) {
            try {
              const { saveAssetToProject } = await import('../store/projectsStore');
              const relativePath = await saveAssetToProject(projectDir, 'audio', result.fileName, audioBlob);
              const { getAssetUrl } = await import('../store/projectsStore');
              playbackUrl = await getAssetUrl(projectDir, relativePath);
              storedFileName = relativePath;
              console.log('[YT Downloader] Audio saved to project folder:', relativePath);
            } catch (saveErr) {
              console.warn('[YT Downloader] Could not save to project folder, using temp URL:', saveErr);
            }
          }

          setVal('filePath', playbackUrl);
          setVal('fileName', storedFileName);

          // Store fileObject so ACE Cover Generator can upload it to ComfyUI
          if (audioBlob) {
            const mimeType = audioBlob.type || 'audio/mpeg';
            const ext = (storedFileName || 'audio.mp3').split('.').pop() || 'mp3';
            const fileObj = new File([audioBlob], storedFileName || `audio.${ext}`, { type: mimeType });
            setVal('fileObject', fileObj);
            console.log('[YT Downloader] fileObject stored:', (storedFileName || `audio.${ext}`), mimeType, audioBlob.size, 'bytes');
          }

          setVal('lyrics', result.lyrics || '');
          setVal('text_out', result.lyrics || '');
          setVal('downloadProgress', 'Complete ✓');
          setVal('isDownloading', false);
        } catch (err: any) {
          setVal('downloadProgress', `Error: ${err.message}`);
          setVal('isDownloading', false);
        }
      };

      // Audio trim handler
      const handleYtTrim = async () => {
        if (!data.filePath || !data.trimEnd || data.trimEnd <= 0) return;
        setVal('isTrimming', true);
        try {
          const res = await fetch('/api/ytdl/trim', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: data.ytUrl,
              filePath: data.filePath,
              startTime: data.trimStart || 0,
              endTime: data.trimEnd,
            }),
          });
          if (!res.ok) {
            const errText = await res.text();
            throw new Error(errText);
          }
          const result = await res.json();

          // Fetch trimmed audio blob for fileObject
          let audioBlob: Blob | null = null;
          if (result.filePath) {
            try {
              const audioRes = await fetch(result.filePath);
              if (audioRes.ok) {
                audioBlob = await audioRes.blob();
              }
            } catch (fetchErr) {
              console.warn('[YT Downloader] Could not fetch trimmed audio blob:', fetchErr);
            }
          }

          // Try to save trimmed audio to project folder
          const store = useWorkflowStore.getState();
          const projectDir = store.projectDir;
          let playbackUrl = result.filePath;
          let storedFileName = result.fileName;

          if (projectDir && audioBlob) {
            try {
              const { saveAssetToProject, getAssetUrl } = await import('../store/projectsStore');
              const relativePath = await saveAssetToProject(projectDir, 'audio', result.fileName, audioBlob);
              playbackUrl = await getAssetUrl(projectDir, relativePath);
              storedFileName = relativePath;
              console.log('[YT Downloader] Trimmed audio saved to project folder:', relativePath);
            } catch (saveErr) {
              console.warn('[YT Downloader] Could not save trimmed audio to project folder:', saveErr);
            }
          }

          setVal('filePath', playbackUrl);
          setVal('fileName', storedFileName);

          // Store fileObject for ComfyUI (ACE Cover Generator needs this)
          if (audioBlob) {
            const mimeType = audioBlob.type || 'audio/mpeg';
            const ext = (storedFileName || 'trimmed_audio.mp3').split('.').pop() || 'mp3';
            const fileObj = new File([audioBlob], storedFileName || `trimmed_audio.${ext}`, { type: mimeType });
            setVal('fileObject', fileObj);
            console.log('[YT Downloader] Trimmed fileObject stored:', (storedFileName || `trimmed_audio.${ext}`), mimeType, audioBlob.size, 'bytes');
          }

          setVal('isTrimming', false);
        } catch (err: any) {
          setVal('isTrimming', false);
          console.error('[YT Downloader] Trim failed:', err.message);
        }
      };

      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>YouTube URL</label>
          <div className="flex gap-1">
            <input
              type="text"
              value={data.ytUrl || ''}
              onChange={(e) => {
                setVal('ytUrl', e.target.value);
                setVal('filePath', '');
                setVal('fileName', '');
                setVal('lyrics', '');
                setVal('downloadProgress', '');
              }}
              placeholder="https://youtube.com/watch?v=..."
              className={`${inputStyle} flex-1`}
            />
          </div>
          <div className="mt-1.5">
            {data.isDownloading ? (
              <div className="flex items-center gap-2 text-[10px] text-accent-cyan">
                <span className="w-2 h-2 rounded-full bg-accent-cyan animate-pulse" />
                <span>{data.downloadProgress || 'Downloading...'}</span>
              </div>
            ) : data.filePath ? (
              <div className="text-left space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-accent-green">
                  <span>✓</span>
                  <span className="truncate flex-1">{data.fileName || 'Downloaded'}</span>
                </div>
                {data.filePath && (
                  <audio
                    src={data.filePath}
                    controls
                    className="w-full h-6 rounded bg-surface/90 text-[10px] scale-95 origin-left mt-1"
                  />
                )}

                {/* ── Waveform Trim Editor ──────────────────────────── */}
                <div className="border-t border-surface-border/20 pt-1.5 mt-1.5">
                  {data.filePath && (
                    <AudioWaveformEditor
                      audioUrl={data.filePath}
                      startTime={data.trimStart ?? 0}
                      endTime={data.trimEnd ?? (data.duration || 30)}
                      onChange={(s, e) => {
                        setVal('trimStart', s);
                        setVal('trimEnd', e);
                      }}
                      duration={data.duration}
                    />
                  )}
                  <button
                    onClick={handleYtTrim}
                    disabled={!data.trimEnd || data.trimEnd <= 0 || data.isTrimming}
                    className={`mt-1 ${btnStyle} ${
                      data.isTrimming
                        ? 'bg-accent-amber/10 border border-accent-amber/30 text-accent-amber'
                        : 'bg-accent-amber/10 border border-accent-amber/30 text-accent-amber hover:bg-accent-amber/20'
                    }`}
                  >
                    {data.isTrimming ? '✂️ Trimming...' : '✂️ Trim & Upload'}
                  </button>
                </div>

                {/* ── Re-download ────────────────────────────────────── */}
                <button
                  onClick={handleYtDownload}
                  disabled={!data.ytUrl}
                  className={`${btnStyle} bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan hover:bg-accent-cyan/20`}
                >
                  Re-download
                </button>

                {/* ── Lyrics Section ─────────────────────────────────── */}
                {data.lyrics && (
                  <div className="border-t border-surface-border/20 pt-1.5 mt-1.5">
                    <button
                      onClick={() => setLyricsExpanded(!lyricsExpanded)}
                      className="flex items-center gap-1 text-[9px] text-white/40 hover:text-white/60 w-full transition-colors"
                    >
                      <svg
                        className={`w-2.5 h-2.5 transition-transform ${lyricsExpanded ? 'rotate-90' : ''}`}
                        fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                      Lyrics ({data.lyrics.split('\n').length} lines)
                    </button>
                    {lyricsExpanded && (
                      <div className="space-y-1.5">
                        <textarea
                          value={data.lyrics}
                          onChange={(e) => setVal('lyrics', e.target.value)}
                          className={`${textareaStyle}`}
                          readOnly={false}
                        />
                        {/* Hint pointing to Restyler node */}
                        <div className="text-[8px] text-accent-cyan/50 mt-1 p-1.5 border border-accent-cyan/20 rounded bg-accent-cyan/5">
                          💡 Connect this node's <strong>text_out</strong> to a <strong>Lyrics Restyler</strong> node for genre restyling, translations &amp; batch modes.
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={handleYtDownload}
                disabled={!data.ytUrl}
                className="w-full py-1 rounded-lg bg-accent-cyan/15 border border-accent-cyan/30
                           text-accent-cyan text-[10px] font-semibold
                           hover:bg-accent-cyan/25 hover:border-accent-cyan/50
                           active:scale-[0.97]
                           transition-all duration-150
                           disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="flex items-center justify-center gap-1">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download Audio
                </span>
              </button>
            )}
            {data.downloadProgress && data.downloadProgress.startsWith('Downloading') && (
              <div className="mt-1.5 h-1 bg-surface-border rounded-full overflow-hidden">
                <div className="h-full bg-accent-cyan rounded-full animate-pulse" style={{ width: '60%' }} />
              </div>
            )}
          </div>
        </div>
      );

    // 🎬 VIDEO — T2V
    case MvsNodeType.VIDEO_SETTINGS:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className={labelStyle}>Width</label>
              <input type="number" value={data.width || 1280} onChange={(e) => setVal('width', parseInt(e.target.value, 10))} className={inputStyle} />
            </div>
            <div>
              <label className={labelStyle}>Height</label>
              <input type="number" value={data.height || 720} onChange={(e) => setVal('height', parseInt(e.target.value, 10))} className={inputStyle} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className={labelStyle}>FPS</label>
              <input type="number" value={data.fps || 24} onChange={(e) => setVal('fps', parseInt(e.target.value, 10))} className={inputStyle} />
            </div>
            <div>
              <label className={labelStyle}>Model</label>
              <select value={data.model || 'wan_2.1'} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
                <option value="wan_2.1">Wan 2.1 (T2V)</option>
                <option value="ltx_video">LTX Video</option>
              </select>
            </div>
          </div>
        </div>
      );

    case MvsNodeType.T2V_GENERATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Batch Size</label>
          <input type="number" value={data.batchSize || 1} onChange={(e) => setVal('batchSize', parseInt(e.target.value, 10))} className={inputStyle} />
          <label className={labelStyle}>Seed</label>
          <input type="number" value={data.seed ?? -1} onChange={(e) => setVal('seed', parseInt(e.target.value, 10))} placeholder="-1 for random" className={inputStyle} />
        </div>
      );

    // 🎬 VIDEO — I2V
    case MvsNodeType.I2V_PROMPT_BATCH:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Camera Motion</label>
          <select value={data.cameraMotion || 'auto'} onChange={(e) => setVal('cameraMotion', e.target.value)} className={selectStyle}>
            {['auto', 'static', 'pan_left', 'pan_right', 'zoom_in', 'zoom_out'].map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
      );

    case MvsNodeType.SCENE_IMAGE_GENERATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Model</label>
          <select value={data.model || 'flux_dev'} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
            <option value="flux_dev">Flux Dev</option>
            <option value="sdxl">SDXL</option>
          </select>
          <label className={labelStyle}>Steps</label>
          <input type="number" value={data.steps || 30} onChange={(e) => setVal('steps', parseInt(e.target.value, 10))} className={inputStyle} />
        </div>
      );

    case MvsNodeType.IMAGE_REVIEW_GALLERY:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <div className="text-[9px] text-white/30 border border-surface-border/50 rounded bg-surface/30 p-2 text-center mt-1.5">
            Keyframe Image Review Gallery (Empty)
          </div>
        </div>
      );

    case MvsNodeType.SCENE_VIDEO_GENERATOR:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>I2V Model</label>
          <select value={data.model || 'wan_2.1_i2v'} onChange={(e) => setVal('model', e.target.value)} className={selectStyle}>
            <option value="wan_2.1_i2v">Wan 2.1 I2V</option>
            <option value="ltx_video_i2v">LTX Video I2V</option>
          </select>
          <label className={labelStyle}>Motion Strength</label>
          <input
            type="range" min="0" max="1" step="0.05"
            value={data.motionStrength ?? 0.7}
            onChange={(e) => setVal('motionStrength', parseFloat(e.target.value))}
            className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-green"
          />
        </div>
      );

    // 📺 VIDEO OUTPUTS
    case MvsNodeType.VIDEO_PREVIEW:
      return (
        <div {...dragStopProps} className={`${dragStopProps.className} mt-2 p-1 bg-surface rounded border border-surface-border/40`}>
          <video controls className="w-full h-24 rounded object-cover bg-black">
            Your browser does not support the video tag.
          </video>
        </div>
      );

    case MvsNodeType.FINAL_VIDEO:
      return (
        <div {...dragStopProps} className={dragStopProps.className}>
          <label className={labelStyle}>Video Prefix</label>
          <input type="text" value={data.filenamePrefix || ''} onChange={(e) => setVal('filenamePrefix', e.target.value)} className={inputStyle} />
          <div className="flex items-center gap-1.5 mt-2">
            <input
              type="checkbox"
              id={`${nodeId}-subs`}
              checked={data.burnSubtitles ?? false}
              onChange={(e) => setVal('burnSubtitles', e.target.checked)}
              className="accent-accent-green rounded"
            />
            <label htmlFor={`${nodeId}-subs`} className="text-[9px] text-white/50 cursor-pointer">
              Burn Subtitles (SRT) into Video
            </label>
          </div>
        </div>
      );

    // ╔══════════════════════════════════════════════════════════════════════
    // ║  LYRICS CREATOR — LLM-powered lyrics generation from concept
    // ╚══════════════════════════════════════════════════════════════════════
    case MvsNodeType.LYRICS_CREATOR:
      return (
        <LyricsCreatorControls nodeId={nodeId} data={data} setVal={setVal} dragStopProps={dragStopProps} labelStyle={labelStyle} inputStyle={inputStyle} selectStyle={selectStyle} textareaStyle={textareaStyle} btnStyle={btnStyle} />
      );

    default:
      return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// ║  MVS PROMPT CONTROLS — LLM-powered prompt builder
// ═══════════════════════════════════════════════════════════════════════════════

interface ControlsBaseProps {
  nodeId: string;
  data: any;
  setVal: (key: string, val: any) => void;
  dragStopProps: { className: string };
  labelStyle: string;
  inputStyle: string;
  selectStyle: string;
  textareaStyle: string;
  btnStyle: string;
}

function MvsPromptControls({ nodeId, data, setVal, dragStopProps, labelStyle, inputStyle, selectStyle, textareaStyle, btnStyle }: ControlsBaseProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  // Subscribe to edges reactively so hasAudioConnection stays in sync
  const edges = useWorkflowStore((s) => s.edges);

  const GENRE_CHIPS = ['pop', 'rock', 'hip-hop', 'electronic', 'jazz', 'classical', 'r&b', 'folk', 'metal', 'reggae', 'country', 'blues', 'soul', 'latin', 'indie', 'ambient', 'punk', 'funk', 'disco', 'trap'];

  const tags = Array.isArray(data.genreTags) ? data.genreTags : [];

  const toggleTag = (tag: string) => {
    if (tags.includes(tag)) {
      setVal('genreTags', tags.filter((t: string) => t !== tag));
    } else {
      setVal('genreTags', [...tags, tag]);
    }
  };

  // Check if audio is connected by examining store edges (reactive subscription)
  const hasAudioConnection = useMemo(
    () => edges.some(e => e.target === nodeId && (e.targetHandle === 'audio_in__AUDIO' || e.targetHandle?.startsWith('audio_in'))),
    [edges, nodeId]
  );

  // ── Audio Analysis via LLM ────────────────────────────────────────────
  const handleAnalyzeAudio = async () => {
    setIsAnalyzing(true);
    setAnalysisError('');
    setVal('analysisResult', '');

    try {
      // Find connected audio source node
      const store = useWorkflowStore.getState();
      const edge = store.edges.find(e => e.target === nodeId && (e.targetHandle === 'audio_in__AUDIO' || e.targetHandle?.startsWith('audio_in')));
      const sourceNode = edge ? store.nodes.find(n => n.id === edge.source) : null;
      const audioData = sourceNode?.data || {};

      // Extract audio metadata to pass to LLM for analysis context
      const duration = Math.floor(Number(audioData.duration) || 0);
      const sampleRate = Number(audioData.sampleRate) || 0;
      const existingBpm = Number(audioData.bpm) || 0;
      const existingKey = String(audioData.musicalKey || audioData.keyScale || '');
      const fileName = String(audioData.fileName || '');

      // Build the analysis prompt with whatever metadata we have
      const analysisPrompt = `You are a professional music producer and audio analyst.

Analyze the following audio file metadata and infer the musical characteristics:

File: ${fileName || 'Unknown'}
Duration: ${duration > 0 ? `${duration}s` : 'Unknown'}
Sample Rate: ${sampleRate > 0 ? `${sampleRate} Hz` : 'Unknown'}
${existingBpm > 0 ? `Detected BPM: ${existingBpm}` : ''}
${existingKey ? `Detected Key: ${existingKey}` : ''}

Based on these characteristics, provide a detailed audio analysis in JSON format:
{
  "genre": "primary genre (e.g. pop, rock, electronic)",
  "subGenre": "more specific sub-genre",
  "mood": "overall mood/emotion (e.g. upbeat, dark, melancholic, energetic)",
  "instruments": "likely instrumentation (e.g. guitar, synth, drums, bass, piano)",
  "style": "production style (e.g. modern pop, vintage, lo-fi, orchestral)",
  "tempo": "tempo description (e.g. slow, medium, fast, very fast)",
  "energy": "energy level 0-100",
  "characteristics": "key musical characteristics (e.g. strong beat, melodic, atmospheric)"
}

Return ONLY the JSON, no other text.`;

      const res = await fetch('/api/llm-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: data.llmModel || 'gemma4',
          prompt: analysisPrompt,
          temperature: 0.5,
        }),
      });

      if (!res.ok) throw new Error(`LLM returned ${res.status}`);

      const json = await res.json();
      let analysisText = json.response || json.text || '';

      // Try to extract JSON from the response
      try {
        const jsonMatch = analysisText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          analysisText = `🎵 **Genre**: ${parsed.genre || '?'}${parsed.subGenre ? ` (${parsed.subGenre})` : ''}\n` +
            `🎭 **Mood**: ${parsed.mood || '?'}\n` +
            `🎸 **Instruments**: ${parsed.instruments || '?'}\n` +
            `🎛️ **Style**: ${parsed.style || '?'}\n` +
            `⏱️ **Tempo**: ${parsed.tempo || '?'}\n` +
            `⚡ **Energy**: ${parsed.energy ?? '?'}/100\n` +
            `📝 **Characteristics**: ${parsed.characteristics || '?'}`;
        }
      } catch {
        // Use raw response if JSON parsing fails
      }

      setVal('analysisResult', analysisText || 'Analysis complete (raw): ' + analysisText.slice(0, 200));

      // Auto-switch to combined mode if audio was analyzed
      if (data.mode === 'text') {
        setVal('mode', 'combined');
      }
    } catch (err: any) {
      setAnalysisError(err.message || 'Analysis failed');
      setVal('analysisResult', `⚠️ Analysis error: ${err.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ── Generate Structured Prompt ────────────────────────────────────────
  const handleGeneratePrompt = async () => {
    setIsGenerating(true);

    try {
      const mode = data.mode || 'text';
      const detail = data.promptDetail || 'balanced';
      const creativity = Number(data.creativity) ?? 0.85;
      const denoise = Number(data.denoise) ?? 1.0;
      const tags = Array.isArray(data.genreTags) ? data.genreTags : [];
      const moodText = String(data.moodText || '').trim();
      const styleHints = String(data.styleHints || '').trim();
      const analysis = String(data.analysisResult || '').trim();

      // Build a comprehensive structured prompt
      const detailGuidance: Record<string, string> = {
        brief: 'Keep the prompt concise (1-2 sentences). Focus on the core genre, mood, and style.',
        balanced: 'Write a moderate-length prompt (2-4 sentences). Include genre, mood, instrumentation, and style details.',
        detailed: 'Write a comprehensive prompt (4-6 sentences). Include detailed genre specifications, mood, instrumentation, production style, tempo, energy, and any special characteristics.',
      };

      // Build sections from available data
      const tagStr = tags.length > 0 ? tags.join(', ') : '';
      let sections: string[] = [];

      if (mode === 'audio' || mode === 'combined') {
        sections.push('AUDIO ANALYSIS:\n' + (analysis || 'No audio analysis available'));
      }
      if (mode === 'text' || mode === 'combined') {
        if (tagStr) sections.push('USER GENRE TAGS: ' + tagStr);
        if (moodText) sections.push('USER MOOD: ' + moodText);
        if (styleHints) sections.push('USER STYLE HINTS: ' + styleHints);
      }

      const composerPrompt = `You are an expert music prompt composer for an AI audio generation model (ACE Step 1.5).

Your task: Create a structured, detailed text prompt that will be sent as the genre/style conditioning for a music cover generator.

${detailGuidance[detail] || detailGuidance.balanced}

INPUT DATA:
${sections.join('\n\n') || 'No specific input — create a generic high-quality music generation prompt.'}

${tagStr ? '\nIMPORTANT: The following genres MUST be featured in the output: ' + tagStr : ''}

${styleHints ? '\nStyle direction: ' + styleHints : ''}

Guidelines for the output:
- Write a single cohesive paragraph describing the musical style, genre, mood, and production
- Focus on MUSICAL characteristics — genre, instrumentation, tempo, energy, production quality
- Do NOT include lyrics, melodies, or song structure — this is a STYLE prompt
- Be specific and evocative but keep it focused
- The output will be used as conditioning text for an AI audio model

Output ONLY the prompt text, no explanations, no labels.`;

      const res = await fetch('/api/llm-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: data.llmModel || 'gemma4',
          prompt: composerPrompt,
          temperature: creativity,
        }),
      });

      if (!res.ok) throw new Error(`LLM returned ${res.status}`);

      const json = await res.json();
      const promptText = (json.response || json.text || '').trim();
      setVal('text_out', promptText);
    } catch (err: any) {
      setVal('text_out', `⚠️ Generation error: ${err.message}. Using fallback: ${tags.join(', ') || 'pop, vocal'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div {...dragStopProps} className={dragStopProps.className}>
      {/* ── Creation Mode ──────────────────────────────────────────── */}
      <label className={labelStyle}>Mode</label>
      <div className="flex gap-1 mb-1.5">
        {[
          { value: 'text', label: '📝 Text', desc: 'Genre tags + hints only' },
          { value: 'audio', label: '🎵 Audio', desc: 'From audio analysis', disabled: !hasAudioConnection },
          { value: 'combined', label: '🔀 Combine', desc: 'Merge both', disabled: !hasAudioConnection },
        ].map(m => (
          <button
            key={m.value}
            onClick={() => setVal('mode', m.value)}
            disabled={m.disabled}
            className={`flex-1 py-0.5 rounded text-[9px] font-medium transition-all ${
              data.mode === m.value
                ? 'bg-accent-cyan/20 border border-accent-cyan/40 text-accent-cyan'
                : 'bg-surface/60 border border-surface-border/50 text-white/40 hover:text-white/60'
            } ${m.disabled ? 'opacity-30 cursor-not-allowed' : ''}`}
            title={m.desc}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* ── Audio Analysis Section ─────────────────────────────────── */}
      {hasAudioConnection && (
        <div className="border border-surface-border/40 rounded p-1.5 mb-2 bg-surface/30">
          <button
            onClick={handleAnalyzeAudio}
            disabled={isAnalyzing}
            className={`w-full py-1 rounded-lg text-[10px] font-semibold transition-all ${
              isAnalyzing
                ? 'bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan animate-pulse'
                : 'bg-accent-cyan/10 border border-accent-cyan/25 text-accent-cyan hover:bg-accent-cyan/20'
            }`}
          >
            {isAnalyzing ? '🔬 Analyzing...' : '🔬 Analyze Audio via LLM'}
          </button>
          {data.analysisResult && (
            <div className="mt-1.5">
              <div className="text-[8px] text-white/35 uppercase mb-0.5">Analysis</div>
              <div className="text-[9px] text-white/70 font-mono whitespace-pre-wrap leading-tight bg-black/20 rounded p-1.5">
                {data.analysisResult}
              </div>
            </div>
          )}
          {analysisError && (
            <div className="mt-1 text-[9px] text-red-400">⚠️ {analysisError}</div>
          )}
        </div>
      )}

      {/* ── Genre Tag Chips ─────────────────────────────────────────── */}
      <label className={labelStyle}>Genre Tags</label>
      <div className="flex flex-wrap gap-1 mb-1.5">
        {GENRE_CHIPS.map(tag => (
          <button
            key={tag}
            onClick={() => toggleTag(tag)}
            className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-all ${
              tags.includes(tag)
                ? 'bg-accent-cyan/20 text-accent-cyan border border-accent-cyan/40'
                : 'bg-surface/60 text-white/40 border border-surface-border/40 hover:text-white/60 hover:border-white/20'
            }`}
          >
            {tag}
          </button>
        ))}
      </div>

      {/* ── Mood & Style ───────────────────────────────────────────── */}
      <label className={labelStyle}>Mood</label>
      <input
        type="text"
        value={data.moodText || ''}
        onChange={(e) => setVal('moodText', e.target.value)}
        placeholder="upbeat, dark, melancholic, energetic..."
        className={inputStyle}
      />

      <label className={labelStyle}>Style Hints</label>
      <textarea
        value={data.styleHints || ''}
        onChange={(e) => setVal('styleHints', e.target.value)}
        placeholder="e.g. 80s synthwave, orchestral, lo-fi, with heavy bass..."
        className={`${textareaStyle} min-h-[40px]`}
      />

      {/* ── Prompt Detail Level ────────────────────────────────────── */}
      <label className={labelStyle}>Prompt Detail</label>
      <div className="flex gap-1 mb-1.5">
        {['brief', 'balanced', 'detailed'].map(d => (
          <button
            key={d}
            onClick={() => setVal('promptDetail', d)}
            className={`flex-1 py-0.5 rounded text-[9px] capitalize transition-all ${
              data.promptDetail === d
                ? 'bg-accent-pink/20 border border-accent-pink/40 text-accent-pink'
                : 'bg-surface/60 border border-surface-border/50 text-white/40 hover:text-white/60'
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      {/* ── Creativity ─────────────────────────────────────────────── */}
      <div className="flex justify-between items-center">
        <label className={labelStyle}>Creativity (temperature)</label>
        <span className="text-[9px] text-white/50">{Number(data.creativity ?? 0.85).toFixed(2)}</span>
      </div>
      <input
        type="range" min="0" max="2" step="0.05"
        value={data.creativity ?? 0.85}
        onChange={(e) => setVal('creativity', parseFloat(e.target.value))}
        className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-cyan"
      />
      <div className="flex justify-between text-[7px] text-white/20 mt-0.5">
        <span>Conservative</span>
        <span>Creative</span>
      </div>

      {/* ── Denoise ────────────────────────────────────────────────── */}
      <div className="flex justify-between items-center mt-0.5">
        <label className={labelStyle}>Denoise Strength</label>
        <span className="text-[9px] text-white/50">{Number(data.denoise ?? 1.0).toFixed(2)}</span>
      </div>
      <input
        type="range" min="0" max="1" step="0.05"
        value={data.denoise ?? 1.0}
        onChange={(e) => setVal('denoise', parseFloat(e.target.value))}
        className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-pink"
      />
      <div className="flex justify-between text-[7px] text-white/20 mt-0.5">
        <span>Light effect</span>
        <span>Strong effect</span>
      </div>

      {/* ── LLM Model selector ─────────────────────────────────────── */}
      <label className={labelStyle}>LLM Model (Ollama)</label>
      <input
        type="text"
        value={data.llmModel || 'gemma4'}
        onChange={(e) => setVal('llmModel', e.target.value)}
        placeholder="gemma4, qwen3.5, llama3..."
        className={inputStyle}
      />

      {/* ── Generate Button ────────────────────────────────────────── */}
      <button
        onClick={handleGeneratePrompt}
        disabled={isGenerating}
        className={`mt-2 ${btnStyle} ${
          isGenerating
            ? 'bg-accent-pink/15 border border-accent-pink/30 text-accent-pink'
            : 'bg-accent-pink/15 border border-accent-pink/30 text-accent-pink hover:bg-accent-pink/25'
        }`}
      >
        {isGenerating ? (
          <span className="flex items-center justify-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-pink animate-pulse" />
            Generating...
          </span>
        ) : (
          <span className="flex items-center justify-center gap-1">✨ Generate Structured Prompt</span>
        )}
      </button>

      {/* ── Output Preview ─────────────────────────────────────────── */}
      {data.text_out && (
        <div className="mt-2 border-t border-surface-border/20 pt-2">
          <label className={labelStyle}>Generated Prompt</label>
          <textarea
            value={data.text_out}
            onChange={(e) => setVal('text_out', e.target.value)}
            className={`${textareaStyle} min-h-[60px]`}
          />
          <div className="text-[8px] text-white/30 text-right mt-0.5">
            {(data.text_out || '').length} chars &nbsp;|&nbsp; Connects to <strong>ACE Cover Generator</strong> prompt_in
          </div>
        </div>
      )}

      {/* ── Connected node info ────────────────────────────────────── */}
      <div className="mt-1.5 text-[7px] text-white/20 leading-tight">
        {hasAudioConnection
          ? '🎵 Audio source detected — analysis mode available'
          : '💡 Connect audio source to enable audio analysis'
        }
        {data.mode === 'combined' && ' 🔀 Merging audio analysis + text input'}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ║  LYRICS CREATOR CONTROLS — LLM-powered lyrics from song concept
// ═══════════════════════════════════════════════════════════════════════════════

function LyricsCreatorControls({ nodeId, data, setVal, dragStopProps, labelStyle, inputStyle, selectStyle, textareaStyle, btnStyle }: ControlsBaseProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const edges = useWorkflowStore((s) => s.edges);
  const nodes = useWorkflowStore((s) => s.nodes);

  // Find reference lyrics from connected Lyrics Extractor or text source
  const refLyricsIn = useMemo(() => {
    const edge = edges.find(e => e.target === nodeId && (e.targetHandle === 'ref_lyrics_in__TEXT'));
    if (!edge) return '';
    const srcNode = nodes.find(n => n.id === edge.source);
    if (!srcNode) return '';
    // Try text_out first, then lyrics, then originalLyrics
    return String(srcNode.data?.text_out || srcNode.data?.lyrics || srcNode.data?.originalLyrics || '');
  }, [edges, nodes, nodeId]);

  const handleGenerateLyrics = async () => {
    const recipeMode = data.recipeMode ?? false;
    const idea = String(data.songIdea || '').trim();

    // Validate required fields based on mode
    if (recipeMode) {
      const recipeName = String(data.recipeName || '').trim();
      if (!recipeName || recipeName.length < 2) {
        setVal('text_out', '🍳 Please enter a recipe name/dish to generate the parody song.');
        return;
      }
    } else {
      if (!idea || idea.length < 3) {
        setVal('text_out', '⚠️ Please enter at least a few words describing your song idea/concept.');
        return;
      }
    }

    setIsGenerating(true);
    setVal('lyricsSource', '');

    try {
      const recipeMode = data.recipeMode ?? false;
      const genre = data.genreStyle || 'pop';
      const mood = data.mood || 'uplifting';
      const lang = data.language || 'en';
      const structure = data.songStructure || 'auto';
      const creativity = Number(data.creativity) ?? 0.7;

      const structureGuide: Record<string, string> = {
        auto: 'Create a natural song structure that fits the mood. Typically: [Intro], [Verse 1], [Chorus], [Verse 2], [Chorus], [Bridge], [Chorus], [Outro]',
        'verse-chorus': 'Use: [Verse 1], [Chorus], [Verse 2], [Chorus], [Chorus], [Outro]',
        'verse-chorus-bridge': 'Use: [Verse 1], [Chorus], [Verse 2], [Chorus], [Bridge], [Chorus], [Outro]',
        freeform: 'Use any structure that fits the creative direction — no fixed pattern required',
      };

      // ── Build prompt: Recipe Parody mode vs Original Song mode ──────
      let prompt: string;

      if (recipeMode) {
        const recipeName = String(data.recipeName || '').trim();
        const ingredients = String(data.recipeIngredients || '').trim();
        const instructions = String(data.recipeInstructions || '').trim();
        const parodySong = String(data.parodySong || 'a popular song').trim();

        // Fallback if user didn't fill all fields
        const nameFallback = recipeName || 'a delicious dish';
        const ingredientSection = ingredients
          ? `INGREDIENTS:\n${ingredients}`
          : 'INGREDIENTS: Use common, vivid cooking ingredients suitable for the recipe';
        const instructionSection = instructions
          ? `INSTRUCTIONS:\n${instructions}`
          : 'INSTRUCTIONS: Describe a step-by-step cooking process with sensory details';

        // Include reference lyrics if available (from connected Lyrics Extractor)
        const refSection = (refLyricsIn && refLyricsIn.length > 30)
          ? `\nREFERENCE SONG LYRICS (your parody MUST match this song's structure, rhythm, line lengths, and stress patterns exactly):\n---\n${refLyricsIn.slice(0, 3000)}\n---\n\nCRITICAL: Analyze the REFERENCE LYRICS above and match their song structure, syllable counts per line, verse/chorus pattern, and rhythm. Each line of your parody should have the SAME number of syllables as the corresponding line in the reference. Keep the same section order (Verse 1 → Chorus → Verse 2 → Chorus → Bridge → Chorus → Outro). The melody and flow should feel identical — only the words change from original to cooking.`
          : '';

        prompt = `You are a world-class parody songwriter and a charismatic TV chef.

Create hilarious, catchy song lyrics where a celebrity chef teaches the audience how to cook "${nameFallback}" — in the musical style of "${parodySong}".

Use the melody, rhythm, and song structure of "${parodySong}" as your template, but rewrite ALL the lyrics to be about cooking this dish. The chef should sound passionate, instructional, and slightly dramatic — like a cooking show host possessed by song.

${ingredientSection}

${instructionSection}

GENRE: ${genre}
MOOD: ${mood} (with a fun, instructional twist)
LANGUAGE: ${lang === 'en' ? 'English' : lang}

STRUCTURE GUIDANCE:
${structureGuide[structure] || structureGuide.auto}

CRITICAL RULES:
1. Use proper section headers: [Intro], [Verse 1], [Chorus], [Verse 2], [Bridge], [Outro], etc.
2. The Chorus should be a CATCHY COOKING HOOK — something the audience can sing while chopping onions.
3. Verses should teach technique: "First you chop the garlic fine, let it sizzle in the pan..."
4. Use vivid food sensory language: sizzling, caramelizing, aromatic, golden-brown, melt-in-your-mouth.
5. Weave in cooking measurements, temperatures, and techniques naturally into the lyrics.
6. Keep the ENERGY and RHYTHM of the original song — match line lengths and stress patterns where possible.
7. ${lang !== 'en' ? `Write the lyrics in ${lang}. Ensure natural culinary phrasing.` : 'Write in English with natural phrasing.'}
8. NO explanations, NO notes, NO extra text — ONLY the lyrics with section headers.
9. Total length: roughly 20-40 lines depending on structure.
10. Make every line count — the dish should sound irresistible by the end.

Lyrics:`;
      } else {
        prompt = `You are an award-winning professional songwriter and lyricist.

Create original, poetic, emotionally resonant song lyrics based on the following:

CONCEPT / IDEA:
"${idea}"

GENRE: ${genre}
MOOD: ${mood}
LANGUAGE: ${lang === 'en' ? 'English' : lang}

STRUCTURE GUIDANCE:
${structureGuide[structure] || structureGuide.auto}

CRITICAL RULES:
1. Use proper section headers on their own lines: [Intro], [Verse 1], [Chorus], [Verse 2], [Bridge], [Outro], etc.
2. Each verse: 4-6 lines. Each chorus: 4-6 lines. Bridge: 4 lines. Intro/Outro: 2-4 lines.
3. The Chorus must be MEMORABLE, catchy, and emotionally impactful — this is the hook.
4. Verses should tell the story / paint the scene. Chorus should deliver the emotional core.
5. Use vivid imagery, sensory details, and authentic emotion. Show, don't tell.
6. Match the rhythm and energy to the specified genre.
7. ${lang !== 'en' ? `Write the lyrics in ${lang}. Ensure natural phrasing and cultural authenticity.` : 'Write in English with natural phrasing.'}
8. NO explanations, NO notes, NO extra text — ONLY the lyrics with section headers.
9. Total length: roughly 20-40 lines depending on structure.
10. Make every line count — no filler words or clichés unless intentional for the genre.

Lyrics:`;
      }

      const res = await fetch('/api/llm-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: data.model || 'gemma4',
          prompt,
          temperature: creativity,
        }),
      });

      if (!res.ok) throw new Error(`LLM returned ${res.status}`);

      const json = await res.json();
      const lyricsText = (json.response || json.text || '').trim();

      // Try to add section headers if missing
      const hasHeaders = /\[\w+/.test(lyricsText);
      const fallbackTitle = recipeMode
        ? `Recipe Song: ${String(data.recipeName || 'A Delicious Dish').trim().slice(0, 40)}`
        : `Song: ${String(data.songIdea || '').trim().slice(0, 40)}`;
      const finalText = hasHeaders ? lyricsText : `[${fallbackTitle}]\n\n${lyricsText}`;

      setVal('text_out', finalText);
      if (recipeMode) {
        const recipeName = String(data.recipeName || '').trim();
        setVal('lyricsSource', `🍳 Recipe Parody (${data.model || 'gemma4'}) — "${recipeName.slice(0, 40)}" → "${String(data.parodySong || '').trim().slice(0, 30)}"`);
      } else {
        const idea = String(data.songIdea || '').trim();
        setVal('lyricsSource', `🎨 LLM Generated (${data.model || 'gemma4'}) — "${idea.slice(0, 40)}${idea.length > 40 ? '...' : ''}"`);
      }
    } catch (err: any) {
      setVal('text_out', `⚠️ Generation error: ${err.message}\n\nPlease check that Ollama is running and the selected model is available.`);
      setVal('lyricsSource', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div {...dragStopProps} className={dragStopProps.className}>
      {/* ── Mode Toggle ──────────────────────────────────────────────── */}
      <div className="flex gap-1 mb-2">
        {[
          { value: false, label: '🎵 Original Song', desc: 'Generate lyrics from a concept/idea' },
          { value: true,  label: '🍳 Recipe Parody', desc: 'Write a cooking-teaching parody of a popular song' },
        ].map(m => (
          <button
            key={String(m.value)}
            onClick={() => setVal('recipeMode', m.value)}
            className={`flex-1 py-1 rounded text-[9px] font-medium transition-all ${
              (data.recipeMode ?? false) === m.value
                ? 'bg-accent-cyan/20 border border-accent-cyan/40 text-accent-cyan'
                : 'bg-surface/60 border border-surface-border/50 text-white/40 hover:text-white/60'
            }`}
            title={m.desc}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* ── Recipe Mode Fields ──────────────────────────────────────── */}
      {(data.recipeMode ?? false) ? (
        <>
          {/* ── Fetch from URL ──────────────────────────────────────── */}
          <label className={labelStyle}>Fetch Recipe from URL</label>
          <div className="flex gap-1">
            <input
              type="text"
              value={data.recipeUrl || ''}
              onChange={(e) => setVal('recipeUrl', e.target.value)}
              placeholder="https://allrecipes.com/recipe/..."
              className={`${inputStyle} flex-1`}
            />
            <button
              onClick={async () => {
                const url = String(data.recipeUrl || '').trim();
                if (!url) return;
                setVal('isFetchingRecipe', true);
                try {
                  const res = await fetch('/api/fetch-recipe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url }),
                  });
                  const json = await res.json();
                  if (json.error) {
                    setVal('text_out', `⚠️ Recipe fetch failed: ${json.error}`);
                  } else {
                    if (json.recipeName) setVal('recipeName', json.recipeName);
                    if (json.ingredients) setVal('recipeIngredients', json.ingredients);
                    if (json.instructions) setVal('recipeInstructions', json.instructions);
                    if (json.recipeName) setVal('text_out', `✅ Recipe fetched: "${json.recipeName}"`);
                  }
                } catch (err: any) {
                  setVal('text_out', `⚠️ Could not fetch recipe: ${err.message}. Check that Ollama is running.`);
                } finally {
                  setVal('isFetchingRecipe', false);
                }
              }}
              disabled={data.isFetchingRecipe}
              className="px-2 py-0.5 rounded text-[9px] font-medium bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan hover:bg-accent-cyan/25 disabled:opacity-40 transition-all whitespace-nowrap"
            >
              {data.isFetchingRecipe ? '⟳' : 'Fetch'}
            </button>
          </div>
          <div className="text-[7px] text-white/25 mt-0.5 mb-1 leading-tight">
            Paste a recipe URL (allrecipes, foodnetwork, etc.) to auto-fill below
          </div>

          <label className={labelStyle}>Recipe Name / Dish</label>
          <input
            type="text"
            value={data.recipeName || ''}
            onChange={(e) => setVal('recipeName', e.target.value)}
            placeholder="e.g. Chicken Biryani, Chocolate Lava Cake, Classic Margherita Pizza"
            className={inputStyle}
          />

          <label className={labelStyle}>Ingredients</label>
          <textarea
            value={data.recipeIngredients || ''}
            onChange={(e) => setVal('recipeIngredients', e.target.value)}
            placeholder="List ingredients here...&#10;e.g. 2 cups basmati rice, 500g chicken, yogurt, spices..."
            className={`${textareaStyle} min-h-[45px]`}
          />

          <label className={labelStyle}>Cooking Instructions</label>
          <textarea
            value={data.recipeInstructions || ''}
            onChange={(e) => setVal('recipeInstructions', e.target.value)}
            placeholder="Step-by-step instructions...&#10;e.g. 1. Marinate chicken in yogurt and spices for 1 hour..."
            className={`${textareaStyle} min-h-[45px]`}
          />

          <label className={labelStyle}>Parody Of (Song to Emulate)</label>
          <input
            type="text"
            value={data.parodySong || ''}
            onChange={(e) => setVal('parodySong', e.target.value)}
            placeholder="e.g. Bohemian Rhapsody, Shape of You, Hotel California, Despacito..."
            className={inputStyle}
          />
          <div className="text-[7px] text-white/30 mt-0.5 leading-tight">
            The LLM rewrites this song's lyrics as a cooking tutorial in its style
          </div>
        </>
      ) : (
        <>
          <label className={labelStyle}>Song Concept / Idea</label>
          <textarea
            value={data.songIdea || ''}
            onChange={(e) => setVal('songIdea', e.target.value)}
            placeholder="e.g. A story about finding hope in a neon-lit cyberpunk city, with themes of resilience and connection..."
            className={`${textareaStyle} min-h-[50px]`}
          />
        </>
      )}

      {/* ── Genre & Mood ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className={labelStyle}>Genre</label>
          <select value={['pop','rock','hip-hop','electronic','jazz','classical','r&b','folk','metal','reggae','country','blues','soul','latin','indie','ambient','punk','funk','disco','trap'].includes(data.genreStyle) ? data.genreStyle : 'pop'} onChange={(e) => setVal('genreStyle', e.target.value)} className={selectStyle}>
            {['pop','rock','hip-hop','electronic','jazz','classical','r&b','folk','metal','reggae','country','blues','soul','latin','indie','ambient','punk','funk','disco','trap'].map(g => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelStyle}>Mood</label>
          <select value={['uplifting','melancholic','dark','energetic','romantic','angry','peaceful','nostalgic','dreamy','dramatic','playful'].includes(data.mood) ? data.mood : 'uplifting'} onChange={(e) => setVal('mood', e.target.value)} className={selectStyle}>
            {['uplifting','melancholic','dark','energetic','romantic','angry','peaceful','nostalgic','dreamy','dramatic','playful'].map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Structure & Language ───────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className={labelStyle}>Structure</label>
          <select value={['auto','verse-chorus','verse-chorus-bridge','freeform'].includes(data.songStructure) ? data.songStructure : 'auto'} onChange={(e) => setVal('songStructure', e.target.value)} className={selectStyle}>
            <option value="auto">Auto</option>
            <option value="verse-chorus">Verse-Chorus</option>
            <option value="verse-chorus-bridge">Verse-Chorus-Bridge</option>
            <option value="freeform">Freeform</option>
          </select>
        </div>
        <div>
          <label className={labelStyle}>Language</label>
          <select value={['en','es','fr','de','ja','hi','ta','te','kn','bn','ml','mr','zh','pt','it','ru','ko'].includes(data.language) ? data.language : 'en'} onChange={(e) => setVal('language', e.target.value)} className={selectStyle}>
            <option value="en">English</option>
            <option value="es">Spanish</option>
            <option value="fr">French</option>
            <option value="de">German</option>
            <option value="ja">Japanese</option>
            <option value="hi">Hindi</option>
            <option value="ta">Tamil</option>
            <option value="te">Telugu</option>
            <option value="kn">Kannada</option>
            <option value="bn">Bengali</option>
            <option value="ml">Malayalam</option>
            <option value="mr">Marathi</option>
            <option value="zh">Chinese</option>
            <option value="pt">Portuguese</option>
            <option value="it">Italian</option>
            <option value="ru">Russian</option>
            <option value="ko">Korean</option>
          </select>
          {(data.recipeMode ?? false) && data.language !== 'en' && (
            <div className="text-[7px] text-accent-cyan/50 leading-tight mt-0.5">
              🌍 Recipe in <strong>{data.language.toUpperCase()}</strong> — ingredients &amp; instructions in that language
            </div>
          )}
          {/* Reference lyrics indicator */}
          {refLyricsIn && refLyricsIn.length > 10 && (
            <div className="text-[7px] text-accent-amber/60 leading-tight mt-0.5">
              📝 Reference lyrics connected ({refLyricsIn.length} chars) — parody will match its song pattern
            </div>
          )}
        </div>
      </div>

      {/* ── Model & Creativity ─────────────────────────────────────── */}
      <label className={labelStyle}>LLM Model (Ollama)</label>
      <input
        type="text"
        value={data.model || 'gemma4'}
        onChange={(e) => setVal('model', e.target.value)}
        placeholder="gemma4, qwen3.5, llama3..."
        className={inputStyle}
      />

      <div className="flex justify-between items-center mt-1">
        <label className={labelStyle}>Creativity</label>
        <span className="text-[9px] text-white/50">{Number(data.creativity ?? 0.7).toFixed(2)}</span>
      </div>
      <input
        type="range" min="0" max="1.5" step="0.05"
        value={data.creativity ?? 0.7}
        onChange={(e) => setVal('creativity', parseFloat(e.target.value))}
        className="w-full h-1 bg-surface-border rounded-lg appearance-none cursor-pointer accent-accent-cyan"
      />

      {/* ── Generate Button ────────────────────────────────────────── */}
      <button
        onClick={handleGenerateLyrics}
        disabled={isGenerating || (data.recipeMode ? (!data.recipeName || String(data.recipeName).trim().length < 2) : (!data.songIdea || String(data.songIdea).trim().length < 3))}
        className={`mt-2 ${btnStyle} ${
          isGenerating
            ? 'bg-accent-green/15 border border-accent-green/30 text-accent-green'
            : 'bg-accent-green/15 border border-accent-green/30 text-accent-green hover:bg-accent-green/25'
        }`}
      >
        {isGenerating ? (
          <span className="flex items-center justify-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-green animate-pulse" />
            Writing lyrics...
          </span>
        ) : (
          <span className="flex items-center justify-center gap-1">🎤 Generate Lyrics</span>
        )}
      </button>

      {/* ── Source indicator ───────────────────────────────────────── */}
      {data.lyricsSource && data.lyricsSource !== 'error' && (
        <div className="mt-1.5 px-2 py-1 rounded border text-[9px] font-mono"
          style={{
            background: 'rgba(0,255,136,0.08)',
            borderColor: 'rgba(0,255,136,0.2)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-green" />
            <span className="text-white/70 truncate">{data.lyricsSource}</span>
          </div>
        </div>
      )}

      {/* ── Output ─────────────────────────────────────────────────── */}
      {data.text_out && (
        <div className="mt-2 border-t border-surface-border/20 pt-2">
          <label className={labelStyle}>Generated Lyrics</label>
          <textarea
            value={data.text_out}
            onChange={(e) => setVal('text_out', e.target.value)}
            className={`${textareaStyle} min-h-[160px]`}
          />
          <div className="text-[8px] text-white/30 text-right mt-0.5">
            {(data.text_out || '').length} chars &nbsp;|&nbsp; Connects to <strong>ACE Cover Generator</strong> lyrics_in
          </div>
        </div>
      )}

      {data.text_out && data.text_out.startsWith('⚠️') && (
        <div className="mt-1.5 px-2 py-1 rounded border text-[9px] font-mono"
          style={{
            background: 'rgba(255,180,0,0.08)',
            borderColor: 'rgba(255,180,0,0.2)',
          }}
        >
          <span className="text-amber-400">⚠️ {data.text_out}</span>
        </div>
      )}
    </div>
  );
}
