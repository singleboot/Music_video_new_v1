// ─── Port/Handle types with colors ──────────────────────────────────────────

export enum PortType {
  AUDIO = 'AUDIO',
  TEXT = 'TEXT',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  MODEL = 'MODEL',
  CONDITIONING = 'CONDITIONING',
  LATENT = 'LATENT',
  SETTINGS = 'SETTINGS',
  SCENE_MAP = 'SCENE_MAP',
  BEAT_DATA = 'BEAT_DATA',
  SRT = 'SRT',
  STYLE_CONFIG = 'STYLE_CONFIG',
}

export const PORT_COLORS: Record<PortType, string> = {
  [PortType.AUDIO]: '#00E5FF',
  [PortType.TEXT]: '#FFB300',
  [PortType.IMAGE]: '#FF0080',
  [PortType.VIDEO]: '#00FF88',
  [PortType.MODEL]: '#888888',
  [PortType.CONDITIONING]: '#AA88FF',
  [PortType.LATENT]: '#FF6600',
  [PortType.SETTINGS]: '#44AAFF',
  [PortType.SCENE_MAP]: '#FF4444',
  [PortType.BEAT_DATA]: '#88FF44',
  [PortType.SRT]: '#FFAA88',
  [PortType.STYLE_CONFIG]: '#DD88FF',
};

// ─── Port definition for node inputs/outputs ────────────────────────────────

export interface PortDefinition {
  id: string;
  label: string;
  type: PortType;
  /** For inputs only — marks whether the connection is mandatory. */
  required?: boolean;
}

// ─── Node category for palette grouping ─────────────────────────────────────

export enum NodeCategory {
  AUDIO_INPUT = 'Audio Input',
  ACE_STEP = 'ACE Step 1.5',
  AUDIO_OUTPUT = 'Audio Output',
  PROMPT_CREATOR = 'Prompt Creator',
  BROLL = 'B-Roll',
  CHARACTER = 'Character',
  VIDEO_T2V = 'Video — T2V',
  VIDEO_I2V = 'Video — I2V',
  VIDEO_OUTPUT = 'Video Output',
}

export const CATEGORY_ICONS: Record<NodeCategory, string> = {
  [NodeCategory.AUDIO_INPUT]: '🎵',
  [NodeCategory.ACE_STEP]: '🎶',
  [NodeCategory.AUDIO_OUTPUT]: '💾',
  [NodeCategory.PROMPT_CREATOR]: '📝',
  [NodeCategory.BROLL]: '🎞️',
  [NodeCategory.CHARACTER]: '🎨',
  [NodeCategory.VIDEO_T2V]: '🎬',
  [NodeCategory.VIDEO_I2V]: '🎬',
  [NodeCategory.VIDEO_OUTPUT]: '📺',
};

export const CATEGORY_COLORS: Record<NodeCategory, string> = {
  [NodeCategory.AUDIO_INPUT]: '#00E5FF',
  [NodeCategory.ACE_STEP]: '#00E5FF',
  [NodeCategory.AUDIO_OUTPUT]: '#00E5FF',
  [NodeCategory.PROMPT_CREATOR]: '#FFB300',
  [NodeCategory.BROLL]: '#FFB300',
  [NodeCategory.CHARACTER]: '#FF0080',
  [NodeCategory.VIDEO_T2V]: '#00FF88',
  [NodeCategory.VIDEO_I2V]: '#00FF88',
  [NodeCategory.VIDEO_OUTPUT]: '#00FF88',
};

// ─── Node type enum ─────────────────────────────────────────────────────────

export enum MvsNodeType {
  // Audio Input
  LOAD_AUDIO = 'load_audio',
  AUDIO_INFO = 'audio_info',
  GENRE_PROMPT = 'genre_prompt',
  YOUTUBE_DOWNLOADER = 'youtube_downloader',
  LYRICS = 'lyrics',
  // ACE Step
  ACE_COVER_GENERATOR = 'ace_cover_generator',
  // Audio Output
  SAVE_AUDIO = 'save_audio',
  PREVIEW_AUDIO = 'preview_audio',
  // Prompt Creator
  MVS_PROMPT = 'mvs_prompt',
  LYRICS_CREATOR = 'lyrics_creator',
  PROMPT_AUDIO_LOADER = 'prompt_audio_loader',
  STEM_SEPARATOR = 'stem_separator',
  BEAT_ANALYSIS = 'beat_analysis',
  LYRICS_EXTRACTOR = 'lyrics_extractor',
  LYRICS_RESTYLER = 'lyrics_restyler',
  STORY_INPUT = 'story_input',
  VISUAL_CONCEPT_GENERATOR = 'visual_concept_generator',
  PROMPT_PREVIEW = 'prompt_preview',
  // B-Roll
  BROLL_ALLOCATOR = 'broll_allocator',
  BROLL_STYLE = 'broll_style',
  // Character
  CHARACTER_SHEET_GENERATOR = 'character_sheet_generator',
  CHARACTER_REF_UPLOAD = 'character_ref_upload',
  // Video T2V
  VIDEO_SETTINGS = 'video_settings',
  T2V_GENERATOR = 't2v_generator',
  // Video I2V
  I2V_PROMPT_BATCH = 'i2v_prompt_batch',
  SCENE_IMAGE_GENERATOR = 'scene_image_generator',
  IMAGE_REVIEW_GALLERY = 'image_review_gallery',
  SCENE_VIDEO_GENERATOR = 'scene_video_generator',
  // Video Output
  VIDEO_PREVIEW = 'video_preview',
  FINAL_VIDEO = 'final_video',
}

// ─── Node registration entry (used by palette and canvas) ───────────────────

export interface NodeRegistration {
  type: MvsNodeType;
  label: string;
  category: NodeCategory;
  description: string;
  inputs: PortDefinition[];
  outputs: PortDefinition[];
  defaultData: Record<string, any>;
}

// ─── Execution status ───────────────────────────────────────────────────────

export enum ExecutionStatus {
  IDLE = 'idle',
  QUEUED = 'queued',
  RUNNING = 'running',
  COMPLETED = 'completed',
  ERROR = 'error',
}

// ─── Per-node execution state ───────────────────────────────────────────────

export interface NodeExecutionState {
  status: ExecutionStatus;
  progress?: number; // 0-100
  message?: string;
  error?: string;
  outputs?: Record<string, any>;
}

// ─── Node Group for visual clustering ────────────────────────────────────

export interface NodeGroup {
  id: string;
  label: string;
  color: string;
  nodeIds: string[];
  collapsed: boolean;
}

// ─── Project folder types ────────────────────────────────────────────────

/** Standard subfolders inside a project directory. */
export const PROJECT_FOLDERS = {
  AUDIO: 'audio',
  IMAGES: 'images',
  VIDEOS: 'videos',
  PROMPTS: 'prompts',
  LYRICS: 'lyrics',
} as const;

/** Structure of project.json stored in the project folder. */
export interface ProjectFileData {
  version: number;
  id: string;
  name: string;
  createdAt: string;
  lastModifiedAt: string;
  workflowName: string;
  nodes: any[];
  edges: any[];
  assetIndex: Record<string, string[]>;
}

/**
 * A handle + metadata for a folder-based project.
 * The handle is persisted via IndexedDB so the user doesn't need to
 * re-pick the folder every time they close/open the app.
 */
export interface ProjectFolderInfo {
  id: string;
  name: string;
  createdAt: string;
  lastModifiedAt: string;
}

// ─── ComfyUI API types ─────────────────────────────────────────────────────

export interface ComfyUIPromptRequest {
  prompt: Record<string, any>;
  client_id?: string;
}

export interface ComfyUIPromptResponse {
  prompt_id: string;
  number: number;
  node_errors: Record<string, any>;
}

export interface ComfyUIProgress {
  type:
    | 'progress'
    | 'executing'
    | 'execution_start'
    | 'execution_complete'
    | 'execution_error';
  data: {
    node?: string;
    prompt_id?: string;
    value?: number;
    max?: number;
    output?: any;
  };
}
