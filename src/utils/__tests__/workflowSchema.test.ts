import { describe, it, expect } from 'vitest';
import { validateWorkflowSchema } from '../workflowSchema';

describe('validateWorkflowSchema', () => {
  it('returns valid for an empty workflow', () => {
    const result = validateWorkflowSchema({ workflowName: 'Test', nodes: [], edges: [] });
    expect(result.valid).toBe(true);
    expect(result.error).toBeNull();
  });

  it('returns valid for a minimal workflow with no nodes/edges', () => {
    const result = validateWorkflowSchema({});
    expect(result.valid).toBe(true);
  });

  it('accepts valid nodes with proper structure', () => {
    const data = {
      nodes: [
        { id: 'n1', type: 'load_audio', position: { x: 100, y: 200 }, data: {} },
        { id: 'n2', type: 'ace_cover_generator', position: { x: 300, y: 200 }, data: {} },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
      ],
    };
    const result = validateWorkflowSchema(data);
    expect(result.valid).toBe(true);
  });

  it('rejects a node without a string id', () => {
    const data = {
      nodes: [
        { id: 123, type: 'test', position: { x: 0, y: 0 } },
      ],
    };
    const result = validateWorkflowSchema(data);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('nodes[0]');
    expect(result.error).toContain('id');
  });

  it('rejects a node without position', () => {
    const data = {
      nodes: [
        { id: 'n1', type: 'test' },
      ],
    };
    const result = validateWorkflowSchema(data);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('position');
  });

  it('rejects an edge without a string source', () => {
    const data = {
      edges: [
        { id: 'e1', target: 'n2' },
      ],
    };
    const result = validateWorkflowSchema(data);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('edges[0]');
  });

  it('rejects non-JSON string input', () => {
    const result = validateWorkflowSchema('not-json');
    expect(result.valid).toBe(false);
    expect(result.error).toBe('Data is not valid JSON');
  });

  it('rejects null input', () => {
    const result = validateWorkflowSchema(null);
    expect(result.valid).toBe(false);
    expect(result.error).toBe('No data provided');
  });

  it('rejects non-object, non-string input', () => {
    const result = validateWorkflowSchema(42);
    expect(result.valid).toBe(false);
    expect(result.error).toBe('Data is neither a string nor an object');
  });

  it('rejects non-array nodes', () => {
    const data = { nodes: 'not-an-array' };
    const result = validateWorkflowSchema(data);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('nodes must be an array');
  });

  it('rejects a non-string workflowName', () => {
    const data = { workflowName: 42 };
    const result = validateWorkflowSchema(data);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('workflowName must be a string');
  });

  it('can parse and validate a JSON string', () => {
    const json = JSON.stringify({
      workflowName: 'My Workflow',
      nodes: [{ id: 'n1', type: 'test', position: { x: 0, y: 0 }, data: {} }],
      edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
    });
    const result = validateWorkflowSchema(json);
    expect(result.valid).toBe(true);
  });
});
