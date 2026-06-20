// ============================================================================
// Generic Image Generation – ComfyUI Workflow Builder
// Produces a ComfyUI API-compatible prompt JSON for txt2img generation,
// suitable for character sheets, scene backgrounds, or reference images.
// Model-agnostic: uses the standard SD/SDXL/Flux pipeline structure.
// ============================================================================

export interface ImageGenWorkflowParams {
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

interface ComfyNode {
  inputs: Record<string, unknown>;
  class_type: string;
  _meta: { title: string };
}

export type ComfyUIPrompt = Record<string, ComfyNode>;

/**
 * Build a generic txt2img workflow.
 *
 * Core pipeline:
 *   CheckpointLoaderSimple → [LoRA] → CLIPTextEncode (pos/neg)
 *     → KSampler → VAEDecode → SaveImage
 *
 * If `characterRefImage` is provided an IPAdapter Unified Loader +
 * IPAdapter Apply node is added for style/character guidance.
 */
export function buildImageGenWorkflow(params: ImageGenWorkflowParams): ComfyUIPrompt {
  const {
    prompt: positivePrompt,
    negativePrompt,
    width,
    height,
    seed,
    steps,
    cfg,
    modelName,
    loraName,
    loraStrength,
    characterRefImage,
  } = params;

  const resolvedSeed = seed > 0 ? seed : Math.floor(Math.random() * 2 ** 32);

  // Track which node IDs provide MODEL and CLIP so we can re-wire for LoRA
  let modelSource: [string, number] = ["1", 0];
  let clipSource: [string, number] = ["1", 1];

  const prompt: ComfyUIPrompt = {
    // ── 1 · Checkpoint Loader ────────────────────────────────────────────
    "1": {
      inputs: {
        ckpt_name: modelName,
      },
      class_type: "CheckpointLoaderSimple",
      _meta: { title: "Load Checkpoint" },
    },

    // ── 2 · CLIP Text Encode – Positive ──────────────────────────────────
    "2": {
      inputs: {
        text: positivePrompt,
        clip: clipSource,
      },
      class_type: "CLIPTextEncode",
      _meta: { title: "CLIP Text Encode – Positive" },
    },

    // ── 3 · CLIP Text Encode – Negative ──────────────────────────────────
    "3": {
      inputs: {
        text: negativePrompt || "worst quality, blurry, watermark, text, deformed, ugly",
        clip: clipSource,
      },
      class_type: "CLIPTextEncode",
      _meta: { title: "CLIP Text Encode – Negative" },
    },

    // ── 4 · Empty Latent Image ───────────────────────────────────────────
    "4": {
      inputs: {
        width: width,
        height: height,
        batch_size: 1,
      },
      class_type: "EmptyLatentImage",
      _meta: { title: "Empty Latent Image" },
    },

    // ── 5 · KSampler ─────────────────────────────────────────────────────
    "5": {
      inputs: {
        model: modelSource,
        positive: ["2", 0],
        negative: ["3", 0],
        latent_image: ["4", 0],
        seed: resolvedSeed,
        steps: steps,
        cfg: cfg,
        sampler_name: "euler",
        scheduler: "normal",
        denoise: 1.0,
      },
      class_type: "KSampler",
      _meta: { title: "KSampler" },
    },

    // ── 6 · VAE Decode ───────────────────────────────────────────────────
    "6": {
      inputs: {
        samples: ["5", 0],
        vae: ["1", 2],      // VAE from checkpoint
      },
      class_type: "VAEDecode",
      _meta: { title: "VAE Decode" },
    },

    // ── 7 · Save Image ───────────────────────────────────────────────────
    "7": {
      inputs: {
        images: ["6", 0],
        filename_prefix: "imagegen/output",
      },
      class_type: "SaveImage",
      _meta: { title: "Save Image" },
    },
  };

  // ── Optional LoRA injection ────────────────────────────────────────────
  if (loraName && loraName.trim() !== "") {
    prompt["10"] = {
      inputs: {
        lora_name: loraName,
        strength_model: loraStrength,
        strength_clip: loraStrength,
        model: ["1", 0],
        clip: ["1", 1],
      },
      class_type: "LoraLoader",
      _meta: { title: "LoRA Loader" },
    };

    modelSource = ["10", 0];
    clipSource = ["10", 1];

    // Re-wire downstream consumers
    (prompt["2"].inputs as Record<string, unknown>).clip = clipSource;
    (prompt["3"].inputs as Record<string, unknown>).clip = clipSource;
    (prompt["5"].inputs as Record<string, unknown>).model = modelSource;
  }

  // ── Optional IPAdapter for character reference ─────────────────────────
  if (characterRefImage && characterRefImage.trim() !== "") {
    // Load the reference image
    prompt["20"] = {
      inputs: {
        image: characterRefImage,
        upload: "image",
      },
      class_type: "LoadImage",
      _meta: { title: "Load Character Reference Image" },
    };

    // IPAdapter Unified Loader (loads the IPAdapter model + CLIP Vision)
    prompt["21"] = {
      inputs: {
        model: modelSource,
        preset: "PLUS (high strength)",
        ipadapter: null,
      },
      class_type: "IPAdapterUnifiedLoader",
      _meta: { title: "IPAdapter Unified Loader" },
    };

    // IPAdapter Apply
    prompt["22"] = {
      inputs: {
        model: ["21", 0],                // Model with IPAdapter applied
        ipadapter: ["21", 1],            // IPAdapter model reference
        image: ["20", 0],                // Reference image
        weight: 0.8,
        weight_type: "style transfer",
        start_at: 0.0,
        end_at: 1.0,
        attn_mask: null,
      },
      class_type: "IPAdapterApply",
      _meta: { title: "IPAdapter Apply" },
    };

    // Re-wire the KSampler to use the IPAdapter-enhanced model
    (prompt["5"].inputs as Record<string, unknown>).model = ["22", 0];
  }

  return prompt;
}

/** Sensible defaults for a quick image generation test. */
export function getDefaultImageGenParams(): ImageGenWorkflowParams {
  return {
    prompt: "A detailed character portrait, high quality, studio lighting, 4k",
    negativePrompt: "worst quality, blurry, watermark, text, deformed, ugly, low resolution",
    width: 1024,
    height: 1024,
    seed: -1,
    steps: 25,
    cfg: 7.0,
    modelName: "sd_xl_base_1.0.safetensors",
    loraName: "",
    loraStrength: 1.0,
    characterRefImage: undefined,
  };
}
