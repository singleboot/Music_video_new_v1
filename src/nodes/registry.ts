import {
  MvsNodeType,
  NodeCategory,
  PortType,
  type NodeRegistration,
  type PortDefinition,
} from '../types';

// ─── Helper factories ───────────────────────────────────────────────────────

function input(id: string, label: string, type: PortType, required = false): PortDefinition {
  return { id: `${id}__${type}`, label, type, required };
}

function output(id: string, label: string, type: PortType): PortDefinition {
  return { id: `${id}__${type}`, label, type };
}

// ─── NODE REGISTRY — single source of truth ─────────────────────────────────

export const NODE_REGISTRY: Record<MvsNodeType, NodeRegistration> = {

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  AUDIO INPUT
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.LOAD_AUDIO]: {
    type: MvsNodeType.LOAD_AUDIO,
    label: 'Load Audio',
    category: NodeCategory.AUDIO_INPUT,
    description: 'Load an audio file from disk or upload.',
    inputs: [],
    outputs: [
      output('audio_out', 'Audio', PortType.AUDIO),
    ],
    defaultData: {
      filePath: '',
      fileName: '',
    },
  },

  [MvsNodeType.AUDIO_INFO]: {
    type: MvsNodeType.AUDIO_INFO,
    label: 'Audio Info',
    category: NodeCategory.AUDIO_INPUT,
    description: 'Display metadata: duration, sample rate, BPM, key.',
    inputs: [
      input('audio_in', 'Audio', PortType.AUDIO, true),
    ],
    outputs: [
      output('audio_out', 'Audio', PortType.AUDIO),
      output('text_out', 'Info Text', PortType.TEXT),
    ],
    defaultData: {
      duration: 0,
      sampleRate: 44100,
      bpm: 120,
      musicalKey: 'C major',
    },
  },

  [MvsNodeType.GENRE_PROMPT]: {
    type: MvsNodeType.GENRE_PROMPT,
    label: 'Genre / Tags Prompt',
    category: NodeCategory.AUDIO_INPUT,
    description: 'Compose a genre/tags prompt string for music generation.',
    inputs: [],
    outputs: [
      output('text_out', 'Prompt', PortType.TEXT),
    ],
    defaultData: {
      genre: 'pop',
      mood: 'upbeat',
      instruments: 'guitar, drums, synth',
      tempo: 'medium',
      customTags: '',
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  MVS PROMPT & TAG  (LLM-powered, replaces GENRE_PROMPT in new pipelines)
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.MVS_PROMPT]: {
    type: MvsNodeType.MVS_PROMPT,
    label: 'MVS Prompt & Tag',
    category: NodeCategory.AUDIO_INPUT,
    description: 'LLM-powered prompt builder. Analyze audio for genre/style/mood, combine with text hints, and generate structured prompts for ACE Cover Generator.',
    inputs: [
      input('audio_in', 'Audio', PortType.AUDIO, false),
      input('text_in', 'Text Hints', PortType.TEXT, false),
    ],
    outputs: [
      output('text_out', 'Structured Prompt', PortType.TEXT),
      output('analysis_out', 'Audio Analysis', PortType.TEXT),
    ],
    defaultData: {
      genreTags: [],
      moodText: '',
      styleHints: '',
      mode: 'text', // 'audio' | 'text' | 'combined'
      creativity: 0.85,
      denoise: 1.0,
      promptDetail: 'balanced', // 'brief' | 'balanced' | 'detailed'
      analysisResult: '',
      text_out: '',
    },
  },

  [MvsNodeType.LYRICS]: {
    type: MvsNodeType.LYRICS,
    label: 'Lyrics',
    category: NodeCategory.AUDIO_INPUT,
    description: 'Input, paste, or receive song lyrics.',
    inputs: [
      input('text_in', 'Lyrics In', PortType.TEXT, false),
    ],
    outputs: [
      output('text_out', 'Lyrics', PortType.TEXT),
    ],
    defaultData: {
      lyrics: '',
      language: 'en',
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  LYRICS CREATOR  (LLM-powered lyrics generation)
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.LYRICS_CREATOR]: {
    type: MvsNodeType.LYRICS_CREATOR,
    label: 'Lyrics Creator',
    category: NodeCategory.AUDIO_INPUT,
    description: 'Generate original song lyrics from a concept/idea using AI (Ollama). Set the mood, genre, structure, and creativity level.',
    inputs: [
      input('text_in', 'Song Idea', PortType.TEXT, false),
      input('ref_lyrics_in', 'Reference Lyrics', PortType.TEXT, false),
    ],
    outputs: [
      output('text_out', 'Lyrics', PortType.TEXT),
    ],
    defaultData: {
      songIdea: '',
      genreStyle: 'pop',
      mood: 'uplifting',
      language: 'en',
      songStructure: 'auto',
      creativity: 0.7,
      lyricsSource: '',
      text_out: '',
      recipeMode: false,
      recipeName: '',
      recipeIngredients: '',
      recipeInstructions: '',
      parodySong: '',
      recipeUrl: '',
      isFetchingRecipe: false,
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  YOUTUBE DOWNLOADER
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.YOUTUBE_DOWNLOADER]: {
    type: MvsNodeType.YOUTUBE_DOWNLOADER,
    label: 'YouTube Downloader',
    category: NodeCategory.AUDIO_INPUT,
    description: 'Download audio from a YouTube video link for reference or cover song generation.',
    inputs: [],
    outputs: [
      output('audio_out', 'Audio', PortType.AUDIO),
      output('text_out', 'Lyrics', PortType.TEXT),
    ],
    defaultData: {
      ytUrl: '',
      filePath: '',
      fileName: '',
      isDownloading: false,
      downloadProgress: '',
      lyrics: '',
      isTrimming: false,
      trimStart: 0,
      trimEnd: 0,
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  ACE STEP 1.5
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.ACE_COVER_GENERATOR]: {
    type: MvsNodeType.ACE_COVER_GENERATOR,
    label: 'ACE Cover Generator',
    category: NodeCategory.ACE_STEP,
    description: 'Generate a full music cover using ACE Step 1.5 model.',
    inputs: [
      input('prompt_in', 'Genre Prompt', PortType.TEXT, true),
      input('lyrics_in', 'Lyrics', PortType.TEXT, true),
      input('audio_in', 'Reference Audio', PortType.AUDIO, false),
    ],
    outputs: [
      output('audio_out', 'Generated Audio', PortType.AUDIO),
    ],
    defaultData: {
      duration: 60,
      steps: 30,
      cfg: 1,
      cfgScale: 2,
      shift: 5,
      temperature: 0.85,
      seed: -1,
      sampler: 'euler',
      scheduler: 'simple',
      denoise: 1.0,
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  AUDIO OUTPUT
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.SAVE_AUDIO]: {
    type: MvsNodeType.SAVE_AUDIO,
    label: 'Save Audio',
    category: NodeCategory.AUDIO_OUTPUT,
    description: 'Save generated audio to disk.',
    inputs: [
      input('audio_in', 'Audio', PortType.AUDIO, true),
    ],
    outputs: [],
    defaultData: {
      outputPath: 'output/',
      filenamePrefix: 'generated_audio',
      format: 'wav',
    },
  },

  [MvsNodeType.PREVIEW_AUDIO]: {
    type: MvsNodeType.PREVIEW_AUDIO,
    label: 'Preview Audio',
    category: NodeCategory.AUDIO_OUTPUT,
    description: 'Play audio in-browser for review.',
    inputs: [
      input('audio_in', 'Audio', PortType.AUDIO, true),
    ],
    outputs: [],
    defaultData: {
      autoPlay: false,
      volume: 0.8,
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  PROMPT CREATOR
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.PROMPT_AUDIO_LOADER]: {
    type: MvsNodeType.PROMPT_AUDIO_LOADER,
    label: 'Prompt Audio Loader',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Load the master audio track or receive it from the generator.',
    inputs: [
      input('audio_in', 'Generated Audio', PortType.AUDIO, false),
    ],
    outputs: [
      output('audio_out', 'Audio', PortType.AUDIO),
    ],
    defaultData: {
      filePath: '',
      fileName: '',
    },
  },

  [MvsNodeType.STEM_SEPARATOR]: {
    type: MvsNodeType.STEM_SEPARATOR,
    label: 'Stem Separator',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Separate audio into vocal, drum, bass, and other stems.',
    inputs: [
      input('audio_in', 'Audio', PortType.AUDIO, true),
    ],
    outputs: [
      output('vocals_out', 'Vocals', PortType.AUDIO),
      output('drums_out', 'Drums', PortType.AUDIO),
      output('bass_out', 'Bass', PortType.AUDIO),
      output('other_out', 'Other', PortType.AUDIO),
    ],
    defaultData: {
      model: 'htdemucs',
      splitMode: '4-stem',
    },
  },

  [MvsNodeType.BEAT_ANALYSIS]: {
    type: MvsNodeType.BEAT_ANALYSIS,
    label: 'Beat Analysis',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Detect beats, BPM, time-signature, and scene boundaries.',
    inputs: [
      input('audio_in', 'Audio', PortType.AUDIO, true),
    ],
    outputs: [
      output('beat_data_out', 'Beat Data', PortType.BEAT_DATA),
      output('scene_map_out', 'Scene Map', PortType.SCENE_MAP),
    ],
    defaultData: {
      bpmOverride: 0,
      beatSensitivity: 0.5,
      minSceneDuration: 2.0,
    },
  },

  [MvsNodeType.LYRICS_EXTRACTOR]: {
    type: MvsNodeType.LYRICS_EXTRACTOR,
    label: 'Lyrics Extractor',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Transcribe vocal audio to timestamped lyrics via Whisper, API, or local Ollama.',
    inputs: [
      input('audio_in', 'Vocals', PortType.AUDIO, true),
    ],
    outputs: [
      output('srt_out', 'SRT', PortType.SRT),
      output('text_out', 'Full Text', PortType.TEXT),
    ],
    defaultData: {
      provider: 'comfyui_text_generate',
      model: 'gemma4',
      clipModel: 'gemma4_e4b_it_fp8_scaled.safetensors',
      maxLength: 2048,
      language: 'auto',
      wordTimestamps: true,
    },
  },

  [MvsNodeType.LYRICS_RESTYLER]: {
    type: MvsNodeType.LYRICS_RESTYLER,
    label: 'Lyrics Restyler',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Restyle, translate, or batch-generate variations of existing lyrics.',
    inputs: [
      input('text_in', 'Lyrics', PortType.TEXT, true),
    ],
    outputs: [
      output('text_out', 'Restyled Text', PortType.TEXT),
    ],
    defaultData: {
      genreStyle: 'original',
      customRestylePrompt: '',
      model: 'gemma4',
      temperature: 0.7,
      themeHints: '',
      targetLanguage: '',
      romanize: false,
      translatedLyrics: {},
      romanizedLyrics: {},
    },
  },

  [MvsNodeType.STORY_INPUT]: {
    type: MvsNodeType.STORY_INPUT,
    label: 'Story Input',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Provide a narrative arc / story description for the music video.',
    inputs: [],
    outputs: [
      output('text_out', 'Story', PortType.TEXT),
    ],
    defaultData: {
      story: '',
      artStyle: 'cinematic',
      moodBoard: '',
    },
  },

  [MvsNodeType.VISUAL_CONCEPT_GENERATOR]: {
    type: MvsNodeType.VISUAL_CONCEPT_GENERATOR,
    label: 'Visual Concept Generator',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Combine lyrics, beats, and story into per-scene visual prompts via LLM.',
    inputs: [
      input('srt_in', 'SRT', PortType.SRT, true),
      input('beat_data_in', 'Beat Data', PortType.BEAT_DATA, true),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
      input('story_in', 'Story', PortType.TEXT, false),
      input('style_in', 'Style Config', PortType.STYLE_CONFIG, false),
    ],
    outputs: [
      output('scene_map_out', 'Enhanced Scene Map', PortType.SCENE_MAP),
      output('text_out', 'Prompt Batch', PortType.TEXT),
    ],
    defaultData: {
      llmModel: 'gpt-4o',
      temperature: 0.7,
      maxTokensPerScene: 200,
      negativePrompt: 'blurry, low quality, watermark, text',
    },
  },

  [MvsNodeType.PROMPT_PREVIEW]: {
    type: MvsNodeType.PROMPT_PREVIEW,
    label: 'Prompt Preview',
    category: NodeCategory.PROMPT_CREATOR,
    description: 'Review and edit generated per-scene prompts before rendering.',
    inputs: [
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
      input('text_in', 'Prompt Batch', PortType.TEXT, true),
    ],
    outputs: [
      output('scene_map_out', 'Scene Map', PortType.SCENE_MAP),
      output('text_out', 'Prompt Batch', PortType.TEXT),
    ],
    defaultData: {
      editedPrompts: {},
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  B-ROLL
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.BROLL_ALLOCATOR]: {
    type: MvsNodeType.BROLL_ALLOCATOR,
    label: 'B-Roll Allocator',
    category: NodeCategory.BROLL,
    description: 'Mark which scenes should be rendered as B-roll footage.',
    inputs: [
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
    ],
    outputs: [
      output('scene_map_out', 'Scene Map', PortType.SCENE_MAP),
    ],
    defaultData: {
      brollPercentage: 20,
      preferInstrumentals: true,
    },
  },

  [MvsNodeType.BROLL_STYLE]: {
    type: MvsNodeType.BROLL_STYLE,
    label: 'B-Roll Style',
    category: NodeCategory.BROLL,
    description: 'Define visual style and motion for B-roll scenes.',
    inputs: [
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
    ],
    outputs: [
      output('style_out', 'Style Config', PortType.STYLE_CONFIG),
      output('scene_map_out', 'Scene Map', PortType.SCENE_MAP),
    ],
    defaultData: {
      style: 'abstract',
      motionIntensity: 0.6,
      colorPalette: 'match_main',
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  CHARACTER
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.CHARACTER_SHEET_GENERATOR]: {
    type: MvsNodeType.CHARACTER_SHEET_GENERATOR,
    label: 'Character Sheet Generator',
    category: NodeCategory.CHARACTER,
    description: 'Generate character reference sheets for consistent character depiction.',
    inputs: [
      input('text_in', 'Description', PortType.TEXT, true),
    ],
    outputs: [
      output('image_out', 'Character Sheet', PortType.IMAGE),
    ],
    defaultData: {
      characterName: '',
      description: '',
      views: 'front, side, back',
      artStyle: 'realistic',
      seed: -1,
    },
  },

  [MvsNodeType.CHARACTER_REF_UPLOAD]: {
    type: MvsNodeType.CHARACTER_REF_UPLOAD,
    label: 'Character Reference Upload',
    category: NodeCategory.CHARACTER,
    description: 'Upload existing character reference images.',
    inputs: [],
    outputs: [
      output('image_out', 'Reference Image', PortType.IMAGE),
    ],
    defaultData: {
      filePath: '',
      fileName: '',
      characterName: '',
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  VIDEO — T2V
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.VIDEO_SETTINGS]: {
    type: MvsNodeType.VIDEO_SETTINGS,
    label: 'Video Settings',
    category: NodeCategory.VIDEO_T2V,
    description: 'Configure resolution, FPS, duration, and model for video generation.',
    inputs: [],
    outputs: [
      output('settings_out', 'Settings', PortType.SETTINGS),
    ],
    defaultData: {
      width: 1280,
      height: 720,
      fps: 24,
      model: 'wan_2.1',
      quality: 'high',
      guidanceScale: 7.5,
      steps: 30,
      scheduler: 'euler_a',
    },
  },

  [MvsNodeType.T2V_GENERATOR]: {
    type: MvsNodeType.T2V_GENERATOR,
    label: 'Text-to-Video Generator',
    category: NodeCategory.VIDEO_T2V,
    description: 'Generate video clips from text prompts using a T2V model.',
    inputs: [
      input('text_in', 'Prompt Batch', PortType.TEXT, true),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
      input('settings_in', 'Settings', PortType.SETTINGS, true),
      input('audio_in', 'Audio', PortType.AUDIO, false),
    ],
    outputs: [
      output('video_out', 'Video Clips', PortType.VIDEO),
    ],
    defaultData: {
      batchSize: 1,
      seed: -1,
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  VIDEO — I2V
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.I2V_PROMPT_BATCH]: {
    type: MvsNodeType.I2V_PROMPT_BATCH,
    label: 'I2V Prompt Batch',
    category: NodeCategory.VIDEO_I2V,
    description: 'Prepare per-scene prompts optimised for image-to-video generation.',
    inputs: [
      input('text_in', 'Prompt Batch', PortType.TEXT, true),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
    ],
    outputs: [
      output('text_out', 'I2V Prompts', PortType.TEXT),
      output('scene_map_out', 'Scene Map', PortType.SCENE_MAP),
    ],
    defaultData: {
      motionDescriptions: true,
      cameraMotion: 'auto',
    },
  },

  [MvsNodeType.SCENE_IMAGE_GENERATOR]: {
    type: MvsNodeType.SCENE_IMAGE_GENERATOR,
    label: 'Scene Image Generator',
    category: NodeCategory.VIDEO_I2V,
    description: 'Generate a keyframe image for each scene.',
    inputs: [
      input('text_in', 'I2V Prompts', PortType.TEXT, true),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
      input('settings_in', 'Settings', PortType.SETTINGS, true),            input('character_in', 'Character Ref', PortType.IMAGE, false),
          ],
          outputs: [
            output('image_out', 'Scene Images', PortType.IMAGE),
          ],
          defaultData: {
            model: 'flux_dev',
            seed: -1,
            steps: 30,
            cfg: 7.0,
            denoise: 1.0,
          },
        },

  [MvsNodeType.IMAGE_REVIEW_GALLERY]: {
    type: MvsNodeType.IMAGE_REVIEW_GALLERY,
    label: 'Image Review Gallery',
    category: NodeCategory.VIDEO_I2V,
    description: 'Review, approve, or regenerate individual scene keyframe images.',
    inputs: [
      input('image_in', 'Scene Images', PortType.IMAGE, true),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
    ],
    outputs: [
      output('image_out', 'Approved Images', PortType.IMAGE),
      output('scene_map_out', 'Scene Map', PortType.SCENE_MAP),
    ],
    defaultData: {
      approvedScenes: {},
    },
  },

  [MvsNodeType.SCENE_VIDEO_GENERATOR]: {
    type: MvsNodeType.SCENE_VIDEO_GENERATOR,
    label: 'Scene Video Generator',
    category: NodeCategory.VIDEO_I2V,
    description: 'Generate video clips from approved keyframe images (I2V).',
    inputs: [
      input('image_in', 'Approved Images', PortType.IMAGE, true),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, true),
      input('settings_in', 'Settings', PortType.SETTINGS, true),
      input('text_in', 'I2V Prompts', PortType.TEXT, false),
      input('audio_in', 'Audio', PortType.AUDIO, false),
    ],
    outputs: [
      output('video_out', 'Video Clips', PortType.VIDEO),
    ],
    defaultData: {
      model: 'wan_2.1_i2v',
      seed: -1,
      steps: 30,
      cfg: 7.0,
      motionStrength: 0.7,
    },
  },

  // ╔══════════════════════════════════════════════════════════════════════════
  // ║  VIDEO OUTPUT
  // ╚══════════════════════════════════════════════════════════════════════════

  [MvsNodeType.VIDEO_PREVIEW]: {
    type: MvsNodeType.VIDEO_PREVIEW,
    label: 'Video Preview',
    category: NodeCategory.VIDEO_OUTPUT,
    description: 'Preview individual scene video clips before final assembly.',
    inputs: [
      input('video_in', 'Video Clips', PortType.VIDEO, true),
      input('audio_in', 'Audio', PortType.AUDIO, false),
    ],
    outputs: [],
    defaultData: {
      autoPlay: false,
      loop: false,
    },
  },

  [MvsNodeType.FINAL_VIDEO]: {
    type: MvsNodeType.FINAL_VIDEO,
    label: 'Final Video',
    category: NodeCategory.VIDEO_OUTPUT,
    description: 'Assemble all scene clips and audio into the final music video.',
    inputs: [
      input('video_in', 'Video Clips', PortType.VIDEO, true),
      input('audio_in', 'Audio', PortType.AUDIO, true),
      input('srt_in', 'Subtitles', PortType.SRT, false),
      input('scene_map_in', 'Scene Map', PortType.SCENE_MAP, false),
    ],
    outputs: [
      output('video_out', 'Final Video', PortType.VIDEO),
    ],
    defaultData: {
      outputPath: 'output/',
      filenamePrefix: 'music_video',
      format: 'mp4',
      codec: 'h264',
      crossfadeDuration: 0.3,
      burnSubtitles: false,
    },
  },
};

// ─── Utility: get all registrations grouped by category ─────────────────────

export function getRegistrationsByCategory(): Map<NodeCategory, NodeRegistration[]> {
  const map = new Map<NodeCategory, NodeRegistration[]>();
  for (const reg of Object.values(NODE_REGISTRY)) {
    const list = map.get(reg.category) ?? [];
    list.push(reg);
    map.set(reg.category, list);
  }
  return map;
}
