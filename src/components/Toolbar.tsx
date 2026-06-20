import { useWorkflowStore } from '../store/workflowStore';
import { ExecutionStatus, MvsNodeType } from '../types';

// ─── Toolbar ───────────────────────────────────────────────────────────────────

interface ToolbarProps {
  onToggleConsole?: () => void;
  showConsole?: boolean;
}

export default function Toolbar({ onToggleConsole, showConsole = false }: ToolbarProps) {
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const setWorkflowName = useWorkflowStore((s) => s.setWorkflowName);
  const isConnected = useWorkflowStore((s) => s.isConnected);
  const saveWorkflow = useWorkflowStore((s) => s.saveWorkflow);
  const loadWorkflow = useWorkflowStore((s) => s.loadWorkflow);
  const closeProject = useWorkflowStore((s) => s.closeProject);
  const globalStatus = useWorkflowStore((s) => s.globalStatus);

  return (
    <div className="h-12 w-full glass-dark border-b border-surface-border/50 flex items-center px-4 gap-4 z-50 select-none">
      {/* ── Left: Back + Logo ──────────────────────────────────────── */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Back to Projects */}
        <button
          onClick={closeProject}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-white/40 hover:text-white/70 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Back to Projects"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div className="relative">
          <span className="text-lg">🎬</span>
          <div
            className="absolute inset-0 blur-md opacity-30"
            style={{ background: 'radial-gradient(circle, #00E5FF, transparent)' }}
          />
        </div>
        <span
          className="text-[13px] font-bold tracking-wide bg-clip-text text-transparent"
          style={{
            backgroundImage: 'linear-gradient(135deg, #00E5FF, #FF0080)',
          }}
        >
          Music Video Studio
        </span>
      </div>

      {/* ── Separator ─────────────────────────────────────────────── */}
      <div className="w-px h-6 bg-surface-border/50" />

      {/* ── Center: Workflow name ─────────────────────────────────── */}
      <div className="flex-1 flex justify-center">
        <input
          type="text"
          value={workflowName}
          onChange={(e) => setWorkflowName(e.target.value)}
          className="bg-transparent text-center text-[12px] text-white/60 font-medium
                     border-b border-transparent hover:border-surface-border
                     focus:border-accent-cyan/40 focus:text-white/80
                     outline-none px-4 py-1 rounded-sm
                     transition-all duration-200 max-w-[280px] w-full"
          spellCheck={false}
        />
      </div>

      {/* ── Right: Actions ────────────────────────────────────────── */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Connection indicator */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium transition-all duration-300 ${
            isConnected
              ? 'bg-accent-green/10 text-accent-green border border-accent-green/20'
              : 'bg-red-500/10 text-red-400 border border-red-500/20'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isConnected ? 'bg-accent-green animate-pulse' : 'bg-red-400'
            }`}
          />
          {isConnected ? 'Connected' : 'Disconnected'}
        </div>

        {/* Separator */}
        <div className="w-px h-5 bg-surface-border/40" />

        {/* Group selected */}
        <button
          onClick={() => {
            const store = useWorkflowStore.getState();
            const selectedIds = store.nodes.filter(n => n.selected).map(n => n.id);
            if (selectedIds.length >= 2) {
              store.createGroup(selectedIds);
            }
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-accent-pink/60 hover:text-accent-pink/80 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Group selected nodes (Ctrl+G)"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h2M4 12h2m-2 6h2M8 4v16m4-16v16m4-16v16m4-12h2m-2-6h2m-2 12h2M8 12h8" />
          </svg>
        </button>

        {/* Auto Arrange — topological sort layout */}
        <button
          onClick={() => {
            const store = useWorkflowStore.getState();
            const { nodes, edges } = store;
            if (nodes.length === 0) return;

            store.pushUndoSnapshot();

            // ── Build dependency graph ─────────────────────────────
            const inDegree = new Map<string, number>();
            const adjacency = new Map<string, string[]>();
            for (const node of nodes) {
              inDegree.set(node.id, 0);
              adjacency.set(node.id, []);
            }
            for (const edge of edges) {
              adjacency.get(edge.source)?.push(edge.target);
              inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
            }

            // ── Kahn's algorithm for topological sort ─────────────
            const queue: string[] = [];
            for (const [id, deg] of inDegree) {
              if (deg === 0) queue.push(id);
            }

            const layers: string[][] = [];
            const nodeLayer = new Map<string, number>();

            while (queue.length > 0) {
              const currentLayer = [...queue];
              layers.push(currentLayer);
              queue.length = 0;

              for (const nodeId of currentLayer) {
                nodeLayer.set(nodeId, layers.length - 1);
                for (const child of (adjacency.get(nodeId) || [])) {
                  const deg = (inDegree.get(child) || 1) - 1;
                  inDegree.set(child, deg);
                  if (deg === 0) queue.push(child);
                }
              }
            }

            // Assign any remaining disconnected / cyclic nodes
            for (const node of nodes) {
              if (!nodeLayer.has(node.id)) {
                nodeLayer.set(node.id, 0);
                if (layers.length === 0) layers.push([]);
                if (!layers[0].includes(node.id)) layers[0].push(node.id);
              }
            }

            // ── Sort within each layer by original Y to preserve vertical order ──
            for (const layer of layers) {
              layer.sort((a, b) => {
                const na = nodes.find(n => n.id === a);
                const nb = nodes.find(n => n.id === b);
                return (na?.position.y || 0) - (nb?.position.y || 0);
              });
            }

            // ── Apply positions ───────────────────────────────────
            const spacingX = 380;
            const spacingY = 320;
            const startX = 80;
            const startY = 80;

            for (let layerIdx = 0; layerIdx < layers.length; layerIdx++) {
              const layer = layers[layerIdx];
              for (let nodeIdx = 0; nodeIdx < layer.length; nodeIdx++) {
                const nodeId = layer[nodeIdx];
                const newPos = {
                  x: startX + layerIdx * spacingX,
                  y: startY + nodeIdx * spacingY,
                };
                store.onNodesChange([{
                  type: 'position',
                  id: nodeId,
                  position: newPos,
                  dragging: false,
                }]);
              }
            }
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-accent-amber/60 hover:text-accent-amber/80 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Auto-arrange nodes by dependency flow (topological sort)"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
          </svg>
          Arrange
        </button>

        {/* Auto Wire Cover Workflow */}
        <button
          onClick={() => {
            const store = useWorkflowStore.getState();
            const { addNode } = store;

            // Create nodes in a nice layout
            const ytPos = { x: 100, y: 250 };
            const genrePos = { x: 100, y: 450 };
            const lyricsExtPos = { x: 100, y: 50 };
            const acePos = { x: 500, y: 200 };
            const savePos = { x: 900, y: 100 };
            const previewPos = { x: 900, y: 350 };

            addNode(MvsNodeType.YOUTUBE_DOWNLOADER, ytPos);
            addNode(MvsNodeType.GENRE_PROMPT, genrePos);
            addNode(MvsNodeType.LYRICS_EXTRACTOR, lyricsExtPos);
            addNode(MvsNodeType.ACE_COVER_GENERATOR, acePos);
            addNode(MvsNodeType.SAVE_AUDIO, savePos);
            addNode(MvsNodeType.PREVIEW_AUDIO, previewPos);

            // Read back the newly created nodes (last 6)
            const newNodes = useWorkflowStore.getState().nodes;
            const yt = newNodes[newNodes.length - 6];
            const genre = newNodes[newNodes.length - 5];
            const lyricsExt = newNodes[newNodes.length - 4];
            const ace = newNodes[newNodes.length - 3];
            const save = newNodes[newNodes.length - 2];
            const preview = newNodes[newNodes.length - 1];

            if (!yt || !genre || !lyricsExt || !ace || !save || !preview) return;

            const { onConnect } = store;
            // YT audio → ACE Cover audio
            onConnect({ source: yt.id, sourceHandle: 'audio_out__AUDIO', target: ace.id, targetHandle: 'audio_in__AUDIO' });
            // YT audio → Lyrics Extractor (vocals extraction)
            onConnect({ source: yt.id, sourceHandle: 'audio_out__AUDIO', target: lyricsExt.id, targetHandle: 'audio_in__AUDIO' });
            // Genre Prompt → ACE Cover prompt
            onConnect({ source: genre.id, sourceHandle: 'text_out__TEXT', target: ace.id, targetHandle: 'prompt_in__TEXT' });
            // Lyrics Extractor text → ACE Cover lyrics
            onConnect({ source: lyricsExt.id, sourceHandle: 'text_out__TEXT', target: ace.id, targetHandle: 'lyrics_in__TEXT' });
            // ACE Cover → Save Audio
            onConnect({ source: ace.id, sourceHandle: 'audio_out__AUDIO', target: save.id, targetHandle: 'audio_in__AUDIO' });
            // ACE Cover → Preview Audio
            onConnect({ source: ace.id, sourceHandle: 'audio_out__AUDIO', target: preview.id, targetHandle: 'audio_in__AUDIO' });
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-accent-lime/60 hover:text-accent-lime/80 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Auto-wire YouTube Downloader → Lyrics Extractor → ACE Cover workflow"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </button>

        {/* Export as JSON file */}
        <button
          onClick={() => {
            const store = useWorkflowStore.getState();
            const payload = JSON.stringify({
              version: 1,
              workflowName: store.workflowName,
              nodes: store.nodes,
              edges: store.edges,
            }, null, 2);
            const blob = new Blob([payload], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${store.workflowName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'workflow'}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-accent-lime/60 hover:text-accent-lime/80 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Export workflow as JSON file"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export
        </button>

        {/* Clear All Nodes */}
        <button
          onClick={() => {
            const store = useWorkflowStore.getState();
            if (store.nodes.length === 0) return;
            if (window.confirm('Clear all nodes and edges? This can be undone with Ctrl+Z.')) {
              store.clearAllNodes();
            }
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-red-400/60 hover:text-red-400/80 hover:bg-red-500/10
                     active:scale-[0.96] transition-all duration-150"
          title="Clear all nodes and edges from the canvas"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
          Clear
        </button>

        {/* Import from JSON file */}
        <button
          onClick={() => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            input.onchange = (e) => {
              const file = (e.target as HTMLInputElement).files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = (evt) => {
                const content = evt.target?.result as string;
                try {
                  const parsed = JSON.parse(content);
                  if (!parsed.nodes || !parsed.edges) {
                    alert('Invalid workflow file.');
                    return;
                  }
                  const store = useWorkflowStore.getState();
                  store.pushUndoSnapshot();
                  store.importWorkflowFromJson(parsed);
                } catch {
                  alert('Invalid JSON file.');
                }
              };
              reader.readAsText(file);
            };
            input.click();
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-white/50 hover:text-white/80 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Import workflow from JSON file"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          Import
        </button>

        {/* Backend Console toggle */}
        <button
          onClick={() => onToggleConsole?.()}
          className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     active:scale-[0.96] transition-all duration-150 ${
            showConsole
              ? 'text-accent-cyan bg-accent-cyan/10 border border-accent-cyan/20'
              : 'text-white/50 hover:text-white/80 hover:bg-surface/60'
          }`}
          title="Toggle backend console (Ctrl+`)"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          Console
        </button>

        {/* Validation toggle */}
        <button
          onClick={() => {
            // We use a custom event to toggle the validation panel in Canvas
            window.dispatchEvent(new CustomEvent('mvs-toggle-validation'));
          }}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                     text-accent-amber/60 hover:text-accent-amber/80 hover:bg-surface/60
                     active:scale-[0.96] transition-all duration-150"
          title="Validate workflow (Ctrl+Shift+V)"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Validate
        </button>

        {/* Save */}
        <ToolbarButton
          icon={
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
            </svg>
          }
          label="Save"
          onClick={saveWorkflow}
        />

        {/* Load */}
        <ToolbarButton
          icon={
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
          }
          label="Load"
          onClick={loadWorkflow}
        />

        {/* Separator */}
        <div className="w-px h-5 bg-surface-border/40" />

        {/* Queue Workflow */}
        <button
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg
                     bg-accent-cyan/15 border border-accent-cyan/30
                     text-accent-cyan text-[11px] font-semibold
                     hover:bg-accent-cyan/25 hover:border-accent-cyan/50 hover:shadow-lg hover:shadow-accent-cyan/10
                     active:scale-[0.97]
                     transition-all duration-200
                     disabled:opacity-40 disabled:cursor-not-allowed"
          disabled={globalStatus === 'running' || globalStatus === 'queued'}
          onClick={async () => {
            const { nodes, edges, setGlobalStatus, setNodeExecutionState } = useWorkflowStore.getState();
            console.log('[Toolbar] Starting workflow compilation & execution.');

            // ── Helper: find first matching node type ────────────────
            const findNode = (...types: string[]) => nodes.find(n => n.type != null && types.includes(n.type));

            // ── Helper: find nodes connected to a specific input port ─
            const findConnectedSource = (targetId: string, targetHandle: string) => {
              const edge = edges.find(e => e.target === targetId && e.targetHandle === targetHandle);
              if (!edge) return null;
              return nodes.find(n => n.id === edge.source) ?? null;
            };

            // ── Helper: check if a specific node type is the image source for I2V ─
            const isImageSourceType = (targetId: string, ...types: string[]) => {
              const src = findConnectedSource(targetId, 'image_in__IMAGE');
              return src != null && src.type != null && types.includes(src.type);
            };

            // ── Helper: find YouTube dowloader feeding a generator's audio_in ─
            const findYtAudioSource = (targetId: string) => {
              const src = findConnectedSource(targetId, 'audio_in__AUDIO');
              return src?.type === 'youtube_downloader' ? src : null;
            };

            // ── Locate root nodes ────────────────────────────────────
            const aceCoverNode = findNode('ace_cover_generator');
            const conceptNode = findNode('visual_concept_generator');
            const t2vNode = findNode('t2v_generator');
            const sceneVideoNode = findNode('scene_video_generator');
            const sceneImageNode = findNode('scene_image_generator');
            const charSheetNode = findNode('character_sheet_generator');
            const ytDownloaderNode = findNode('youtube_downloader');

            // ── Detect if a character_sheet or scene_image gen is feeding the I2V ─
            const i2vImageGenAttached = sceneVideoNode
              ? isImageSourceType(sceneVideoNode.id, 'character_sheet_generator', 'scene_image_generator')
              : false;

            if (!aceCoverNode && !conceptNode && !t2vNode && !sceneVideoNode && !sceneImageNode && !charSheetNode && !ytDownloaderNode) {
              alert('No executable nodes found. Add at least one generator node (ACE Cover, T2V, I2V, Image Gen, etc.) to your canvas.');
              return;
            }

            setGlobalStatus(ExecutionStatus.QUEUED);

            try {
              const { comfyui } = await import('../services/comfyuiApi');

              // ────────────────────────────────────────────────────────────
              // 1. ACE Cover Generator
              // ────────────────────────────────────────────────────────────
              if (aceCoverNode) {
                const loadAudioNode = findNode('load_audio', 'prompt_audio_loader');
                const ytAudioNode = findYtAudioSource(aceCoverNode.id);
                const lyricsNode = findNode('lyrics');
                const genreNode = findNode('genre_prompt');

                setNodeExecutionState(aceCoverNode.id, { status: ExecutionStatus.RUNNING, progress: 10 });
                const { buildAceCoverWorkflow } = await import('../workflows/aceWorkflowBuilder');

                // Priority: YT downloader file > load_audio file > default
                let audioFile = String(loadAudioNode?.data.fileName || 'input_song.mp3');
                if (ytAudioNode?.data.filePath) {
                  audioFile = String(ytAudioNode.data.filePath);
                } else if (loadAudioNode?.data.fileName) {
                  audioFile = String(loadAudioNode.data.fileName);
                }
                // Check if a Lyrics Extractor is connected to the ACE Cover's lyrics_in
                const lyricsExtractorNode = findConnectedSource(aceCoverNode.id, 'lyrics_in__TEXT');

                // Priority for lyrics: YT downloader auto-fetched > lyrics extractor (restyled) > connected Lyrics node > default
                const lyricsText = String(
                  ytAudioNode?.data.lyrics
                  || (lyricsExtractorNode?.type === 'lyrics_extractor' ? lyricsExtractorNode?.data?.text_out : null)
                  || lyricsNode?.data.lyrics
                  || 'Standard Lyrics'
                );
                // Build genre tags: include custom restyle prompt if available
                let genreTags = String(genreNode?.data.genre || 'pop, vocal');

                // Priority: YT downloader inline restyle > Lyrics Extractor restyle > none
                const restyleStyle = ytAudioNode?.data?.ytRestyleStyle && ytAudioNode.data.ytRestyleStyle !== 'original'
                  ? String(ytAudioNode.data.ytRestyleStyle)
                  : (lyricsExtractorNode?.type === 'lyrics_extractor' && lyricsExtractorNode?.data?.genreStyle && lyricsExtractorNode.data.genreStyle !== 'original'
                    ? String(lyricsExtractorNode.data.genreStyle)
                    : null);
                const restyleCustom = ytAudioNode?.data?.ytRestylePrompt && ytAudioNode.data.ytRestyleStyle === 'custom'
                  ? String(ytAudioNode.data.ytRestylePrompt)
                  : (lyricsExtractorNode?.type === 'lyrics_extractor' && lyricsExtractorNode?.data?.genreStyle === 'custom' && lyricsExtractorNode?.data?.customRestylePrompt
                    ? String(lyricsExtractorNode.data.customRestylePrompt)
                    : null);

                if (restyleCustom) {
                  genreTags += `, ${restyleCustom}`;
                } else if (restyleStyle) {
                  genreTags += `, style: ${restyleStyle}`;
                }

                // ── Batch Restyle Mode ───────────────────────────────────
                // Queue one ACE Cover per selected batch preset, then the primary version
                const batchStyles: string[] = Array.isArray(lyricsExtractorNode?.data?.batchRestyles)
                  ? lyricsExtractorNode.data.batchRestyles
                  : [];

                // Queue batch versions first (if any)
                for (const batchStyle of batchStyles) {
                  const batchTags = genreTags + `, style: ${batchStyle}`;
                  const batchAceParams = {
                    audioFile,
                    lyrics: lyricsText,
                    genrePrompt: batchTags,
                    bpm: Number(aceCoverNode.data.bpm || 120),
                    keyScale: String(aceCoverNode.data.musicalKey || 'C major'),
                    duration: Number(aceCoverNode.data.duration || 60),
                    seed: Number(aceCoverNode.data.seed || -1),
                    steps: Number(aceCoverNode.data.steps || 30),
                    shift: Number(aceCoverNode.data.shift || 5),
                    cfg: Number(aceCoverNode.data.cfg ?? 1),
                    cfgScale: Number(aceCoverNode.data.cfgScale ?? 2),
                    temperature: 0.85,
                    topP: 0.9,
                    topK: 0,
                    minP: 0,
                    sampler: String(aceCoverNode.data.sampler || 'euler'),
                    scheduler: String(aceCoverNode.data.scheduler || 'simple'),
                    denoise: Number(aceCoverNode.data.denoise || 1.0),
                    language: String(lyricsNode?.data.language || 'en'),
                    taskType: 'cover',
                    timeSignature: '4',
                    trackName: 'None',
                    filenamePrefix: `ace_cover/batch_${batchStyle}`,
                  };
                  const batchPrompt = buildAceCoverWorkflow(batchAceParams);
                  const batchRes = await comfyui.queuePrompt(batchPrompt);
                  console.log(`[Toolbar] ACE Cover (batch: ${batchStyle}) queued:`, batchRes.prompt_id);
                }

                const aceParams = {
                  audioFile,
                  lyrics: lyricsText,
                  genrePrompt: genreTags,
                  bpm: Number(aceCoverNode.data.bpm || 120),
                  keyScale: String(aceCoverNode.data.musicalKey || 'C major'),
                  duration: Number(aceCoverNode.data.duration || 60),
                  seed: Number(aceCoverNode.data.seed || -1),
                  steps: Number(aceCoverNode.data.steps || 30),
                  shift: Number(aceCoverNode.data.shift || 5),
                  cfg: Number(aceCoverNode.data.cfg ?? 1),
                  cfgScale: Number(aceCoverNode.data.cfgScale ?? 2),
                  temperature: 0.85,
                  topP: 0.9,
                  topK: 0,
                  minP: 0,
                  sampler: String(aceCoverNode.data.sampler || 'euler'),
                  scheduler: String(aceCoverNode.data.scheduler || 'simple'),
                  denoise: Number(aceCoverNode.data.denoise || 1.0),
                  language: String(lyricsNode?.data.language || 'en'),
                  taskType: 'cover',
                  timeSignature: '4',
                  trackName: 'None',
                  filenamePrefix: 'ace_cover/output',
                };

                const comfyPrompt = buildAceCoverWorkflow(aceParams);
                setNodeExecutionState(aceCoverNode.id, { status: ExecutionStatus.RUNNING, progress: 50 });
                const res = await comfyui.queuePrompt(comfyPrompt);
                console.log('[Toolbar] ACE Cover queued:', res.prompt_id);

                // ── Poll for output audio (up to 10 minutes) ───────────
                (async () => {
                  let completed = false;
                  for (let attempt = 0; attempt < 600; attempt++) {
                    await new Promise((r) => setTimeout(r, 1000));
                    try {
                      const history = await comfyui.getHistory(res.prompt_id);
                      if (history[res.prompt_id]) {
                        const outputs = history[res.prompt_id].outputs;
                        // Look for SaveAudioMP3 output (node "14")
                        const audioOutput = outputs?.["14"];
                        if (audioOutput?.audio?.[0]?.filename) {
                          const filename = audioOutput.audio[0].filename;
                          const subfolder = audioOutput.audio[0].subfolder || '';
                          const type = audioOutput.audio[0].type || 'output';
                          // Fetch the audio file via ComfyUI API
                          const blob = await comfyui.getImage(filename, subfolder, type);
                          let playbackUrl = URL.createObjectURL(blob);
                          let storedFileName = filename;

                          // Try to save to the project folder
                          const projectDir = useWorkflowStore.getState().projectDir;
                          if (projectDir) {
                            try {
                              const { saveAssetToProject, getAssetUrl } = await import('../store/projectsStore');
                              const relativePath = await saveAssetToProject(projectDir, 'audio', filename, blob);
                              playbackUrl = await getAssetUrl(projectDir, relativePath);
                              storedFileName = relativePath;
                              console.log('[Toolbar] ACE Cover audio saved to project folder:', relativePath);
                            } catch (saveErr) {
                              console.warn('[Toolbar] Could not save ACE Cover output to project folder:', saveErr);
                            }
                          }

                          // Set on ACE Cover node for inline playback
                          const updateData = useWorkflowStore.getState().updateNodeData;
                          updateData(aceCoverNode.id, { filePath: playbackUrl, fileName: storedFileName });
                          completed = true;
                          break;
                        }
                      }
                    } catch {
                      // Continue polling
                    }
                    if (completed) break;
                  }
                })();

                setNodeExecutionState(aceCoverNode.id, { status: ExecutionStatus.COMPLETED, progress: 100 });
              }

              // ────────────────────────────────────────────────────────────
              // 2. Visual Concept Generator (Prompt Creator)
              // ────────────────────────────────────────────────────────────
              if (conceptNode) {
                const loadAudioNode = findNode('prompt_audio_loader', 'load_audio');
                const lyricsNode = findNode('lyrics');
                const storyNode = findNode('story_input');

                setNodeExecutionState(conceptNode.id, { status: ExecutionStatus.RUNNING, progress: 15 });
                const { buildPromptCreatorWorkflow } = await import('../workflows/promptCreatorBuilder');

                const promptParams = {
                  audioFilePath: String(loadAudioNode?.data.filePath || ''),
                  fullLyrics: String(lyricsNode?.data.lyrics || ''),
                  storyConcept: String(storyNode?.data.story || ''),
                  themeStyle: String(storyNode?.data.artStyle || 'cinematic'),
                  subjectsAndScenes: String(storyNode?.data.moodBoard || ''),
                  llmModel: 'supergemma4-26b-uncensored-fast-v2-Q4_K_M.gguf',
                  mmprojFile: 'mmproj-BF16.gguf',
                  temperature: Number(conceptNode.data.temperature || 0.3),
                  maxNewTokens: 32000,
                  nCtx: 14848,
                  nGpuLayers: 99,
                  nThreads: 8,
                  language: String(lyricsNode?.data.language || 'en'),
                  minDuration: 4,
                  maxDuration: 10,
                  durationBias: 0.7,
                  durationPreset: 'varied_no_repeat',
                  durationSeed: 11,
                  seed: -1,
                };

                const comfyPrompt = buildPromptCreatorWorkflow(promptParams);
                setNodeExecutionState(conceptNode.id, { status: ExecutionStatus.RUNNING, progress: 50 });
                const res = await comfyui.queuePrompt(comfyPrompt);
                console.log('[Toolbar] Prompt Creator queued:', res.prompt_id);
                setNodeExecutionState(conceptNode.id, { status: ExecutionStatus.COMPLETED, progress: 100 });
              }

              // ────────────────────────────────────────────────────────────
              // 3. Text-to-Video Generator
              // ────────────────────────────────────────────────────────────
              if (t2vNode) {
                const videoSettings = findConnectedSource(t2vNode.id, 'settings_in__SETTINGS');
                const storyInput = findConnectedSource(t2vNode.id, 'text_in__TEXT');
                const audioSource = findConnectedSource(t2vNode.id, 'audio_in__AUDIO');

                setNodeExecutionState(t2vNode.id, { status: ExecutionStatus.RUNNING, progress: 10 });
                const { buildT2VWorkflow } = await import('../workflows/t2vWorkflowBuilder');

                const d = t2vNode.data as Record<string, any>;
                const vs = videoSettings?.data as Record<string, any> | undefined;
                const storyInputData = (storyInput?.data as any) || {};
                const t2vParams = {
                  scenePrompt: String(storyInputData.story || d.prompt || 'Cinematic scene'),
                  audioFilePath: String((audioSource?.data as any)?.filePath || ''),
                  srtFile: '',
                  width: Number(vs?.width || d.width || 768),
                  height: Number(vs?.height || d.height || 512),
                  fps: Number(vs?.fps || 24),
                  seed: Number(d.seed || -1),
                  loraName: String(d.loraName || ''),
                  loraStrength: Number(d.loraStrength || 1.0),
                  cameraMotion: String(d.cameraMotion || 'slow dolly forward'),
                  characterMovement: String(d.characterMovement || ''),
                  frameDuration: Number(d.frameDuration || 97),
                  promptJson: undefined,
                  subjectsAndScenes: String(storyInputData.moodBoard || ''),
                  themeStyle: String(storyInputData.artStyle || 'cinematic'),
                  storyConcept: String(storyInputData.story || ''),
                  srtFilePath: '',
                };

                const comfyPrompt = buildT2VWorkflow(t2vParams);
                setNodeExecutionState(t2vNode.id, { status: ExecutionStatus.RUNNING, progress: 50 });
                const res = await comfyui.queuePrompt(comfyPrompt);
                console.log('[Toolbar] T2V queued:', res.prompt_id);
                setNodeExecutionState(t2vNode.id, { status: ExecutionStatus.COMPLETED, progress: 100 });
              }

              // ────────────────────────────────────────────────────────────
              // 4. Scene Video Generator (I2V)
              // ────────────────────────────────────────────────────────────
              if (sceneVideoNode) {
                const videoSettings = findConnectedSource(sceneVideoNode.id, 'settings_in__SETTINGS');
                const imageSource = findConnectedSource(sceneVideoNode.id, 'image_in__IMAGE');
                const audioSource = findConnectedSource(sceneVideoNode.id, 'audio_in__AUDIO');

                setNodeExecutionState(sceneVideoNode.id, { status: ExecutionStatus.RUNNING, progress: 10 });
                const { buildI2VWorkflow } = await import('../workflows/i2vWorkflowBuilder');

                const svd = sceneVideoNode.data as Record<string, any>;
                const imageSourceData = (imageSource?.data as any) || {};
                const resolvedImagePath = String(imageSourceData.filePath || svd.imagePath || '');

                // ── Build embeddedImageGen if a char_sheet / scene_image gen is attached ─
                let embeddedImageGen = undefined;
                if (i2vImageGenAttached && imageSource) {
                  const igd = imageSource.data as Record<string, any>;
                  const charRef = findConnectedSource(imageSource.id, 'character_in__IMAGE');
                  embeddedImageGen = {
                    prompt: String(igd.description || igd.prompt || 'High quality character image, cinematic lighting'),
                    negativePrompt: String(igd.negativePrompt || 'worst quality, blurry, watermark, text'),
                    width: Number(igd.width || 1024),
                    height: Number(igd.height || 1024),
                    seed: Number(igd.seed || -1),
                    steps: Number(igd.steps || 25),
                    cfg: Number(igd.cfg || 7.0),
                    modelName: String(igd.model || 'sd_xl_base_1.0.safetensors'),
                    loraName: String(igd.loraName || ''),
                    loraStrength: Number(igd.loraStrength || 1.0),
                    characterRefImage: (charRef?.data as any)?.filePath ?? undefined,
                  };
                }

                const i2vParams = {
                  scenePrompt: String(svd.scenePrompt || 'Cinematic scene from approved keyframe'),
                  imagePath: resolvedImagePath,
                  audioFilePath: String((audioSource?.data as any)?.filePath || ''),
                  srtFile: String(svd.srtFile || ''),
                  width: Number((videoSettings?.data as any)?.width || svd.width || 768),
                  height: Number((videoSettings?.data as any)?.height || svd.height || 512),
                  fps: Number((videoSettings?.data as any)?.fps || 24),
                  seed: Number(svd.seed || -1),
                  loraName: String(svd.loraName || ''),
                  loraStrength: Number(svd.loraStrength || 1.0),
                  cameraMotion: String(svd.cameraMotion || 'slow zoom in'),
                  frameDuration: Number(svd.frameDuration || 97),
                  imgCompression: Number(svd.imgCompression || 33),
                  imageMode: 'generate' as const,
                  embeddedImageGen,
                  promptJson: undefined,
                  subjectsAndScenes: String(svd.subjectsAndScenes || ''),
                  themeStyle: String(svd.themeStyle || ''),
                  storyConcept: String(svd.storyConcept || ''),
                };

                const comfyPrompt = buildI2VWorkflow(i2vParams);
                setNodeExecutionState(sceneVideoNode.id, { status: ExecutionStatus.RUNNING, progress: 50 });
                const res = await comfyui.queuePrompt(comfyPrompt);
                console.log('[Toolbar] I2V Scene Video (embedded image gen) queued:', res.prompt_id);
                setNodeExecutionState(sceneVideoNode.id, { status: ExecutionStatus.COMPLETED, progress: 100 });
              }

              // ────────────────────────────────────────────────────────────
              // 5. Standalone Image Generator (skip if already embedded in I2V)
              // ────────────────────────────────────────────────────────────
              const imgGenNode = (sceneImageNode || charSheetNode) && !i2vImageGenAttached
                ? (sceneImageNode || charSheetNode)
                : null;
              if (imgGenNode) {
                const videoSettings = findConnectedSource(imgGenNode.id, 'settings_in__SETTINGS');
                const charRef = findConnectedSource(imgGenNode.id, 'character_in__IMAGE');

                setNodeExecutionState(imgGenNode.id, { status: ExecutionStatus.RUNNING, progress: 10 });
                const { buildImageGenWorkflow } = await import('../workflows/imageGenBuilder');

                const igd = imgGenNode.data as Record<string, any>;
                const imgParams = {
                  prompt: String(igd.description || igd.prompt || 'High quality scene image, cinematic lighting'),
                  negativePrompt: String(igd.negativePrompt || 'worst quality, blurry, watermark, text'),
                  width: Number((videoSettings?.data as any)?.width || igd.width || 1024),
                  height: Number((videoSettings?.data as any)?.height || igd.height || 1024),
                  seed: Number(igd.seed || -1),
                  steps: Number(igd.steps || 25),
                  cfg: Number(igd.cfg || 7.0),
                  modelName: String((videoSettings?.data as any)?.model || igd.model || 'sd_xl_base_1.0.safetensors'),
                  loraName: String(igd.loraName || ''),
                  loraStrength: Number(igd.loraStrength || 1.0),
                  characterRefImage: (charRef?.data as any)?.filePath ?? undefined,
                };

                const comfyPrompt = buildImageGenWorkflow(imgParams);
                setNodeExecutionState(imgGenNode.id, { status: ExecutionStatus.RUNNING, progress: 50 });
                const res = await comfyui.queuePrompt(comfyPrompt);
                console.log('[Toolbar] Image Gen queued:', res.prompt_id);
                setNodeExecutionState(imgGenNode.id, { status: ExecutionStatus.COMPLETED, progress: 100 });
              }

              setGlobalStatus(ExecutionStatus.COMPLETED);
            } catch (err: any) {
              console.error('[Toolbar] Queue error:', err);
              setGlobalStatus(ExecutionStatus.ERROR);
              alert(`Workflow execution failed: ${err.message || err}`);
            }
          }}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 3l14 9-14 9V3z" />
          </svg>
          Queue Workflow
        </button>
      </div>
    </div>
  );
}

// ─── Toolbar button helper ─────────────────────────────────────────────────────

function ToolbarButton({
  icon,
  label,
  onClick,
  disabled = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-[10px] font-medium
                  transition-all duration-150
                  ${
                    disabled
                      ? 'text-white/15 cursor-not-allowed'
                      : 'text-white/50 hover:text-white/80 hover:bg-surface/60 active:scale-[0.96]'
                  }`}
      title={label}
    >
      {icon}
      <span className="hidden lg:inline">{label}</span>
    </button>
  );
}
