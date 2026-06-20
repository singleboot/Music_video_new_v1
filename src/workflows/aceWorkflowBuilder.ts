// ============================================================================
// ACE Step 1.5 Cover Generation – ComfyUI Workflow Builder
// Matches the exact node layout from the user's "Ace Step 1.5 Cover v2_b.json"
// ============================================================================

export interface AceCoverWorkflowParams {
  /** Audio file name already uploaded to ComfyUI (input folder). */
  audioFile: string;
  /** Full lyrics text. */
  lyrics: string;
  /** Genre / style prompt text (passed as `text` to TaskTextEncode). */
  genrePrompt: string;
  /** Beats-per-minute detected or user-supplied. */
  bpm: number;
  /** Musical key + scale, e.g. "C major". */
  keyScale: string;
  /** Target duration in seconds. */
  duration: number;
  /** RNG seed (–1 for random). */
  seed: number;
  /** Sampling steps. */
  steps: number;
  /** AuraFlow shift value. */
  shift: number;
  /** CFG / guidance scale for the CoverGuider. */
  cfg: number;
  /** CFG scale for the TaskTextEncode node. */
  cfgScale: number;
  /** LLM-style temperature (ACE text encoder). */
  temperature: number;
  /** Top-P nucleus sampling (ACE text encoder). */
  topP: number;
  /** Top-K sampling (ACE text encoder). */
  topK: number;
  /** Min-P sampling (ACE text encoder). */
  minP: number;
  /** Sampler algorithm name, e.g. "euler". */
  sampler: string;
  /** Scheduler name, e.g. "simple". */
  scheduler: string;
  /** Denoise strength 0–1. */
  denoise: number;
  /** Lyrics language code, e.g. "en". */
  language: string;
  /** Task type: "cover" | "reinterpretation" | "extend" | "edit". */
  taskType: string;
  /** Time signature, e.g. "4/4". */
  timeSignature: string;
  /** Track name overlay (optional). */
  trackName: string;
  /** Output filename prefix (no extension). */
  filenamePrefix: string;
}

/** A single ComfyUI node entry inside the prompt object. */
interface ComfyNode {
  inputs: Record<string, unknown>;
  class_type: string;
  _meta: { title: string };
}

/** The full prompt object sent to POST /prompt. */
export type ComfyUIPrompt = Record<string, ComfyNode>;

/**
 * Build the ACE Step 1.5 cover-generation workflow.
 *
 * The returned object can be sent directly as `{ prompt: result }` to the
 * ComfyUI `/prompt` endpoint.
 */
export function buildAceCoverWorkflow(params: AceCoverWorkflowParams): ComfyUIPrompt {
  const {
    audioFile,
    lyrics,
    genrePrompt,
    bpm,
    keyScale,
    duration,
    seed,
    steps,
    shift,
    cfg,
    cfgScale,
    temperature,
    topP,
    topK,
    minP,
    sampler,
    scheduler,
    denoise,
    language,
    taskType,
    timeSignature,
    trackName,
    filenamePrefix,
  } = params;

  // Resolve seed – treat ≤0 as "random"
  const resolvedSeed = seed > 0 ? seed : Math.floor(Math.random() * 2 ** 32);

  const prompt: ComfyUIPrompt = {
    // ── 1 · Checkpoint Loader ────────────────────────────────────────────
    "1": {
      inputs: {
        ckpt_name: "ace_step_1.5_turbo_aio.safetensors",
      },
      class_type: "CheckpointLoaderSimple",
      _meta: { title: "Load Checkpoint" },
    },

    // ── 2 · Load Source Audio ────────────────────────────────────────────
    "2": {
      inputs: {
        audio: audioFile,
        start_time: 0,
        duration: duration,
      },
      class_type: "VHS_LoadAudioUpload",
      _meta: { title: "Load Audio (Upload)" },
    },

    // ── 3 · Audio Info (BPM, key, etc.) ──────────────────────────────────
    "3": {
      inputs: {
        audio: ["2", 0], // AUDIO from LoadAudioUpload
      },
      class_type: "AudioInfo",
      _meta: { title: "Audio Info" },
    },

    // ── 4 · VAE Encode Audio (source → latent for cover guidance) ────────
    "4": {
      inputs: {
        audio: ["2", 0],  // AUDIO from LoadAudioUpload
        vae: ["1", 2],    // VAE from checkpoint
      },
      class_type: "VAEEncodeAudio",
      _meta: { title: "VAE Encode Audio" },
    },

    // ── 5 · ACE Step 1.5 Task Text Encode ────────────────────────────────
    "5": {
      inputs: {
        text: genrePrompt,
        task_type: taskType,
        track_name: trackName,
        lyrics: lyrics,
        bpm: bpm,
        duration: duration,
        keyscale: keyScale,
        timesignature: timeSignature,
        language: language,
        seed: resolvedSeed,
        cfg_scale: cfgScale,
        temperature: temperature,
        top_p: topP,
        top_k: topK,
        min_p: minP,
        clip: ["1", 1], // CLIP from checkpoint
      },
      class_type: "ACEStep15TaskTextEncode",
      _meta: { title: "ACE-Step 1.5 Task Text Encode" },
    },

    // ── 6 · Conditioning Zero Out (negative conditioning) ────────────────
    "6": {
      inputs: {
        conditioning: ["5", 0], // CONDITIONING from text encode
      },
      class_type: "ConditioningZeroOut",
      _meta: { title: "Conditioning Zero Out" },
    },

    // ── 7 · Model Sampling AuraFlow ──────────────────────────────────────
    "7": {
      inputs: {
        model: ["1", 0],  // MODEL from checkpoint
        shift: shift,
      },
      class_type: "ModelSamplingAuraFlow",
      _meta: { title: "Model Sampling AuraFlow" },
    },

    // ── 8 · KSampler Select ──────────────────────────────────────────────
    "8": {
      inputs: {
        sampler_name: sampler,
      },
      class_type: "KSamplerSelect",
      _meta: { title: "KSampler Select" },
    },

    // ── 9 · Basic Scheduler ──────────────────────────────────────────────
    "9": {
      inputs: {
        model: ["7", 0],    // MODEL from AuraFlow
        scheduler: scheduler,
        steps: steps,
        denoise: denoise,
      },
      class_type: "BasicScheduler",
      _meta: { title: "Basic Scheduler" },
    },

    // ── 10 · Random Noise ─────────────────────────────────────────────────
    "10": {
      inputs: {
        noise_seed: resolvedSeed,
      },
      class_type: "RandomNoise",
      _meta: { title: "Random Noise" },
    },

    // ── 11 · ACE Step 1.5 Native Cover Guider ────────────────────────────
    "11": {
      inputs: {
        model: ["7", 0],          // MODEL after AuraFlow sampling
        positive: ["5", 0],       // CONDITIONING from text encode
        negative: ["6", 0],       // CONDITIONING from zero-out
        source_latents: ["4", 0], // LATENT from VAEEncodeAudio
        cfg: cfg,
      },
      class_type: "ACEStep15NativeCoverGuider",
      _meta: { title: "ACE-Step 1.5 Cover Guider" },
    },

    // ── 12 · Sampler Custom Advanced ─────────────────────────────────────
    "12": {
      inputs: {
        noise: ["10", 0],   // NOISE from RandomNoise
        guider: ["11", 0],  // GUIDER from CoverGuider
        sampler: ["8", 0],  // SAMPLER from KSamplerSelect
        sigmas: ["9", 0],   // SIGMAS from BasicScheduler
        latent_image: ["4", 0], // LATENT (source) – used as init latent
      },
      class_type: "SamplerCustomAdvanced",
      _meta: { title: "Sampler Custom Advanced" },
    },

    // ── 13 · VAE Decode Audio ────────────────────────────────────────────
    "13": {
      inputs: {
        samples: ["12", 1], // LATENT output from sampler (denoised output)
        vae: ["1", 2],      // VAE from checkpoint
      },
      class_type: "VAEDecodeAudio",
      _meta: { title: "VAE Decode Audio" },
    },

    // ── 14 · Save Audio MP3 ──────────────────────────────────────────────
    "14": {
      inputs: {
        audio: ["13", 0],              // AUDIO from VAE decode
        filename_prefix: filenamePrefix,
        quality: "V0",
        audioUI: "",
      },
      class_type: "SaveAudioMP3",
      _meta: { title: "Save Audio (MP3)" },
    },
  };

  return prompt;
}

/** Convenience: return sensible defaults matching the user's workflow. */
export function getDefaultAceCoverParams(): AceCoverWorkflowParams {
  return {
    audioFile: "input_song.wav",
    lyrics: "",
    genrePrompt: "pop, vocal",
    bpm: 120,
    keyScale: "C major",
    duration: 60,
    seed: -1,
    steps: 30,
    shift: 5,
    cfg: 1,
    cfgScale: 2,
    temperature: 0.85,
    topP: 0.9,
    topK: 0,
    minP: 0,
    sampler: "euler",
    scheduler: "simple",
    denoise: 1,
    language: "en",
    taskType: "cover",
    timeSignature: "4/4",
    trackName: "",
    filenamePrefix: "audio/ace_step_cover",
  };
}
