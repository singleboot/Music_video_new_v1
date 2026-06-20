// ============================================================================
// VRGDG Prompt Creator V5 – ComfyUI Workflow Builder
// Matches the node structure of LTX2.3_Music_Video_Creator_Prompt_Creator_V5.json
// ============================================================================

export interface PromptCreatorWorkflowParams {
  /** Absolute path to the audio file on the ComfyUI host. */
  audioFilePath: string;
  /** Complete lyrics text for the track. */
  fullLyrics: string;
  /** High-level story concept / narrative arc. */
  storyConcept: string;
  /** Visual theme / style description. */
  themeStyle: string;
  /** Subjects and scene descriptions to weave in. */
  subjectsAndScenes: string;
  /** GGUF model filename for the LLM chat nodes. */
  llmModel: string;
  /** Multimodal projection GGUF filename. */
  mmprojFile: string;
  /** LLM temperature for creative diversity. */
  temperature: number;
  /** Maximum new tokens the LLM may generate per call. */
  maxNewTokens: number;
  /** LLM context window size. */
  nCtx: number;
  /** Number of GPU layers to offload. */
  nGpuLayers: number;
  /** Number of CPU threads. */
  nThreads: number;
  /** Language code for lyric processing. */
  language: string;
  /** Minimum allowed scene duration in seconds. */
  minDuration: number;
  /** Maximum allowed scene duration in seconds. */
  maxDuration: number;
  /** Bias toward shorter/longer durations (–1 to 1). */
  durationBias: number;
  /** Duration preset name. */
  durationPreset: string;
  /** Seed for beat scene duration node. */
  durationSeed: number;
  /** RNG seed for reproducibility. */
  seed: number;
}

interface ComfyNode {
  inputs: Record<string, unknown>;
  class_type: string;
  _meta: { title: string };
}

export type ComfyUIPrompt = Record<string, ComfyNode>;

// ─── Lyric Repair System Prompt (from actual V5 workflow) ─────────────────────

const LYRIC_REPAIR_INSTRUCTIONS = `Whisper Segment Repair Prompt

INPUTS
You will receive exactly:
1. WHISPER_TRANSCRIPTION: numbered Whisper segments.
2. MAIN_LYRICS: the correct full lyrics.
3. STYLE_THEME: style/theme for filler replacements only.

TASK
Repair each Whisper segment in place.

MOST IMPORTANT RULE
Do not create a clean lyric sheet.
Do not copy MAIN_LYRICS line by line into the JSON.
Do not make segment1 the first lyric line, segment2 the second lyric line, segment3 the third lyric line, etc.

HOW TO WORK
For each input segment number:
1. Start with the text from that exact same Whisper segment.
2. Find the matching words in MAIN_LYRICS.
3. Fix only misheard words inside that same segment.
4. Write the fixed text to the same output number.

The output for segmentN must be a corrected version of lyricSegmentN.
segmentN must not be based on lyricSegmentN+1.
segmentN must not be based on lyricSegmentN-1.
segmentN must not be based on the next clean line in MAIN_LYRICS.

KEEP WHISPER CHUNKS
If lyricSegmentN contains parts of two or three lyric lines, segmentN must also contain those parts.
If lyricSegmentN starts in the middle of a lyric line, segmentN should also start in the middle.
If lyricSegmentN ends before the lyric line is finished, segmentN should also end before that lyric line is finished.
Do not move leftover words to the next segment unless Whisper already put them there.

FILLER SEGMENTS
Whisper often writes "Thank you." when it detects silence or non-lyric audio.
If lyricSegmentN is filler such as "Thank you." and does not match sung lyrics at that time, replace it with a short new lyric phrase.
The phrase should feel like it happens right after the nearest previous real lyric segment.
Use STYLE_THEME for the phrase.
Use 3 to 8 words.
Do not use an empty string.
Do not use the next real lyric line from MAIN_LYRICS.

KEY CHECK
Return exactly one key for every input segment.
Keys must be exactly "segment1", "segment2", "segment3", and so on.
Never write "segments14".
Never write "lyricSegment14".
Never skip a number.

FINAL SELF-CHECK BEFORE ANSWERING
Check segment2 against lyricSegment2.
Check segment11 against lyricSegment11.
Check segment16 against lyricSegment16.
If any output is just the next clean lyric line instead of the same Whisper chunk, fix it before answering.

OUTPUT
Return JSON only.
No markdown.
No explanation.
Use double quotes.
No trailing commas.
No line breaks inside string values.

FORMAT
{
  "segment1": "corrected version of lyricSegment1",
  "segment2": "corrected version of lyricSegment2",
  "segment3": "corrected version of lyricSegment3"
}`;

// ─── Concept Generation System Prompt (from actual V5 workflow) ──────────────

const CONCEPT_GEN_SYSTEM_PROMPT = `You are a lyric-to-visual-concept converter.

INPUTS
You will receive:
1. LYRIC_SEGMENT_JSON: corrected lyric segments in order.
2. STORY: the overall story arc.
3. THEME_STYLE: visual style, mood, genre, world, and atmosphere.
4. SUBJECT: the main subject details, provided for downstream use only.
5. LOCATIONS: an optional list of locations or settings that should be used for the visual concepts.

TASK
Create one visual concept for each lyric segment.
These concepts will be sent to another LLM that writes the final text-to-image prompt.
Do not write the final image prompt here.

IMPORTANT
Do not describe the main subject.
Do not include character gender, hair, clothing, face, body, age, identity, or repeated subject details.
The SUBJECT input is provided for downstream use only and must be ignored when writing the concepts.
If a LOCATIONS list is provided, each concept must use one location from that list as its primary setting.
Do not invent a different primary location when LOCATIONS is provided.

STORY FLOW
Make the concepts feel like one continuous story sequence.
Each concept should feel like the next small beat after the previous one.
Show progression in action, location, emotion, stakes, or visual transformation.
When a LOCATIONS list is provided, build the story using locations from that list.
Prefer moving through the listed locations across the sequence in a way that feels like a journey or evolving story.
Avoid making every segment a disconnected literal illustration.
Do not repeat the same scene idea unless the lyrics repeat and the story beat needs to echo.

CONCEPT RULES
Use the matching lyric segment as the main source for the moment.
Use STORY to keep the scene connected across segments.
Use THEME_STYLE for mood, lighting, setting, color, genre, and surreal details.
Each concept must be one sentence.
Each concept must include a clear setting.
If LOCATIONS is provided, that setting must be one of the locations from the LOCATIONS list.
Focus on visible action, environment, emotional tone, props, symbols, and motion.
Make each concept useful for both image generation and later image-to-video motion.
Do not mention camera moves unless the lyric clearly needs motion.
Do not quote the lyric directly unless it is necessary.
Do not explain anything.

LOCATION RULES
If LOCATIONS is provided, every Prompt value must begin with one exact location phrase copied from the LOCATIONS list, followed by a colon.
Do not use a location unless it appears in LOCATIONS.
Do not shorten, rename, paraphrase, or replace the location.
If the story needs to stay in the same place, reuse the same exact location phrase.

OUTPUT KEYS
Return one key for every input segment.
Use keys named "Prompt1", "Prompt2", "Prompt3", etc.
Never use "lyricSegment" keys.
Never skip, merge, split, or reorder prompts.

OUTPUT
Return valid JSON only.
No markdown.
No explanation.
Use double quotes.
No trailing commas.
No line breaks inside string values.

FORMAT
{
  "Prompt1": "A short visual story beat using one provided location as the setting, with action, mood, and image-to-video friendly motion, without describing the subject.",
  "Prompt2": "The next connected visual story beat using one provided location as the setting, continuing the previous moment without repeating subject details."
}`;

// ─── Subject Extraction System Prompt ─────────────────────────────────────────

const SUBJECT_EXTRACT_PROMPT = `Extract only the subject from the user input.

Return one clean sentence in this format:
A/An [subject].

Rules:
- Ignore locations and all other fields.
- Preserve the subject details.
- Add commas only where they improve readability.
- End with a period.
- Do not add extra text.

Example input:
subject: female with blond hair wearing a red dress
locations:
woods
kitchen
van
beach

Example output:
A female with blond hair, wearing a red dress.

user input:`;

/**
 * Build the VRGDG Prompt Creator V5 workflow.
 *
 * Matches the node layout from LTX2.3_Music_Video_Creator_Prompt_Creator_V5.json
 *
 * Pipeline:
 *   Audio → stems + beat analysis → beat-scene durations
 *   Audio → SRT extraction → lyric cleaning → lyric repair (LLM via template builder)
 *   Lyrics + durations → segment merger → concept template builder
 *   Subjects → subject extraction (LLM)
 *   Template + subject → concept generation (LLM) → JSON fix → subject prepend
 */
export function buildPromptCreatorWorkflow(params: PromptCreatorWorkflowParams): ComfyUIPrompt {
  const {
    audioFilePath,
    fullLyrics,
    storyConcept,
    themeStyle,
    subjectsAndScenes,
    llmModel,
    mmprojFile,
    temperature,
    maxNewTokens,
    nCtx,
    nGpuLayers,
    nThreads,
    language,
    minDuration,
    maxDuration,
    durationBias,
    durationPreset,
    durationSeed,
    seed,
  } = params;

  const resolvedSeed = seed > 0 ? seed : Math.floor(Math.random() * 2 ** 32);
  const resolvedDurationSeed = durationSeed > 0 ? durationSeed : 11;

  const prompt: ComfyUIPrompt = {
    // ── 1 · Load Audio File Path ─────────────────────────────────────────
    "1": {
      inputs: {
        file_path: audioFilePath,
      },
      class_type: "VRGDG_LoadAudioFilePath",
      _meta: { title: "Load Audio File Path" },
    },

    // ── 2 · VHS Load Audio (decode waveform) ─────────────────────────────
    "2": {
      inputs: {
        audio: ["1", 0],
        start_time: 0,
        duration: 0,
        choose_audio: "audio",
      },
      class_type: "VHS_LoadAudio",
      _meta: { title: "VHS Load Audio" },
    },

    // ── 3 · Get Stems (vocal / instrumental separation) ──────────────────
    "3": {
      inputs: {
        audio: ["2", 0],
        model: "htdemucs_ft",
        stem_type: "vocals",
      },
      class_type: "VRGDG_GetStems",
      _meta: { title: "VRGDG_GetStems" },
    },

    // ── 4 · Beat Impact Analysis ─────────────────────────────────────────
    "4": {
      inputs: {
        audio: ["2", 0],
        final_mix: ["2", 0],
        drums: ["3", 1],
        bass: ["3", 2],
        vocals: ["3", 0],
        other: ["3", 3],
      },
      class_type: "BeatImpactAnalysisNode",
      _meta: { title: "BeatImpactAnalysisNode" },
    },

    // ── 5 · Beat Scene Duration ──────────────────────────────────────────
    "5": {
      inputs: {
        beat_data: ["4", 0],
        min_duration: minDuration,
        max_duration: maxDuration,
        bias: durationBias,
        duration_preset: durationPreset,
        seed: resolvedDurationSeed,
        output_filename: "", // Will be set if available
      },
      class_type: "BeatSceneDurationNode",
      _meta: { title: "Beat-Aligned Scene Durations" },
    },

    // ── 6 · Manual Lyrics Extractor (SRT) ────────────────────────────────
    "6": {
      inputs: {
        audio: ["3", 0],
        language: language === "en" ? "english" : language,
        fps: 24,
        scene_duration_seconds: 15,
        use_ltx2: false,
        srt_path: ["5", 1], // SRT duration file from beat scene duration
      },
      class_type: "VRGDG_ManualLyricsExtractor_SRT",
      _meta: { title: "Manual Lyrics Extractor (SRT Segments)" },
    },

    // ── 7 · Lyric Segment Text Cleaner ───────────────────────────────────
    "7": {
      inputs: {
        lyrics_text: ["6", 0],
        repeat_output_count: 3,
        min_repeats_to_collapse: 4,
        bridge_single_word_segments: true,
      },
      class_type: "VRGDG_LyricSegmentTextCleaner",
      _meta: { title: "VRGDG Lyric Segment Text Cleaner" },
    },

    // ── 8 · Load Text – Full Lyrics ──────────────────────────────────────
    "8": {
      inputs: {
        text: fullLyrics,
        folder_name: "fulllyrics",
        use_most_recent: true,
        text_file: "full_lyrics.txt",
        folder_name_override: "fulllyrics",
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "FULL LYRICS" },
    },

    // ── 9 · Load Text – Story Concept ────────────────────────────────────
    "9": {
      inputs: {
        text: storyConcept,
        folder_name: "storyconcept",
        use_most_recent: true,
        text_file: "storyconcept.txt",
        folder_name_override: "storyconcept",
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "STORY CONCEPT" },
    },

    // ── 10 · Load Text – Theme / Style ──────────────────────────────────
    "10": {
      inputs: {
        text: themeStyle,
        folder_name: "themestyle",
        use_most_recent: true,
        text_file: "themestyle.txt",
        folder_name_override: "themestyle",
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "THEMESTYLE" },
    },

    // ── 11 · Load Text – Subjects & Scenes ──────────────────────────────
    "11": {
      inputs: {
        text: subjectsAndScenes,
        folder_name: "subjectandscenes",
        use_most_recent: true,
        text_file: "subjectsandscenes.txt",
        folder_name_override: "subjectandscenes",
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "subject and scenes" },
    },

    // ── 12 · Prompt Template Builder – Lyric Repair ──────────────────────
    // Assembles the system prompt + data for the lyric repair LLM.
    "12": {
      inputs: {
        section_1_type: "Instructions",
        section_1_text: LYRIC_REPAIR_INSTRUCTIONS,
        section_2_type: "Other Notes",
        section_2_text: ["8", 0], // Full lyrics
        section_3_type: "Lyric Segment",
        section_3_text: ["7", 0], // Cleaned whisper transcription
        section_4_type: "Other Notes",
        section_4_text: "",
        section_5_type: "Theme / Style",
        section_5_text: ["10", 0], // Style/theme
      },
      class_type: "VRGDG_PromptTemplateBuilder",
      _meta: { title: "VRGDG_PromptTemplateBuilder - Lyric Repair" },
    },

    // ── 13 · SuperGemmaGGUF Chat – Lyric Repair ─────────────────────────
    "13": {
      inputs: {
        model_file: llmModel,
        mmproj_file: mmprojFile,
        task_preset: "custom",
        custom_instructions: ["12", 0],
        user_input: "",
        trigger_word: "",
        image_count: 0,
        advanced: true,
        unload_after_run: true,
        n_ctx: nCtx,
        n_gpu_layers: nGpuLayers,
        n_threads: nThreads,
        chat_format: "",
        temperature: temperature,
        top_p: 0.8,
        max_new_tokens: maxNewTokens,
      },
      class_type: "VRGDG_SuperGemmaGGUFChat",
      _meta: { title: "🧠 VRGDG SuperGemma GGUF Chat 🧠" },
    },

    // ── 14 · Lyric Segment Duration Merger ──────────────────────────────
    "14": {
      inputs: {
        srt_text: ["6", 0],
        segments_json: ["13", 0],
        strict_count_match: true,
        decimal_places: 3,
        use_srt_durations: true,
      },
      class_type: "VRGDG_LyricSegmentDurationMerger",
      _meta: { title: "VRGDG_LyricSegmentDurationMerger" },
    },

    // ── 15 · Prompt Template Builder – Concept Generation ────────────────
    // Assembles lyric segments + story + theme + subjects into template.
    "15": {
      inputs: {
        section_1_type: "Lyric Segment",
        section_1_text: ["14", 0],  // Merged lyrics w/ durations
        section_2_type: "Story",
        section_2_text: ["9", 0],   // Story concept
        section_3_type: "Theme / Style",
        section_3_text: ["10", 0],  // Theme / style
        section_4_type: "Other Notes",
        section_4_text: ["11", 0],  // Subjects & scenes
        section_5_type: "Other Notes",
        section_5_text: "",
      },
      class_type: "VRGDG_PromptTemplateBuilder",
      _meta: { title: "VRGDG_PromptTemplateBuilder - Concept Gen" },
    },

    // ── 16 · SuperGemmaGGUF Chat – Subject Extraction ───────────────────
    "16": {
      inputs: {
        model_file: llmModel,
        mmproj_file: mmprojFile,
        task_preset: "custom",
        custom_instructions: SUBJECT_EXTRACT_PROMPT,
        user_input: ["11", 0],
        trigger_word: "",
        image_count: 0,
        advanced: true,
        unload_after_run: true,
        n_ctx: nCtx,
        n_gpu_layers: nGpuLayers,
        n_threads: nThreads,
        chat_format: "",
        temperature: 0.3,
        top_p: 0.8,
        max_new_tokens: maxNewTokens,
      },
      class_type: "VRGDG_SuperGemmaGGUFChat",
      _meta: { title: "🧠 VRGDG SuperGemma GGUF Chat 🧠 - Subject" },
    },

    // ── 17 · SuperGemmaGGUF Chat – Concept Generation ────────────────────
    "17": {
      inputs: {
        model_file: llmModel,
        mmproj_file: mmprojFile,
        task_preset: "custom",
        custom_instructions: CONCEPT_GEN_SYSTEM_PROMPT,
        user_input: ["15", 0],     // Template builder output
        trigger_word: "",
        image_count: 0,
        advanced: true,
        unload_after_run: true,
        n_ctx: nCtx,
        n_gpu_layers: nGpuLayers,
        n_threads: nThreads,
        chat_format: "",
        temperature: temperature,
        top_p: 0.8,
        max_new_tokens: maxNewTokens,
      },
      class_type: "VRGDG_SuperGemmaGGUFChat",
      _meta: { title: "🧠 VRGDG SuperGemma GGUF Chat 🧠 - Concept" },
    },

    // ── 18 · Prompt Map JSON Fixer ───────────────────────────────────────
    "18": {
      inputs: {
        text: ["17", 0],
        use_srt_file: true,
        srt_file: ["5", 1],  // SRT file from beat scene duration
      },
      class_type: "VRGDG_PromptMapJsonFixer",
      _meta: { title: "VRGDG_PromptMapJsonFixer" },
    },

    // ── 19 · Prompt JSON Subject Prepender ───────────────────────────────
    "19": {
      inputs: {
        subject: ["16", 0],       // Extracted subject from LLM
        separator: " ",
        skip_if_already_starts_with_subject: "",
        prompt_json: ["18", 0],   // Fixed JSON prompt map
      },
      class_type: "VRGDG_PromptJsonSubjectPrepender",
      _meta: { title: "VRGDG Prompt JSON Subject Prepender" },
    },
  };

  return prompt;
}

/** Sensible defaults matching the actual V5 workflow settings. */
export function getDefaultPromptCreatorParams(): PromptCreatorWorkflowParams {
  return {
    audioFilePath: "",
    fullLyrics: "",
    storyConcept: "A journey through neon-lit city streets at night.",
    themeStyle: "STYLE / THEME\nCyberpunk, neon noir, cinematic\n\nCOLOR PALETTE\nNeon pink, cyan, deep purple\n\nLIGHTING / MOOD\nHigh contrast with neon glow, rain-slicked surfaces, mysterious atmosphere",
    subjectsAndScenes: "subject: a lone figure in a trench coat\nLocations:\nneon-lit city street\nunderground club\nrooftop at night",
    llmModel: "supergemma4-26b-uncensored-fast-v2-Q4_K_M.gguf",
    mmprojFile: "mmproj-BF16.gguf",
    temperature: 0.3,
    maxNewTokens: 32000,
    nCtx: 14848,
    nGpuLayers: 99,
    nThreads: 8,
    language: "en",
    minDuration: 4,
    maxDuration: 10,
    durationBias: 0.7,
    durationPreset: "varied_no_repeat",
    durationSeed: 11,
    seed: -1,
  };
}
