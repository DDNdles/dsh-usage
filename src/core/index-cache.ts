import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  discoverDshSessionFiles,
  parseDshTranscriptFile,
  type DiscoveredSessionFile,
} from './dsh-parser.js';
import type { CompactUsageEvent, ParsedSessionSummary } from './types.js';

export const INDEX_CACHE_VERSION = 2;
const PARSE_CONCURRENCY = 6;

interface PersistedIndexFile {
  version: number;
  updatedAt: string;
  files: Record<string, ParsedSessionSummary>;
}

export interface IndexSyncResult {
  summaries: ParsedSessionSummary[];
  totalFiles: number;
  parsedFiles: number;
  cachedFiles: number;
  skippedFiles: number;
  scanMs: number;
  cacheHit: boolean;
}

function isCompactUsageEvent(value: unknown): value is CompactUsageEvent {
  if (!Array.isArray(value) || value.length !== 10) return false;

  const [timestamp, key, model, input, cacheRead, cacheWrite, output, reasoning, duration, ttft] =
    value;
  const counters = [input, cacheRead, cacheWrite, output, reasoning];

  return (
    typeof timestamp === 'number' &&
    Number.isFinite(timestamp) &&
    typeof key === 'string' &&
    key.length > 0 &&
    typeof model === 'string' &&
    model.length > 0 &&
    counters.every(
      (counter) =>
        typeof counter === 'number' &&
        Number.isFinite(counter) &&
        Number.isInteger(counter) &&
        counter >= 0,
    ) &&
    typeof duration === 'number' &&
    Number.isFinite(duration) &&
    duration >= -1 &&
    typeof ttft === 'number' &&
    Number.isFinite(ttft) &&
    ttft >= -1
  );
}

function isParsedSessionSummary(
  filePath: string,
  value: unknown,
): value is ParsedSessionSummary {
  if (!value || typeof value !== 'object') return false;
  const summary = value as Record<string, unknown>;

  return (
    summary.filePath === filePath &&
    typeof summary.sig === 'string' &&
    (typeof summary.sessionId === 'string' || summary.sessionId === null) &&
    (typeof summary.createdAt === 'number'
      ? Number.isFinite(summary.createdAt)
      : summary.createdAt === null) &&
    Array.isArray(summary.events) &&
    summary.events.every(isCompactUsageEvent)
  );
}

async function writeAtomicJson(filePath: string, payload: unknown): Promise<void> {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tempPath, JSON.stringify(payload), 'utf8');
  try {
    await fsp.rename(tempPath, filePath);
  } catch {
    await fsp.copyFile(tempPath, filePath);
    await fsp.rm(tempPath, { force: true });
  }
}

async function runPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);
  const runners = Array.from({ length: count }, async () => {
    while (true) {
      signal?.throwIfAborted();
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx]!);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Persistent incremental session index for DeepSeek Harness logs.
 *
 * Key performance properties:
 * 1. Disk cache persists parsed compact event tuples keyed by `filePath` + stat signature (`size:mtime:ctime`).
 * 2. On every refresh/restart, only files whose stat signature changed are decompressed and parsed.
 * 3. Changed files are decoded in parallel via a bounded worker pool (`PARSE_CONCURRENCY`).
 * 4. Persistence is debounced and atomic so disk writes never stall UI responses.
 */
export class SessionIndexCache {
  private entries = new Map<string, ParsedSessionSummary>();
  private diskLoaded = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private persistInFlight: Promise<void> | null = null;

  constructor(private readonly indexPath: string | null) {}

  async loadFromDisk(): Promise<void> {
    if (this.diskLoaded) return;
    this.diskLoaded = true;
    if (!this.indexPath) return;

    try {
      const raw = JSON.parse(await fsp.readFile(this.indexPath, 'utf8')) as PersistedIndexFile;
      if (
        raw?.version !== INDEX_CACHE_VERSION ||
        !raw.files ||
        typeof raw.files !== 'object' ||
        Array.isArray(raw.files)
      ) {
        return;
      }
      for (const [filePath, summary] of Object.entries(raw.files)) {
        if (isParsedSessionSummary(filePath, summary)) this.entries.set(filePath, summary);
      }
    } catch {
      // Cache absent or corrupted -> rebuild cleanly.
    }
  }

  /**
   * Synchronize index against `<dshHome>/sessions` and parse only newly created or modified logs.
   */
  async sync(dshHome: string, signal?: AbortSignal): Promise<IndexSyncResult> {
    const t0 = performance.now();
    signal?.throwIfAborted();
    await this.loadFromDisk();

    const discovered = await discoverDshSessionFiles(dshHome, signal);
    signal?.throwIfAborted();
    const present = new Set<string>();
    const toParse: DiscoveredSessionFile[] = [];
    let cachedFiles = 0;

    for (const item of discovered) {
      present.add(item.filePath);
      const existing = this.entries.get(item.filePath);
      if (existing && existing.sig === item.sig) {
        cachedFiles += 1;
      } else {
        toParse.push(item);
      }
    }

    let pruned = false;
    for (const key of this.entries.keys()) {
      if (!present.has(key)) {
        this.entries.delete(key);
        pruned = true;
      }
    }

    let parsedFiles = 0;
    let skippedFiles = 0;

    if (toParse.length > 0) {
      const parsed = await runPool(toParse, PARSE_CONCURRENCY, async (item) => {
        try {
          return {
            ok: true as const,
            summary: await parseDshTranscriptFile(item.filePath, item.sig, signal),
          };
        } catch (error) {
          if (signal?.aborted) throw error;
          return { ok: false as const, filePath: item.filePath };
        }
      }, signal);
      signal?.throwIfAborted();

      for (const outcome of parsed) {
        if (outcome.ok) {
          this.entries.set(outcome.summary.filePath, outcome.summary);
          parsedFiles += 1;
        } else {
          skippedFiles += 1;
        }
      }
    }

    if (parsedFiles > 0 || pruned) {
      this.schedulePersist();
    }

    const summaries = discovered
      .map((item) => this.entries.get(item.filePath))
      .filter((item): item is ParsedSessionSummary => item !== undefined);

    const scanMs = Math.round((performance.now() - t0) * 100) / 100;
    return {
      summaries,
      totalFiles: discovered.length,
      parsedFiles,
      cachedFiles,
      skippedFiles,
      scanMs,
      cacheHit: parsedFiles === 0 && discovered.length > 0,
    };
  }

  getCachedSummaries(): ParsedSessionSummary[] {
    return [...this.entries.values()];
  }

  hasEntries(): boolean {
    return this.entries.size > 0;
  }

  private schedulePersist(): void {
    if (!this.indexPath) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flushToDisk();
    }, 150);
    if (typeof this.persistTimer.unref === 'function') {
      this.persistTimer.unref();
    }
  }

  async flushToDisk(): Promise<void> {
    if (!this.indexPath) return;
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const payload: PersistedIndexFile = {
      version: INDEX_CACHE_VERSION,
      updatedAt: new Date().toISOString(),
      files: Object.fromEntries(this.entries.entries()),
    };
    const write = writeAtomicJson(this.indexPath, payload).catch(() => undefined);
    this.persistInFlight = write;
    await write;
    if (this.persistInFlight === write) this.persistInFlight = null;
  }

  async dispose(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
      await this.flushToDisk();
    } else if (this.persistInFlight) {
      await this.persistInFlight;
    }
  }
}
