/**
 * Sanitizes search queries for SQLite FTS5.
 *
 * Spec requirements:
 * - FTS5 MATCH throws on odd input.
 * - Split into tokens, quote each, join with AND, fall back to OR if no hits.
 * - Hostile search inputs (C++, unbalanced quote, NEAR() etc.) must never cause an error.
 */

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

export function buildFtsQuery(tokens: string[], operator: 'AND' | 'OR' = 'AND'): string {
  if (!tokens || tokens.length === 0) {
    return '';
  }

  // Double-quote every individual token. In FTS5, quoted strings treat keywords (NEAR, AND, OR, NOT)
  // and operators (colons, plus, brackets) as literal search phrases.
  const quoted = tokens.map(t => `"${t.replace(/"/g, '""')}"`);
  return quoted.join(` ${operator} `);
}

export interface SanitizedQuery {
  tokens: string[];
  andQuery: string;
  orQuery: string;
}

export function sanitizeQuery(rawQuery: string): SanitizedQuery {
  const tokens = extractTokens(rawQuery);
  return {
    tokens,
    andQuery: buildFtsQuery(tokens, 'AND'),
    orQuery: buildFtsQuery(tokens, 'OR')
  };
}
