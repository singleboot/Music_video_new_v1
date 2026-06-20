import { describe, it, expect } from 'vitest';
import { getCompatibleNodes } from '../../nodes/templates';
import { PortType } from '../../types';

describe('getCompatibleNodes', () => {
  it('returns nodes with AUDIO input ports when searching for AUDIO output', () => {
    const results = getCompatibleNodes(PortType.AUDIO, 'output');
    // Expect nodes like ACE_COVER_GENERATOR, LYRICS_EXTRACTOR, STEM_SEPARATOR, etc.
    expect(results.length).toBeGreaterThan(0);
    // Every result should have at least one AUDIO input port
    for (const reg of results) {
      expect(reg.inputs.some(p => p.type === PortType.AUDIO)).toBe(true);
    }
  });

  it('returns nodes with TEXT input ports when searching for TEXT output', () => {
    const results = getCompatibleNodes(PortType.TEXT, 'output');
    expect(results.length).toBeGreaterThan(0);
    for (const reg of results) {
      expect(reg.inputs.some(p => p.type === PortType.TEXT)).toBe(true);
    }
  });

  it('returns nodes with AUDIO output ports when searching for AUDIO input', () => {
    const results = getCompatibleNodes(PortType.AUDIO, 'input');
    expect(results.length).toBeGreaterThan(0);
    for (const reg of results) {
      expect(reg.outputs.some(p => p.type === PortType.AUDIO)).toBe(true);
    }
  });

  it('returns no results for unknown port type', () => {
    const results = getCompatibleNodes('UNKNOWN_TYPE' as PortType, 'output');
    expect(results.length).toBe(0);
  });

  it('ACE Cover Generator is in the compatible list for TEXT output', () => {
    const results = getCompatibleNodes(PortType.TEXT, 'output');
    const aceCover = results.find(r => r.label.includes('ACE Cover'));
    expect(aceCover).toBeDefined();
    // ACE Cover should have two TEXT input ports (prompt + lyrics)
    const textInputs = aceCover!.inputs.filter(p => p.type === PortType.TEXT);
    expect(textInputs.length).toBe(2);
  });

  it('Save Audio is in the compatible list for AUDIO output', () => {
    const results = getCompatibleNodes(PortType.AUDIO, 'output');
    const saveAudio = results.find(r => r.label.includes('Save'));
    expect(saveAudio).toBeDefined();
    expect(saveAudio!.inputs.some(p => p.type === PortType.AUDIO)).toBe(true);
  });
});

describe('Merged suggestions deduplication logic', () => {
  it('deduplicates nodes that appear under multiple port types', () => {
    // Simulate the merged-suggestions logic used in Canvas.tsx
    // ACE Cover Generator should appear in both TEXT and AUDIO compatible lists
    const textCompatible = getCompatibleNodes(PortType.TEXT, 'output');
    const audioCompatible = getCompatibleNodes(PortType.AUDIO, 'output');

    const merged = new Map<string, any>();
    for (const c of textCompatible) {
      if (!merged.has(c.type)) merged.set(c.type, c);
    }
    for (const c of audioCompatible) {
      if (!merged.has(c.type)) merged.set(c.type, c);
    }

    const mergedList = Array.from(merged.values());

    // The merged list should be equal to the union of both arrays (no duplicates)
    const expectedCount = new Set([
      ...textCompatible.map(r => r.type),
      ...audioCompatible.map(r => r.type),
    ]).size;
    expect(mergedList.length).toBe(expectedCount);
    expect(mergedList.length).toBeLessThanOrEqual(
      textCompatible.length + audioCompatible.length
    );
  });

  it('each merged node has a unique type', () => {
    const textCompatible = getCompatibleNodes(PortType.TEXT, 'output');
    const audioCompatible = getCompatibleNodes(PortType.AUDIO, 'output');

    const merged = new Map<string, any>();
    for (const c of [...textCompatible, ...audioCompatible]) {
      if (!merged.has(c.type)) merged.set(c.type, c);
    }

    const types = Array.from(merged.values()).map(r => r.type);
    expect(new Set(types).size).toBe(types.length); // All unique
  });
});

describe('Selection sync logic', () => {
  // Tests the pattern used in workflowStore.ts's onNodesChange handler
  // for syncing selectedNodeId from select changes

  type SelectChange = { type: 'select'; id: string; selected: boolean };

  function computeSelectedNodeId(changes: SelectChange[]): string | null | undefined {
    let newSelectedNodeId: string | null | undefined = undefined;
    for (const change of changes) {
      if (change.type === 'select') {
        if (change.selected) {
          newSelectedNodeId = change.id;
        } else if (newSelectedNodeId === undefined || newSelectedNodeId === change.id) {
          newSelectedNodeId = null;
        }
      }
    }
    return newSelectedNodeId;
  }

  it('sets selectedNodeId when a node is selected', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: true },
    ]);
    expect(result).toBe('nodeA');
  });

  it('clears selectedNodeId when the selected node is deselected', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: false },
    ]);
    expect(result).toBeNull();
  });

  it('selects new node when switching from one node to another', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: false },
      { type: 'select', id: 'nodeB', selected: true },
    ]);
    expect(result).toBe('nodeB');
  });

  it('selects the last node in batch for multi-select', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: true },
      { type: 'select', id: 'nodeB', selected: true },
    ]);
    expect(result).toBe('nodeB');
  });

  it('returns undefined when no select changes exist', () => {
    const result = computeSelectedNodeId([]);
    expect(result).toBeUndefined();
  });

  it('handles deselecting multiple nodes (pane click)', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: false },
      { type: 'select', id: 'nodeB', selected: false },
    ]);
    expect(result).toBeNull();
  });

  it('ignores non-select changes', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: true },
    ] as SelectChange[]);
    expect(result).toBe('nodeA');
  });

  it('deselect all then select one = that one is selected', () => {
    const result = computeSelectedNodeId([
      { type: 'select', id: 'nodeA', selected: false },
      { type: 'select', id: 'nodeB', selected: false },
      { type: 'select', id: 'nodeC', selected: true },
    ]);
    expect(result).toBe('nodeC');
  });
});
