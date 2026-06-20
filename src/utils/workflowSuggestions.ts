import { MvsNodeType, PortType, type NodeRegistration } from '../types';
import { NODE_REGISTRY } from '../nodes/registry';
import { getCompatibleNodes } from '../nodes/templates';

// ─── NextStep suggestion priority: maps source node type → ordered list of
//      recommended downstream node types (highest priority first).
//      Nodes not in this list are sorted after all prioritized ones.
export const NEXT_STEP_PRIORITY: Partial<Record<MvsNodeType, MvsNodeType[]>> = {
  // Audio Input → Cover Generation
  [MvsNodeType.LOAD_AUDIO]: [
    MvsNodeType.ACE_COVER_GENERATOR,
    MvsNodeType.LYRICS_EXTRACTOR,
    MvsNodeType.AUDIO_INFO,
    MvsNodeType.STEM_SEPARATOR,
    MvsNodeType.BEAT_ANALYSIS,
  ],
  [MvsNodeType.YOUTUBE_DOWNLOADER]: [
    MvsNodeType.ACE_COVER_GENERATOR,
    MvsNodeType.LYRICS_EXTRACTOR,
    MvsNodeType.MVS_PROMPT,
  ],
  [MvsNodeType.MVS_PROMPT]: [
    MvsNodeType.ACE_COVER_GENERATOR,
  ],
  [MvsNodeType.GENRE_PROMPT]: [
    MvsNodeType.ACE_COVER_GENERATOR,
  ],
  [MvsNodeType.LYRICS]: [
    MvsNodeType.ACE_COVER_GENERATOR,
    MvsNodeType.LYRICS_RESTYLER,
  ],
  [MvsNodeType.LYRICS_CREATOR]: [
    MvsNodeType.ACE_COVER_GENERATOR,
  ],

  // ACE Cover → Audio Output
  [MvsNodeType.ACE_COVER_GENERATOR]: [
    MvsNodeType.SAVE_AUDIO,
    MvsNodeType.PREVIEW_AUDIO,
  ],

  // Prompt Creator chain
  [MvsNodeType.LYRICS_EXTRACTOR]: [
    MvsNodeType.LYRICS_RESTYLER,
    MvsNodeType.ACE_COVER_GENERATOR,
  ],
  [MvsNodeType.LYRICS_RESTYLER]: [
    MvsNodeType.ACE_COVER_GENERATOR,
  ],
  [MvsNodeType.AUDIO_INFO]: [
    MvsNodeType.ACE_COVER_GENERATOR,
  ],
  [MvsNodeType.STEM_SEPARATOR]: [
    MvsNodeType.LYRICS_EXTRACTOR,
    MvsNodeType.BEAT_ANALYSIS,
  ],
  [MvsNodeType.BEAT_ANALYSIS]: [
    MvsNodeType.VISUAL_CONCEPT_GENERATOR,
  ],
  [MvsNodeType.STORY_INPUT]: [
    MvsNodeType.VISUAL_CONCEPT_GENERATOR,
  ],
  [MvsNodeType.VISUAL_CONCEPT_GENERATOR]: [
    MvsNodeType.PROMPT_PREVIEW,
    MvsNodeType.I2V_PROMPT_BATCH,
  ],
  [MvsNodeType.PROMPT_PREVIEW]: [
    MvsNodeType.I2V_PROMPT_BATCH,
    MvsNodeType.BROLL_ALLOCATOR,
    MvsNodeType.SCENE_IMAGE_GENERATOR,
  ],

  // B-Roll
  [MvsNodeType.BROLL_ALLOCATOR]: [
    MvsNodeType.BROLL_STYLE,
  ],
  [MvsNodeType.BROLL_STYLE]: [
    MvsNodeType.I2V_PROMPT_BATCH,
  ],

  // Character
  [MvsNodeType.CHARACTER_SHEET_GENERATOR]: [
    MvsNodeType.SCENE_IMAGE_GENERATOR,
  ],
  [MvsNodeType.CHARACTER_REF_UPLOAD]: [
    MvsNodeType.SCENE_IMAGE_GENERATOR,
  ],

  // Video T2V
  [MvsNodeType.VIDEO_SETTINGS]: [
    MvsNodeType.T2V_GENERATOR,
    MvsNodeType.SCENE_IMAGE_GENERATOR,
    MvsNodeType.SCENE_VIDEO_GENERATOR,
  ],
  [MvsNodeType.T2V_GENERATOR]: [
    MvsNodeType.VIDEO_PREVIEW,
    MvsNodeType.FINAL_VIDEO,
  ],

  // Video I2V
  [MvsNodeType.I2V_PROMPT_BATCH]: [
    MvsNodeType.SCENE_IMAGE_GENERATOR,
  ],
  [MvsNodeType.SCENE_IMAGE_GENERATOR]: [
    MvsNodeType.IMAGE_REVIEW_GALLERY,
  ],
  [MvsNodeType.IMAGE_REVIEW_GALLERY]: [
    MvsNodeType.SCENE_VIDEO_GENERATOR,
  ],
  [MvsNodeType.SCENE_VIDEO_GENERATOR]: [
    MvsNodeType.VIDEO_PREVIEW,
    MvsNodeType.FINAL_VIDEO,
  ],

  // Video Output
  [MvsNodeType.VIDEO_PREVIEW]: [
    MvsNodeType.FINAL_VIDEO,
  ],
};

// ─── Return type for getMergedSuggestions ──────────────────────────────────

export interface MergedSuggestionsResult {
  /** Deduplicated, priority-sorted list of downstream node registrations. */
  list: NodeRegistration[];
  /** The first output port of the source node (used for menu badge/handle). */
  firstPort: { id: string; type: PortType };
}

/**
 * Collect compatible downstream nodes from ALL output ports of a given node
 * type, deduplicate, filter out self-references, and sort by priority.
 *
 * @param type The source node's MvsNodeType
 * @returns MergedSuggestionsResult or null if no compatible nodes exist
 */
export function getMergedSuggestions(
  type: MvsNodeType,
): MergedSuggestionsResult | null {
  const reg = NODE_REGISTRY[type];
  if (!reg || !reg.outputs || reg.outputs.length === 0) return null;

  // Collect compatible nodes from ALL output ports, deduplicated by reg type,
  // and exclude the source node itself (self-reference bug fix).
  const merged = new Map<string, NodeRegistration>();
  for (const port of reg.outputs) {
    const compat = getCompatibleNodes(port.type, 'output');
    for (const c of compat) {
      if (c.type !== type && !merged.has(c.type)) {
        merged.set(c.type, c);
      }
    }
  }

  if (merged.size === 0) return null;

  let mergedList = Array.from(merged.values());
  mergedList = sortSuggestionsByPriority(mergedList, type);

  return {
    list: mergedList,
    firstPort: reg.outputs[0],
  };
}

/**
 * Sort a list of node registrations so that entries in the priority list come
 * first (in priority order), and all others come after (alphabetically).
 */
export function sortSuggestionsByPriority(
  list: NodeRegistration[],
  sourceType: MvsNodeType,
): NodeRegistration[] {
  const priority = NEXT_STEP_PRIORITY[sourceType];
  if (!priority || priority.length === 0) return list;

  const prioritized: NodeRegistration[] = [];
  const others: NodeRegistration[] = [];

  // Build a map for fast lookup
  const byType = new Map<string, NodeRegistration>();
  for (const reg of list) byType.set(reg.type, reg);

  // Add priority-ordered entries first (if they exist in the list)
  for (const pt of priority) {
    const reg = byType.get(pt);
    if (reg) {
      prioritized.push(reg);
      byType.delete(pt);
    }
  }

  // Remaining entries sorted alphabetically
  others.push(...Array.from(byType.values()));
  others.sort((a, b) => a.label.localeCompare(b.label));

  return [...prioritized, ...others];
}
