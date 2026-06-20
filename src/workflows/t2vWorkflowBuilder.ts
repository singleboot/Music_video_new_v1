// ============================================================================
// LTX 2.3 Text-to-Video – ComfyUI Workflow Builder
// Matches the node structure of LTX2.3_Music_Video_Creator_T2V_V5.1.json
// ============================================================================

export interface T2VWorkflowParams {
  /** Visual scene prompt for video generation. */
  scenePrompt: string;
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
  /** Camera motion description, e.g. "slow pan left". */
  cameraMotion: string;
  /** Character movement description. */
  characterMovement: string;
  /** Number of frames to generate. */
  frameDuration: number;
  /** Per-scene prompt JSON (from Prompt Creator) — if provided, used directly. */
  promptJson?: string;
  /** Subject + locations text for LLM prompt conversion. */
  subjectsAndScenes?: string;
  /** Theme/style text for LLM prompt conversion. */
  themeStyle?: string;
  /** Story concept for LLM prompt conversion. */
  storyConcept?: string;
  /** SRT file path for VRGDG output processing. */
  srtFilePath?: string;
}

interface ComfyNode {
  inputs: Record<string, unknown>;
  class_type: string;
  _meta: { title: string };
}

export type ComfyUIPrompt = Record<string, ComfyNode>;

/**
 * Build the LTX 2.3 Text-to-Video workflow matching V5.1.
 *
 * Architecture:
 *   Load models (CLIP, UNet, VAEs, Upscaler)
 *   → EmptyImage → LTXVPreprocess → LTXVImgToVideoInplace (bypass: true for T2V)
 *   → Audio: LoadAudioFilePath → VHS_LoadAudio → LTXVAudioVAEEncode → SetLatentNoiseMask
 *   → EmptyLTXVLatentVideo + LTXVEmptyLatentAudio
 *   → Conditioning → LTXVCropGuides → LTXVLatentUpsampler
 *   → Two-pass sampling (ManualSigmas: 9-step coarse + 4-step refine)
 *   → RAM/VRAM cleanup
 *   → LTXVSeparateAVLatent → VAEDecodeTiled + LTXVAudioVAEDecode
 *   → VRGDG output processing (TrimImageBatch, AudioCrop, BuildOutputPath, VideoCombine, CreateFinalVideo)
 */
export function buildT2VWorkflow(params: T2VWorkflowParams): ComfyUIPrompt {
  const {
    scenePrompt,
    audioFilePath,
    width,
    height,
    fps,
    seed,
    loraName,
    loraStrength,
    cameraMotion,
    characterMovement,
    frameDuration,
    promptJson,
    subjectsAndScenes,
    themeStyle,
    storyConcept,
    srtFilePath,
  } = params;

  const resolvedSeed = seed > 0 ? seed : Math.floor(Math.random() * 2 ** 32);

  // Use provided prompt JSON or compose a simple one from the scene prompt
  const effectivePromptJson = promptJson || JSON.stringify({
    Prompt1: scenePrompt,
  });

  // Determine whether LoRA is active
  const hasLora = loraName && loraName.trim() !== '' && loraName !== '[none]';

  const prompt: ComfyUIPrompt = {
    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  MODEL LOADERS
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 271:216 · Dual CLIP Loader (GGUF) ──────────────────────────────────
    "271:216": {
      inputs: {
        clip_name1: "gemma_3_12B_it_fp4_mixed.safetensors",
        clip_name2: "ltx-2.3_text_projection_bf16.safetensors",
        type: "ltxv",
      },
      class_type: "DualCLIPLoaderGGUF",
      _meta: { title: "DualCLIPLoader (GGUF)" },
    },

    // ── 271:215 · UNet Loader (GGUF) ──────────────────────────────────────
    "271:215": {
      inputs: {
        unet_name: "VIDEO\\LTX\\LTX-2.3-dev-Q3_K_M.gguf",
      },
      class_type: "UnetLoaderGGUF",
      _meta: { title: "Unet Loader (GGUF)" },
    },

    // ── 271:254 · VAE Loader – Audio (bf16) ───────────────────────────────
    "271:254": {
      inputs: {
        vae_name: "LTX 2\\LTX23_audio_vae_bf16.safetensors",
        device: "main_device",
        weight_dtype: "bf16",
      },
      class_type: "VAELoaderKJ",
      _meta: { title: "VAELoader KJ – Audio" },
    },

    // ── 271:256 · VAE Loader – Video (bf16) ───────────────────────────────
    "271:256": {
      inputs: {
        vae_name: "LTX 2\\LTX23_video_vae_bf16.safetensors",
        device: "main_device",
        weight_dtype: "bf16",
      },
      class_type: "VAELoaderKJ",
      _meta: { title: "VAELoader KJ – Video" },
    },

    // ── 271:211 · Latent Upscale Model Loader ─────────────────────────────
    "271:211": {
      inputs: {
        model_name: "ltx-2.3-spatial-upscaler-x2-1.1.safetensors",
      },
      class_type: "LatentUpscaleModelLoader",
      _meta: { title: "Load Latent Upscale Model" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  AUDIO INPUT
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 736:725:39 · Load Audio File Path ──────────────────────────────────
    "736:725:39": {
      inputs: {
        file_path: audioFilePath,
        refresh: ["736:725:35", 0],
      },
      class_type: "VRGDG_LoadAudioFilePath",
      _meta: { title: "VRGDG_LoadAudioFilePath" },
    },

    // ── 736:691 · VHS Load Audio ──────────────────────────────────────────
    "736:691": {
      inputs: {
        audio_file: ["736:725:39", 0],
        seek_seconds: 0,
        duration: 0,
      },
      class_type: "VHS_LoadAudio",
      _meta: { title: "Load Audio (Path)🎥🅥🅗🅢" },
    },

    // ── 736:725:35 · Trigger int for audio path refresh ────────────────────
    "736:725:35": {
      inputs: {
        value: resolvedSeed,
      },
      class_type: "PrimitiveInt",
      _meta: { title: "Int – Audio Refresh" },
    },

    // ── 437 · Folder name from audio path ────────────────────────────────
    "437": {
      inputs: {
        value: ["736:725:39", 1],
      },
      class_type: "PrimitiveString",
      _meta: { title: "FolderName" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  SETTINGS (from UI params)
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 736:425 · Width ──────────────────────────────────────────────────
    "736:425": {
      inputs: { value: width },
      class_type: "PrimitiveInt",
      _meta: { title: "Width" },
    },

    // ── 736:426 · Height ─────────────────────────────────────────────────
    "736:426": {
      inputs: { value: height },
      class_type: "PrimitiveInt",
      _meta: { title: "Height" },
    },

    // ── 736:449 · Seed ───────────────────────────────────────────────────
    "736:449": {
      inputs: { value: resolvedSeed },
      class_type: "PrimitiveInt",
      _meta: { title: "Seed" },
    },

    // ── 736:424 · FPS ────────────────────────────────────────────────────
    "736:424": {
      inputs: { value: fps },
      class_type: "PrimitiveInt",
      _meta: { title: "Frames Per Second" },
    },

    // ── 794 · Int → Float (fps for LTXVConditioning) ─────────────────────
    "794": {
      inputs: { value: ["736:424", 0] },
      class_type: "VRGDG_IntToFloat",
      _meta: { title: "VRGDG_IntToFloat – FPS" },
    },

    // ── 795 · Int → Float (fps for VHS_VideoCombine) ─────────────────────
    "795": {
      inputs: { value: ["736:424", 0] },
      class_type: "VRGDG_IntToFloat",
      _meta: { title: "VRGDG_IntToFloat – FPS" },
    },

    // ── 736:551 · Fixed scene duration (0 = use SRT) ─────────────────────
    "736:551": {
      inputs: { value: 0 },
      class_type: "PrimitiveInt",
      _meta: { title: "scene duration when fixed" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  SRT / PROMPT PREPARATION
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 686 · VRGDG Latest SRT Auto Loader ────────────────────────────────
    "686": {
      inputs: {
        trigger: ["690", 0],
        refresh: ["690", 0],
      },
      class_type: "VRGDG_LatestSRTAutoLoader",
      _meta: { title: "VRGDG Latest SRT Auto Loader" },
    },

    // ── 690 · Trigger int ────────────────────────────────────────────────
    "690": {
      inputs: { value: resolvedSeed },
      class_type: "PrimitiveInt",
      _meta: { title: "Int – SRT Trigger" },
    },

    // ── 837 · ComfySwitch – use SRT duration file ─────────────────────────
    "837": {
      inputs: {
        switch: true,
        on_false: ["838", 0],
        on_true: ["686", 0],
      },
      class_type: "ComfySwitchNode",
      _meta: { title: "use SRT duration file" },
    },

    // ── 838 · Empty string fallback ──────────────────────────────────────
    "838": {
      inputs: { value: "" },
      class_type: "PrimitiveString",
      _meta: { title: "String – Empty" },
    },

    // ── 849 · Random seed for EasyMultiCyclingTextPicker ──────────────────
    "849": {
      inputs: { value: resolvedSeed },
      class_type: "PrimitiveInt",
      _meta: { title: "Int – Picker Seed" },
    },

    // ── 885 · Seed forwarded to picker ──────────────────────────────────
    "885": {
      inputs: { value: ["849", 0] },
      class_type: "PrimitiveInt",
      _meta: { title: "Random Seed" },
    },

    // ── 886 · Index forwarded to picker ──────────────────────────────────
    "886": {
      inputs: { value: ["218:287", 2] },
      class_type: "PrimitiveInt",
      _meta: { title: "Index" },
    },

    // ── 887 · Easy Multi Cycling Text Picker (camera + movement) ─────────
    "887": {
      inputs: {
        picker_count: 2,
        joiner: "newline",
        preset_1: "Camera Motion",
        items_1: "Slow push-in\nTrack right\nTrack left\nDolly backward\nHandheld follow\nOver-the-shoulder push-in\nSlow pan right\nSlow pan left\nTilt up\nTilt down\nArc around subject\nOrbit shot\nLow-angle tracking shot\nCrane rising move\nSlow zoom-in",
        label_1: "Camera Motion",
        selection_mode_1: "index",
        two_item_template_1: "start with {item1} then follow with {item2}",
        pick_count_1: 1,
        preset_2: "Character Movement/Motion",
        items_2: cameraCharacterDefaults,
        label_2: "Character Movement/Motion",
        selection_mode_2: "index",
        two_item_template_2: "start with {item1} then follow with {item2}",
        pick_count_2: 1,
        ...emptyPickers(3, 20),
        easy_picker_panel: "",
        index_1: ["886", 0],
        seed_1: ["885", 0],
        index_2: ["218:287", 2],
        seed_2: ["885", 0],
      },
      class_type: "VRGDG_EasyMultiCyclingTextPicker",
      _meta: { title: "VRGDG Easy Multi Cycling Text Picker" },
    },

      // ── 856 · Load Text – Subjects & Scenes (from file on ComfyUI host) ─
    "856": {
      inputs: {
        folder_name: "subjectandscenes",
        use_most_recent: true,
        text_file: "subjectsandscenes.txt",
        folder_name_override: "",
        use_custom_base_path: null,
        custom_base_path: "",
        "Refresh List": null,
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "VRGDG_LoadTextAdvanced – Subjects" },
    },

    // ── 857 · Load Text – Theme/Style (from file on ComfyUI host) ──────
    "857": {
      inputs: {
        folder_name: "themestyle",
        use_most_recent: true,
        text_file: "themestyle.txt",
        folder_name_override: "",
        use_custom_base_path: null,
        custom_base_path: "",
        "Refresh List": null,
      },
      class_type: "VRGDG_LoadTextAdvanced",
      _meta: { title: "VRGDG_LoadTextAdvanced – Theme" },
    },

    // ── 860 · VRGDG Prompt Splitter (per-scene prompt extraction) ────────
    "860": {
      inputs: {
        json_string: effectivePromptJson,
        index: ["218:287", 2],
      },
      class_type: "VRGDG_PromptSplitter_General",
      _meta: { title: "VRGDG_PromptSplitter – text to image prompts" },
    },

    // ── 858 · MultiStringConcat – Assemble LLM input ──────────────────────
    "858": {
      inputs: {
        string_count: 8,
        delimiter: "\\n\\n",
        string_1: "\nUser Input: \n",
        string_2: ["873", 0],
        string_3: "\nSubject and locations: \n",
        string_4: ["856", 0],
        string_5: "\nStyle and theme: ",
        string_6: ["857", 0],
        string_7: "\ntext prompt to convert: \n",
        string_8: ["860", 0],
        string_9: "\nstle an dtheme",
        string_10: "\nOther Notes:",
        string_11: "\nthis is an epic cinematic realistic video with some surreal elements. It must have very detailed scenes,background and lighting. \n \n",
        string_12: "",
        string_13: "",
        string_14: "",
        string_15: "",
        string_16: "",
        string_17: "",
        string_18: "",
        string_19: "",
        string_20: "",
      },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "VRGDG_MultiStringConcat – PROMPT TO LLM BUILDER" },
    },

    // ── 873 · System prompt for LLM ──────────────────────────────────────
    "873": {
      inputs: {
        string_count: 3,
        delimiter: "\\n\\n",
        string_1: t2vLlmSystemPrompt,
        string_2: ["887", 0],
        string_3: "\nText-to-image prompt to convert:\n",
        string_4: "",
        string_5: "",
        string_6: "",
        string_7: "",
        string_8: "",
        string_9: "",
        string_10: "",
        string_11: "",
        string_12: "",
        string_13: "",
        string_14: "",
        string_15: "",
        string_16: "",
        string_17: "",
        string_18: "",
        string_19: "",
        string_20: "",
      },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "VRGDG_MultiStringConcat – System Prompt" },
    },

    // ── 853 · LLM – Convert T2I prompt → T2V prompt ──────────────────────
    "853": {
      inputs: {
        model_file: "supergemma4-26b-uncensored-fast-v2-Q4_K_M.gguf",
        mmproj_file: "mmproj-BF16.gguf",
        task_preset: "custom",
        custom_instructions: t2vLlmSystemPromptFull,
        user_input: ["858", 0],
        trigger_word: "",
        image_count: 0,
        advanced: true,
        unload_after_run: true,
        n_ctx: 12544,
        n_gpu_layers: 99,
        n_threads: 8,
        chat_format: "",
        temperature: 0.4,
        top_p: 0.8,
        max_new_tokens: 32000,
      },
      class_type: "VRGDG_SuperGemmaGGUFChat",
      _meta: { title: "🧠 VRGDG SuperGemma GGUF Chat 🧠" },
    },

    // ── 884:909 · ComfySwitch – use lora trigger word? ────────────────────
    "884:909": {
      inputs: {
        switch: false,
        on_false: ["853", 0],
        on_true: ["884:865", 0],
      },
      class_type: "ComfySwitchNode",
      _meta: { title: "use lora trigger word?" },
    },

    // ── 884:865 · Lora trigger word concat ───────────────────────────────
    "884:865": {
      inputs: {
        string_count: 2,
        delimiter: ",",
        string_1: "",
        string_2: ["853", 0],
        string_3: "",
        string_4: "",
        string_5: "",
        string_6: "",
        string_7: "",
        string_8: "",
        string_9: "",
        string_10: "",
        string_11: "",
        string_12: "",
        string_13: "",
        string_14: "",
        string_15: "",
        string_16: "",
        string_17: "",
        string_18: "",
        string_19: "",
        string_20: "",
      },
      class_type: "VRGDG_MultiStringConcat",
      _meta: { title: "LORA TRIGGER WORD" },
    },

    // ── 231 · CLIP Text Encode (Positive) ───────────────────────────────
    "231": {
      inputs: {
        text: ["884:909", 0],
        clip: ["271:216", 0],
      },
      class_type: "CLIPTextEncode",
      _meta: { title: "CLIP Text Encode (Prompt)" },
    },

    // ── 233 · ConditioningZeroOut (Negative) ─────────────────────────────
    "233": {
      inputs: {
        conditioning: ["231", 0],
      },
      class_type: "ConditioningZeroOut",
      _meta: { title: "ConditioningZeroOut" },
    },

    // ── 181 · LTXVConditioning ──────────────────────────────────────────
    "181": {
      inputs: {
        frame_rate: ["794", 0],
        positive: ["231", 0],
        negative: ["233", 0],
      },
      class_type: "LTXVConditioning",
      _meta: { title: "LTXVConditioning" },
    },

    // ── 842 · VRGDG Optional Multi LoRA Model Only ───────────────────────
    "842": {
      inputs: {
        use_custom_loras: hasLora,
        lora_count: hasLora ? 1 : 1,
        ltx_two_pass_mode: true,
        lora_1: hasLora ? loraName : "[none]",
        strength_1: hasLora ? loraStrength : 1,
        ...emptyLoraSlots(2, 20),
        model: ["271:215", 0],
      },
      class_type: "VRGDG_OptionalMultiLoraModelOnly",
      _meta: { title: "VRGDG Optional Multi LoRA Model Only" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  EMPTY IMAGE / VIDEO / AUDIO LATENTS
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 851 · EmptyImage (black reference for T2V) ───────────────────────
    "851": {
      inputs: {
        width: ["736:425", 0],
        height: ["736:426", 0],
        batch_size: 1,
        color: 0,
      },
      class_type: "EmptyImage",
      _meta: { title: "EmptyImage" },
    },

    // ── 218:279 · Resize Image/Mask ──────────────────────────────────────
    // Even for T2V, we resize the empty image to ensure correct dimensions
    "218:279": {
      inputs: {
        resize_type: "scale dimensions",
        "resize_type.width": ["736:425", 0],
        "resize_type.height": ["736:426", 0],
        "resize_type.crop": "center",
        scale_method: "lanczos",
        input: ["851", 0],
      },
      class_type: "ResizeImageMaskNode",
      _meta: { title: "Resize Image/Mask" },
    },

    // ── 218:280 · LTXVPreprocess ─────────────────────────────────────────
    "218:280": {
      inputs: {
        img_compression: 33,
        image: ["218:279", 0],
      },
      class_type: "LTXVPreprocess",
      _meta: { title: "LTXVPreprocess" },
    },

    // ── 218:200 · Frame Count (from audio split) ─────────────────────────
    "218:200": {
      inputs: {
        value: frameDuration,
      },
      class_type: "PrimitiveInt",
      _meta: { title: "Frame Count" },
    },

    // ── 218:183 · EmptyLTXVLatentVideo ──────────────────────────────────
    "218:183": {
      inputs: {
        width: ["218:278", 0],
        height: ["218:278", 1],
        length: ["218:200", 0],
        batch_size: 1,
      },
      class_type: "EmptyLTXVLatentVideo",
      _meta: { title: "EmptyLTXVLatentVideo" },
    },

    // ── 218:276 · Get Image Size (after resize) ──────────────────────────
    "218:276": {
      inputs: {
        image: ["218:279", 0],
      },
      class_type: "GetImageSize",
      _meta: { title: "Get Image Size" },
    },

    // ── 218:277 · Upscale Image By (halve for latent sizing) ─────────────
    "218:277": {
      inputs: {
        upscale_method: "lanczos",
        scale_by: 0.5,
        image: ["218:275", 0],
      },
      class_type: "ImageScaleBy",
      _meta: { title: "Upscale Image By" },
    },

    // ── 218:275 · EmptyImage for dimension reference ─────────────────────
    "218:275": {
      inputs: {
        width: ["218:276", 0],
        height: ["218:276", 1],
        batch_size: 1,
        color: 0,
      },
      class_type: "EmptyImage",
      _meta: { title: "EmptyImage – Dim Ref" },
    },

    // ── 218:278 · Get Image Size (after halving) ─────────────────────────
    "218:278": {
      inputs: {
        image: ["218:277", 0],
      },
      class_type: "GetImageSize",
      _meta: { title: "Get Image Size – Halved" },
    },

    // ── 218:222 · LTXVImgToVideoInplace (coarse pass – bypass: false) ──
    "218:222": {
      inputs: {
        strength: 1,
        bypass: false,
        vae: ["271:256", 0],
        image: ["218:280", 0],
        latent: ["218:183", 0],
      },
      class_type: "LTXVImgToVideoInplace",
      _meta: { title: "LTXVImgToVideoInplace – Coarse" },
    },

    // ── 218:182 · LTXVEmptyLatentAudio ──────────────────────────────────
    "218:182": {
      inputs: {
        frames_number: ["218:200", 0],
        frame_rate: ["736:424", 0],
        batch_size: 1,
        audio_vae: ["271:254", 0],
      },
      class_type: "LTXVEmptyLatentAudio",
      _meta: { title: "LTXV Empty Latent Audio" },
    },

    // ── 218:240 · LTXVAudioVAEEncode ─────────────────────────────────────
    "218:240": {
      inputs: {
        audio: ["218:287", 13],
        audio_vae: ["271:254", 0],
      },
      class_type: "LTXVAudioVAEEncode",
      _meta: { title: "LTXV Audio VAE Encode" },
    },

    // ── 218:246 · SolidMask ──────────────────────────────────────────────
    "218:246": {
      inputs: {
        value: 0,
        width: ["736:425", 0],
        height: ["736:426", 0],
      },
      class_type: "SolidMask",
      _meta: { title: "SolidMask" },
    },

    // ── 218:245 · SetLatentNoiseMask ─────────────────────────────────────
    "218:245": {
      inputs: {
        samples: ["218:240", 0],
        mask: ["218:246", 0],
      },
      class_type: "SetLatentNoiseMask",
      _meta: { title: "Set Latent Noise Mask" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  COARSE PASS (9-step sampling)
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 235 · RandomNoise ────────────────────────────────────────────────
    "235": {
      inputs: {
        noise_seed: ["736:449", 0],
      },
      class_type: "RandomNoise",
      _meta: { title: "RandomNoise – Coarse" },
    },

    // ── 218:186 · KSamplerSelect ─────────────────────────────────────────
    "218:186": {
      inputs: {
        sampler_name: "euler",
      },
      class_type: "KSamplerSelect",
      _meta: { title: "KSamplerSelect – Coarse" },
    },

    // ── 218:199 · LTXVConcatAVLatent (coarse) ───────────────────────────
    "218:199": {
      inputs: {
        video_latent: ["218:222", 0],
        audio_latent: ["218:245", 0],
      },
      class_type: "LTXVConcatAVLatent",
      _meta: { title: "LTXVConcatAVLatent – Coarse" },
    },

    // ── 218:185 · CFGGuider (coarse) ────────────────────────────────────
    "218:185": {
      inputs: {
        cfg: 1,
        model: ["842", 0],
        positive: ["181", 0],
        negative: ["181", 1],
      },
      class_type: "CFGGuider",
      _meta: { title: "CFGGuider – Coarse" },
    },

    // ── 218:209 · ManualSigmas (coarse – 9 steps) ────────────────────────
    "218:209": {
      inputs: {
        sigmas: "1., 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0.0",
      },
      class_type: "ManualSigmas",
      _meta: { title: "ManualSigmas – Coarse (9 steps)" },
    },

    // ── 218:206 · SamplerCustomAdvanced (coarse) ─────────────────────────
    "218:206": {
      inputs: {
        noise: ["235", 0],
        guider: ["218:185", 0],
        sampler: ["218:186", 0],
        sigmas: ["218:209", 0],
        latent_image: ["218:199", 0],
      },
      class_type: "SamplerCustomAdvanced",
      _meta: { title: "SamplerCustomAdvanced – Coarse" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  RAM/VRAM CLEANUP (after coarse pass)
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 268:267 · VRAMCleanup ────────────────────────────────────────────
    "268:267": {
      inputs: {
        offload_model: false,
        offload_cache: true,
        anything: ["218:206", 1],
      },
      class_type: "VRAMCleanup",
      _meta: { title: "🎈VRAM-Cleanup – After Coarse" },
    },

    // ── 268:266 · RAMCleanup ─────────────────────────────────────────────
    "268:266": {
      inputs: {
        clean_file_cache: true,
        clean_processes: true,
        clean_dlls: true,
        retry_times: 3,
        anything: ["268:267", 0],
      },
      class_type: "RAMCleanup",
      _meta: { title: "🎈RAM-Cleanup – After Coarse" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  SPATIAL UPSCALING
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 219:220 · LTXVSeparateAVLatent (separate for upscaling) ─────────
    "219:220": {
      inputs: {
        av_latent: ["268:266", 0],
      },
      class_type: "LTXVSeparateAVLatent",
      _meta: { title: "LTXVSeparateAVLatent – Pre-upscale" },
    },

    // ── 219:903 · LTXVCropGuides ─────────────────────────────────────────
    "219:903": {
      inputs: {
        positive: ["181", 0],
        negative: ["181", 1],
        latent: ["219:220", 0],
      },
      class_type: "LTXVCropGuides",
      _meta: { title: "LTXVCropGuides" },
    },

    // ── 219:192 · LTXVLatentUpsampler ───────────────────────────────────
    "219:192": {
      inputs: {
        samples: ["219:903", 2],
        upscale_model: ["271:211", 0],
        vae: ["271:256", 0],
      },
      class_type: "LTXVLatentUpsampler",
      _meta: { title: "LTXVLatentUpsampler" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  REFINE PASS (4-step sampling)
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 219:221 · LTXVImgToVideoInplace (refine – bypass: true for T2V) ─
    "219:221": {
      inputs: {
        strength: 1,
        bypass: true,
        vae: ["271:256", 0],
        image: ["851", 0],
        latent: ["219:192", 0],
      },
      class_type: "LTXVImgToVideoInplace",
      _meta: { title: "LTXVImgToVideoInplace – Refine" },
    },

    // ── 219:190 · LTXVConcatAVLatent (refine) ───────────────────────────
    "219:190": {
      inputs: {
        video_latent: ["219:221", 0],
        audio_latent: ["219:220", 1],
      },
      class_type: "LTXVConcatAVLatent",
      _meta: { title: "LTXVConcatAVLatent – Refine" },
    },

    // ── 219:189 · RandomNoise (refine) ───────────────────────────────────
    "219:189": {
      inputs: {
        noise_seed: 0,
      },
      class_type: "RandomNoise",
      _meta: { title: "RandomNoise – Refine" },
    },

    // ── 219:188 · CFGGuider (refine) ────────────────────────────────────
    "219:188": {
      inputs: {
        cfg: 1,
        model: ["842", 1],
        positive: ["219:903", 0],
        negative: ["219:903", 1],
      },
      class_type: "CFGGuider",
      _meta: { title: "CFGGuider – Refine" },
    },

    // ── 219:187 · KSamplerSelect (refine) ────────────────────────────────
    "219:187": {
      inputs: {
        sampler_name: "euler",
      },
      class_type: "KSamplerSelect",
      _meta: { title: "KSamplerSelect – Refine" },
    },

    // ── 219:208 · ManualSigmas (refine – 4 steps) ────────────────────────
    "219:208": {
      inputs: {
        sigmas: "0.909375, 0.725, 0.421875, 0.0",
      },
      class_type: "ManualSigmas",
      _meta: { title: "ManualSigmas – Refine (4 steps)" },
    },

    // ── 219:207 · SamplerCustomAdvanced (refine) ─────────────────────────
    "219:207": {
      inputs: {
        noise: ["219:189", 0],
        guider: ["219:188", 0],
        sampler: ["219:187", 0],
        sigmas: ["219:208", 0],
        latent_image: ["219:190", 0],
      },
      class_type: "SamplerCustomAdvanced",
      _meta: { title: "SamplerCustomAdvanced – Refine" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  VAE DECODE
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 236:223 · LTXVSeparateAVLatent (final separation) ────────────────
    "236:223": {
      inputs: {
        av_latent: ["219:207", 1],
      },
      class_type: "LTXVSeparateAVLatent",
      _meta: { title: "LTXVSeparateAVLatent – Final" },
    },

    // ── 236:196 · VAEDecodeTiled (video) ─────────────────────────────────
    "236:196": {
      inputs: {
        tile_size: 1280,
        overlap: 128,
        temporal_size: 32,
        temporal_overlap: 16,
        samples: ["236:223", 0],
        vae: ["271:256", 0],
      },
      class_type: "VAEDecodeTiled",
      _meta: { title: "VAE Decode (Tiled) – Video" },
    },

    // ── 236:197 · LTXVAudioVAEDecode ─────────────────────────────────────
    "236:197": {
      inputs: {
        samples: ["236:223", 1],
        audio_vae: ["271:254", 0],
      },
      class_type: "LTXVAudioVAEDecode",
      _meta: { title: "LTXV Audio VAE Decode" },
    },

    // ── 236:237:908 · VRAMCleanup (after VAE decode) ────────────────────
    "236:237:908": {
      inputs: {
        offload_model: false,
        offload_cache: true,
        anything: ["271:256", 0],
      },
      class_type: "VRAMCleanup",
      _meta: { title: "🎈VRAM-Cleanup – After VAE" },
    },

    // ── 236:237:907 · RAMCleanup (after VAE decode) ─────────────────────
    "236:237:907": {
      inputs: {
        clean_file_cache: true,
        clean_processes: true,
        clean_dlls: true,
        retry_times: 3,
        anything: ["236:237:908", 0],
      },
      class_type: "RAMCleanup",
      _meta: { title: "🎈RAM-Cleanup – After VAE" },
    },

    // ╔═════════════════════════════════════════════════════════════════════════
    // ║  VRGDG OUTPUT PROCESSING
    // ╚═════════════════════════════════════════════════════════════════════════

    // ── 218:287 · VRGDG_LoadAudioSplit_SRTOnly (orchestrator) ───────────
    "218:287": {
      inputs: {
        srt_file: ["837", 0],
        fixed_duration: ["736:551", 0],
        fps: ["736:424", 0],
        folder_path: ["437", 0],
        enable_auto_queue: true,
        redo_prompt_number: 0,
        use_remake_folder: false,
        overwrite_mode: "backup",
        tail_loss_frames: 25,
        pre_frames: 50,
        audio: ["736:691", 0],
        trigger: ["218:252", 0],
      },
      class_type: "VRGDG_LoadAudioSplit_SRTOnly",
      _meta: { title: "VRGDG_LoadAudioSplit_SRTOnly" },
    },

    // ── 218:252 · Trigger int ────────────────────────────────────────────
    "218:252": {
      inputs: { value: resolvedSeed },
      class_type: "PrimitiveInt",
      _meta: { title: "Int – Split Trigger" },
    },

    // ── 530 · VRGDG_TrimImageBatch_SRTOnly ──────────────────────────────
    "530": {
      inputs: {
        frames_per_scene: ["218:287", 8],
        pre_frames: ["218:287", 9],
        chunk_index: ["218:287", 2],
        fps: ["736:424", 0],
        images: ["236:196", 0],
      },
      class_type: "VRGDG_TrimImageBatch_SRTOnly",
      _meta: { title: "VRGDG_TrimImageBatch_SRTOnly" },
    },

    // ── 297 · VRGDG_AudioCrop ────────────────────────────────────────────
    "297": {
      inputs: {
        start_time: ["218:287", 4],
        end_time: ["218:287", 5],
        audio: ["736:691", 0],
      },
      class_type: "VRGDG_AudioCrop",
      _meta: { title: "✂️ VRGDG Audio Crop" },
    },

    // ── 634 · VRGDG_BuildVideoOutputPath_General_SRT ─────────────────────
    "634": {
      inputs: {
        output_folder: ["218:287", 11],
        chunk_index: ["218:287", 2],
        base_name: "video",
        overwrite_mode: ["218:287", 12],
      },
      class_type: "VRGDG_BuildVideoOutputPath_General_SRT",
      _meta: { title: "VRGDG Build Video Output Path (General_SRT)" },
    },

    // ── 273 · VHS_VideoCombine ──────────────────────────────────────────
    "273": {
      inputs: {
        frame_rate: ["795", 0],
        loop_count: 0,
        filename_prefix: ["634", 0],
        format: "video/h264-mp4",
        pix_fmt: "yuv420p",
        crf: 19,
        save_metadata: true,
        trim_to_audio: false,
        pingpong: false,
        save_output: true,
        images: ["530", 0],
        audio: ["297", 0],
      },
      class_type: "VHS_VideoCombine",
      _meta: { title: "Video Combine 🎥🅥🅗🅢" },
    },

    // ── 640 · VRGDG_CreateFinalVideo_SRT ────────────────────────────────
    "640": {
      inputs: {
        threshold: ["218:287", 7],
        group_list: "-1",
        video_folder: ["218:287", 11],
        trigger: ["273", 0],
        audio: ["736:691", 0],
      },
      class_type: "VRGDG_CreateFinalVideo_SRT",
      _meta: { title: "VRGDG_CreateFinalVideo_SRT" },
    },

    // ── 269:265 · VRAMCleanup (final) ─────────────────────────────────────
    "269:265": {
      inputs: {
        offload_model: false,
        offload_cache: true,
      },
      class_type: "VRAMCleanup",
      _meta: { title: "🎈VRAM-Cleanup – Final" },
    },

    // ── 269:264 · RAMCleanup (final) ──────────────────────────────────────
    "269:264": {
      inputs: {
        clean_file_cache: true,
        clean_processes: true,
        clean_dlls: true,
        retry_times: 3,
        anything: ["269:265", 0],
      },
      class_type: "RAMCleanup",
      _meta: { title: "🎈RAM-Cleanup – Final" },
    },
  };

  return prompt;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ║  CONSTANTS & HELPERS
// ╚══════════════════════════════════════════════════════════════════════════════

/** Full T2V LLM system prompt for text-to-image → text-to-video conversion. */
const t2vLlmSystemPrompt = `Convert the user's text-to-image prompt into a dynamic text-to-video prompt.

Use the image prompt only as the visual reference. Preserve the original subject, setting, outfit, mood, atmosphere, and scene identity. Do not repeat or describe color grading, lighting style, camera photo style, or static image-quality terms unless needed for motion clarity.

Add fast, cinematic motion by giving the subject a clear action sequence, expressive face expressions and body movement, strong gestures, and intentional camera movement. Keep the subject visible and framed throughout.

Output one polished paragraph using this structure:
The [Subject] who is singing with passion in [setting/environment] during [time/weather]. The subject [dynamic performance action]. Their clothing/hair [reacts to movement]. The camera [Camera Motion] while maintaining [subject visibility]. The environment [reacts dynamically].

each word in brackets should be chosen based of user input that would best fit the scene.
NOTE: DO NOT USE ORBIT TYPE CAMERA MOTION, DO NOT USE THE WORD "SPIN" SUBJECT SHOULD NEVER SPIN
Subject should always be physically singing!

Do not add audio, dialogue, captions, text overlays, unrelated characters, new locations, major story changes, color style, lighting style, or image-quality descriptions. Keep it vivid, fast, cinematic, dynamic, and video-ready.`;

/** Full system prompt for the LLM node in the workflow JSON. */
const t2vLlmSystemPromptFull = `Convert the user's text prompt into a dynamic text-to-video prompt.

Use the user's prompt as the full scene foundation. Preserve the original subject, setting, outfit, mood, atmosphere, and scene identity. Since there is no image reference, infer only the missing video details needed to make the scene feel complete, including time of day, weather, lighting behavior, environmental movement, subject movement, camera movement, and performance energy. Do not add unrelated characters, new locations, major story changes, captions, text overlays, dialogue, or audio instructions.

Add fast, cinematic motion by giving the subject a clear action sequence, expressive facial expressions, strong gestures, and intentional camera movement. Keep the subject visible, centered, and clearly framed throughout. Add lighting only as natural scene behavior, such as flickering stage lights, passing sunlight, glowing streetlights, storm flashes, reflections, or shifting shadows, based on what best fits the user's prompt.

Output one polished paragraph using this structure:

The [Subject] who is singing with passion in [setting/environment] during [time/weather]. The subject [dynamic performance action with expressive face, body movement, and strong gestures]. Their clothing/hair [reacts to movement, wind, or performance energy]. The lighting [changes or reacts naturally within the scene]. The camera [Camera Motion] while maintaining [subject visibility and framing]. The environment [reacts dynamically].

Each word in brackets should be chosen based on the user input and what best fits the scene.

Rules:
- This is text-to-video
- Subject must be physically singing with passion
- Do not add audio, dialogue, captions, text overlays, unrelated characters, new locations, major story changes, color grading, camera photo style, or static image-quality descriptions.
- Keep it vivid, fast, cinematic, dynamic, and video-ready.`;

/** Default character movement / camera motion items for the EasyMultiCyclingTextPicker. */
const cameraCharacterDefaults =
  "Walks toward camera with confident swagger\n" +
  "Strides across the frame\n" +
  "Leans toward the camera\n" +
  "Points into the lens\n" +
  "Throws arms wide\n" +
  "Raises both hands overhead\n" +
  "Runs a hand through their hair\n" +
  "Slowly backs away from the camera\n" +
  "Drops to one knee\n" +
  "Throws their head back\n" +
  "Whips a jacket off one shoulder\n" +
  "Stomps forward with attitude\n" +
  "Tilts chin upward\n" +
  "Reaches toward the camera\n" +
  "Collapses dramatically to the floor";

/** Generate empty picker slots (for VRGDG_EasyMultiCyclingTextPicker). */
function emptyPickers(from: number, to: number): Record<string, string | number> {
  const obj: Record<string, string | number> = {};
  for (let i = from; i <= to; i++) {
    obj[`preset_${i}`] = "Custom";
    obj[`items_${i}`] = "";
    obj[`label_${i}`] = "";
    obj[`selection_mode_${i}`] = "index";
    obj[`two_item_template_${i}`] = "start with {item1} then follow with {item2}";
    obj[`pick_count_${i}`] = 1;
  }
  return obj;
}

/** Generate empty LoRA slots. */
function emptyLoraSlots(from: number, to: number): Record<string, string | number> {
  const obj: Record<string, string | number> = {};
  for (let i = from; i <= to; i++) {
    obj[`lora_${i}`] = "[none]";
    obj[`strength_${i}`] = 1;
  }
  return obj;
}

/** Sensible defaults for a T2V test run. */
export function getDefaultT2VParams(): T2VWorkflowParams {
  return {
    scenePrompt: "A cinematic wide shot of a neon-lit city street at night with rain reflections.",
    audioFilePath: "",
    srtFile: "",
    width: 1920,
    height: 1080,
    fps: 24,
    seed: -1,
    loraName: "",
    loraStrength: 1.0,
    cameraMotion: "slow dolly forward",
    characterMovement: "",
    frameDuration: 97,
    promptJson: undefined,
    subjectsAndScenes: undefined,
    themeStyle: undefined,
    storyConcept: undefined,
    srtFilePath: undefined,
  };
}
