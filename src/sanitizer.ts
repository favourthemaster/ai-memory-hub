/**
 * Sanitizes search queries for SQLite FTS5.
 *
 * Spec requirements:
 * - FTS5 MATCH throws on odd input.
 * - Split into tokens, quote each, join with AND, fall back to OR if no hits.
 * - Hostile search inputs (C++, unbalanced quote, NEAR() etc.) must never cause an error.
 * - Supports zero-latency synonym expansion for common developer & agent concepts.
 */

export const SYNONYMS: Record<string, string[]> = {
  build: ['build', 'compile', 'bundle', 'pack', 'transpile'],
  compile: ['compile', 'build', 'bundle'],
  deploy: ['deploy', 'deployment', 'release', 'ship', 'publish'],
  deployment: ['deploy', 'deployment', 'release', 'ship', 'publish'],
  ship: ['ship', 'deploy', 'release', 'publish'],
  release: ['release', 'deploy', 'ship', 'version'],
  bug: ['bug', 'issue', 'error', 'defect', 'fail', 'failure', 'crash'],
  error: ['error', 'bug', 'issue', 'exception', 'fail', 'failure'],
  issue: ['issue', 'bug', 'error', 'problem'],
  fix: ['fix', 'resolve', 'patch', 'repair', 'solution'],
  test: ['test', 'tests', 'testing', 'spec', 'verify', 'verification', 'assert'],
  testing: ['testing', 'test', 'spec', 'verification'],
  auth: ['auth', 'authentication', 'token', 'bearer', 'credential', 'key'],
  token: ['token', 'auth', 'bearer', 'key', 'jwt'],
  config: ['config', 'configuration', 'settings', 'options', 'env'],
  configuration: ['config', 'configuration', 'settings'],
  db: ['db', 'database', 'd1', 'sqlite', 'sql', 'schema', 'table'],
  database: ['database', 'db', 'd1', 'sqlite', 'sql'],
  api: ['api', 'endpoint', 'rpc', 'rest', 'http'],
  ui: ['ui', 'frontend', 'interface', 'component', 'view', 'style', 'css'],
  frontend: ['frontend', 'ui', 'client', 'interface'],
  backend: ['backend', 'server', 'worker', 'daemon'],
  server: ['server', 'backend', 'worker', 'service', 'daemon'],
  perf: ['perf', 'performance', 'speed', 'latency', 'benchmark', 'fast'],
  speed: ['speed', 'latency', 'perf', 'performance', 'fast'],
  latency: ['latency', 'speed', 'perf', 'performance', 'timing'],
  remove: ['remove', 'delete', 'drop', 'clean', 'cleanup', 'clear'],
  delete: ['delete', 'remove', 'drop', 'clean', 'cleanup'],
  docs: ['doc', 'docs', 'documentation', 'readme', 'guide'],
  doc: ['doc', 'docs', 'documentation', 'guide'],
  memory: ['memory', 'memories', 'context', 'state'],
  memories: ['memories', 'memory', 'context', 'state']
};

export function extractTokens(rawQuery: string): string[] {
  if (!rawQuery || typeof rawQuery !== 'string') {
    return [];
  }

  // Normalize whitespace and remove control/null characters
  const cleaned = rawQuery.replace(/[\x00-\x1F\x7F]/g, ' ').trim();
  if (!cleaned) {
    return [];
  }

  // Split on whitespace
  const rawParts = cleaned.split(/\s+/);
  const tokens: string[] = [];

  for (const part of rawParts) {
    // Strip leading/trailing punctuation/quotes, but retain internal symbols (like C++, node.js)
    let stripped = part.replace(/^[^a-zA-Z0-9+#]+|[^a-zA-Z0-9+#]+$/g, '').trim();
    if (!stripped) continue;

    // Remove any remaining raw double-quotes or parentheses to prevent syntax errors
    const safeToken = stripped.replace(/["'()]/g, '');
    if (safeToken.length > 0) {
      tokens.push(safeToken);
    }
  }

  return tokens;
}

export function buildFtsQuery(tokens: string[], operator: 'AND' | 'OR' = 'AND', expandSynonyms: boolean = false): string {
  if (!tokens || tokens.length === 0) {
    return '';
  }

  // If not expanding, double-quote every individual token
  if (!expandSynonyms) {
    const quoted = tokens.map(t => `"${t.replace(/"/g, '""')}"`);
    return quoted.join(` ${operator} `);
  }

  // With synonym expansion: expand recognized concepts into ( "token" OR "syn1" OR ... )
  const parts = tokens.map(t => {
    const lower = t.toLowerCase();
    const syns = SYNONYMS[lower];
    if (syns && syns.length > 1) {
      const synQuoted = syns.map(s => `"${s.replace(/"/g, '""')}"`);
      return `(${synQuoted.join(' OR ')})`;
    }
    return `"${t.replace(/"/g, '""')}"`;
  });

  return parts.join(` ${operator} `);
}

export interface SanitizedQuery {
  tokens: string[];
  andQuery: string;
  orQuery: string;
  expandedAndQuery: string;
  expandedOrQuery: string;
}

export function sanitizeQuery(rawQuery: string): SanitizedQuery {
  const tokens = extractTokens(rawQuery);
  return {
    tokens,
    andQuery: buildFtsQuery(tokens, 'AND', false),
    orQuery: buildFtsQuery(tokens, 'OR', false),
    expandedAndQuery: buildFtsQuery(tokens, 'AND', true),
    expandedOrQuery: buildFtsQuery(tokens, 'OR', true)
  };
}
