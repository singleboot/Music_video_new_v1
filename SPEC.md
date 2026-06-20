# Music Video Generator - Node-Based Audio/Visual Workflow

## Project Overview

**Project Name:** Music Video Studio  
**Type:** Node-based visual programming interface for AI-powered music video generation  
**Core Functionality:** A ComfyUI-style workflow editor specialized for creating AI music covers and generating synchronized music visualizations/videos using ACE Step 1.5 audio model  
**Target Users:** Musicians, content creators, video producers, AI artists

---

## Visual & Rendering Specification

### Color Palette
- **Background:** Deep charcoal `#0D0D0D` with subtle noise texture
- **Canvas:** Dark slate `#141414` with grid pattern
- **Primary Accent:** Electric cyan `#00E5FF`
- **Secondary Accent:** Magenta pink `#FF0080`
- **Tertiary:** Warm amber `#FFB300`
- **Node Backgrounds:** `#1E1E1E` with `#2A2A2A` borders
- **Text Primary:** `#FFFFFF`
- **Text Secondary:** `#888888`
- **Connection wires:** Gradient from output port color to input port color

### Typography
- **Font Family:** "JetBrains Mono" for node labels and values, "Inter" for UI text
- **Node Title:** 13px JetBrains Mono semibold
- **Node Fields:** 12px JetBrains Mono regular
- **UI Labels:** 11px Inter medium

### Layout
- **Left Panel:** Node palette (250px width)
- **Center:** Canvas with pan/zoom (remaining width)
- **Right Panel:** Properties inspector (300px, collapsible)
- **Bottom Bar:** Timeline/video preview (200px height, collapsible)
- **Top Bar:** Toolbar with playback controls, export options

### Visual Style
- Dark mode only
- Subtle glassmorphism on floating panels
- Glowing effects on active connections
- Smooth node drag animations
- Connection wires with animated particles when active

---

## Workflow Specification

### Node Categories

#### 1. Audio Input Nodes
- **Audio Source** - Load audio file (MP3, WAV, FLAC)
- **Text Prompt** - Lyrics/text input for audio generation
- **Style Prompt** - Musical style description (genre, mood, instruments)

#### 2. ACE Step 1.5 Nodes
- **Audio Generator** - Main ACE Step 1.5 model node
  - Inputs: prompt, duration, musical_key, guidance_scale, lyrics, language
  - Parameters: shift, seed, steps
  - Output: Audio buffer
- **Audio To Video** - Convert audio to video format

#### 3. Visualization Nodes
- **Waveform Visualizer** - Audio waveform animation
- **Spectrum Analyzer** - Frequency spectrum display
- **Particle Emitter** - Beat-synced particle effects
- **3D Scene** - Three.js 3D scene with audio reactivity

#### 4. Video Output Nodes
- **Video Export** - Final video rendering
- **Preview** - Real-time preview window

### ACE Step 1.5 Workflow Parameters
```
duration: 30-300 seconds
prompt: string (required)
lyrics: string (optional, for singing)
musical_key: "C major" | "E minor" | etc.
guidance_scale: 0.0-1.0 (default 0.85)
language: "en" | "auto"
shift: 1.0-10.0 (default 3.0)
steps: 10-100 (default 50)
seed: number (optional, random if not set)
```

---

## Node Connection System

### Port Types (with colors)
- **Audio** - `#00E5FF` (cyan)
- **Text** - `#FFB300` (amber)
- **Image** - `#FF0080` (magenta)
- **Video** - `#00FF88` (green)
- **Number** - `#888888` (gray)
- **Boolean** - `#AA88FF` (purple)

### Connection Rules
- Ports only connect to compatible types
- Multiple inputs allowed per node
- Single output can connect to multiple inputs
- Drag from output port to input port to connect
- Click connection to delete

---

## Canvas Interaction

### Mouse Controls
- **Left click + drag on canvas:** Pan view
- **Scroll wheel:** Zoom in/out
- **Left click + drag on node:** Move node
- **Double click on node:** Open properties panel
- **Right click:** Context menu (add node, delete, duplicate)
- **Shift + drag from port:** Create connection

### Keyboard Shortcuts
- **Ctrl + S:** Save workflow
- **Ctrl + Z:** Undo
- **Ctrl + Shift + Z:** Redo
- **Delete:** Remove selected node
- **Space:** Toggle preview playback

---

## UI Components

### Node Palette (Left Panel)
- Collapsible categories
- Drag nodes to canvas
- Search filter at top
- Node icons with category colors

### Canvas (Center)
- Infinite pan/zoom canvas
- Grid background with scale indicators
- Minimap in bottom-right corner
- Selection box for multi-select

### Properties Panel (Right)
- Shows selected node properties
- Real-time parameter editing
- Node documentation tooltip

### Preview Panel (Bottom)
- Video/audio preview
- Playback controls (play, pause, seek)
- Timeline scrubber
- Volume control
- Full-screen toggle

### Toolbar (Top)
- Workflow name (editable)
- Save/Load buttons
- Undo/Redo
- Run/Generate button
- Settings gear icon
- Dark/Light mode toggle (dark default)

---

## Technical Architecture

### Frontend Stack
- React 18+ with TypeScript
- Vite for bundling
- React Flow for node-based canvas
- Zustand for state management
- Tailwind CSS for styling
- Three.js for 3D visualizations
- Web Audio API for audio playback

### State Structure
```typescript
interface WorkflowState {
  nodes: WorkflowNode[]
  connections: Connection[]
  selectedNodeId: string | null
  zoom: number
  pan: { x: number, y: number }
  isPlaying: boolean
  currentFrame: number
}

interface WorkflowNode {
  id: string
  type: NodeType
  position: { x: number, y: number }
  data: NodeData
}

interface Connection {
  id: string
  sourceNodeId: string
  sourcePort: string
  targetNodeId: string
  targetPort: string
}
```

### Node Types Definition
```typescript
enum NodeType {
  // Input nodes
  VHS_LOAD_AUDIO = 'vhs_load_audio',       // Load audio file
  AUDIO_INFO = 'audio_info',               // Extract audio metadata (BPM, key)
  APEX_PROMPT_PRESET = 'apex_prompt_preset', // Preset style prompts
  
  // Model nodes  
  CHECKPOINT_LOADER = 'checkpoint_loader',   // Load ACE model checkpoint
  MODEL_SAMPLING = 'model_sampling',         // ModelSamplingAuraFlow (shift control)
  
  // Latent nodes
  VAE_ENCODE_AUDIO = 'vae_encode_audio',     // Encode audio to latent
  VAE_DECODE_AUDIO = 'vae_decode_audio',     // Decode latent to audio
  
  // Sampling nodes
  RANDOM_NOISE = 'random_noise',             // Random noise for sampling
  K_SAMPLER_SELECT = 'k_sampler_select',    // Sampler selection (euler, dpmpp, etc)
  BASIC_SCHEDULER = 'basic_scheduler',        // Scheduler with steps/denoise
  ACE_COVER_GUIDER = 'ace_cover_guider',   // ACE cover generation guider
  SAMPLER_CUSTOM_ADVANCED = 'sampler_custom_advanced', // Advanced sampler
  
  // Conditioning nodes
  ACE_TASK_TEXT_ENCODE = 'ace_task_text_encode', // Task + lyrics encoding
  QWEN_VL_PROMPT_ENHANCER = 'qwen_vl_prompt_enhancer', // Style prompt enhancement
  CONDITIONING_ZERO_OUT = 'conditioning_zero_out', // Zero out conditioning
  
  // Debug
  SHOW_TEXT = 'show_text',                   // Debug output
  
  // Output nodes
  SAVE_AUDIO_MP3 = 'save_audio_mp3',       // Save as MP3
  PREVIEW = 'preview'                        // Preview audio
}
```

### ACE Step 1.5 Cover Workflow
The typical ACE Step 1.5 audio cover generation flow:
1. **Load Checkpoint** → loads ace_step_1.5_turbo_aio.safetensors
2. **Load Audio** → source audio for cover
3. **Audio Info** → extracts BPM, key from source
4. **VAE Encode Audio** → encode source to latent representation
5. **QwenVL Prompt Enhancer** → enhance style prompt (e.g., "synth-bass, drum-loop")
6. **ACE Task Text Encode** → encode task (lyrics, BPM, key, duration)
7. **Model Sampling** → apply shift (default 5.0) for flow matching
8. **ACE Cover Guider** → guide the cover generation with CFG
9. **Sampler Custom Advanced** → sample with noise, guider, sampler, sigmas
10. **VAE Decode Audio** → decode latent to audio
11. **Save Audio MP3** → export result

Key parameters:
- `shift`: 1.0-10.0 (default 5.0) - controls flow matching
- `steps`: 10-100 (default 30)
- `cfg_scale`: 0.0-10.0 (default 2.0)
- `temperature`: 0.0-2.0 (default 0.85)
- `duration`: 30-300 seconds
- `seed`: random if not set

---

## Acceptance Criteria

### Core Functionality
1. User can drag nodes from palette onto canvas
2. User can connect nodes by dragging from output to input ports
3. User can configure node parameters in properties panel
4. User can save and load workflows as JSON
5. User can run/generate audio with ACE Step 1.5 node
6. User can preview generated audio/video in preview panel

### Visual Quality
1. Dark theme with specified color palette applied consistently
2. Smooth 60fps canvas interactions
3. Glowing connection wires between compatible ports
4. Animated node hover/selection states
5. Responsive layout on different screen sizes

### Workflow Integrity
1. Invalid connections are prevented (type checking)
2. Deleted nodes remove their connections
3. Workflow state persists across sessions (localStorage)
4. Undo/redo works for all canvas operations

### Export Features
1. Export final video as MP4
2. Export audio as MP3/WAV
3. Export workflow as JSON for sharing