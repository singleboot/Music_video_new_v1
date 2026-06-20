import { describe, it, expect } from 'vitest';
import {
  getMergedSuggestions,
  sortSuggestionsByPriority,
  NEXT_STEP_PRIORITY,
} from '../workflowSuggestions';
import { MvsNodeType, PortType } from '../../types';
import { NODE_REGISTRY } from '../../nodes/registry';

describe('getMergedSuggestions', () => {
  it('returns null for a node type with no outputs', () => {
    // SAVE_AUDIO has no outputs
    const result = getMergedSuggestions(MvsNodeType.SAVE_AUDIO);
    expect(result).toBeNull();
  });

  it('returns null for an unknown node type', () => {
    const result = getMergedSuggestions('nonexistent' as MvsNodeType);
    expect(result).toBeNull();
  });

  it('excludes the source node itself (self-reference fix)', () => {
    // MVS_PROMPT has text_out__TEXT output, and MVS_PROMPT also has text_in__TEXT input.
    // Without the self-reference fix, getCompatibleNodes would return MVS_PROMPT itself.
    // With the fix, it should be filtered out.
    const result = getMergedSuggestions(MvsNodeType.MVS_PROMPT);
    expect(result).not.toBeNull();
    const types = result!.list.map((r) => r.type);
    expect(types).not.toContain(MvsNodeType.MVS_PROMPT);
  });

  it('excludes ACE_COVER_GENERATOR from its own suggestions', () => {
    // ACE_COVER_GENERATOR has audio_in__AUDIO input.
    // If ACE_COVER had audio_out__AUDIO, getCompatibleNodes would return it.
    const result = getMergedSuggestions(MvsNodeType.ACE_COVER_GENERATOR);
    expect(result).not.toBeNull();
    const types = result!.list.map((r) => r.type);
    expect(types).not.toContain(MvsNodeType.ACE_COVER_GENERATOR);
  });

  it('returns ACE Cover Generator as first suggestion for MVS_PROMPT', () => {
    const result = getMergedSuggestions(MvsNodeType.MVS_PROMPT);
    expect(result).not.toBeNull();
    // ACE_COVER_GENERATOR should be the top priority for MVS_PROMPT
    const priority = NEXT_STEP_PRIORITY[MvsNodeType.MVS_PROMPT];
    expect(priority).toContain(MvsNodeType.ACE_COVER_GENERATOR);
    expect(result!.list[0].type).toBe(MvsNodeType.ACE_COVER_GENERATOR);
  });

  it('returns Save Audio as first suggestion for ACE_COVER_GENERATOR', () => {
    const result = getMergedSuggestions(MvsNodeType.ACE_COVER_GENERATOR);
    expect(result).not.toBeNull();
    expect(result!.list[0].type).toBe(MvsNodeType.SAVE_AUDIO);
  });

  it('returns firstPort matching the first output port of the source node', () => {
    const result = getMergedSuggestions(MvsNodeType.MVS_PROMPT);
    expect(result).not.toBeNull();
    const reg = NODE_REGISTRY[MvsNodeType.MVS_PROMPT];
    expect(result!.firstPort.id).toBe(reg!.outputs[0].id);
    expect(result!.firstPort.type).toBe(reg!.outputs[0].type);
  });

  it('deduplicates when multiple ports return overlapping results', () => {
    // A node with both AUDIO and TEXT outputs should have deduplicated results
    // since ACE_COVER_GENERATOR appears in both compatible lists
    const result = getMergedSuggestions(MvsNodeType.LOAD_AUDIO);
    expect(result).not.toBeNull();
    const types = result!.list.map((r) => r.type);
    expect(new Set(types).size).toBe(types.length); // All unique
  });

  it('result list has priority-ordered items first', () => {
    const result = getMergedSuggestions(MvsNodeType.YOUTUBE_DOWNLOADER);
    expect(result).not.toBeNull();
    const priority = NEXT_STEP_PRIORITY[MvsNodeType.YOUTUBE_DOWNLOADER]!;

    // Each priority item that exists in the result should appear before any
    // non-priority item (some priority items may not exist if they have no
    // matching input ports for the source node's outputs).
    const priorityIndices = priority
      .map((pt) => result!.list.findIndex((r) => r.type === pt))
      .filter((i) => i !== -1);

    const firstNonPriorityIdx = result!.list.findIndex(
      (r) => !priority.includes(r.type as MvsNodeType),
    );

    if (priorityIndices.length > 0 && firstNonPriorityIdx !== -1) {
      const lastPriorityIdx = Math.max(...priorityIndices);
      expect(lastPriorityIdx).toBeLessThan(firstNonPriorityIdx);
    }
  });
});

describe('sortSuggestionsByPriority', () => {
  // Minimal mock registrations for testing the sort function alone
  const mockRegs = [
    { type: 'node_c', label: 'Charlie', inputs: [], outputs: [] },
    { type: 'node_a', label: 'Alpha', inputs: [], outputs: [] },
    { type: 'node_b', label: 'Bravo', inputs: [], outputs: [] },
  ] as any;

  it('returns list unchanged when no priority is defined', () => {
    const result = sortSuggestionsByPriority(mockRegs, 'unknown' as MvsNodeType);
    expect(result).toHaveLength(3);
  });

  it('returns list unchanged when priority is empty', () => {
    const result = sortSuggestionsByPriority([], MvsNodeType.MVS_PROMPT);
    expect(result).toHaveLength(0);
  });

  it('sorts priority items first, alphabetically sorted remainder', () => {
    // Mock types don't match any real priority (MVS_PROMPT's priority is
    // just ACE_COVER_GENERATOR), so they all fall through to alphabetical
    // sorting by label.
    const result = sortSuggestionsByPriority(mockRegs, MvsNodeType.MVS_PROMPT);

    // All items fall through to alphabetical by label
    expect(result[0].type).toBe('node_a'); // Alpha
    expect(result[1].type).toBe('node_b'); // Bravo
    expect(result[2].type).toBe('node_c'); // Charlie
  });

  it('preserves priority order for matching items using real types', () => {
    // Use actual MvsNodeType values that match ACE_COVER_GENERATOR's priority:
    // [SAVE_AUDIO, PREVIEW_AUDIO]
    const priority = NEXT_STEP_PRIORITY[MvsNodeType.ACE_COVER_GENERATOR]!;
    expect(priority).toContain(MvsNodeType.SAVE_AUDIO);
    expect(priority).toContain(MvsNodeType.PREVIEW_AUDIO);

    // Create mock regs with these actual types, in reverse order
    const regs = [
      { type: MvsNodeType.PREVIEW_AUDIO, label: 'Preview Audio', inputs: [], outputs: [] },
      { type: MvsNodeType.SAVE_AUDIO, label: 'Save Audio', inputs: [], outputs: [] },
    ] as any;

    const result = sortSuggestionsByPriority(regs, MvsNodeType.ACE_COVER_GENERATOR);

    // Even though Save Audio was second in input, it should be first in result
    // because priority order is [SAVE_AUDIO, PREVIEW_AUDIO]
    expect(result[0].type).toBe(MvsNodeType.SAVE_AUDIO);
    expect(result[1].type).toBe(MvsNodeType.PREVIEW_AUDIO);
  });

  it('handles duplicate entries gracefully', () => {
    const regs = [
      { type: 'a', label: 'Alpha', inputs: [], outputs: [] },
      { type: 'b', label: 'Bravo', inputs: [], outputs: [] },
      { type: 'a', label: 'Alpha Dup', inputs: [], outputs: [] }, // duplicate type
    ] as any;

    const result = sortSuggestionsByPriority(regs, MvsNodeType.MVS_PROMPT);
    // Should deduplicate by type, keeping the first occurrence
    const types = result.map((r) => r.type);
    expect(new Set(types).size).toBe(types.length);
  });
});
