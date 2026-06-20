/**
 * Lightweight runtime schema validator for workflow state loaded from localStorage.
 *
 * Validates structure without external dependencies. Returns `{ valid, error }`
 * so the caller can decide how to handle invalid data.
 */

interface ValidationResult {
  valid: boolean;
  error: string | null;
}

interface StoredWorkflow {
  workflowName?: unknown;
  nodes?: unknown[];
  edges?: unknown[];
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateNode(node: unknown): string | null {
  if (!isPlainObject(node)) return 'Node is not an object';
  if (typeof node.id !== 'string') return 'Node missing string id';
  if (!isPlainObject(node.position)) return 'Node missing position object';
  if (typeof (node.position as Record<string, unknown>).x !== 'number') return 'Node position.x is not a number';
  if (typeof (node.position as Record<string, unknown>).y !== 'number') return 'Node position.y is not a number';
  if (typeof node.type !== 'string') return 'Node missing string type';
  return null;
}

function validateEdge(edge: unknown): string | null {
  if (!isPlainObject(edge)) return 'Edge is not an object';
  if (typeof edge.id !== 'string') return 'Edge missing string id';
  if (typeof edge.source !== 'string') return 'Edge missing string source';
  if (typeof edge.target !== 'string') return 'Edge missing string target';
  return null;
}

export function validateWorkflowSchema(raw: unknown): ValidationResult {
  if (!raw) return { valid: false, error: 'No data provided' };

  let parsed: StoredWorkflow;
  try {
    if (typeof raw === 'string') {
      parsed = JSON.parse(raw) as StoredWorkflow;
    } else if (isPlainObject(raw)) {
      parsed = raw as StoredWorkflow;
    } else {
      return { valid: false, error: 'Data is neither a string nor an object' };
    }
  } catch {
    return { valid: false, error: 'Data is not valid JSON' };
  }

  if (parsed.workflowName !== undefined && !isString(parsed.workflowName)) {
    return { valid: false, error: 'workflowName must be a string' };
  }

  if (parsed.nodes !== undefined) {
    if (!Array.isArray(parsed.nodes)) {
      return { valid: false, error: 'nodes must be an array' };
    }
    for (let i = 0; i < parsed.nodes.length; i++) {
      const err = validateNode(parsed.nodes[i]);
      if (err) return { valid: false, error: `nodes[${i}]: ${err}` };
    }
  }

  if (parsed.edges !== undefined) {
    if (!Array.isArray(parsed.edges)) {
      return { valid: false, error: 'edges must be an array' };
    }
    for (let i = 0; i < parsed.edges.length; i++) {
      const err = validateEdge(parsed.edges[i]);
      if (err) return { valid: false, error: `edges[${i}]: ${err}` };
    }
  }

  return { valid: true, error: null };
}
