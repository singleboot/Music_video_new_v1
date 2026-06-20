import {
  MvsNodeType,
  PortType,
  type NodeRegistration,
} from '../types';
import { NODE_REGISTRY } from './registry';

// ─── Workflow Template types ────────────────────────────────────────────────

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** Nodes with relative positions (offset by drop position). */
  nodes: Array<{
    type: MvsNodeType;
    relativePosition: { x: number; y: number };
  }>;
  /** Edges connecting template nodes by index. */
  edges: Array<{
    sourceNodeIndex: number;
    sourceHandle: string;
    targetNodeIndex: number;
    targetHandle: string;
  }>;
}

// ─── Template definitions ───────────────────────────────────────────────────

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  // ══════════════════════════════════════════════════════════════════════════
  // 1. ACE Cover Generation
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'ace-cover-generation',
    name: 'ACE Cover Generation',
    description: 'Full audio pipeline — load, configure, generate, and save a music cover.',
    icon: '🎶',
    nodes: [
      { type: MvsNodeType.LOAD_AUDIO,           relativePosition: { x: 0,   y: 0   } }, // 0
      { type: MvsNodeType.AUDIO_INFO,            relativePosition: { x: 300, y: 0   } }, // 1
      { type: MvsNodeType.GENRE_PROMPT,          relativePosition: { x: 0,   y: 200 } }, // 2
      { type: MvsNodeType.ACE_COVER_GENERATOR,   relativePosition: { x: 300, y: 200 } }, // 3
      { type: MvsNodeType.SAVE_AUDIO,            relativePosition: { x: 600, y: 100 } }, // 4
      { type: MvsNodeType.LYRICS_EXTRACTOR,      relativePosition: { x: 0,   y: 380 } }, // 5
      { type: MvsNodeType.PREVIEW_AUDIO,         relativePosition: { x: 600, y: 300 } }, // 6
    ],
    edges: [
      // LoadAudio → AudioInfo
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 1, targetHandle: 'audio_in__AUDIO'   },
      // LoadAudio → ACECover (reference audio)
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 3, targetHandle: 'audio_in__AUDIO'   },
      // LoadAudio → LyricsExtractor (vocals extraction)
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 5, targetHandle: 'audio_in__AUDIO'   },
      // GenrePrompt → ACECover
      { sourceNodeIndex: 2, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 3, targetHandle: 'prompt_in__TEXT'    },
      // LyricsExtractor (re-styled text output) → ACECover
      { sourceNodeIndex: 5, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 3, targetHandle: 'lyrics_in__TEXT'    },
      // ACECover → SaveAudio
      { sourceNodeIndex: 3, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 4, targetHandle: 'audio_in__AUDIO'   },
      // ACECover → PreviewAudio
      { sourceNodeIndex: 3, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 6, targetHandle: 'audio_in__AUDIO'   },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 2. Prompt Creator
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'prompt-creator',
    name: 'Prompt Creator',
    description: 'Analyse audio, extract lyrics & beats, then generate per-scene visual prompts.',
    icon: '📝',
    nodes: [
      { type: MvsNodeType.PROMPT_AUDIO_LOADER,        relativePosition: { x: 0,   y: 0   } }, // 0
      { type: MvsNodeType.STEM_SEPARATOR,              relativePosition: { x: 300, y: 0   } }, // 1
      { type: MvsNodeType.BEAT_ANALYSIS,               relativePosition: { x: 600, y: 0   } }, // 2
      { type: MvsNodeType.LYRICS_EXTRACTOR,            relativePosition: { x: 300, y: 200 } }, // 3
      { type: MvsNodeType.STORY_INPUT,                 relativePosition: { x: 0,   y: 400 } }, // 4
      { type: MvsNodeType.VISUAL_CONCEPT_GENERATOR,    relativePosition: { x: 600, y: 300 } }, // 5
      { type: MvsNodeType.PROMPT_PREVIEW,              relativePosition: { x: 900, y: 200 } }, // 6
    ],
    edges: [
      // AudioLoader → StemSeparator
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',       targetNodeIndex: 1, targetHandle: 'audio_in__AUDIO'         },
      // StemSeparator (vocals) → LyricsExtractor
      { sourceNodeIndex: 1, sourceHandle: 'vocals_out__AUDIO',      targetNodeIndex: 3, targetHandle: 'audio_in__AUDIO'         },
      // StemSeparator (drums) → BeatAnalysis
      { sourceNodeIndex: 1, sourceHandle: 'drums_out__AUDIO',       targetNodeIndex: 2, targetHandle: 'audio_in__AUDIO'         },
      // BeatAnalysis beat_data → VisualConceptGenerator
      { sourceNodeIndex: 2, sourceHandle: 'beat_data_out__BEAT_DATA', targetNodeIndex: 5, targetHandle: 'beat_data_in__BEAT_DATA' },
      // BeatAnalysis scene_map → VisualConceptGenerator
      { sourceNodeIndex: 2, sourceHandle: 'scene_map_out__SCENE_MAP', targetNodeIndex: 5, targetHandle: 'scene_map_in__SCENE_MAP' },
      // LyricsExtractor srt → VisualConceptGenerator
      { sourceNodeIndex: 3, sourceHandle: 'srt_out__SRT',           targetNodeIndex: 5, targetHandle: 'srt_in__SRT'             },
      // StoryInput → VisualConceptGenerator
      { sourceNodeIndex: 4, sourceHandle: 'text_out__TEXT',         targetNodeIndex: 5, targetHandle: 'story_in__TEXT'           },
      // VisualConceptGenerator scene_map → PromptPreview
      { sourceNodeIndex: 5, sourceHandle: 'scene_map_out__SCENE_MAP', targetNodeIndex: 6, targetHandle: 'scene_map_in__SCENE_MAP' },
      // VisualConceptGenerator text → PromptPreview
      { sourceNodeIndex: 5, sourceHandle: 'text_out__TEXT',         targetNodeIndex: 6, targetHandle: 'text_in__TEXT'            },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 3. T2V Video Pipeline
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 't2v-video-pipeline',
    name: 'T2V Video Pipeline',
    description: 'Generate a music video from text prompts using a text-to-video model.',
    icon: '🎬',
    nodes: [
      { type: MvsNodeType.VIDEO_SETTINGS,   relativePosition: { x: 0,   y: 0   } }, // 0
      { type: MvsNodeType.STORY_INPUT,       relativePosition: { x: 0,   y: -130 } }, // 1
      { type: MvsNodeType.BROLL_ALLOCATOR,   relativePosition: { x: 0,   y: 200 } }, // 2
      { type: MvsNodeType.T2V_GENERATOR,     relativePosition: { x: 350, y: 100 } }, // 3
      { type: MvsNodeType.VIDEO_PREVIEW,     relativePosition: { x: 650, y: 100 } }, // 4
      { type: MvsNodeType.FINAL_VIDEO,       relativePosition: { x: 650, y: 300 } }, // 5
    ],
    edges: [
      // StoryInput → T2VGenerator (provides required text_in)
      { sourceNodeIndex: 1, sourceHandle: 'text_out__TEXT',          targetNodeIndex: 3, targetHandle: 'text_in__TEXT'             },
      // VideoSettings → T2VGenerator
      { sourceNodeIndex: 0, sourceHandle: 'settings_out__SETTINGS',  targetNodeIndex: 3, targetHandle: 'settings_in__SETTINGS'     },
      // BRollAllocator scene_map → T2VGenerator
      { sourceNodeIndex: 2, sourceHandle: 'scene_map_out__SCENE_MAP', targetNodeIndex: 3, targetHandle: 'scene_map_in__SCENE_MAP'  },
      // T2VGenerator → VideoPreview
      { sourceNodeIndex: 3, sourceHandle: 'video_out__VIDEO',        targetNodeIndex: 4, targetHandle: 'video_in__VIDEO'           },
      // T2VGenerator → FinalVideo
      { sourceNodeIndex: 3, sourceHandle: 'video_out__VIDEO',        targetNodeIndex: 5, targetHandle: 'video_in__VIDEO'           },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 4. I2V Video Pipeline (3-Pass)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'i2v-video-pipeline',
    name: 'I2V Video Pipeline (3-Pass)',
    description: 'Image-to-video pipeline with character sheet, keyframe generation, and review.',
    icon: '🖼️',
    nodes: [
      { type: MvsNodeType.CHARACTER_SHEET_GENERATOR, relativePosition: { x: 0,    y: 0   } },  // 0
      { type: MvsNodeType.CHARACTER_REF_UPLOAD,      relativePosition: { x: 0,    y: -150 } },  // 1
      { type: MvsNodeType.BROLL_ALLOCATOR,           relativePosition: { x: 0,    y: 250 } },  // 2
      { type: MvsNodeType.I2V_PROMPT_BATCH,          relativePosition: { x: 350,  y: 150 } },  // 3
      { type: MvsNodeType.SCENE_IMAGE_GENERATOR,     relativePosition: { x: 700,  y: 150 } },  // 4
      { type: MvsNodeType.IMAGE_REVIEW_GALLERY,      relativePosition: { x: 700,  y: 350 } },  // 5
      { type: MvsNodeType.SCENE_VIDEO_GENERATOR,     relativePosition: { x: 1050, y: 250 } },  // 6
      { type: MvsNodeType.VIDEO_SETTINGS,            relativePosition: { x: 0,    y: 500 } },  // 7
      { type: MvsNodeType.VIDEO_PREVIEW,             relativePosition: { x: 1350, y: 250 } },  // 8
      { type: MvsNodeType.FINAL_VIDEO,               relativePosition: { x: 1350, y: 450 } },  // 9
    ],
    edges: [
      // CharacterSheet → SceneImageGenerator (character ref)
      { sourceNodeIndex: 0, sourceHandle: 'image_out__IMAGE',           targetNodeIndex: 4, targetHandle: 'character_in__IMAGE'       },
      // CharacterRefUpload → SceneImageGenerator (alternative char ref)
      { sourceNodeIndex: 1, sourceHandle: 'image_out__IMAGE',           targetNodeIndex: 4, targetHandle: 'character_in__IMAGE'       },
      // BRollAllocator → I2VPromptBatch
      { sourceNodeIndex: 2, sourceHandle: 'scene_map_out__SCENE_MAP',   targetNodeIndex: 3, targetHandle: 'scene_map_in__SCENE_MAP'   },
      // I2VPromptBatch text → SceneImageGenerator
      { sourceNodeIndex: 3, sourceHandle: 'text_out__TEXT',             targetNodeIndex: 4, targetHandle: 'text_in__TEXT'              },
      // I2VPromptBatch scene_map → SceneImageGenerator
      { sourceNodeIndex: 3, sourceHandle: 'scene_map_out__SCENE_MAP',   targetNodeIndex: 4, targetHandle: 'scene_map_in__SCENE_MAP'   },
      // SceneImageGenerator → ImageReviewGallery
      { sourceNodeIndex: 4, sourceHandle: 'image_out__IMAGE',           targetNodeIndex: 5, targetHandle: 'image_in__IMAGE'           },
      // I2VPromptBatch scene_map → ImageReviewGallery (for scene context)
      { sourceNodeIndex: 3, sourceHandle: 'scene_map_out__SCENE_MAP',   targetNodeIndex: 5, targetHandle: 'scene_map_in__SCENE_MAP'   },
      // ImageReviewGallery → SceneVideoGenerator
      { sourceNodeIndex: 5, sourceHandle: 'image_out__IMAGE',           targetNodeIndex: 6, targetHandle: 'image_in__IMAGE'           },
      // ImageReviewGallery scene_map → SceneVideoGenerator
      { sourceNodeIndex: 5, sourceHandle: 'scene_map_out__SCENE_MAP',   targetNodeIndex: 6, targetHandle: 'scene_map_in__SCENE_MAP'   },
      // VideoSettings → SceneImageGenerator
      { sourceNodeIndex: 7, sourceHandle: 'settings_out__SETTINGS',     targetNodeIndex: 4, targetHandle: 'settings_in__SETTINGS'     },
      // VideoSettings → SceneVideoGenerator
      { sourceNodeIndex: 7, sourceHandle: 'settings_out__SETTINGS',     targetNodeIndex: 6, targetHandle: 'settings_in__SETTINGS'     },
      // SceneVideoGenerator → VideoPreview
      { sourceNodeIndex: 6, sourceHandle: 'video_out__VIDEO',           targetNodeIndex: 8, targetHandle: 'video_in__VIDEO'           },
      // SceneVideoGenerator → FinalVideo
      { sourceNodeIndex: 6, sourceHandle: 'video_out__VIDEO',           targetNodeIndex: 9, targetHandle: 'video_in__VIDEO'           },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 5. New Song Creation (no reference audio)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'new-song-creation',
    name: 'New Song Creation',
    description: 'Create an original song from scratch — use the LLM-powered MVS Prompt node for genre/style, and the Lyrics Creator node to generate lyrics from a concept.',
    icon: '✨',
    nodes: [
      { type: MvsNodeType.MVS_PROMPT,            relativePosition: { x: 0,   y: 0   } }, // 0
      { type: MvsNodeType.LYRICS_CREATOR,         relativePosition: { x: 0,   y: 340 } }, // 1 — increased from 300 (Lyrics Creator is ~450px tall in recipe mode)
      { type: MvsNodeType.ACE_COVER_GENERATOR,    relativePosition: { x: 450, y: 160 } }, // 2 — increased x from 400, y shifted down for centering
      { type: MvsNodeType.SAVE_AUDIO,             relativePosition: { x: 900, y: 50  } }, // 3
      { type: MvsNodeType.PREVIEW_AUDIO,          relativePosition: { x: 900, y: 300 } }, // 4
    ],
    edges: [
      // MVS Prompt → ACE Cover (prompt_in)
      { sourceNodeIndex: 0, sourceHandle: 'text_out__TEXT',        targetNodeIndex: 2, targetHandle: 'prompt_in__TEXT'    },
      // Lyrics Creator → ACE Cover (lyrics_in)
      { sourceNodeIndex: 1, sourceHandle: 'text_out__TEXT',        targetNodeIndex: 2, targetHandle: 'lyrics_in__TEXT'    },
      // ACE Cover → Save Audio
      { sourceNodeIndex: 2, sourceHandle: 'audio_out__AUDIO',      targetNodeIndex: 3, targetHandle: 'audio_in__AUDIO'   },
      // ACE Cover → Preview Audio
      { sourceNodeIndex: 2, sourceHandle: 'audio_out__AUDIO',      targetNodeIndex: 4, targetHandle: 'audio_in__AUDIO'   },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 6. YouTube Downloader Cover Workflow
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'yt-cover-workflow',
    name: 'YT Downloader → Cover',
    description: 'Download a song from YouTube, extract & restyle lyrics, generate an ACE cover, and preview/save.',
    icon: '⚡',
    nodes: [
      { type: MvsNodeType.YOUTUBE_DOWNLOADER,     relativePosition: { x: 0,   y: 250 } }, // 0
      { type: MvsNodeType.GENRE_PROMPT,           relativePosition: { x: 0,   y: 450 } }, // 1
      { type: MvsNodeType.LYRICS_EXTRACTOR,       relativePosition: { x: 0,   y: 50  } }, // 2
      { type: MvsNodeType.ACE_COVER_GENERATOR,    relativePosition: { x: 400, y: 200 } }, // 3
      { type: MvsNodeType.SAVE_AUDIO,             relativePosition: { x: 800, y: 100 } }, // 4
      { type: MvsNodeType.PREVIEW_AUDIO,          relativePosition: { x: 800, y: 350 } }, // 5
    ],
    edges: [
      // YT audio → ACE Cover audio
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 3, targetHandle: 'audio_in__AUDIO'   },
      // YT audio → Lyrics Extractor
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 2, targetHandle: 'audio_in__AUDIO'   },
      // Genre Prompt → ACE Cover prompt
      { sourceNodeIndex: 1, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 3, targetHandle: 'prompt_in__TEXT'    },
      // Lyrics Extractor text → ACE Cover lyrics
      { sourceNodeIndex: 2, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 3, targetHandle: 'lyrics_in__TEXT'    },
      // ACE Cover → Save Audio
      { sourceNodeIndex: 3, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 4, targetHandle: 'audio_in__AUDIO'   },
      // ACE Cover → Preview Audio
      { sourceNodeIndex: 3, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 5, targetHandle: 'audio_in__AUDIO'   },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 6. Full Music Video (Cover → I2V)
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'full-music-video',
    name: 'Full Music Video (Cover → I2V)',
    description: 'Complete end-to-end pipeline: generate a cover, create prompts, and render an I2V music video.',
    icon: '🎥',
    nodes: [
      // ─── ACE Cover nodes (left) ───
      { type: MvsNodeType.LOAD_AUDIO,                relativePosition: { x: 0,    y: 0   } },  // 0
      { type: MvsNodeType.AUDIO_INFO,                 relativePosition: { x: 300,  y: 0   } },  // 1
      { type: MvsNodeType.GENRE_PROMPT,               relativePosition: { x: 0,    y: 200 } },  // 2
      { type: MvsNodeType.ACE_COVER_GENERATOR,        relativePosition: { x: 300,  y: 200 } },  // 3
      { type: MvsNodeType.LYRICS_EXTRACTOR,           relativePosition: { x: 0,    y: 380 } },  // 4
      { type: MvsNodeType.SAVE_AUDIO,                 relativePosition: { x: 600,  y: 100 } },  // 5
      { type: MvsNodeType.PREVIEW_AUDIO,              relativePosition: { x: 600,  y: 300 } },  // 6

      // ─── Prompt Creator nodes (middle) ───
      { type: MvsNodeType.PROMPT_AUDIO_LOADER,        relativePosition: { x: 900,  y: 0   } },  // 7
      { type: MvsNodeType.STEM_SEPARATOR,             relativePosition: { x: 1200, y: 0   } },  // 8
      { type: MvsNodeType.BEAT_ANALYSIS,              relativePosition: { x: 1500, y: 0   } },  // 9
      { type: MvsNodeType.LYRICS_EXTRACTOR,           relativePosition: { x: 1200, y: 200 } },  // 10
      { type: MvsNodeType.STORY_INPUT,                relativePosition: { x: 900,  y: 400 } },  // 11
      { type: MvsNodeType.VISUAL_CONCEPT_GENERATOR,   relativePosition: { x: 1500, y: 300 } },  // 12
      { type: MvsNodeType.PROMPT_PREVIEW,             relativePosition: { x: 1800, y: 200 } },  // 13

      // ─── I2V Pipeline nodes (right) ───
      { type: MvsNodeType.CHARACTER_SHEET_GENERATOR,  relativePosition: { x: 2100, y: 0   } },  // 14
      { type: MvsNodeType.BROLL_ALLOCATOR,            relativePosition: { x: 2100, y: 250 } },  // 15
      { type: MvsNodeType.I2V_PROMPT_BATCH,           relativePosition: { x: 2450, y: 150 } },  // 16
      { type: MvsNodeType.SCENE_IMAGE_GENERATOR,      relativePosition: { x: 2800, y: 150 } },  // 17
      { type: MvsNodeType.IMAGE_REVIEW_GALLERY,       relativePosition: { x: 2800, y: 350 } },  // 18
      { type: MvsNodeType.SCENE_VIDEO_GENERATOR,      relativePosition: { x: 3150, y: 250 } },  // 19
      { type: MvsNodeType.VIDEO_SETTINGS,             relativePosition: { x: 2100, y: 500 } },  // 20
      { type: MvsNodeType.VIDEO_PREVIEW,              relativePosition: { x: 3450, y: 250 } },  // 21
      { type: MvsNodeType.FINAL_VIDEO,                relativePosition: { x: 3450, y: 450 } },  // 22
      { type: MvsNodeType.BROLL_STYLE,                relativePosition: { x: 2100, y: 400 } },  // 23
    ],
    edges: [
      // ─── ACE Cover edges ───
      { sourceNodeIndex: 0,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 1,  targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 0,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 3,  targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 0,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 4,  targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 2,  sourceHandle: 'text_out__TEXT',              targetNodeIndex: 3,  targetHandle: 'prompt_in__TEXT'           },
      { sourceNodeIndex: 4,  sourceHandle: 'text_out__TEXT',              targetNodeIndex: 3,  targetHandle: 'lyrics_in__TEXT'           },
      { sourceNodeIndex: 3,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 5,  targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 3,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 6,  targetHandle: 'audio_in__AUDIO'          },

      // ─── Prompt Creator edges ───
      { sourceNodeIndex: 7,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 8,  targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 8,  sourceHandle: 'vocals_out__AUDIO',           targetNodeIndex: 10, targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 8,  sourceHandle: 'drums_out__AUDIO',            targetNodeIndex: 9,  targetHandle: 'audio_in__AUDIO'          },
      { sourceNodeIndex: 9,  sourceHandle: 'beat_data_out__BEAT_DATA',    targetNodeIndex: 12, targetHandle: 'beat_data_in__BEAT_DATA'  },
      { sourceNodeIndex: 9,  sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 12, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 10, sourceHandle: 'srt_out__SRT',                targetNodeIndex: 12, targetHandle: 'srt_in__SRT'              },
      { sourceNodeIndex: 11, sourceHandle: 'text_out__TEXT',              targetNodeIndex: 12, targetHandle: 'story_in__TEXT'            },
      { sourceNodeIndex: 12, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 13, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 12, sourceHandle: 'text_out__TEXT',              targetNodeIndex: 13, targetHandle: 'text_in__TEXT'             },

      // ─── Prompt Creator → I2V handoff ───
      { sourceNodeIndex: 13, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 15, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 13, sourceHandle: 'text_out__TEXT',              targetNodeIndex: 16, targetHandle: 'text_in__TEXT'             },

      // ─── I2V Pipeline edges ───
      { sourceNodeIndex: 14, sourceHandle: 'image_out__IMAGE',            targetNodeIndex: 17, targetHandle: 'character_in__IMAGE'      },
      // BRollAllocator → BRollStyle → I2VPromptBatch (scene_map pass-through)
      { sourceNodeIndex: 15, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 23, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 23, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 16, targetHandle: 'scene_map_in__SCENE_MAP'  },
      // BRollStyle → VisualConceptGenerator (style config)
      { sourceNodeIndex: 23, sourceHandle: 'style_out__STYLE_CONFIG',     targetNodeIndex: 12, targetHandle: 'style_in__STYLE_CONFIG'   },
      { sourceNodeIndex: 16, sourceHandle: 'text_out__TEXT',              targetNodeIndex: 17, targetHandle: 'text_in__TEXT'             },
      { sourceNodeIndex: 16, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 17, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 17, sourceHandle: 'image_out__IMAGE',            targetNodeIndex: 18, targetHandle: 'image_in__IMAGE'          },
      { sourceNodeIndex: 16, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 18, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 18, sourceHandle: 'image_out__IMAGE',            targetNodeIndex: 19, targetHandle: 'image_in__IMAGE'          },
      { sourceNodeIndex: 18, sourceHandle: 'scene_map_out__SCENE_MAP',    targetNodeIndex: 19, targetHandle: 'scene_map_in__SCENE_MAP'  },
      { sourceNodeIndex: 20, sourceHandle: 'settings_out__SETTINGS',      targetNodeIndex: 17, targetHandle: 'settings_in__SETTINGS'    },
      { sourceNodeIndex: 20, sourceHandle: 'settings_out__SETTINGS',      targetNodeIndex: 19, targetHandle: 'settings_in__SETTINGS'    },
      { sourceNodeIndex: 19, sourceHandle: 'video_out__VIDEO',            targetNodeIndex: 21, targetHandle: 'video_in__VIDEO'          },
      { sourceNodeIndex: 19, sourceHandle: 'video_out__VIDEO',            targetNodeIndex: 22, targetHandle: 'video_in__VIDEO'          },

      // ─── ACE audio → Final Video ───
      { sourceNodeIndex: 3,  sourceHandle: 'audio_out__AUDIO',            targetNodeIndex: 22, targetHandle: 'audio_in__AUDIO'          },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 7. Recipe Parody Cover
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'recipe-parody-cover',
    name: '🍳 Recipe Parody Cover',
    description: 'Create a cooking-song parody cover — use the Lyrics Creator (in Recipe Parody mode) to write a recipe teaching song in the style of a popular tune, then generate an ACE cover. Switch to 🍳 Recipe Parody mode in the Lyrics Creator node!',
    icon: '🍳',
    nodes: [
      { type: MvsNodeType.MVS_PROMPT,            relativePosition: { x: 0,   y: 0   } }, // 0
      { type: MvsNodeType.LYRICS_CREATOR,         relativePosition: { x: 0,   y: 340 } }, // 1 — increased from 280 (Lyrics Creator is ~450px tall in recipe mode)
      { type: MvsNodeType.ACE_COVER_GENERATOR,    relativePosition: { x: 450, y: 160 } }, // 2 — increased x gap, centered between MVS & LC
      { type: MvsNodeType.SAVE_AUDIO,             relativePosition: { x: 900, y: 50  } }, // 3
      { type: MvsNodeType.PREVIEW_AUDIO,          relativePosition: { x: 900, y: 300 } }, // 4
    ],
    edges: [
      // MVS Prompt → ACE Cover (prompt_in)
      { sourceNodeIndex: 0, sourceHandle: 'text_out__TEXT',        targetNodeIndex: 2, targetHandle: 'prompt_in__TEXT'    },
      // Lyrics Creator → ACE Cover (lyrics_in)
      { sourceNodeIndex: 1, sourceHandle: 'text_out__TEXT',        targetNodeIndex: 2, targetHandle: 'lyrics_in__TEXT'    },
      // ACE Cover → Save Audio
      { sourceNodeIndex: 2, sourceHandle: 'audio_out__AUDIO',      targetNodeIndex: 3, targetHandle: 'audio_in__AUDIO'   },
      // ACE Cover → Preview Audio
      { sourceNodeIndex: 2, sourceHandle: 'audio_out__AUDIO',      targetNodeIndex: 4, targetHandle: 'audio_in__AUDIO'   },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // 8. YouTube Recipe → Cover
  // ══════════════════════════════════════════════════════════════════════════
  {
    id: 'yt-recipe-cover',
    name: '▶️ YouTube Recipe → Cover',
    description: 'Download a cooking tutorial from YouTube as reference audio, write a recipe parody song with the Lyrics Creator, then generate an ACE cover. Switch the Lyrics Creator to 🍳 Recipe Parody mode!',
    icon: '🍳',
    nodes: [
      { type: MvsNodeType.YOUTUBE_DOWNLOADER,     relativePosition: { x: 0,   y: 350 } }, // 0 — increased y for more room from MVS above
      { type: MvsNodeType.MVS_PROMPT,             relativePosition: { x: 0,   y: 0   } }, // 1
      { type: MvsNodeType.LYRICS_CREATOR,          relativePosition: { x: 0,   y: 680 } }, // 2 — increased from 550 (Lyrics Creator is ~450px, YT DL is ~180px)
      { type: MvsNodeType.ACE_COVER_GENERATOR,    relativePosition: { x: 450, y: 280 } }, // 3 — increased x gap, centered vertically between YT & LC
      { type: MvsNodeType.SAVE_AUDIO,             relativePosition: { x: 900, y: 150 } }, // 4
      { type: MvsNodeType.PREVIEW_AUDIO,          relativePosition: { x: 900, y: 420 } }, // 5
    ],
    edges: [
      // YouTube audio → ACE Cover (reference audio from the cooking tutorial)
      { sourceNodeIndex: 0, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 3, targetHandle: 'audio_in__AUDIO'   },
      // YT Downloader text (auto-fetched lyrics) → Lyrics Creator ref_lyrics_in (pattern matching)
      { sourceNodeIndex: 0, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 2, targetHandle: 'ref_lyrics_in__TEXT' },
      // MVS Prompt → ACE Cover (prompt_in)
      { sourceNodeIndex: 1, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 3, targetHandle: 'prompt_in__TEXT'    },
      // Lyrics Creator → ACE Cover (lyrics_in)
      { sourceNodeIndex: 2, sourceHandle: 'text_out__TEXT',     targetNodeIndex: 3, targetHandle: 'lyrics_in__TEXT'    },
      // ACE Cover → Save Audio
      { sourceNodeIndex: 3, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 4, targetHandle: 'audio_in__AUDIO'   },
      // ACE Cover → Preview Audio
      { sourceNodeIndex: 3, sourceHandle: 'audio_out__AUDIO',   targetNodeIndex: 5, targetHandle: 'audio_in__AUDIO'   },
    ],
  },
];

// ─── Helper: find compatible nodes for a given port ─────────────────────────

export function getCompatibleNodes(
  portType: PortType,
  direction: 'input' | 'output',
): NodeRegistration[] {
  const results: NodeRegistration[] = [];

  for (const reg of Object.values(NODE_REGISTRY)) {
    const ports = direction === 'output' ? reg.inputs : reg.outputs;
    if (ports.some((p) => p.type === portType)) {
      results.push(reg);
    }
  }

  return results;
}
