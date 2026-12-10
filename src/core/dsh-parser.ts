import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { CompactUsageEvent, ParsedSessionSummary } from './types.js';
import {
  DSH_SESSION_LOG_MAX_BYTES,
  DSH_SESSION_TEXT_MAX_BYTES,
  decodeDshZstdSync,
} from './zstd.js';

const DSH_SESSION_LOG_PATTERN = /^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/;
const MIN_DSH_TIMESTAMP_MS = Date.UTC(2020, 0, 1);
const MAX_STEP_DURATION_MS = 60 * 60 * 1000;
const DISCOVERY_CONCURRENCY = 8;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  worker: (item: T) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const count = Math.min(DISCOVERY_CONCURRENCY, items.length);
  const runners = Array.from({ length: count }, async () => {
    while (true) {
      signal?.throwIfAborted();
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index]!);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Relevant DSH JSONL event types for token accounting, deduplication, and TPS/TTFT timing.
 * All other event types (`tool/result`, `user/message`, `request/context`, `todo/write`, etc.)
 * are skipped before `JSON.parse`, avoiding 85-95% of parsing work on large logs.
 */
const RELEVANT_EVENT_TYPES = new Set([
  'session',
  'session/start',
  'session/end-seed',
  'request/header',
  'step/start',
  'step/end',
  'turn/start',
  'turn/end',
  'assistant/attempt',
  'assistant/chunk',
  'assistant/message',
  'message/assistant',
]);

export function isDshSessionLogName(name: string): boolean {
  return typeof name === 'string' && DSH_SESSION_LOG_PATTERN.test(name);
}

export function parseDshVersion(name: string): number {
  const match = typeof name === 'string' ? name.match(/\.v(\d+)\.jsonl/) : null;
  return match ? Number.parseInt(match[1]!, 10) : 0;
}

export function normalizeDshModelName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const slash = trimmed.lastIndexOf('/');
  const name = slash >= 0 ? trimmed.slice(slash + 1) : trimmed;
  return name || null;
}

function nonNegativeInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function eventTimestampMs(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n >= MIN_DSH_TIMESTAMP_MS ? n : null;
}

function normalizeSessionId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim().replace(/^session-/, '');
  return id || null;
}

/**
 * Fast O(1) extractor for the `"type":"..."` field from a JSONL line without calling JSON.parse.
 * DSH writes `"type"` within the first ~100 bytes of each SessionEvent record.
 * Falls back to `null` if escaped or malformed (caller can then skip or parse safely).
 */
export function sniffEventType(line: string): string | null {
  // Search in the prefix first (99.9% hit), then full line if needed.
  const searchWindow = line.length > 256 ? line.slice(0, 256) : line;
  let idx = searchWindow.indexOf('"type"');
  if (idx < 0 && line.length > 256) {
    idx = line.indexOf('"type"');
  }
  if (idx < 0) return null;
  let pos = idx + 6;
  const len = line.length;
  while (pos < len) {
    const ch = line.charCodeAt(pos);
    if (ch === 32 || ch === 9 || ch === 13 || ch === 10) {
      pos += 1;
      continue;
    }
    break;
  }
  if (pos >= len || line.charCodeAt(pos) !== 58 /* ':' */) return null;
  pos += 1;
  while (pos < len) {
    const ch = line.charCodeAt(pos);
    if (ch === 32 || ch === 9 || ch === 13 || ch === 10) {
      pos += 1;
      continue;
    }
    break;
  }
  if (pos >= len || line.charCodeAt(pos) !== 34 /* '"' */) return null;
  const start = pos + 1;
  const end = line.indexOf('"', start);
  if (end < 0 || end - start > 64) return null;
  return line.slice(start, end);
}

/**
 * Extract the timestamp (epoch ms) of the first emitted token chunk from a DSH
 * `assistant/message` stream (supports both raw `chunk` entries and v4 packed runs).
 * Mirrors xiufengsun/TokenTracker `src/lib/dsh-session.js#firstStreamTokenTime`.
 */
export function firstStreamTokenTime(stream: unknown): number | null {
  if (!Array.isArray(stream)) return null;
  for (const record of stream) {
    if (!record || typeof record !== 'object') continue;
    const rec = record as Record<string, unknown>;
    if (rec.type === 'chunk') {
      const chunk = rec.chunk as Record<string, unknown> | undefined;
      const ctype = chunk?.type;
      const isToken =
        ctype === 'text-delta' || ctype === 'reasoning-delta'
          ? typeof chunk?.text === 'string' && chunk.text.length > 0
          : ctype === 'tool-call-delta' &&
            ((typeof chunk?.argumentsDelta === 'string' && chunk.argumentsDelta.length > 0) ||
              (typeof chunk?.name === 'string' && chunk.name.length > 0));
      if (isToken) {
        const time = eventTimestampMs(rec.time);
        if (time !== null) return time;
      }
    } else if (
      rec.type === 'text-chunks' ||
      rec.type === 'reasoning-chunks' ||
      rec.type === 'tool-call-chunks'
    ) {
      const isTool = rec.type === 'tool-call-chunks';
      const fragments = isTool ? rec.args : rec.texts;
      let time = eventTimestampMs(rec.time0);
      if (time === null || !Array.isArray(fragments)) continue;
      const dt = Array.isArray(rec.dt) ? rec.dt : null;
      for (let i = 0; i < fragments.length; i += 1) {
        if (i > 0) {
          const gap = dt ? dt[i - 1] : undefined;
          if (typeof gap !== 'number' || !Number.isFinite(gap)) break;
          time += gap;
        }
        const frag = fragments[i];
        if (
          (typeof frag === 'string' && frag.length > 0) ||
          (isTool && typeof rec.name === 'string' && rec.name.length > 0)
        ) {
          return time;
        }
      }
    }
  }
  return null;
}

interface OpenStep {
  turn: number;
  step: number;
  ts: number | null;
  failed: boolean;
}

function computeMessageTiming(
  data: Record<string, unknown>,
  openStep: OpenStep | null,
  endTs: number | null,
): { durationMs: number; ttftMs: number } {
  if (
    !openStep ||
    openStep.failed ||
    openStep.ts === null ||
    endTs === null ||
    data.interrupted ||
    openStep.turn !== data.turn ||
    openStep.step !== data.step
  ) {
    return { durationMs: -1, ttftMs: -1 };
  }
  const stream = Array.isArray(data.stream) ? (data.stream as Array<Record<string, unknown>>) : null;
  if (stream) {
    let finish: Record<string, unknown> | undefined;
    for (let i = stream.length - 1; i >= 0; i -= 1) {
      const rec = stream[i];
      if (rec?.type === 'chunk' && (rec.chunk as Record<string, unknown> | undefined)?.type === 'finish') {
        finish = rec;
        break;
      }
    }
    const reasonKind = ((finish?.chunk as Record<string, unknown> | undefined)?.reason as Record<string, unknown> | undefined)?.kind;
    if (!finish || typeof reasonKind !== 'string' || reasonKind === 'error' || reasonKind === 'aborted') {
      return { durationMs: -1, ttftMs: -1 };
    }
  }
  const durationMs = endTs - openStep.ts;
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > MAX_STEP_DURATION_MS) {
    return { durationMs: -1, ttftMs: -1 };
  }
  const firstToken = stream ? firstStreamTokenTime(stream) : null;
  const ttftMs =
    firstToken !== null && firstToken >= openStep.ts && firstToken <= endTs
      ? Math.round(firstToken - openStep.ts)
      : -1;
  return { durationMs: Math.round(durationMs), ttftMs };
}

export interface DiscoveredSessionFile {
  filePath: string;
  sig: string;
  size: number;
  mtimeMs: number;
}

async function safeReaddir(dir: string): Promise<fs.Dirent[]> {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

export function selectDshTranscriptName(
  sessionDir: string,
  candidates: Array<{ name: string; full: string; mtimeMs: number }>,
): { name: string; full: string; mtimeMs: number } | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;
  candidates.sort(
    (left, right) =>
      right.mtimeMs - left.mtimeMs ||
      parseDshVersion(right.name) - parseDshVersion(left.name) ||
      Number(right.name.endsWith('.zstd')) - Number(left.name.endsWith('.zstd')) ||
      left.name.localeCompare(right.name),
  );
  return candidates[0] ?? null;
}

/**
 * Discover all canonical DeepSeek Harness session transcript files under `<dshHome>/sessions`
 * in parallel and return their stat signatures so unchanged files can be served straight from
 * the persistent index cache without ever opening or decompressing them.
 */
export async function discoverDshSessionFiles(
  dshHome: string,
  signal?: AbortSignal,
): Promise<DiscoveredSessionFile[]> {
  signal?.throwIfAborted();
  const sessionsRoot = path.join(dshHome, 'sessions');
  const projects = await safeReaddir(sessionsRoot);
  signal?.throwIfAborted();
  if (projects.length === 0) return [];

  const projectDirs = projects
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(sessionsRoot, entry.name));

  const perProject = await mapWithConcurrency(
    projectDirs,
    async (projectDir) => {
      signal?.throwIfAborted();
      const sessions = await safeReaddir(projectDir);
      signal?.throwIfAborted();
      const sessionDirs = sessions
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(projectDir, entry.name));

      return mapWithConcurrency(
        sessionDirs,
        async (sessionDir) => {
          signal?.throwIfAborted();
          const artifacts = await safeReaddir(sessionDir);
          signal?.throwIfAborted();
          const matching = artifacts.filter(
            (artifact) => artifact.isFile() && isDshSessionLogName(artifact.name),
          );
          if (matching.length === 0) return [] as DiscoveredSessionFile[];

          if (matching.length === 1) {
            const full = path.join(sessionDir, matching[0]!.name);
            try {
              const stat = await fsp.stat(full);
              if (!stat.isFile()) return [];
              return [
                {
                  filePath: full,
                  sig: `${stat.size}:${Math.trunc(stat.mtimeMs)}:${Math.trunc(stat.ctimeMs)}`,
                  size: stat.size,
                  mtimeMs: stat.mtimeMs,
                },
              ];
            } catch {
              // File vanished mid-scan.
            }
            return [];
          }

          const ranked = (
            await mapWithConcurrency(
              matching,
              async (artifact) => {
                const full = path.join(sessionDir, artifact.name);
                try {
                  const stat = await fsp.stat(full);
                  if (!stat.isFile()) return null;
                  return {
                    name: artifact.name,
                    full,
                    mtimeMs: stat.mtimeMs,
                    sig: `${stat.size}:${Math.trunc(stat.mtimeMs)}:${Math.trunc(stat.ctimeMs)}`,
                    size: stat.size,
                  };
                } catch {
                  return null;
                }
              },
              signal,
            )
          ).filter((item): item is NonNullable<typeof item> => item !== null);

          const selected = selectDshTranscriptName(sessionDir, ranked);
          if (selected) {
            const match = ranked.find((item) => item.full === selected.full);
            if (match) {
              return [
                {
                  filePath: match.full,
                  sig: match.sig,
                  size: match.size,
                  mtimeMs: match.mtimeMs,
                },
              ];
            }
          }
          return [];
        },
        signal,
      );
    },
    signal,
  );

  signal?.throwIfAborted();
  const flat = perProject.flat(2);
  flat.sort((a, b) => a.filePath.localeCompare(b.filePath));
  return flat;
}

/**
 * Parse a decoded DSH session JSONL string into compact usage/timing tuples.
 * Never retains prompt text, assistant bodies, or tool arguments.
 */
export function parseDshTranscriptText(
  text: string,
  filePath: string,
  sig: string,
  signal?: AbortSignal,
): ParsedSessionSummary {
  signal?.throwIfAborted();
  let sessionId: string | null = null;
  let createdAt: number | null = null;
  let fallbackModel: string | null = null;
  let isSeeded = false;
  let seedLength: number | null = null;
  let inheritedThrough = -1;
  let openStep: OpenStep | null = null;

  const rawEvents: Array<{
    line: number;
    seq: number | null;
    tuple: CompactUsageEvent;
  }> = [];

  const textLen = text.length;
  let lineStart = 0;
  let lineIndex = 0;

  while (lineStart <= textLen) {
    if (lineIndex % 256 === 0) signal?.throwIfAborted();
    let lineEnd = text.indexOf('\n', lineStart);
    if (lineEnd < 0) lineEnd = textLen;
    if (lineEnd > lineStart) {
      const line =
        text.charCodeAt(lineEnd - 1) === 13
          ? text.slice(lineStart, lineEnd - 1)
          : text.slice(lineStart, lineEnd);

      if (line.length > 0) {
        const sniffed = sniffEventType(line);
        // Fast reject: skip lines whose event type doesn't affect token/timing accounting.
        const shouldParse =
          sniffed === null
            ? line.includes('"assistant/message"') ||
              line.includes('"message/assistant"') ||
              line.includes('"step/start"') ||
              line.includes('"request/header"') ||
              line.includes('"session"')
            : RELEVANT_EVENT_TYPES.has(sniffed) &&
              (sniffed !== 'assistant/chunk' || line.includes('"finish"'));

        if (shouldParse) {
          let entry: Record<string, unknown> | null = null;
          try {
            const parsed = JSON.parse(line);
            if (parsed && typeof parsed === 'object') {
              entry = parsed as Record<string, unknown>;
            }
          } catch {
            // Skip torn or corrupt line safely.
          }

          if (entry) {
            const type = typeof entry.type === 'string' ? entry.type : '';
            const data =
              entry.data && typeof entry.data === 'object'
                ? (entry.data as Record<string, unknown>)
                : null;
            const seq =
              typeof entry.seq === 'number' && Number.isFinite(entry.seq) ? entry.seq : null;

            switch (type) {
              case 'session':
              case 'session/start': {
                const id =
                  normalizeSessionId(entry.id) ??
                  normalizeSessionId(data?.id) ??
                  normalizeSessionId(data?.sessionId);
                if (id) sessionId = id;
                const created =
                  eventTimestampMs(entry.createdAt) ?? eventTimestampMs(data?.createdAt);
                if (created !== null) createdAt = created;
                if (entry.isSeeded === true || data?.isSeeded === true) isSeeded = true;
                const rawSeedLen = Number(entry.seedLength ?? data?.seedLength);
                if (Number.isSafeInteger(rawSeedLen) && rawSeedLen >= 0) {
                  seedLength = rawSeedLen;
                }
                break;
              }
              case 'session/end-seed': {
                if (data?.inherited === true) {
                  inheritedThrough = lineIndex;
                }
                break;
              }
              case 'request/header': {
                const header = data?.header as Record<string, unknown> | undefined;
                const config = header?.config as Record<string, unknown> | undefined;
                const model = normalizeDshModelName(config?.model);
                if (model) fallbackModel = model;
                break;
              }
              case 'step/start': {
                openStep =
                  Number.isInteger(data?.turn) && Number.isInteger(data?.step)
                    ? {
                        turn: data!.turn as number,
                        step: data!.step as number,
                        ts: eventTimestampMs(entry.time),
                        failed: false,
                      }
                    : null;
                break;
              }
              case 'assistant/attempt':
              case 'assistant/chunk': {
                const chunk = data?.chunk as Record<string, unknown> | undefined;
                const reasonKind = (chunk?.reason as Record<string, unknown> | undefined)?.kind;
                const failedFinish =
                  type === 'assistant/chunk' &&
                  chunk?.type === 'finish' &&
                  (reasonKind === 'error' || reasonKind === 'aborted');
                if (
                  (type === 'assistant/attempt' || failedFinish) &&
                  openStep &&
                  openStep.turn === data?.turn &&
                  openStep.step === data?.step
                ) {
                  openStep.failed = true;
                }
                break;
              }
              case 'step/end':
              case 'turn/start':
              case 'turn/end': {
                openStep = null;
                break;
              }
              case 'assistant/message':
              case 'message/assistant': {
                const ts =
                  eventTimestampMs(entry.time) ??
                  eventTimestampMs(entry.timestamp) ??
                  eventTimestampMs(data?.time) ??
                  eventTimestampMs(data?.timestamp);
                const timing = data
                  ? computeMessageTiming(data, openStep, ts)
                  : { durationMs: -1, ttftMs: -1 };
                openStep = null;

                const usage = (data?.usage ?? entry.usage) as Record<string, unknown> | undefined;
                if (!usage || typeof usage !== 'object' || ts === null) break;

                const input = nonNegativeInt(usage.inputTokens);
                const cacheRead = nonNegativeInt(usage.cacheReadTokens);
                const cacheWrite = nonNegativeInt(usage.cacheWriteTokens);
                const output = nonNegativeInt(usage.outputTokens);
                const reasoning = nonNegativeInt(usage.reasoningTokens);
                if (input === 0 && cacheRead === 0 && cacheWrite === 0 && output === 0 && reasoning === 0) {
                  break;
                }

                const message =
                  data?.message && typeof data.message === 'object'
                    ? (data.message as Record<string, unknown>)
                    : null;
                const source =
                  message?.source && typeof message.source === 'object'
                    ? (message.source as Record<string, unknown>)
                    : null;
                const model =
                  normalizeDshModelName(source?.model) ??
                  normalizeDshModelName(data?.model) ??
                  fallbackModel ??
                  'unknown';
                const rawMsgId = typeof message?.id === 'string' ? message.id.trim() : '';
                const key = rawMsgId
                  ? `a:${rawMsgId}`
                  : `a:#${filePath}#${seq ?? lineIndex}`;

                rawEvents.push({
                  line: lineIndex,
                  seq,
                  tuple: [
                    ts,
                    key,
                    model,
                    input,
                    cacheRead,
                    cacheWrite,
                    output,
                    reasoning,
                    timing.durationMs,
                    timing.ttftMs,
                  ],
                });
                break;
              }
              default:
                break;
            }
          }
        }
      }
    }

    if (lineEnd >= textLen) break;
    lineStart = lineEnd + 1;
    lineIndex += 1;
  }

  // Filter out fork/seeded inherited prefix and duplicate re-emitted assistant message ids.
  const seedComplete = !isSeeded || inheritedThrough >= 0 || seedLength !== null;
  const seenKeys = new Set<string>();
  const events: CompactUsageEvent[] = [];

  for (const item of rawEvents) {
    const key = item.tuple[1];
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    if (!seedComplete) continue;
    if (inheritedThrough >= 0 && item.line <= inheritedThrough) continue;
    if (seedLength !== null && (item.seq === null || item.seq < seedLength)) continue;
    events.push(item.tuple);
  }

  if (!sessionId) {
    sessionId = normalizeSessionId(path.basename(path.dirname(filePath)));
  }

  return {
    filePath,
    sig,
    sessionId,
    createdAt,
    events,
  };
}

/**
 * Read, optionally zstd-decompress, and parse a single DSH transcript file.
 */
export async function parseDshTranscriptFile(
  filePath: string,
  knownSig?: string,
  signal?: AbortSignal,
): Promise<ParsedSessionSummary> {
  signal?.throwIfAborted();
  const handle = await fsp.open(filePath, 'r');
  try {
    const stat = await handle.stat();
    signal?.throwIfAborted();
    if (!stat.isFile()) {
      throw new Error(`Not a file: ${filePath}`);
    }
    if (stat.size > DSH_SESSION_LOG_MAX_BYTES) {
      throw new Error(`DeepSeek Harness session log exceeds ${DSH_SESSION_LOG_MAX_BYTES} bytes`);
    }
    const data = await handle.readFile({ signal });
    signal?.throwIfAborted();
    if (data.length > DSH_SESSION_LOG_MAX_BYTES) {
      throw new Error(`DeepSeek Harness session log exceeds ${DSH_SESSION_LOG_MAX_BYTES} bytes`);
    }
    let text: string;
    if (filePath.endsWith('.zstd')) {
      text = data.length === 0 ? '' : decodeDshZstdSync(data, DSH_SESSION_TEXT_MAX_BYTES).toString('utf8');
    } else {
      if (data.length > DSH_SESSION_TEXT_MAX_BYTES) {
        throw new Error(`DeepSeek Harness session log exceeds ${DSH_SESSION_TEXT_MAX_BYTES} bytes`);
      }
      text = data.toString('utf8');
    }
    const finalStat = await handle.stat().catch(() => stat);
    const sig =
      finalStat.size === data.length
        ? knownSig ?? `${finalStat.size}:${Math.trunc(finalStat.mtimeMs)}:${Math.trunc(finalStat.ctimeMs)}`
        : `${finalStat.size}:-1:${Math.trunc(finalStat.ctimeMs)}`;
    return parseDshTranscriptText(text, filePath, sig, signal);
  } finally {
    await handle.close().catch(() => undefined);
  }
}
