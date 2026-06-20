import { memo, useMemo, useState, useCallback, useRef } from 'react';
import { Handle, Position, NodeResizer, type NodeProps } from '@xyflow/react';
import {
  type PortDefinition,
  type NodeCategory,
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  PORT_COLORS,
  ExecutionStatus,
  MvsNodeType,
} from '../types';
import { NODE_REGISTRY } from '../nodes/registry';
import { getCompatibleNodes } from '../nodes/templates';
import { useWorkflowStore } from '../store/workflowStore';
import InlineNodeControls from './InlineNodeControls';
import { comfyui } from '../services/comfyuiApi';

import { buildAceCoverWorkflow } from '../workflows/aceWorkflowBuilder';

// ─── SRT subtitle generator ────────────────────────────────────────────────────

/**
 * If the text is missing section headers ([Verse], [Chorus], etc.),
 * add them heuristically by splitting into paragraphs and labeling
 * them in a standard pop-song structure pattern.
 */
function ensureSectionHeaders(text: string): string {
  // Already has headers — return as-is
  if (/\[\w/.test(text)) return text;

  const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);
  if (paragraphs.length < 2) return text; // Can't infer structure

  // Detect potential chorus by finding the most repeated paragraph
  const counts = new Map<string, number>();
  for (const p of paragraphs) {
    const key = p.trim().slice(0, 40); // first 40 chars as fingerprint
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let chorusText = '';
  let maxCount = 1;
  for (const [key, count] of counts) {
    if (count > maxCount) {
      maxCount = count;
      chorusText = key;
    }
  }

  const hasChorus = maxCount >= 2;
  const labels: string[] = [];
  let chorusIndex = -1;
  let verseNum = 1;

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const fingerprint = p.trim().slice(0, 40);
    const isChorus = hasChorus && fingerprint === chorusText;

    if (isChorus) {
      if (chorusIndex < 0) {
        chorusIndex = i;
        labels.push('[Chorus]');
      } else {
        labels.push('[Chorus]');
      }
    } else if (i === 0 && paragraphs[0].split('\n').length <= 3) {
      // First paragraph is short — likely an intro
      labels.push('[Intro]');
    } else if (i === paragraphs.length - 1 && paragraphs[i].split('\n').length <= 3) {
      // Last paragraph is short — likely an outro
      labels.push('[Outro]');
    } else if (hasChorus && chorusIndex >= 0 && i > chorusIndex && i < paragraphs.length - 1 && fingerprint !== chorusText) {
      // Something between choruses = verse or bridge
      // Check if it's near the end → bridge
      if (i >= paragraphs.length - 3 && paragraphs.length > 5) {
        labels.push('[Bridge]');
      } else {
        labels.push(`[Verse ${verseNum}]`);
        verseNum++;
      }
    } else {
      labels.push(`[Verse ${verseNum}]`);
      verseNum++;
    }
  }

  return paragraphs.map((p, i) => `${labels[i] || `[Section ${i + 1}]`}\n${p.trim()}`).join('\n\n');
}

/**
 * Convert plain text lyrics into SRT subtitle format with estimated timestamps.
 * Groups lines into subtitle entries (every 2-4 lines or at section headers),
 * then distributes them evenly across the audio duration.
 */
function textToSrt(lyrics: string, durationSeconds: number): string {
  const rawLines = lyrics.split('\n');
  const sectionHeaders = ['[Intro]', '[Verse', '[Chorus]', '[Bridge]', '[Outro]', '[Pre-Chorus]', '[Post-Chorus]', '[Interlude]', '[Solo]', '[Hook]', '[Tag]'];

  // Group lines into subtitle entries
  const entries: string[][] = [];
  let currentEntry: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Check if this line is a section header
    const isHeader = sectionHeaders.some(h => trimmed.startsWith(h) || trimmed.startsWith(h.toLowerCase()));

    if (isHeader && currentEntry.length > 0) {
      // Start a new entry with the header
      entries.push(currentEntry);
      currentEntry = [trimmed];
    } else if (currentEntry.length >= 4) {
      // Max 4 lines per subtitle entry
      entries.push(currentEntry);
      currentEntry = [trimmed];
    } else {
      currentEntry.push(trimmed);
    }
  }
  if (currentEntry.length > 0) entries.push(currentEntry);

  if (entries.length === 0) return '';

  const msPerEntry = (durationSeconds * 1000) / entries.length;

  const formatMs = (ms: number): string => {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const f = Math.floor(ms % 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(f).padStart(3, '0')}`;
  };

  return entries.map((entry, i) => {
    const startMs = Math.floor(i * msPerEntry);
    const endMs = Math.floor((i + 1) * msPerEntry);
    return `${i + 1}\n${formatMs(startMs)} --> ${formatMs(endMs)}\n${entry.join('\n')}\n`;
  }).join('\n');
}

// ─── WorkflowNode ──────────────────────────────────────────────────────────────

function WorkflowNode({ id, data, selected }: NodeProps) {
  const executionState = useWorkflowStore(
    (s) => s.executionStates[id],
  );

  const category = data.category as NodeCategory;
  const label = data.label as string;
  // Read ports from the registry so existing nodes always show the latest ports
  const nodeType = data.type as MvsNodeType;
  const registration = NODE_REGISTRY[nodeType];
  const inputs = (registration?.inputs ?? []) as PortDefinition[];
  const outputs = (registration?.outputs ?? []) as PortDefinition[];
  const groupIds = data.groupIds as string[] | undefined;
  const groups = useWorkflowStore((s) => s.groups);
  const nodeGroups = groupIds?.map(gid => groups[gid]).filter(Boolean) || [];

  const draggingPortType = useWorkflowStore((s) => s.draggingPortType);
  const draggingDirection = useWorkflowStore((s) => s.draggingDirection);

  const categoryColor = CATEGORY_COLORS[category] ?? '#888';
  const categoryIcon = CATEGORY_ICONS[category] ?? '⚙️';

  const isRunning = executionState?.status === ExecutionStatus.RUNNING;
  const isError = executionState?.status === ExecutionStatus.ERROR;
  const isCompleted = executionState?.status === ExecutionStatus.COMPLETED;

  // ── Port count badges (compatible node counts per port) ──────────
  const portCompatibleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const port of inputs) {
      const compat = getCompatibleNodes(port.type, 'input').filter(
        (r) => r.type !== nodeType,
      );
      counts[port.id] = compat.length;
    }
    for (const port of outputs) {
      const compat = getCompatibleNodes(port.type, 'output').filter(
        (r) => r.type !== nodeType,
      );
      counts[port.id] = compat.length;
    }
    return counts;
  }, [inputs, outputs, nodeType]);

  // Calculate handle vertical positions to evenly space them
  const maxPorts = Math.max(inputs.length, outputs.length, 1);

  const cardClasses = useMemo(() => {
    const base = 'node-card relative pb-3';
    if (isRunning) return `${base} !border-accent-cyan`;
    if (isError) return `${base} !border-red-500`;
    if (isCompleted) return `${base} !border-accent-green`;
    if (selected) return `${base} selected`;
    return base;
  }, [selected, isRunning, isError, isCompleted]);

  // ── Port hover tooltip state ────────────────────────────────────
  const [portTooltip, setPortTooltip] = useState<{
    nodes: string[];
    side: 'input' | 'output';
    x: number;
    y: number;
  } | null>(null);

  // Sticky tooltip: hide timer ref, cleared on hover of any port
  const tooltipHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showPortTooltip = useCallback(
    (port: PortDefinition, side: 'input' | 'output', e: React.MouseEvent) => {
      // Cancel any pending hide
      if (tooltipHideTimer.current) {
        clearTimeout(tooltipHideTimer.current);
        tooltipHideTimer.current = null;
      }

      const direction = side === 'output' ? 'output' : 'input';
      const compat = getCompatibleNodes(port.type, direction).filter(
        (r) => r.type !== nodeType,
      );
      if (compat.length === 0) return;

      // Position tooltip relative to the handle element, outside the node.
      const rect = e.currentTarget.getBoundingClientRect();
      const tooltipWidth = 260;

      let x: number;
      if (side === 'input') {
        x = rect.left - tooltipWidth - 8;
      } else {
        x = rect.right + 8;
      }

      // Horizontal viewport clamping
      const viewportW = window.innerWidth;
      if (x + tooltipWidth > viewportW - 8) {
        x = viewportW - tooltipWidth - 8;
      }
      if (x < 8) x = 8;

      // Vertically center relative to the port row, with viewport clamping
      const viewportH = window.innerHeight;
      const estimatedTooltipH = 200;
      let y = rect.top + rect.height / 2;
      if (y - estimatedTooltipH / 2 < 8) {
        y = 8 + estimatedTooltipH / 2;
      }
      if (y + estimatedTooltipH / 2 > viewportH - 8) {
        y = viewportH - 8 - estimatedTooltipH / 2;
      }

      setPortTooltip({
        nodes: compat.map((r) => r.label),
        side,
        x,
        y,
      });
    },
    [nodeType],
  );

  const hidePortTooltip = useCallback(() => {
    // Sticky delay: wait 400ms before hiding so the user can move to read
    if (tooltipHideTimer.current) clearTimeout(tooltipHideTimer.current);
    tooltipHideTimer.current = setTimeout(() => {
      setPortTooltip(null);
      tooltipHideTimer.current = null;
    }, 400);
  }, []);

  // Control resizable — nodes are resizable by default unless locked
  const isResizable = !(data as any).locked && (data as any).resizable !== false;

  return (
    <div
      className={cardClasses}
      style={isResizable ? { minWidth: 160 } : { width: 200, minWidth: 200 }}
    >
      {/* ── Resize handles (visible when node is selected) ── */}
      {isResizable && (
        <NodeResizer
          minWidth={160}
          minHeight={80}
          handleClassName="!bg-accent-cyan/60 !border-accent-cyan !border !w-2.5 !h-2.5 !rounded-sm hover:!bg-accent-cyan hover:!scale-125 transition-all"
          lineClassName="!border-accent-cyan/30"
          isVisible={selected}
        />
      )}
      {/* ── Running pulse overlay ─────────────────────────────────── */}
      {isRunning && (
        <div
          className="absolute inset-0 rounded-[10px] pointer-events-none"
          style={{
            animation: 'pulse-glow 2s ease-in-out infinite',
            boxShadow: `0 0 20px ${categoryColor}33`,
          }}
        />
      )}

      {/* ── Category color stripe + Group indicator ──────────────── */}
      <div
        className="h-1 w-full relative overflow-hidden"
        style={{ background: `linear-gradient(90deg, ${categoryColor}, ${categoryColor}88)` }}
      >
        {/* Group color stripe on top */}
        {nodeGroups.length > 0 && (
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${nodeGroups[0].color}88, ${nodeGroups[0].color}44)`,
              height: 3,
              top: -1,
            }}
          />
        )}
      </div>

      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="node-card-header text-white/90">
        <span className="text-sm">{categoryIcon}</span>
        <span
          className="font-mono text-[11px] font-semibold tracking-wide truncate flex-1"
          style={{ color: categoryColor }}
        >
          {label}
        </span>

        {/* Lock indicator */}
        {(data as any).locked && (
          <span className="text-[9px] text-white/30 mr-1" title="Node locked - cannot be moved">🔒</span>
        )}
        {/* Notes indicator */}
        {(data as any).notes && (
          <span className="text-[9px] text-white/40 mr-1" title={(data as any).notes}>💬</span>
        )}

        {/* Individual Generate / Stop Action for processors */}
        {[
          MvsNodeType.LYRICS_EXTRACTOR,
          MvsNodeType.LYRICS_RESTYLER,
          MvsNodeType.VISUAL_CONCEPT_GENERATOR,
          MvsNodeType.ACE_COVER_GENERATOR,
          MvsNodeType.SCENE_IMAGE_GENERATOR,
          MvsNodeType.SCENE_VIDEO_GENERATOR,
          MvsNodeType.MVS_PROMPT,
          MvsNodeType.LYRICS_CREATOR,
        ].includes(nodeType) && (isRunning ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              useWorkflowStore.getState().abortNodeExecution(id);
            }}
            className="nodrag nowheel mr-1 flex items-center justify-center p-0.5 rounded bg-red-500/20 hover:bg-red-500/40 text-red-400 border border-red-500/30 hover:scale-105 active:scale-95 transition-transform"
            title="Cancel generation"
          >
            <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="1" />
            </svg>
          </button>
        ) : (
          <button
            onClick={async (e) => {
              e.stopPropagation();
              const setNodeExecutionState = useWorkflowStore.getState().setNodeExecutionState;
              const updateNodeData = useWorkflowStore.getState().updateNodeData;
              
              // Create AbortController for this run
              const controller = new AbortController();
              useWorkflowStore.getState().registerAbortController(id, controller);
              
              const signal = controller.signal;
              
              try {
              // Set to running
              setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 10 });
              
              // Finalize node values depending on the type
              if (nodeType === MvsNodeType.LYRICS_EXTRACTOR) {
                const store = useWorkflowStore.getState();
                const incomingEdge = store.edges.find(e => e.target === id && (e.targetHandle === 'audio_in' || e.targetHandle?.startsWith('audio_in')));
                const sourceNode = incomingEdge ? store.nodes.find(n => n.id === incomingEdge.source) : null;
                const audioData = sourceNode ? sourceNode.data : null;
                const audioFileName = (audioData?.fileName || '') as string;
                const audioFilePath = (audioData?.filePath || '') as string;
                const audioDuration = Number(audioData?.duration) || 180;
                let audioFile = audioData?.fileObject as File | undefined;

                if (!audioFileName && !audioFilePath) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    originalLyrics: "⚠️ ERROR: No audio file detected.\n\nPlease connect this node to a 'Load Audio' node and upload a WAV/MP3 file before generating.",
                    text_out: "⚠️ ERROR: No audio file detected.",
                    lyricsSource: 'error',
                  });
                  return;
                }

                // ── 0. If fileObject is missing but filePath exists, fetch the blob ──
                if (!audioFile && audioFilePath) {
                  try {
                    if (signal.aborted) return;
                    setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 5 });
                    const blobRes = await fetch(audioFilePath, { signal });
                    if (blobRes.ok) {
                      const blob = await blobRes.blob();
                      const mimeType = blob.type || 'audio/wav';
                      const ext = audioFileName.split('.').pop() || 'wav';
                      audioFile = new File([blob], audioFileName || `audio.${ext}`, { type: mimeType });
                      if (sourceNode) {
                        updateNodeData(sourceNode.id, { fileObject: audioFile });
                      }
                      console.log('[LyricsExtractor] Fetched audio blob from filePath:', audioFileName);
                    }
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                    console.warn('[LyricsExtractor] Could not fetch audio blob from filePath:', err);
                  }
                }

                const srcLang = String(data.language || 'auto');
                let extractedOriginal = "";
                let lyricsSource = '';
                let comfyUiOnline = false;

                // ─── 1. LOCAL COMFYUI WHISPER TRANSCRIPTION ───
                try {
                  if (signal.aborted) return;
                  comfyUiOnline = await comfyui.checkHealth();
                  console.log('[LyricsExtractor] ComfyUI health check:', comfyUiOnline ? 'ONLINE' : 'OFFLINE', '| fileObject:', audioFile ? 'present' : 'missing', '| filePath:', audioFilePath ? 'present' : 'missing');
                  if (comfyUiOnline && audioFile) {
                    if (signal.aborted) return;
                    setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 20 });

                    let whisperNodeAvailable = true;
                    try {
                      const objectInfo = await comfyui.getObjectInfo();
                      const hasWhisperNode = objectInfo && objectInfo['VRGDG_ManualLyricsExtractor_SRT'];
                      const hasVhsNode = objectInfo && objectInfo['VHS_LoadAudio'];
                      whisperNodeAvailable = !!(hasWhisperNode && hasVhsNode);
                      console.log('[LyricsExtractor] ComfyUI nodes: VHS_LoadAudio:', hasVhsNode ? '✅' : '❌', '| VRGDG_ManualLyricsExtractor_SRT:', hasWhisperNode ? '✅' : '❌');
                      if (!whisperNodeAvailable) {
                        console.warn('[LyricsExtractor] ComfyUI missing required custom nodes for Whisper. Skipping.');
                      }
                    } catch (err) {
                      console.warn('[LyricsExtractor] Could not check ComfyUI object info:', err);
                    }

                    if (whisperNodeAvailable) {
                      if (signal.aborted) return;
                      const uploadRes = await comfyui.uploadFile(audioFile);
                      setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 40 });
                      
                      const promptWorkflow: Record<string, any> = {
                        "1": {
                          inputs: { audio: uploadRes.name, start_time: 0, duration: 0, choose_audio: "audio" },
                          class_type: "VHS_LoadAudio",
                          _meta: { title: "Load Audio" }
                        },
                        "2": {
                          inputs: { audio: ["1", 0], language: srcLang === 'auto' ? 'en' : srcLang },
                          class_type: "VRGDG_ManualLyricsExtractor_SRT",
                          _meta: { title: "Whisper Transcription" }
                        }
                      };

                      const queueRes = await comfyui.queuePrompt(promptWorkflow);
                      setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 60 });
                      
                      let completed = false;
                      for (let attempt = 0; attempt < 45; attempt++) {
                        if (signal.aborted) return;
                        await new Promise((r) => setTimeout(r, 1000));
                        if (signal.aborted) return;
                        try {
                          const history = await comfyui.getHistory(queueRes.prompt_id);
                          if (history[queueRes.prompt_id]) {
                            const outputs = history[queueRes.prompt_id].outputs;
                            const outputNode = outputs["2"];
                            if (outputNode) {
                              extractedOriginal = outputNode.string?.[0] || outputNode.text?.[0] || outputNode.srt?.[0] || "";
                              if (extractedOriginal) {
                                completed = true;
                                lyricsSource = `Local Whisper OCR/Speech extraction (ComfyUI)`;
                                break;
                              }
                            }
                          }
                        } catch {
                          // Keep polling
                        }
                      }

                      if (!completed) {
                        console.warn("ComfyUI Whisper transcription timed out.");
                      }
                    }
                  }
                } catch (err: any) {
                  if (err?.name === 'AbortError') return;
                  console.warn("ComfyUI local Whisper connection failed.", err);
                }

                // ─── 2. DETERMINE PROVIDER ───
                const effectiveProvider = String(data.provider || 'comfyui_text_generate');
                const isComfyuiTextGen = effectiveProvider === 'comfyui_text_generate';


                // ─── 3. COMFYUI TEXTGENERATE TRANSCRIPTION (DEFAULT) ─
                if (!extractedOriginal && isComfyuiTextGen && audioFile) {
                  try {
                    if (signal.aborted) return;
                    setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 70 });

                    // Check ComfyUI is online and TextGenerate node exists
                    const comfyOnline = await comfyui.checkHealth();
                    if (!comfyOnline) {
                      console.warn('[LyricsExtractor] ComfyUI offline, TextGenerate unavailable.');
                    } else {
                      let textGenAvailable = false;
                      try {
                        const objectInfo = await comfyui.getObjectInfo();
                        textGenAvailable = !!(objectInfo && objectInfo['TextGenerate']);
                        console.log('[LyricsExtractor] TextGenerate node:', textGenAvailable ? '✅' : '❌');
                      } catch (err) {
                        console.warn('[LyricsExtractor] Could not check ComfyUI object info:', err);
                      }

                      if (textGenAvailable) {
                        const uploadRes = await comfyui.uploadFile(audioFile);
                        setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 80 });

                        // Find an available CLIP model from ComfyUI's object_info
                        // Fallback chain: user-specified → common models → any available
                        let clipModelName = data.clipModel || '';
                        if (!clipModelName) {
                          try {
                            const objInfo = await comfyui.getObjectInfo();
                            const clipLoaderInfo = objInfo?.['CLIPLoader'];
                            if (clipLoaderInfo?.input?.required?.clip_name?.[0]) {
                              const availableModels = clipLoaderInfo.input.required.clip_name[0];
                              // Try known working models first, then fallback to first available
                              const preferred = ['gemma4_e4b_it_fp8_scaled.safetensors', 'CLIP_VIT_L.safetensors', 'clip_l.safetensors', 't5xxl_fp16.safetensors', availableModels[0]];
                              for (const m of preferred) {
                                if (availableModels.includes(m)) {
                                  clipModelName = m;
                                  break;
                                }
                              }
                              if (!clipModelName) clipModelName = availableModels[0];
                            }
                          } catch {}
                        }
                        if (!clipModelName) {
                          clipModelName = 'gemma4_e4b_it_fp8_scaled.safetensors';
                          console.warn('[LyricsExtractor] Could not determine CLIP model, using fallback:', clipModelName);
                        }
                        console.log('[LyricsExtractor] Using CLIP model:', clipModelName);

                        // Build workflow matching the user's confirmed working llm_gemma4_audio2lyrics.json:
                        // Node 1: TextGenerate (audio from node 5, clip from node 3)
                        // Node 3: CLIPLoader
                        // Node 4: PreviewAny (output node — text is read from here)
                        // Node 5: LoadAudio (plain ComfyUI node, filename only)
                        const textGenerateWorkflow: Record<string, any> = {
                          "1": {
                            inputs: {
                              prompt: "Transcribe the song lyrics exactly as heard. FORMAT REQUIREMENT: You MUST structure the output with section headers on their own lines. Identify the song sections and mark them with: [Intro], [Verse 1], [Chorus], [Verse 2], [Bridge], [Outro], etc. Every line of lyrics MUST belong to a section. Do NOT add timestamps, speaker labels, or any extra text — output ONLY the lyrics with section headers.",
                              max_length: Number(data.maxLength) || 2048,
                              sampling_mode: "on",
                              "sampling_mode.temperature": 0.7,
                              "sampling_mode.top_k": 64,
                              "sampling_mode.top_p": 0.95,
                              "sampling_mode.min_p": 0.05,
                              "sampling_mode.repetition_penalty": 1.05,
                              "sampling_mode.seed": 0,
                              "sampling_mode.presence_penalty": 0,
                              thinking: false,
                              use_default_template: true,
                              clip: ["3", 0],
                              audio: ["5", 0],
                            },
                            class_type: "TextGenerate",
                            _meta: { title: "Generate Text" }
                          },
                          "3": {
                            inputs: {
                              clip_name: clipModelName,
                              type: "stable_diffusion",
                              device: "default",
                            },
                            class_type: "CLIPLoader",
                            _meta: { title: "Load CLIP" }
                          },
                          "4": {
                            inputs: {
                              source: ["1", 0],
                            },
                            class_type: "PreviewAny",
                            _meta: { title: "Preview as Text" }
                          },
                          "5": {
                            inputs: {
                              audio: uploadRes.name,
                            },
                            class_type: "LoadAudio",
                            _meta: { title: "Load Audio" }
                          },
                        };

                        const queueRes = await comfyui.queuePrompt(textGenerateWorkflow);
                        setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 85 });

                        let completed = false;
                        for (let attempt = 0; attempt < 300; attempt++) {
                          if (signal.aborted) return;
                          await new Promise((r) => setTimeout(r, 1000));
                          if (signal.aborted) return;
                          try {
                            const history = await comfyui.getHistory(queueRes.prompt_id);
                            if (history[queueRes.prompt_id]) {
                              const outputs = history[queueRes.prompt_id].outputs;
                              // Output is read from PreviewAny (node 4)
                              const outputNode = outputs["4"];
                              if (outputNode) {
                                extractedOriginal = outputNode.string?.[0] || outputNode.text?.[0] || outputs["1"]?.string?.[0] || outputs["1"]?.text?.[0] || "";
                                if (extractedOriginal && extractedOriginal.length > 10) {
                                  // Ensure section headers are present
                                  extractedOriginal = ensureSectionHeaders(extractedOriginal);
                                  completed = true;
                                  lyricsSource = `🧠 ComfyUI TextGenerate (${clipModelName}) — transcription`;
                                  break;
                                }
                              }
                            }
                          } catch {
                            // Keep polling
                          }
                        }

                        if (!completed) {
                          console.warn('[LyricsExtractor] TextGenerate timed out.');
                        }
                      } else {
                        console.warn('[LyricsExtractor] TextGenerate node not found in ComfyUI.');
                      }
                    }
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                    console.warn('[LyricsExtractor] TextGenerate failed:', err);
                  }
                }

                // ─── 4. NO FALLBACKS — ComfyUI-only extraction ───
                // If Whisper and TextGenerate both failed, show a clear error
                // instead of generating placeholder lyrics or calling external APIs.
                const originalLyricsOutput = extractedOriginal 
                  ? extractedOriginal
                  : `[⚠️ ComfyUI transcription failed. Check that ComfyUI is running and the required custom nodes are installed:
  - Whisper: VHS_LoadAudio + VRGDG_ManualLyricsExtractor_SRT
  - TextGenerate: LoadAudio + TextGenerate + CLIPLoader + PreviewAny

Try switching the Provider in the node settings or paste lyrics manually.]`;

                updateNodeData(id, { 
                  originalLyrics: originalLyricsOutput,
                  text_out: originalLyricsOutput,
                  srt_out: extractedOriginal ? textToSrt(extractedOriginal, audioDuration) : '',
                  lyricsSource: extractedOriginal ? lyricsSource : 'error',
                });
                
              } else if (nodeType === MvsNodeType.LYRICS_RESTYLER) {
                const store = useWorkflowStore.getState();
                const incomingEdge = store.edges.find(e => e.target === id && (e.targetHandle === 'text_in' || e.targetHandle?.startsWith('text_in')));
                const sourceNode = incomingEdge ? store.nodes.find(n => n.id === incomingEdge.source) : null;
                const incomingLyrics = (sourceNode?.data?.text_out || sourceNode?.data?.originalLyrics || data.originalLyrics || data.text_in || '') as string;

                if (!incomingLyrics || incomingLyrics.length < 10) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    text_out: "⚠️ ERROR: No input lyrics detected.\n\nConnect a 'Lyrics Extractor' or 'Lyrics' node to the text_in port.",
                  });
                  return;
                }

                const style = String(data.genreStyle || 'original');
                const ollamaModel = data.model || 'gemma4';
                const temperature = Number(data.temperature) || 0.7;
                const themeHints = String(data.themeHints || '').trim();
                const targetLang = String(data.targetLanguage || '');
                const shouldRomanize = data.romanize === true;

                let restyledLyrics = incomingLyrics;

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 30 });

                // ─── Apply genre restyle via Ollama ────────────────
                if (style !== 'original') {
                  if (signal.aborted) return;
                  const stylePrompt = style === 'custom' 
                    ? String(data.customRestylePrompt || 'Rewrite these lyrics')
                    : `Rewrite these lyrics as a ${style.replace(/-/g, ' ')} style song`;

                  const genreGuidance: Record<string, string> = {
                    'devotional': 'Use sacred, reverent language. Address the divine directly. Include phrases like "Oh Lord", "I bow to thee", "Hallelujah". Incorporate bhajan/kirtan rhythms and call-and-response patterns.',
                    'rap-battle': 'Use aggressive, competitive wordplay. Include punchlines, metaphors, braggadocio. Use slang, street vocabulary. Keep a tight syllable count. End lines with hard rhymes.',
                    'rock-opera': 'Use dramatic, theatrical language. Build to anthemic choruses. Include soaring vocal lines and powerful imagery. Use crescendo structure.',
                    'romantic': 'Use tender, intimate language. Focus on sensory details, emotions, and personal moments. Use soft metaphors and gentle rhythm.',
                    'parody': 'Use exaggerated, comedic language. Include absurd imagery, puns, and wordplay. Maintain the original song structure but subvert every line with humor.',
                    'acoustic-chill': 'Use laid-back, conversational language. Simple imagery, natural metaphors. Keep lines short and breathable. Focus on atmosphere over complexity.',
                    'cinematic-orchestral': 'Use epic, sweeping language. Paint grand visual scenes. Include dramatic contrasts between quiet verses and massive choruses.',
                    'electronic-dance': 'Use repetitive, hypnotic phrases. Focus on rhythm and energy. Include build-ups and drops in the lyrics themselves. Short, punchy lines.',
                    'country': 'Use storytelling language. Include Americana imagery: trucks, rivers, sundowns, backroads. Simple honest emotions. A relatable narrative arc.',
                    'reggae': 'Use laid-back rhythmic language. Include Rastafarian/Jamaican influences. Focus on unity, peace, social commentary. Use call-and-response.',
                    'jazz-lounge': 'Use smooth, sophisticated language. Include urban night imagery: moonshine, smoke, silk, midnight. Sultry metaphors. Unhurried rhythm.',
                    'k-pop': 'Use bright, energetic language. Mix Korean phrases naturally. Include catchy, repetitive hooks. Dance-focused energy. Playful metaphors.',
                    'bollywood': 'Use dramatic, colorful language. Mix Hindi/Urdu phrases naturally. Include romantic tension and emotional peaks. Theatrical expression.',
                    'childrens-lullaby': 'Use simple, soothing language. Gentle rhymes. Comforting imagery: stars, moon, soft animals. Short lines. Repetitive comforting refrains.',
                    'rock-anthem': 'Use defiant, energetic language. Shoutable choruses. Stadium-filling imagery. Themes of rebellion, freedom, unity.',
                    'folk-acoustic': 'Use earthy, narrative language. Story-song structure. Simple acoustic imagery: rivers, roads, campfires. Authentic emotional honesty.',
                    'blues-soul': 'Use raw emotional language. Themes of heartache, resilience, longing. Call-and-response patterns. Gravelly, soulful phrasing.',
                  };
                  const styleSpecificGuidance = genreGuidance[style] || 'Use vocabulary and imagery authentic to the genre. Match the rhythm and energy.';

                  try {
                    if (signal.aborted) return;
                    const themeHintSection = themeHints
                      ? `
THEMES TO INTEGRATE: ${themeHints}
These themes must be woven into the lyrics NATURALLY and CREATIVELY — not just mentioned as keywords. Make them central to the imagery and meaning.`
                      : '';

                    const ollamaRes = await fetch('/api/llm-generate', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        model: ollamaModel,
                        prompt: `You are an EXPERT professional lyricist and songwriter. Your task is to COMPLETELY rewrite the following song lyrics into a completely different musical style.

TARGET GENRE: ${stylePrompt}

GENRE-SPECIFIC GUIDANCE:
${styleSpecificGuidance}${themeHintSection}

CRITICAL RULES (YOU MUST FOLLOW EVERY ONE):
1. 🔴 COMPLETE REWRITE REQUIRED — Change EVERY word, EVERY phrase, EVERY line. Do NOT keep ANY wording from the original. The output must be completely new lyrics that capture the SAME EMOTIONAL ESSENCE in an ENTIRELY NEW form.
2. 🎯 Use vocabulary, slang, imagery, and phrasing SPECIFIC to the target genre. Every line should feel AUTHENTIC to the genre.
3. 📏 Each section: 4-6 lines. Verses build the story/emotion, Chorus is the catchy hook, Bridge provides contrast.
4. 🔁 The Chorus should be MEMORABLE and repeatable — this is the heart of the song.
5. 🎵 Match the rhythm and syllable patterns appropriate for the genre.
6. 🧩 The theme hints must feel NATURAL and INTEGRATED — like they were always part of the lyrics, not forced in.
7. 📋 Use proper section headers: [Intro], [Verse 1], [Chorus], [Verse 2], [Chorus], [Bridge], [Outro]
8. 🚫 NO extra text, explanations, or notes. Output ONLY the rewritten lyrics with section headers.
9. 💡 If the original has a specific emotional arc (sad→hopeful, lost→found, etc.), PRESERVE that arc but express it through the new genre's language.

ORIGINAL LYRICS (use ONLY as inspiration for emotional arc — do NOT copy any phrasing):
---
${incomingLyrics}
---`,
                        temperature: temperature,
                      }),
                      signal,
                    });
                    if (ollamaRes.ok) {
                      const json = await ollamaRes.json();
                      if (json.response && json.response.length > 50) {
                        restyledLyrics = ensureSectionHeaders(json.response);
                        console.log(`[LyricsRestyler] ✓ Style applied (${style}) via ${ollamaModel} (t=${temperature})`);
                      } else {
                        const msg = `Ollama returned short/empty response (${json.response?.length || 0} chars)`;
                        console.warn('[LyricsRestyler]', msg);
                        restyledLyrics = `[⚠️ ${msg}]\n\n${incomingLyrics}`;
                      }
                    } else {
                      const errText = await ollamaRes.text().catch(() => 'unknown');
                      const msg = `Ollama API returned ${ollamaRes.status} for model "${ollamaModel}"`;
                      console.error(`[LyricsRestyler] ✗ ${msg}: ${errText.slice(0, 200)}`);
                      restyledLyrics = `[⚠️ ${msg}]\n\n${incomingLyrics}`;
                    }
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                    const msg = `Ollama request failed: ${err?.message || err}`;
                    console.error('[LyricsRestyler]', msg);
                    restyledLyrics = `[⚠️ ${msg}]\n\n${incomingLyrics}`;
                  }
                }

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 70 });

                // ─── Apply translations ───────────────────────────
                const translatedMap: Record<string, string> = { ...(data.translatedLyrics || {}) };
                const romanizedMap: Record<string, string> = { ...(data.romanizedLyrics || {}) };

                // Single target language translation
                let translationError = '';
                if (targetLang && targetLang !== '') {
                  if (signal.aborted) return;
                  try {
                    const translateRes = await fetch('/api/translate', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        text: restyledLyrics,
                        sourceLang: 'auto',
                        targetLang: targetLang,
                        romanize: shouldRomanize,
                      }),
                      signal,
                    });
                    if (translateRes.ok) {
                      const result = await translateRes.json();
                      if (result.translation && result.translation !== restyledLyrics) {
                        translatedMap[targetLang] = result.translation;
                      } else if (result.translation === restyledLyrics) {
                        translationError = `Translation returned identical text — model may not support ${targetLang.toUpperCase()}.`;
                      }
                      if (result.romanization) {
                        romanizedMap[targetLang] = result.romanization;
                      }
                    } else {
                      // Read error details from non-ok response
                      let errMsg = `Translation request failed (${translateRes.status})`;
                      try {
                        const errBody = await translateRes.json();
                        if (errBody.error) errMsg = errBody.error;
                      } catch {}
                      translationError = errMsg;
                      console.error(`[LyricsRestyler] ✗ ${errMsg}`);
                    }
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                    const msg = `Translation network error: ${err?.message || err}`;
                    translationError = msg;
                    console.error('[LyricsRestyler] ✗', msg);
                  }
                }

                // ─── Romanization fallback ──────────────────────────
                // If romanize was requested but the model didn't return romanization,
                // send a dedicated romanization-only request for the translated text.
                if (shouldRomanize && targetLang && translatedMap[targetLang] && !romanizedMap[targetLang]) {
                  if (signal.aborted) return;
                  try {
                    setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 80 });
                    const romanizeRes = await fetch('/api/llm-generate', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        model: data.model || 'gemma4',
                        prompt: `You are a transliteration expert. Convert the following text to Latin script (phonetic English spelling).
Preserve ALL line breaks, stanza structure, and paragraph formatting exactly as in the original.
Output ONLY the romanized/phonetic text — no explanations, no extra words, no markdown.

Text to romanize:
---
${translatedMap[targetLang].slice(0, 3000)}
---`,
                        temperature: 0.1,
                      }),
                      signal,
                    });
                    if (romanizeRes.ok) {
                      const json = await romanizeRes.json();
                      if (json.response && json.response.trim()) {
                        romanizedMap[targetLang] = json.response.trim();
                        console.log(`[LyricsRestyler] ✓ Romanization obtained via fallback (${targetLang.toUpperCase()})`);
                      }
                    }
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                    console.warn('[LyricsRestyler] Romanization fallback failed:', err);
                  }
                }

                // ─── Build final output ────────────────────────────
                // When translation is active, text_out contains ONLY the translated text
                // (the restyled original is still visible in the node UI but doesn't flow downstream)
                let finalOutput = restyledLyrics;
                if (style !== 'original') {
                  finalOutput = `[Restyled: ${style.replace(/-/g, ' ')}]\n\n${restyledLyrics}`;
                }

                if (targetLang && translatedMap[targetLang]) {
                  let translatedOutput;
                  if (shouldRomanize && romanizedMap[targetLang]) {
                    // When romanize is on, use the phonetic/romanized version as the primary output
                    // instead of the native script. The ACE Cover Generator needs Latin-script
                    // readable text to understand how to phonetically sing the translated lyrics.
                    translatedOutput = `[Translated - ${targetLang.toUpperCase()} (Phonetic)]\n\n${romanizedMap[targetLang]}`;
                  } else {
                    translatedOutput = `[Translated - ${targetLang.toUpperCase()}]\n\n${translatedMap[targetLang]}`;
                  }
                  finalOutput = translatedOutput;
                }

                updateNodeData(id, { 
                  text_out: finalOutput,
                  translatedLyrics: translatedMap,
                  romanizedLyrics: romanizedMap,
                  translationError: translationError,
                });

              } else if (nodeType === MvsNodeType.VISUAL_CONCEPT_GENERATOR) {
                if (signal.aborted) return;
                updateNodeData(id, { text_out: "Scene 1: Close up of neon billboard flashing (0:00 - 0:04)\nScene 2: Rain pouring down glass windows (0:04 - 0:08)" });
              } else if (nodeType === MvsNodeType.ACE_COVER_GENERATOR) {
                if (signal.aborted) return;

                const store = useWorkflowStore.getState();

                // Find connected source nodes
                const promptEdge = store.edges.find(e => e.target === id && (e.targetHandle === 'prompt_in' || e.targetHandle?.startsWith('prompt_in')));
                const lyricsEdge = store.edges.find(e => e.target === id && (e.targetHandle === 'lyrics_in' || e.targetHandle?.startsWith('lyrics_in')));
                const audioEdge = store.edges.find(e => e.target === id && (e.targetHandle === 'audio_in' || e.targetHandle?.startsWith('audio_in')));

                const promptNode = promptEdge ? store.nodes.find(n => n.id === promptEdge.source) : null;
                const lyricsNode = lyricsEdge ? store.nodes.find(n => n.id === lyricsEdge.source) : null;
                const audioSrcNode = audioEdge ? store.nodes.find(n => n.id === audioEdge.source) : null;

                const genrePrompt = (promptNode?.data?.text_out || promptNode?.data?.tags || 'pop, vocal') as string;
                const lyrics = (lyricsNode?.data?.text_out || lyricsNode?.data?.originalLyrics || lyricsNode?.data?.lyrics || '') as string;

                // Validate required connections
                if (!genrePrompt || genrePrompt.length < 2) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    errorMsg: '⚠️ No genre prompt detected. Connect a Genre / Tags Prompt node to prompt_in.',
                    filePath: '',
                    fileName: '',
                  });
                  return;
                }

                // Load audio from source node
                const audioData = audioSrcNode ? audioSrcNode.data : null;
                let audioFile = audioData?.fileObject;
                const audioFilePath = (audioData?.filePath || '') as string;
                const audioFileName = (audioData?.fileName || 'reference_audio.wav') as string;
                const audioDuration = Number(audioData?.duration) || 60;
                const bpm = Number(audioData?.bpm) || 120;
                const keyScale = String(audioData?.musicalKey || 'C major');

                const isValidBlob = audioFile instanceof Blob;

                // Audio is optional — ACE can work with short durations using random noise
                if (!isValidBlob && audioFilePath) {
                  try {
                    if (signal.aborted) return;
                    setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 5 });
                    const blobRes = await fetch(audioFilePath, { signal });
                    if (blobRes.ok) {
                      const blob = await blobRes.blob();
                      const mimeType = blob.type || 'audio/wav';
                      const ext = audioFileName.split('.').pop() || 'wav';
                      audioFile = new File([blob], audioFileName, { type: mimeType });
                      if (audioSrcNode) {
                        updateNodeData(audioSrcNode.id, { fileObject: audioFile });
                      }
                      console.log('[ACECover] Fetched audio blob from filePath:', audioFileName);
                    }
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                    console.warn('[ACECover] Could not fetch audio blob:', err);
                  }
                }

                if (!(audioFile instanceof File)) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    errorMsg: '⚠️ No audio file available. Connect a Load Audio or YouTube Downloader node to Reference Audio port.',
                    filePath: '',
                    fileName: '',
                  });
                  return;
                }

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 15 });

                // Check ComfyUI health
                const comfyOnline = await comfyui.checkHealth();
                if (!comfyOnline) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    errorMsg: '⚠️ ComfyUI is offline. Please start the ComfyUI server and try again.',
                    filePath: '',
                    fileName: '',
                  });
                  return;
                }

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 25 });

                if (signal.aborted) return;

                // Upload audio to ComfyUI
                let uploadRes: { name: string; subfolder: string };
                try {
                  uploadRes = await comfyui.uploadFile(audioFile);
                } catch (err: any) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    errorMsg: `⚠️ Failed to upload audio: ${err?.message || err}`,
                    filePath: '',
                    fileName: '',
                  });
                  return;
                }

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 35 });

                if (signal.aborted) return;

                // Build the ACE workflow
                const workflow = buildAceCoverWorkflow({
                  audioFile: uploadRes.name,
                  lyrics: lyrics,
                  genrePrompt: genrePrompt,
                  bpm: bpm,
                  keyScale: keyScale,
                  duration: audioDuration,
                  seed: Number(data.seed) || -1,
                  steps: Number(data.steps) || 30,
                  shift: Number(data.shift) || 5,
                  cfg: Number(data.cfg) || 1,
                  cfgScale: Number(data.cfgScale) || 2,
                  temperature: Number(data.temperature) || 0.85,
                  topP: 0.9,
                  topK: 0,
                  minP: 0,
                  sampler: String(data.sampler || 'euler'),
                  scheduler: String(data.scheduler || 'simple'),
                  denoise: Number(data.denoise) || 1.0,
                  language: 'en',
                  taskType: 'cover',
                  timeSignature: '4',
                  trackName: 'None',
                  // Descriptive filename: genre_bpm_key_timestamp
                  filenamePrefix: `audio/ace_${genrePrompt.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 30)}_${bpm}bpm_${keyScale.replace(/\s+/g, '')}_${Date.now()}`,
                });

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 45 });

                if (signal.aborted) return;

                // Queue on ComfyUI
                let queueRes;
                try {
                  queueRes = await comfyui.queuePrompt(workflow);
                } catch (err: any) {
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  updateNodeData(id, {
                    errorMsg: `⚠️ Failed to queue ACE workflow: ${err?.message || err}`,
                    filePath: '',
                    fileName: '',
                  });
                  return;
                }

                setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: 55 });

                // Poll for completion
                let completed = false;
                for (let attempt = 0; attempt < 300; attempt++) {
                  if (signal.aborted) return;
                  await new Promise((r) => setTimeout(r, 2000));
                  if (signal.aborted) return;

                  try {
                    const history = await comfyui.getHistory(queueRes.prompt_id);
                    if (history[queueRes.prompt_id]) {
                      const outputs = history[queueRes.prompt_id].outputs;
                      // The SaveAudioMP3 node is "14" in our builder
                      const saveOutput = outputs["14"];
                      if (saveOutput && saveOutput.audio && saveOutput.audio.length > 0) {
                        const audioInfo = saveOutput.audio[0];
                        const filename: string = audioInfo.filename;
                        const subfolder: string = audioInfo.subfolder || '';
                        const audioUrl = `/comfy-api/view?filename=${encodeURIComponent(filename)}&subfolder=${encodeURIComponent(subfolder)}&type=output`;

                        updateNodeData(id, {
                          fileName: filename,
                          filePath: audioUrl,
                          errorMsg: '',
                        });
                        completed = true;
                        console.log('[ACECover] ✓ Generated cover:', filename);
                        break;
                      }
                    }
                  } catch {
                    // Keep polling
                  }

                  // Update progress every ~15 seconds to show it's still working
                  if (attempt > 0 && attempt % 7 === 0) {
                    setNodeExecutionState(id, { status: ExecutionStatus.RUNNING, progress: Math.min(55 + attempt * 3, 95) });
                  }
                }

                if (!completed) {
                  updateNodeData(id, {
                    errorMsg: '⚠️ ACE Cover generation timed out (10 min). Check ComfyUI for errors.',
                    filePath: '',
                    fileName: '',
                  });
                  setNodeExecutionState(id, { status: ExecutionStatus.ERROR, progress: 0 });
                  return;
                }
              } else if (nodeType === MvsNodeType.SCENE_IMAGE_GENERATOR) {
                if (signal.aborted) return;
                updateNodeData(id, { filePath: "https://picsum.photos/300/200" });
              }

              // Only mark completed if not aborted
              if (!signal.aborted) {
                setNodeExecutionState(id, { status: ExecutionStatus.COMPLETED, progress: 100 });
              }
              } finally {
                // Clean up our controller if still active
                const st = useWorkflowStore.getState();
                if (st.abortControllers[id] === controller) {
                  delete st.abortControllers[id];
                }
              }
            }}
            className="nodrag nowheel mr-1 flex items-center justify-center p-0.5 rounded bg-accent-cyan/15 hover:bg-accent-cyan/30 text-accent-cyan border border-accent-cyan/20 hover:scale-105 active:scale-95 transition-transform"
            title="Generate this node only"
          >
            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 3l14 9-14 9V3z" />
            </svg>
          </button>
        ))}

        {/* Execution badge */}
        {isRunning && (
          <span className="ml-auto flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan animate-pulse" />
          </span>
        )}
        {isCompleted && (
          <span className="text-accent-green text-[10px]">✓</span>
        )}
        {isError && (
          <span className="text-red-400 text-[10px]">✗</span>
        )}
      </div>

      {/* ── Port area ─────────────────────────────────────────────── */}
      <div className="node-card-body relative overflow-visible" style={{ minHeight: maxPorts * 26 + 4 }}>
        {/* Input handles + labels */}
        <div className="flex flex-col gap-2 relative z-10 overflow-visible">
          {inputs.map((port, i) => {
            const portColor = PORT_COLORS[port.type] ?? '#888';
            return (
              <div
                key={port.id}
                className="relative flex items-center h-6 pl-1 overflow-visible"
                onMouseEnter={(e) => showPortTooltip(port, 'input', e)}
                onMouseLeave={hidePortTooltip}
              >
                <Handle
                  type="target"
                  position={Position.Left}
                  id={port.id}
                  className={`!border-surface !w-3.5 !h-3.5 !z-50${
                    draggingPortType === port.type && draggingDirection === 'target'
                      ? ' !ring-2 !ring-accent-cyan !ring-offset-1 !ring-offset-surface'
                      : ''
                  }`}
                  style={{
                    background: portColor,
                    left: -17,
                  }}
                  data-port-type={port.type}
                  data-nodeid={id}
                  data-handleid={port.id}
                  data-handletype="target"
                />
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0 mr-1.5"
                  style={{ background: portColor }}
                />
                <span className="text-[10px] text-white/60 font-mono truncate">
                  {port.label}
                  {port.required && <span className="text-red-400 ml-0.5">*</span>}
                </span>
                {portCompatibleCounts[port.id] > 0 && (
                  <span className="ml-1 text-[8px] text-white/30 font-mono">
                    ({portCompatibleCounts[port.id]})
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Output handles + labels */}
        {outputs.length > 0 && (
          <div className="absolute right-0 top-0 h-full flex flex-col justify-center gap-2 pr-1 z-10 overflow-visible">
            {outputs.map((port, i) => {
              const portColor = PORT_COLORS[port.type] ?? '#888';
              return (
                <div
                key={port.id}
                className="relative flex items-center justify-end h-6 overflow-visible"
                onMouseEnter={(e) => showPortTooltip(port, 'output', e)}
                onMouseLeave={hidePortTooltip}
              >
                  {portCompatibleCounts[port.id] > 0 && (
                    <span className="mr-1 text-[8px] text-white/30 font-mono">
                      ({portCompatibleCounts[port.id]})
                    </span>
                  )}
                  <span className="text-[10px] text-white/60 font-mono truncate pr-1.5">
                    {port.label}
                  </span>
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ background: portColor }}
                  />
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={port.id}
                    className={`!border-surface !w-3.5 !h-3.5 !z-50${
                      draggingPortType === port.type && draggingDirection === 'source'
                        ? ' !ring-2 !ring-accent-cyan !ring-offset-1 !ring-offset-surface'
                        : ''
                    }`}
                    style={{
                      background: portColor,
                      right: -17,
                    }}
                    data-port-type={port.type}
                    data-nodeid={id}
                    data-handleid={port.id}
                    data-handletype="source"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Progress bar when running */}
        {isRunning && executionState?.progress != null && (
          <div className="mt-2 h-1 bg-surface-border rounded-full overflow-hidden">
            <div
              className="h-full bg-accent-cyan rounded-full transition-all duration-300"
              style={{ width: `${executionState.progress}%` }}
            />
          </div>
        )}
      </div>

      {/* ── Inline Controls ───────────────────────────────────────── */}
      <div className="px-3 border-t border-surface-border/20 pt-2 relative z-20">
        <InlineNodeControls nodeId={id} type={nodeType} data={data} />
      </div>

      <style>{`
        @keyframes port-tooltip-fade-in {
          from { opacity: 0; transform: translateX(-4px); }
          to   { opacity: 1; transform: translateX(0); }
        }
        .port-tooltip {
          animation: port-tooltip-fade-in 0.12s ease-out;
        }
      `}</style>

      {/* ── Port hover tooltip ────────────────────────────────────── */}
      {portTooltip && (
        <div
          className="fixed z-[99999] pointer-events-none port-tooltip"
          style={{ left: portTooltip.x, top: portTooltip.y }}
        >
          <div
            className="bg-[rgba(18,18,22,0.95)] backdrop-blur-md border border-white/10 rounded-lg px-3 py-2 shadow-xl"
            style={{ minWidth: 140, maxWidth: 260, transform: 'translateY(-50%)' }}
          >
            <div className="text-[9px] uppercase tracking-wider text-white/40 font-semibold mb-1.5">
              {portTooltip.side === 'input' ? 'Can receive from:' : 'Can connect to:'}
            </div>
            <div className="flex flex-col gap-1">
              {portTooltip.nodes.map((label) => (
                <div
                  key={label}
                  className="text-[10px] text-white/70 leading-tight truncate"
                >
                  {label}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(WorkflowNode);
