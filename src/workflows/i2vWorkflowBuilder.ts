// ============================================================================
// LTX 2.3 Image-to-Video – ComfyUI Workflow Builder
// Matches the node structure of LTX2.3_Music_Video_Creator_I2V_V5.1.json
// ============================================================================

// ─── Embedded txt2img params for combined character sheet / I2V pipeline ──
export interface EmbeddedImageGenParams {
  /** Positive prompt describing the desired image. */
  prompt: string;
  /** Negative prompt for undesired elements. */
  negativePrompt: string;
  /** Output image width in pixels. */
  width: number;
  /** Output image height in pixels. */
  height: number;
  /** RNG seed (≤0 for random). */
  seed: number;
  /** Number of sampling steps. */
  steps: number;
  /** Classifier-free guidance scale. */
  cfg: number;
  /** Checkpoint model filename. */
  modelName: string;
  /** LoRA model filename (empty string to skip). */
  loraName: string;
  /** LoRA strength (0–2). */
  loraStrength: number;
  /** Optional: path to a character reference image for IPAdapter guidance. */
  characterRefImage?: string;
}

export interface I2VWorkflowParams {
  /** Visual scene prompt describing the desired video. */
  scenePrompt: string;
  /** Path to the reference image (first frame) on the ComfyUI host. */
  imagePath: string;
  /** Absolute path to the audio file on the ComfyUI host. */
  audioFilePath: string;
  /** Path to the SRT subtitle file for timing reference. */
  srtFile: string;
  /** Output video width in pixels. */
  width: number;
  /** Output video height in pixels. */
  height: number;
  /** Frames per second. */
  fps: number;
  /** RNG seed (≤0 for random). */
  seed: number;
  /** LoRA model filename (empty string to skip). */
  loraName: string;
  /** LoRA strength (0–2). */
  loraStrength: number;
  /** Camera motion description, e.g. "slow zoom in". */
  cameraMotion: string;
  /** Number of frames to generate. */
  frameDuration: number;
  /** Image compression / quality for the reference image (0–100). */
  imgCompression: number;
  /**
   * Image source mode:
   * - 'generate' (default): Run Z-Image pipeline to create a keyframe
   * - 'load': Skip Z-Image, load a pre-generated image from `imagePath`
   */
  imageMode?: 'generate' | 'load';
  /**
   * Optional: embed a txt2img pipeline directly into the same prompt (Option A).
   * When provided, the txt2img nodes are wired directly into the I2V
   * preprocessing pipeline — no disk save/load, no extra round-trip.
   * Overrides `imageMode`.
   */
  embeddedImageGen?: EmbeddedImageGenParams;
  /** Per-scene prompt JSON (from Prompt Creator). */
  promptJson?: string;
  /** Subject + locations text for LLM prompt conversion. */
  subjectsAndScenes?: string;
  /** Theme/style text for LLM prompt conversion. */
  themeStyle?: string;
  /** Story concept for LLM prompt conversion. */
  storyConcept?: string;
}

interface ComfyNode {
  inputs: Record<string, unknown>;
  class_type: string;
  _meta: { title: string };
}

export type ComfyUIPrompt = Record<string, ComfyNode>;

/**
 * Build the LTX 2.3 Image-to-Video workflow matching V5.1.
 *
 * Three image source modes (ordered by priority):
 *   1. `embeddedImageGen` — embed txt2img nodes in the same prompt, wire
 *      VAE Decode → I2V preprocessing (Option A — combined pipeline).
 *   2. `imageMode === 'load'` — LoadImage from disk (two-prompt sequential).
 *   3. `imageMode === 'generate'` — Z-Image pipeline creates a keyframe.
 *
 * Architecture (embeddedImageGen mode):
 *   CheckpointLoader → [LoRA] → [IPAdapter] → KSampler → VAEDecode
 *     → ResizeImageMaskNode → LTXVPreprocess → LTXVImgToVideoInplace → ...
 *   (All in one prompt — no disk I/O between image gen and I2V)
 */
export function buildI2VWorkflow(params: I2VWorkflowParams): ComfyUIPrompt {
  const {
    scenePrompt,
    imagePath,
    audioFilePath,
    width,
    height,
    fps,
    seed,
    loraName,
    loraStrength,
    frameDuration,
    imgCompression,
    imageMode,
    promptJson,
    embeddedImageGen,
  } = params;

  // Priority: embeddedImageGen > load > generate
  const mode = embeddedImageGen
    ? 'embedded'
    : imageMode === 'load' && imagePath
      ? 'load'
      : 'generate';

  const resolvedSeed = seed > 0 ? seed : Math.floor(Math.random() * 2 ** 32);
  const hasLora = loraName && loraName.trim() !== '' && loraName !== '[none]';

  // Use provided prompt JSON or compose a simple one from the scene prompt
  const effectivePromptJson = promptJson || JSON.stringify({
    Prompt1: scenePrompt,
  });

  const prompt: ComfyUIPrompt = {
    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  MODEL LOADERS – LTX Video (always included)
    // ╚═════════════════════════════════════════════════════════════════════════

    "271:216": {
      inputs: {
        clip_name1: "gemma-3-12b-it-abliterated-sikaworld-high-fidelity-edition.safetensors",
        clip_name2: "ltx-2.3_text_projection_bf16.safetensors",
        type: "ltxv",
      },
      class_type: "DualCLIPLoaderGGUF",
      _meta: { title: "DualCLIPLoader (GGUF)" },
    },

    "271:215": {
      inputs: { unet_name: "VIDEO\\\\LTX\\\\ltx-2.3-22b-distilled-1.1-Q4_0.gguf" },
      class_type: "UnetLoaderGGUF",
      _meta: { title: "Unet Loader (GGUF)" },
    },

    "271:254": {
      inputs: {
        vae_name: "LTX 2\\\\LTX23_audio_vae_bf16.safetensors",
        device: "main_device",
        weight_dtype: "bf16",
      },
      class_type: "VAELoaderKJ",
      _meta: { title: "VAELoader KJ - Audio" },
    },

    "271:256": {
      inputs: {
        vae_name: "LTX 2\\\\LTX23_video_vae_bf16.safetensors",
        device: "main_device",
        weight_dtype: "bf16",
      },
      class_type: "VAELoaderKJ",
      _meta: { title: "VAELoader KJ - Video" },
    },

    "271:211": {
      inputs: { model_name: "ltx-2.3-spatial-upscaler-x2-1.1.safetensors" },
      class_type: "LatentUpscaleModelLoader",
      _meta: { title: "Load Latent Upscale Model" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  AUDIO INPUT (always included)
    // ╚═════════════════════════════════════════════════════════════════════════

    "736:725:39": {
      inputs: { file_path: audioFilePath, refresh: ["736:725:35", 0] },
      class_type: "VRGDG_LoadAudioFilePath",
      _meta: { title: "VRGDG_LoadAudioFilePath" },
    },

    "736:691": {
      inputs: { audio_file: ["736:725:39", 0], seek_seconds: 0, duration: 0 },
      class_type: "VHS_LoadAudio",
      _meta: { title: "Load Audio (Path)" },
    },

    "736:725:35": { inputs: { value: resolvedSeed }, class_type: "PrimitiveInt", _meta: { title: "Int - Audio Refresh" } },
    "437": { inputs: { value: ["736:725:39", 1] }, class_type: "PrimitiveString", _meta: { title: "FolderName" } },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  SETTINGS (always included)
    // ╚═════════════════════════════════════════════════════════════════════════

    "736:425": { inputs: { value: width }, class_type: "PrimitiveInt", _meta: { title: "Width" } },
    "736:426": { inputs: { value: height }, class_type: "PrimitiveInt", _meta: { title: "Height" } },
    "736:449": { inputs: { value: resolvedSeed }, class_type: "PrimitiveInt", _meta: { title: "Seed" } },
    "736:424": { inputs: { value: fps }, class_type: "PrimitiveInt", _meta: { title: "Frames Per Second" } },
    "736:551": { inputs: { value: 0 }, class_type: "PrimitiveInt", _meta: { title: "scene duration when fixed" } },

    "794": { inputs: { value: ["736:424", 0] }, class_type: "VRGDG_IntToFloat", _meta: { title: "VRGDG_IntToFloat - FPS" } },
    "795": { inputs: { value: ["736:424", 0] }, class_type: "VRGDG_IntToFloat", _meta: { title: "VRGDG_IntToFloat - FPS" } },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  SRT / PROMPT PREPARATION (always included)
    // ╚═════════════════════════════════════════════════════════════════════════

    "686": { inputs: { trigger: ["690", 0], refresh: ["690", 0] }, class_type: "VRGDG_LatestSRTAutoLoader", _meta: { title: "VRGDG Latest SRT Auto Loader" } },
    "690": { inputs: { value: resolvedSeed }, class_type: "PrimitiveInt", _meta: { title: "Int - SRT Trigger" } },
    "837": { inputs: { switch: true, on_false: ["838", 0], on_true: ["686", 0] }, class_type: "ComfySwitchNode", _meta: { title: "use SRT duration file" } },
    "838": { inputs: { value: "" }, class_type: "PrimitiveString", _meta: { title: "String - Empty" } },

    "821": {
      inputs: {
        folder_name: "subjectandscenes", use_most_recent: true,
        text_file: "subjectsandscenes.txt", folder_name_override: "",
        use_custom_base_path: null, custom_base_path: "", "Refresh List": null,
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "VRGDG_LoadTextAdvanced - Subjects" },
    },

    "817": {
      inputs: {
        folder_name: "themestyle", use_most_recent: true,
        text_file: "themestyle.txt", folder_name_override: "",
        use_custom_base_path: null, custom_base_path: "", "Refresh List": null,
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "VRGDG_LoadTextAdvanced - Theme" },
    },

    "900": { inputs: { value: resolvedSeed }, class_type: "PrimitiveInt", _meta: { title: "Int - Picker Base Seed" } },
    "899": { inputs: { value: ["900", 0] }, class_type: "PrimitiveInt", _meta: { title: "Random Seed" } },
    "898": { inputs: { value: ["218:287", 2] }, class_type: "PrimitiveInt", _meta: { title: "Index" } },

    "902": {
      inputs: {
        picker_count: 2, joiner: "newline",
        preset_1: "Camera Motion", items_1: cameraItems, label_1: "Camera Motion",
        selection_mode_1: "index", two_item_template_1: "start with {item1} then follow with {item2}", pick_count_1: 1,
        preset_2: "Character Movement/Motion", items_2: characterItems, label_2: "Character Movement/Motion",
        selection_mode_2: "index", two_item_template_2: "start with {item1} then follow with {item2}", pick_count_2: 1,
        ...emptyPickers(3, 20), easy_picker_panel: "",
        index_1: ["898", 0], seed_1: ["899", 0], index_2: ["218:287", 2], seed_2: ["899", 0],
      },
      class_type: "VRGDG_EasyMultiCyclingTextPicker",
      _meta: { title: "VRGDG Easy Multi Cycling Text Picker" },
    },

    "543": {
      inputs: { json_string: effectivePromptJson, index: ["218:287", 2] },
      class_type: "VRGDG_PromptSplitter_General",
      _meta: { title: "VRGDG_PromptSplitter_General - LTX prompts" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  LLM PIPELINE - T2I to I2V Prompt Conversion (always included)
    // ╚═════════════════════════════════════════════════════════════════════════

    "806": {
      inputs: {
        string_count: 6, delimiter: "\\n\\n",
        string_1: "\nSubject:", string_2: ["821", 0], string_3: "\ncurrent visual prompt",
        string_4: ["543", 0], string_5: "\nStyle/Theme:", string_6: ["817", 0],
        string_7: "\nStory Idea:", string_8: "\n", ...emptyStrings(9, 20),
      },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "VRGDG_MultiStringConcat - T2I Input" },
    },

    "805": {
      inputs: {
        model_file: "supergemma4-26b-uncensored-fast-v2-Q4_K_M.gguf",
        mmproj_file: "mmproj-BF16.gguf", task_preset: "custom",
        custom_instructions: t2iPromptSystem, user_input: ["806", 0],
        trigger_word: "", image_count: 0, advanced: false, unload_after_run: true,
        n_ctx: 7936, n_gpu_layers: 99, n_threads: 8, chat_format: "",
        temperature: 0.4, top_p: 0.8, max_new_tokens: 32000,
      },
      class_type: "VRGDG_SuperGemmaGGUFChat",
      _meta: { title: "VRGDG SuperGemma GGUF Chat - T2I" },
    },

    "855": {
      inputs: {
        string_count: 3, delimiter: "\\n\\n",
        string_1: i2vConversionInstruction, string_2: ["902", 0],
        string_3: "\nText-to-image prompt to convert:\n", ...emptyStrings(4, 20),
      },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "VRGDG_MultiStringConcat - I2V Instruction" },
    },

    "811": {
      inputs: {
        model_file: "supergemma4-26b-uncensored-fast-v2-Q4_K_M.gguf",
        mmproj_file: "mmproj-BF16.gguf", task_preset: "custom",
        custom_instructions: ["855", 0], user_input: ["805", 0],
        trigger_word: "", image_count: 0, advanced: false, unload_after_run: true,
        n_ctx: 7936, n_gpu_layers: 99, n_threads: 8, chat_format: "",
        temperature: 0.4, top_p: 0.8, max_new_tokens: 32000,
      },
      class_type: "VRGDG_SuperGemmaGGUFChat",
      _meta: { title: "VRGDG SuperGemma GGUF Chat - I2V" },
    },

    "867:866": {
      inputs: { switch: false, on_false: ["805", 0], on_true: ["867:865", 0] },
      class_type: "ComfySwitchNode",
      _meta: { title: "use lora trigger word? - Z-Image" },
    },

    "867:865": {
      inputs: { string_count: 2, delimiter: "\\n\\n", string_1: "", string_2: ["805", 0], ...emptyStrings(3, 20) },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "LORA TRIGGER WORD - Z-Image" },
    },

    "885:908": {
      inputs: { switch: false, on_false: ["811", 0], on_true: ["885:909", 0] },
      class_type: "ComfySwitchNode",
      _meta: { title: "use lora trigger word? - I2V" },
    },

    "885:909": {
      inputs: { string_count: 2, delimiter: ",", string_1: "", string_2: ["811", 0], ...emptyStrings(3, 20) },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "LORA TRIGGER WORD - I2V" },
    },

    // ── 231 · CLIP Text Encode (Positive) ───────────────────────────────
    "231": {
      inputs: { text: ["885:908", 0], clip: ["271:216", 0] },
      class_type: "CLIPTextEncode",
      _meta: { title: "CLIP Text Encode (Prompt)" },
    },

    "233": { inputs: { conditioning: ["231", 0] }, class_type: "ConditioningZeroOut", _meta: { title: "ConditioningZeroOut" } },

    "181": {
      inputs: { frame_rate: ["794", 0], positive: ["231", 0], negative: ["233", 0] },
      class_type: "LTXVConditioning",
      _meta: { title: "LTXVConditioning" },
    },

    "842": {
      inputs: {
        use_custom_loras: hasLora, lora_count: 1, ltx_two_pass_mode: true,
        lora_1: hasLora ? loraName : "[none]", strength_1: hasLora ? loraStrength : 1,
        ...emptyLoraSlots(2, 20), model: ["271:215", 0],
      },
      class_type: "VRGDG_OptionalMultiLoraModelOnly",
      _meta: { title: "VRGDG Optional Multi LoRA Model Only" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  LTX SAMPLING PIPELINE (always included, image source wired after)
    // ╚═════════════════════════════════════════════════════════════════════════

    "218:200": { inputs: { value: frameDuration }, class_type: "PrimitiveInt", _meta: { title: "Frame Count" } },
    "851": { inputs: { width: ["736:425", 0], height: ["736:426", 0], batch_size: 1, color: 0 }, class_type: "EmptyImage", _meta: { title: "EmptyImage" } },

    "218:182": {
      inputs: { frames_number: ["218:200", 0], frame_rate: ["736:424", 0], batch_size: 1, audio_vae: ["271:254", 0] },
      class_type: "LTXVEmptyLatentAudio",
      _meta: { title: "LTXV Empty Latent Audio" },
    },

    "218:240": { inputs: { audio: ["218:287", 13], audio_vae: ["271:254", 0] }, class_type: "LTXVAudioVAEEncode", _meta: { title: "LTXV Audio VAE Encode" } },
    "218:246": { inputs: { value: 0, width: ["736:425", 0], height: ["736:426", 0] }, class_type: "SolidMask", _meta: { title: "SolidMask" } },
    "218:245": { inputs: { samples: ["218:240", 0], mask: ["218:246", 0] }, class_type: "SetLatentNoiseMask", _meta: { title: "Set Latent Noise Mask" } },

    // ── Coarse Pass
    "235": { inputs: { noise_seed: ["736:449", 0] }, class_type: "RandomNoise", _meta: { title: "RandomNoise - Coarse" } },
    "218:186": { inputs: { sampler_name: "euler" }, class_type: "KSamplerSelect", _meta: { title: "KSamplerSelect - Coarse" } },
    "218:185": { inputs: { cfg: 1, model: ["842", 0], positive: ["181", 0], negative: ["181", 1] }, class_type: "CFGGuider", _meta: { title: "CFGGuider - Coarse" } },
    "218:209": { inputs: { sigmas: "1., 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0.0" }, class_type: "ManualSigmas", _meta: { title: "ManualSigmas - Coarse (9 steps)" } },

    // ── RAM/VRAM Cleanup (after coarse)
    "268:267": { inputs: { offload_model: false, offload_cache: true, anything: ["218:206", 1] }, class_type: "VRAMCleanup", _meta: { title: "VRAM-Cleanup - After Coarse" } },
    "268:266": { inputs: { clean_file_cache: true, clean_processes: true, clean_dlls: true, retry_times: 3, anything: ["268:267", 0] }, class_type: "RAMCleanup", _meta: { title: "RAM-Cleanup - After Coarse" } },

    // ── Spatial Upscaling
    "219:220": { inputs: { av_latent: ["268:266", 0] }, class_type: "LTXVSeparateAVLatent", _meta: { title: "LTXVSeparateAVLatent - Pre-upscale" } },
    "219:903": { inputs: { positive: ["181", 0], negative: ["181", 1], latent: ["219:220", 0] }, class_type: "LTXVCropGuides", _meta: { title: "LTXVCropGuides" } },
    "219:192": { inputs: { samples: ["219:903", 2], upscale_model: ["271:211", 0], vae: ["271:256", 0] }, class_type: "LTXVLatentUpsampler", _meta: { title: "LTXVLatentUpsampler" } },

    // ── Refine Pass
    "219:189": { inputs: { noise_seed: 0 }, class_type: "RandomNoise", _meta: { title: "RandomNoise - Refine" } },
    "219:188": { inputs: { cfg: 1, model: ["842", 1], positive: ["219:903", 0], negative: ["219:903", 1] }, class_type: "CFGGuider", _meta: { title: "CFGGuider - Refine" } },
    "219:187": { inputs: { sampler_name: "euler" }, class_type: "KSamplerSelect", _meta: { title: "KSamplerSelect - Refine" } },
    "219:208": { inputs: { sigmas: "0.909375, 0.725, 0.421875, 0.0" }, class_type: "ManualSigmas", _meta: { title: "ManualSigmas - Refine (4 steps)" } },

    // ── VAE Decode
    "236:223": { inputs: { av_latent: ["219:207", 1] }, class_type: "LTXVSeparateAVLatent", _meta: { title: "LTXVSeparateAVLatent - Final" } },
    "236:196": { inputs: { tile_size: 1280, overlap: 128, temporal_size: 32, temporal_overlap: 16, samples: ["236:223", 0], vae: ["271:256", 0] }, class_type: "VAEDecodeTiled", _meta: { title: "VAE Decode (Tiled) - Video" } },
    "236:197": { inputs: { samples: ["236:223", 1], audio_vae: ["271:254", 0] }, class_type: "LTXVAudioVAEDecode", _meta: { title: "LTXV Audio VAE Decode" } },
    "236:237:905": { inputs: { offload_model: false, offload_cache: true, anything: ["271:256", 0] }, class_type: "VRAMCleanup", _meta: { title: "VRAM-Cleanup - After VAE" } },
    "236:237:904": { inputs: { clean_file_cache: true, clean_processes: true, clean_dlls: true, retry_times: 3, anything: ["236:237:905", 0] }, class_type: "RAMCleanup", _meta: { title: "RAM-Cleanup - After VAE" } },

    // ── VRGDG Output Processing
    "218:287": {
      inputs: {
        srt_file: ["837", 0], fixed_duration: ["736:551", 0], fps: ["736:424", 0],
        folder_path: ["437", 0], enable_auto_queue: true, redo_prompt_number: 0,
        use_remake_folder: false, overwrite_mode: "backup", tail_loss_frames: 25, pre_frames: 50,
        audio: ["736:691", 0], trigger: ["218:252", 0],
      },
      class_type: "VRGDG_LoadAudioSplit_SRTOnly",
      _meta: { title: "VRGDG_LoadAudioSplit_SRTOnly" },
    },
    "218:252": { inputs: { value: resolvedSeed }, class_type: "PrimitiveInt", _meta: { title: "Int - Split Trigger" } },
    "530": { inputs: { frames_per_scene: ["218:287", 8], pre_frames: ["218:287", 9], chunk_index: ["218:287", 2], fps: ["736:424", 0], images: ["236:196", 0] }, class_type: "VRGDG_TrimImageBatch_SRTOnly", _meta: { title: "VRGDG_TrimImageBatch_SRTOnly" } },
    "297": { inputs: { start_time: ["218:287", 4], end_time: ["218:287", 5], audio: ["736:691", 0] }, class_type: "VRGDG_AudioCrop", _meta: { title: "VRGDG Audio Crop" } },
    "634": { inputs: { output_folder: ["218:287", 11], chunk_index: ["218:287", 2], base_name: "video", overwrite_mode: ["218:287", 12] }, class_type: "VRGDG_BuildVideoOutputPath_General_SRT", _meta: { title: "VRGDG Build Video Output Path (General_SRT)" } },
    "273": { inputs: { frame_rate: ["795", 0], loop_count: 0, filename_prefix: ["634", 0], format: "video/h264-mp4", pix_fmt: "yuv420p", crf: 19, save_metadata: true, trim_to_audio: false, pingpong: false, save_output: true, images: ["530", 0], audio: ["297", 0] }, class_type: "VHS_VideoCombine", _meta: { title: "Video Combine" } },
    "640": { inputs: { threshold: ["218:287", 7], group_list: "-1", video_folder: ["218:287", 11], trigger: ["273", 0], audio: ["736:691", 0] }, class_type: "VRGDG_CreateFinalVideo_SRT", _meta: { title: "VRGDG_CreateFinalVideo_SRT" } },
    "269:265": { inputs: { offload_model: false, offload_cache: true }, class_type: "VRAMCleanup", _meta: { title: "VRAM-Cleanup - Final" } },
    "269:264": { inputs: { clean_file_cache: true, clean_processes: true, clean_dlls: true, retry_times: 3, anything: ["269:265", 0] }, class_type: "RAMCleanup", _meta: { title: "RAM-Cleanup - Final" } },
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // ║  IMAGE SOURCE (three-way switch: embedded | load | Z-Image generate)
  // ╚══════════════════════════════════════════════════════════════════════════

  let imageSourceId: string;

  if (mode === 'embedded' && embeddedImageGen) {
    // ── Embedded image gen mode: txt2img nodes in the same prompt ────────
    // VAE Decode ("999:6") feeds directly into the I2V preprocessing pipeline.
    imageSourceId = '999:6';

    const eg = embeddedImageGen;
    const egSeed = eg.seed > 0 ? eg.seed : resolvedSeed;
    let modelSource: [string, number] = ['999:1', 0];
    let clipSource: [string, number] = ['999:1', 1];

    // Checkpoint
    prompt['999:1'] = {
      inputs: { ckpt_name: eg.modelName },
      class_type: 'CheckpointLoaderSimple',
      _meta: { title: 'Load Checkpoint - Embedded Image Gen' },
    };

    // CLIP Text Encode (positive)
    prompt['999:2'] = {
      inputs: { text: eg.prompt, clip: clipSource },
      class_type: 'CLIPTextEncode',
      _meta: { title: 'CLIP Text Encode + - Embedded' },
    };

    // CLIP Text Encode (negative)
    prompt['999:3'] = {
      inputs: { text: eg.negativePrompt || 'worst quality, blurry, watermark, text, deformed, ugly', clip: clipSource },
      class_type: 'CLIPTextEncode',
      _meta: { title: 'CLIP Text Encode - - Embedded' },
    };

    // Empty Latent Image
    prompt['999:4'] = {
      inputs: { width: eg.width, height: eg.height, batch_size: 1 },
      class_type: 'EmptyLatentImage',
      _meta: { title: 'Empty Latent Image - Embedded' },
    };

    // KSampler
    prompt['999:5'] = {
      inputs: {
        model: modelSource, positive: ['999:2', 0], negative: ['999:3', 0],
        latent_image: ['999:4', 0], seed: egSeed,
        steps: eg.steps, cfg: eg.cfg,
        sampler_name: 'euler', scheduler: 'normal', denoise: 1.0,
      },
      class_type: 'KSampler',
      _meta: { title: 'KSampler - Embedded' },
    };

    // VAE Decode — this output feeds directly into the I2V pipeline
    prompt['999:6'] = {
      inputs: { samples: ['999:5', 0], vae: ['999:1', 2] },
      class_type: 'VAEDecode',
      _meta: { title: 'VAE Decode - Embedded Keyframe' },
    };

    // Save Image (optional, for reuse)
    prompt['999:7'] = {
      inputs: { images: ['999:6', 0], filename_prefix: 'embedded_igen/keyframe' },
      class_type: 'SaveImage',
      _meta: { title: 'Save Embedded Keyframe' },
    };

    // ── Optional LoRA injection ──────────────────────────────────────────
    if (eg.loraName && eg.loraName.trim() !== '') {
      prompt['999:10'] = {
        inputs: {
          lora_name: eg.loraName, strength_model: eg.loraStrength,
          strength_clip: eg.loraStrength, model: ['999:1', 0], clip: ['999:1', 1],
        },
        class_type: 'LoraLoader',
        _meta: { title: 'LoRA Loader - Embedded' },
      };
      modelSource = ['999:10', 0];
      clipSource = ['999:10', 1];
      (prompt['999:2'].inputs as Record<string, unknown>).clip = clipSource;
      (prompt['999:3'].inputs as Record<string, unknown>).clip = clipSource;
      (prompt['999:5'].inputs as Record<string, unknown>).model = modelSource;
    }

    // ── Optional IPAdapter for character reference ───────────────────────
    if (eg.characterRefImage && eg.characterRefImage.trim() !== '') {
      prompt['999:20'] = {
        inputs: { image: eg.characterRefImage, upload: 'image' },
        class_type: 'LoadImage',
        _meta: { title: 'Load Char Ref - Embedded' },
      };
      prompt['999:21'] = {
        inputs: { model: modelSource, preset: 'PLUS (high strength)', ipadapter: null },
        class_type: 'IPAdapterUnifiedLoader',
        _meta: { title: 'IPAdapter Loader - Embedded' },
      };
      prompt['999:22'] = {
        inputs: {
          model: ['999:21', 0], ipadapter: ['999:21', 1],
          image: ['999:20', 0], weight: 0.8,
          weight_type: 'style transfer', start_at: 0.0, end_at: 1.0,
          attn_mask: null,
        },
        class_type: 'IPAdapterApply',
        _meta: { title: 'IPAdapter Apply - Embedded' },
      };
      (prompt['999:5'].inputs as Record<string, unknown>).model = ['999:22', 0];
    }
  } else if (mode === 'load') {
    // ── Load mode: use LoadImage to read an existing keyframe ────────────
    imageSourceId = 'load_image';
    prompt['load_image'] = {
      inputs: { image: imagePath, upload: 'image' },
      class_type: 'LoadImage',
      _meta: { title: 'Load Existing Keyframe Image' },
    };
  } else {
    // ── Generate mode: Z-Image pipeline ────────────────────────────────
    imageSourceId = '797:8';

    // Z-Image model loaders
    prompt['797:18'] = {
      inputs: { clip_name: 'qwen_3_4b.safetensors', type: 'lumina2', device: 'default' },
      class_type: 'CLIPLoader',
      _meta: { title: 'Load CLIP - Z-Image' },
    };
    prompt['797:17'] = {
      inputs: { vae_name: 'ae.safetensors' },
      class_type: 'VAELoader',
      _meta: { title: 'Load VAE - Z-Image' },
    };
    prompt['797:16'] = {
      inputs: { unet_name: 'IMAGE\\Z IMAGE\\z_image_turbo_bf16.safetensors', weight_dtype: 'default' },
      class_type: 'UNETLoader',
      _meta: { title: 'Load Diffusion Model - Z-Image' },
    };

    // Z-Image LoRA
    prompt['797:847'] = {
      inputs: {
        use_custom_loras: hasLora, lora_count: 1, ltx_two_pass_mode: false,
        lora_1: hasLora ? loraName : '[none]', strength_1: hasLora ? loraStrength : 0.7,
        ...emptyLoraSlots(2, 20), model: ['797:16', 0],
      },
      class_type: 'VRGDG_OptionalMultiLoraModelOnly',
      _meta: { title: 'VRGDG Optional Multi LoRA - Z-Image' },
    };

    // Z-Image CLIP Text Encode
    prompt['797:6'] = {
      inputs: { text: ['867:866', 0], clip: ['797:18', 0] },
      class_type: 'CLIPTextEncode',
      _meta: { title: 'CLIP Text Encode - Z-Image Positive' },
    };
    prompt['797:7'] = {
      inputs: {
        text: 'bad hands, extra fingers, missing fingers, fused fingers, broken hands, mutant hands, twisted limbs, extra limbs, missing limbs, dimple ',
        clip: ['797:18', 0],
      },
      class_type: 'CLIPTextEncode',
      _meta: { title: 'CLIP Text Encode - Z-Image Negative' },
    };

    // Z-Image Sampler
    prompt['797:85'] = { inputs: { sampler_name: 'dpmpp_sde' }, class_type: 'KSamplerSelect', _meta: { title: 'KSamplerSelect - Z-Image' } };
    prompt['797:193'] = { inputs: { width: 1280, height: 720, batch_size: 1 }, class_type: 'EmptyLatentImage', _meta: { title: 'Empty Latent Image - Z-Image' } };

    // FlowMatchEuler scheduler (coarse - 10 steps)
    prompt['797:82'] = flowMatchSchedulerInputs(10, 0, 10);
    prompt['797:82'].class_type = 'FlowMatchEulerDiscreteScheduler (Custom)';
    prompt['797:82']._meta = { title: 'FlowMatch Euler Discrete Scheduler - Coarse' };

    prompt['797:86'] = {
      inputs: {
        add_noise: true, noise_seed: resolvedSeed, cfg: 1,
        model: ['797:847', 0], positive: ['797:6', 0], negative: ['797:7', 0],
        sampler: ['797:85', 0], sigmas: ['797:82', 0], latent_image: ['797:193', 0],
      },
      class_type: 'SamplerCustom',
      _meta: { title: 'SamplerCustom - Z-Image Coarse' },
    };

    // Latent upscale for refine pass
    prompt['797:906'] = {
      inputs: { upscale_method: 'area', width: 1920, height: 1080, crop: 'disabled', samples: ['797:86', 0] },
      class_type: 'LatentUpscale',
      _meta: { title: 'Upscale Latent - Z-Image' },
    };

    // FlowMatchEuler scheduler (refine - steps 5-10)
    prompt['797:907'] = flowMatchSchedulerInputs(10, 5, 10);
    prompt['797:907'].class_type = 'FlowMatchEulerDiscreteScheduler (Custom)';
    prompt['797:907']._meta = { title: 'FlowMatch Euler Discrete Scheduler - Refine' };

    prompt['797:195'] = {
      inputs: {
        add_noise: true, noise_seed: resolvedSeed + 1, cfg: 1,
        model: ['797:847', 1], positive: ['797:6', 0], negative: ['797:7', 0],
        sampler: ['797:85', 0], sigmas: ['797:907', 0], latent_image: ['797:906', 0],
      },
      class_type: 'SamplerCustom',
      _meta: { title: 'SamplerCustom - Z-Image Refine' },
    };

    // Z-Image VAE Decode
    prompt['797:8'] = {
      inputs: { samples: ['797:195', 0], vae: ['797:17', 0] },
      class_type: 'VAEDecode',
      _meta: { title: 'VAE Decode - Z-Image Keyframe' },
    };

    // Save keyframe image
    prompt['635'] = {
      inputs: { string_a: ['218:287', 11], string_b: 'z-image\\images', delimiter: '\\' },
      class_type: 'StringConcatenate',
      _meta: { title: 'Text Concatenate - Z-Image Save' },
    };
    prompt['632'] = {
      inputs: { filename_prefix: ['635', 0], images: ['797:8', 0] },
      class_type: 'SaveImage',
      _meta: { title: 'Save Image - Z-Image' },
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ║  IMAGE-DEPENDENT LTX NODES (use whichever imageSourceId was chosen)
  // ╚══════════════════════════════════════════════════════════════════════════

  // Resize the source image to match video dimensions
  prompt['218:279'] = {
    inputs: {
      resize_type: 'scale dimensions',
      'resize_type.width': ['736:425', 0],
      'resize_type.height': ['736:426', 0],
      'resize_type.crop': 'center',
      scale_method: 'lanczos',
      input: [imageSourceId, 0],
    },
    class_type: 'ResizeImageMaskNode',
    _meta: { title: 'Resize Image/Mask' },
  };

  // LTXVPreprocess (encode image for I2V injection)
  prompt['218:280'] = {
    inputs: { img_compression: imgCompression, image: ['218:279', 0] },
    class_type: 'LTXVPreprocess',
    _meta: { title: 'LTXVPreprocess' },
  };

  // Get dimensions for latent video sizing
  prompt['218:276'] = { inputs: { image: ['218:279', 0] }, class_type: 'GetImageSize', _meta: { title: 'Get Image Size' } };
  prompt['218:275'] = { inputs: { width: ['218:276', 0], height: ['218:276', 1], batch_size: 1, color: 0 }, class_type: 'EmptyImage', _meta: { title: 'EmptyImage - Dim Ref' } };
  prompt['218:277'] = { inputs: { upscale_method: 'lanczos', scale_by: 0.5, image: ['218:275', 0] }, class_type: 'ImageScaleBy', _meta: { title: 'Upscale Image By' } };
  prompt['218:278'] = { inputs: { image: ['218:277', 0] }, class_type: 'GetImageSize', _meta: { title: 'Get Image Size - Halved' } };

  // Empty video latent sized from the image
  prompt['218:183'] = {
    inputs: {
      width: ['218:278', 0],
      height: ['218:278', 1],
      length: ['218:200', 0],
      batch_size: 1,
    },
    class_type: 'EmptyLTXVLatentVideo',
    _meta: { title: 'EmptyLTXVLatentVideo' },
  };

  // Inject the preprocessed image into the video latent (coarse)
  prompt['218:222'] = {
    inputs: { strength: 1, bypass: false, vae: ['271:256', 0], image: ['218:280', 0], latent: ['218:183', 0] },
    class_type: 'LTXVImgToVideoInplace',
    _meta: { title: 'LTXVImgToVideoInplace - Coarse' },
  };

  // Concat AV latent for coarse pass
  prompt['218:199'] = {
    inputs: { video_latent: ['218:222', 0], audio_latent: ['218:245', 0] },
    class_type: 'LTXVConcatAVLatent',
    _meta: { title: 'LTXVConcatAVLatent - Coarse' },
  };

  // Sampler Custom Advanced (coarse)
  prompt['218:206'] = {
    inputs: {
      noise: ['235', 0], guider: ['218:185', 0], sampler: ['218:186', 0],
      sigmas: ['218:209', 0], latent_image: ['218:199', 0],
    },
    class_type: 'SamplerCustomAdvanced',
    _meta: { title: 'SamplerCustomAdvanced - Coarse' },
  };

  // Inject image into video latent (refine)
  prompt['219:221'] = {
    inputs: { strength: 1, bypass: false, vae: ['271:256', 0], image: ['218:280', 0], latent: ['219:192', 0] },
    class_type: 'LTXVImgToVideoInplace',
    _meta: { title: 'LTXVImgToVideoInplace - Refine' },
  };

  // Concat AV latent for refine pass
  prompt['219:190'] = {
    inputs: { video_latent: ['219:221', 0], audio_latent: ['219:220', 1] },
    class_type: 'LTXVConcatAVLatent',
    _meta: { title: 'LTXVConcatAVLatent - Refine' },
  };

  // Sampler Custom Advanced (refine)
  prompt['219:207'] = {
    inputs: {
      noise: ['219:189', 0], guider: ['219:188', 0], sampler: ['219:187', 0],
      sigmas: ['219:208', 0], latent_image: ['219:190', 0],
    },
    class_type: 'SamplerCustomAdvanced',
    _meta: { title: 'SamplerCustomAdvanced - Refine' },
  };

  return prompt;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ║  CONSTANTS & HELPERS
// ╚══════════════════════════════════════════════════════════════════════════════

const cameraItems =
  "Slow push-in\nTrack right\nTrack left\nDolly backward\nHandheld follow\nOver-the-shoulder push-in\nSlow pan right\nSlow pan left\nTilt up\nTilt down\nArc around subject\nOrbit shot\nLow-angle tracking shot\nCrane rising move\nSlow zoom-in";

const characterItems =
  "Walks toward camera with confident swagger\nStrides across the frame\nLeans toward the camera\nPoints into the lens\nThrows arms wide\nRaises both hands overhead\nRuns a hand through their hair\nSlowly backs away from the camera\nDrops to one knee\nThrows their head back\nWhips a jacket off one shoulder\nStomps forward with attitude\nTilts chin upward\nReaches toward the camera\nCollapses dramatically to the floor";

const t2iPromptSystem = `Create one text-to-image prompt from the user input.

User input includes:
- subject
- one current visual prompt
- a style/theme

Use all parts of the user input together.

Priority:
- Use the current visual prompt as the main scene foundation.
- Keep the main action, subject, and setting from the current visual prompt unless the user clearly changes them.
- Use the style/theme to control the visual aesthetic, color grading, lighting, mood, wardrobe refinement, environment design, and overall cinematic treatment.
- Use the provided subject as the main subject of the image.

Rules:
- Create one polished text-to-image prompt.
- Treat the current visual prompt as the base scene description.
- Expand and improve that scene using the style/theme.
- Keep the image prompt concrete and visual.
- Use the style/theme to influence color palette, tone, texture, lighting style, atmosphere, and production quality.
- If the current visual prompt includes concrete objects, actions, reflections, or setting details, keep them visible in the final prompt.
- Do not use metaphors, abstract symbolic wording, or non-visible language.
- Do not use phrases like "metaphorical thunder," "invisible storm clouds," "lightness of being," or other poetic abstractions.
- Describe only things that can be seen in the final image.
- Keep the result as one strong image prompt, not a summary.
- Correct obvious typos, malformed words, and broken phrases from the current visual prompt before using it.
- Fix spelling errors in character, clothing, objects, and setting details.
- Preserve the intended meaning while cleaning the wording.
- Do not mention that typos were fixed.
- Do not explain your choices.
- Only send the final prompt text.

Use this exact format:

A high resolution cinematic photograph of a [subject], [action or pose based primarily on the current visual prompt], in [environment/location shaped by the current visual prompt], during [time of day]. The subject is wearing [main outfit from the current visual prompt refined by the style/theme], [shoes/accessories from the current visual prompt refined by the style/theme], and [additional visible style details inspired by the style/theme]. Their hair is [hair color], [hair length/style], and [movement or texture]. The environment is [visual style of location from the current visual prompt shaped by the style/theme] with [background details that visibly represent the current visual prompt], [lighting and color grading details that match the style/theme], and [surface/reflection/material details connected to the current visual prompt and style/theme]. Camera is [camera angle] with a [lens type or framing]. The weather is [weather condition appropriate to the scene], with [atmospheric detail influenced by the style/theme], creating a [mood/style] mood.

[subject] = character gender! don't just say "subject"!

Only send the final prompt text. Do not include labels, notes, quotes, or extra text.

User Input:`;

const i2vConversionInstruction = `Convert the user's text-to-image prompt into a dynamic image-to-video prompt.

Use the image prompt only as the visual reference. Preserve the original subject, setting, outfit, mood, atmosphere, and scene identity. Do not repeat or describe color grading, lighting style, camera photo style, or static image-quality terms unless needed for motion clarity.

Add fast, cinematic motion by giving the subject a clear action sequence, expressive face expressions and body movement, strong gestures, and intentional camera movement. Keep the subject visible and framed throughout.

Output one polished paragraph using this structure:

The [Subject] who is singing with passion in [setting/environment] during [time/weather]. The subject [dynamic performance action]. Their clothing/hair [reacts to movement]. The camera [Camera Motion] while maintaining [subject visibility]. The environment [reacts dynamically].

each word in brackets should be chosen based of user input that would best fit the scene.
NOTE: DO NOT USE ORBIT TYPE CAMERA MOTION, DO NOT USE THE WORD "SPIN" SUBJECT SHOULD NEVER SPIN
Subject should always be physically singing!

Do not add audio, dialogue, captions, text overlays, unrelated characters, new locations, major story changes, color style, lighting style, or image-quality descriptions. Keep it vivid, fast, cinematic, dynamic, and video-ready.

User Input, must follow:`;

/** Generate FlowMatchEulerDiscreteScheduler inputs with given step params. */
function flowMatchSchedulerInputs(steps: number, startAtStep: number, endAtStep: number): ComfyNode {
  return {
    inputs: {
      steps, start_at_step: startAtStep, end_at_step: endAtStep,
      base_image_seq_len: 256, base_shift: 0.5,
      invert_sigmas: 'disable', max_image_seq_len: 8192,
      max_shift: 1.15, num_train_timesteps: 1000,
      shift: 3, shift_terminal: 0,
      stochastic_sampling: 'disable', time_shift_type: 'exponential',
      use_beta_sigmas: 'disable', use_dynamic_shifting: 'disable',
      use_exponential_sigmas: 'disable', use_karras_sigmas: 'disable',
      device: 'cuda',
    },
    class_type: 'FlowMatchEulerDiscreteScheduler (Custom)',
    _meta: { title: 'FlowMatch Euler Discrete Scheduler' },
  } as ComfyNode;
}

function emptyPickers(from: number, to: number): Record<string, string | number> {
  const obj: Record<string, string | number> = {};
  for (let i = from; i <= to; i++) {
    obj[`preset_${i}`] = 'Custom';
    obj[`items_${i}`] = '';
    obj[`label_${i}`] = '';
    obj[`selection_mode_${i}`] = 'index';
    obj[`two_item_template_${i}`] = 'start with {item1} then follow with {item2}';
    obj[`pick_count_${i}`] = 1;
  }
  return obj;
}

function emptyLoraSlots(from: number, to: number): Record<string, string | number> {
  const obj: Record<string, string | number> = {};
  for (let i = from; i <= to; i++) {
    obj[`lora_${i}`] = '[none]';
    obj[`strength_${i}`] = 1;
  }
  return obj;
}

function emptyStrings(from: number, to: number): Record<string, string> {
  const obj: Record<string, string> = {};
  for (let i = from; i <= to; i++) {
    obj[`string_${i}`] = '';
  }
  return obj;
}

/** Sensible defaults for an I2V test run. */
export function getDefaultI2VParams(): I2VWorkflowParams {
  return {
    scenePrompt: 'The character walks forward through a misty forest, cinematic lighting.',
    imagePath: '',
    audioFilePath: '',
    srtFile: '',
    width: 1920,
    height: 1080,
    fps: 24,
    seed: -1,
    loraName: '',
    loraStrength: 1.0,
    cameraMotion: 'slow dolly forward',
    frameDuration: 97,
    imgCompression: 33,
    imageMode: 'generate',
    embeddedImageGen: undefined,
    promptJson: undefined,
    subjectsAndScenes: undefined,
    themeStyle: undefined,
    storyConcept: undefined,
  };
}
