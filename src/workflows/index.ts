// ============================================================================
// Workflow Builders – Barrel Export
// ============================================================================

export {
  buildAceCoverWorkflow,
  getDefaultAceCoverParams,
  type AceCoverWorkflowParams,
} from './aceWorkflowBuilder';

export {
  buildPromptCreatorWorkflow,
  getDefaultPromptCreatorParams,
  type PromptCreatorWorkflowParams,
} from './promptCreatorBuilder';

export {
  buildT2VWorkflow,
  getDefaultT2VParams,
  type T2VWorkflowParams,
} from './t2vWorkflowBuilder';

export {
  buildI2VWorkflow,
  getDefaultI2VParams,
  type I2VWorkflowParams,
} from './i2vWorkflowBuilder';

export {
  buildImageGenWorkflow,
  getDefaultImageGenParams,
  type ImageGenWorkflowParams,
} from './imageGenBuilder';

/** Union of all workflow parameter types for generic handling. */
export type AnyWorkflowParams =
  | import('./aceWorkflowBuilder').AceCoverWorkflowParams
  | import('./promptCreatorBuilder').PromptCreatorWorkflowParams
  | import('./t2vWorkflowBuilder').T2VWorkflowParams
  | import('./i2vWorkflowBuilder').I2VWorkflowParams
  | import('./imageGenBuilder').ImageGenWorkflowParams;

/** Re-export the shared ComfyUIPrompt type. */
export type { ComfyUIPrompt } from './aceWorkflowBuilder';
