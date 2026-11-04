export type MemoryKind = 'decision' | 'fact' | 'preference' | 'todo' | 'handoff';

export const VALID_KINDS: readonly MemoryKind[] = [
  'decision',
  'fact',
  'preference',
  'todo',
  'handoff'
] as const;

export interface MemoryRow {
  id: number;
  kind: MemoryKind;
  project: string | null;
  text: string;
  source: string | null;
  device: string | null;
  created_at: number;
  superseded_by: number | null;
  blob_key?: string | null;
  blob_bytes?: number | null;
  tags?: string | null;
  related_ids?: string | null;
}

export interface SaveMemoryParams {
  kind: string;
  text: string;
  project?: string;
  supersedes?: number;
  blob?: string; // Pattern B: Optional large raw content stored in Cloudflare R2
  tags?: string[] | string; // Optional categorical tags (e.g., ["database", "migration"])
  related_to?: number[] | number; // Optional memory ID(s) this memory links to
}

export interface SearchParams {
  query: string;
  project?: string;
  kind?: string;
  limit?: number;
  offset?: number;
}

export interface RecallParams {
  project?: string;
  kind?: string;
  limit?: number;
  offset?: number;
}

export interface ReadBlobParams {
  id: number;
  max_bytes?: number;
}

export interface QuotaExceededError {
  error: 'quota_exceeded';
  resets_at: string;
}

export interface Env {
  DB: D1Database;
  BLOBS?: R2Bucket;
  AUTH_TOKEN?: string;
  AI?: any; // Cloudflare Workers AI binding (@cf/baai/bge-small-en-v1.5)
  VECTORIZE?: any; // Cloudflare Vectorize Index binding
}

export interface JsonRpcRequest {
  jsonrpc: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}
