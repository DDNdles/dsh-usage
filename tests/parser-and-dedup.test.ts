import { afterEach, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  discoverDshSessionFiles,
  firstStreamTokenTime,
  parseDshTranscriptFile,
  parseDshTranscriptText,
  sniffEventType,
} from '../src/core/dsh-parser.js';
import {
  decodeDshZstdFrameSync,
  decodeDshZstdSync,
  inspectDshZstdFrames,
} from '../src/core/zstd.js';
import { deduplicateSessionEvents } from '../src/core/aggregator.js';
import { PricingEngine } from '../src/core/pricing-engine.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('multi-frame zstd & DSH session parser', () => {
  test('decodes concatenated multi-frame zstd archives and enforces max output guard', () => {
    const zstdCompressSync = (
      zlib as unknown as { zstdCompressSync: (buf: Buffer) => Buffer }
    ).zstdCompressSync;
    const frame1 = zstdCompressSync(Buffer.from('{"type":"session","id":"s1"}\n', 'utf8'));
    const frame2 = zstdCompressSync(
      Buffer.from('{"type":"assistant/message","time":1760000000000}\n', 'utf8'),
    );
    const combined = Buffer.concat([frame1, frame2]);

    const inspected = inspectDshZstdFrames(combined);
    expect(inspected.frames).toBe(2);
    expect(inspected.frameRanges).toHaveLength(2);

    const decoded = decodeDshZstdSync(combined).toString('utf8');
    expect(decoded).toContain('"type":"session"');
    expect(decoded).toContain('"type":"assistant/message"');

    // Enforce decompression bomb cap
    expect(() => decodeDshZstdSync(combined, 16)).toThrow(/exceeds 16 bytes/);
    expect(() => decodeDshZstdFrameSync(frame1, 2)).toThrow();
  });

  test('rejects a zstd frame that declares an excessive decoder window', () => {
    const oversizedWindowFrame = Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0x00, 0xf7]);
    expect(() => inspectDshZstdFrames(oversizedWindowFrame)).toThrow(/window exceeds/);
  });

  test('sniffEventType rapidly classifies JSONL lines before JSON.parse', () => {
    expect(sniffEventType('{"seq":1,"type":"assistant/message","time":1760000000000}')).toBe(
      'assistant/message',
    );
    expect(sniffEventType('{"type" : "tool/result", "data": {"huge": true}}')).toBe('tool/result');
    expect(sniffEventType('not-json')).toBeNull();
  });

  test('extracts disjoint tokens, request/header fallback model, and v1/v4 TTFT & TPS timing', () => {
    const baseTs = Date.UTC(2026, 9, 10, 10, 0, 0);
    const lines = [
      JSON.stringify({ type: 'session', id: 'session-abc', createdAt: baseTs }),
      JSON.stringify({
        type: 'request/header',
        time: baseTs + 100,
        data: { header: { config: { model: 'deepseek/deepseek-v4.1-flash' } } },
      }),
      // Step 1: clean step with v4 packed text-chunks stream
      JSON.stringify({ type: 'step/start', time: baseTs + 1000, data: { turn: 1, step: 1 } }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 10,
        time: baseTs + 5000,
        data: {
          turn: 1,
          step: 1,
          message: { id: 'msg-1', source: { model: 'deepseek/deepseek-v4.1-flash' } },
          usage: {
            inputTokens: 1000,
            cacheReadTokens: 4000,
            cacheWriteTokens: 500,
            outputTokens: 600,
            reasoningTokens: 200,
          },
          stream: [
            { type: 'reasoning-chunks', time0: baseTs + 1450, texts: ['', 'think'], dt: [50] },
            { type: 'text-chunks', time0: baseTs + 2000, texts: ['hello'], dt: [] },
            { type: 'chunk', time: baseTs + 5000, chunk: { type: 'finish', reason: { kind: 'stop' } } },
          ],
        },
      }),
      // Step 2: retried step (assistant/attempt marks failed -> timing ignored, tokens kept)
      JSON.stringify({ type: 'step/start', time: baseTs + 6000, data: { turn: 2, step: 1 } }),
      JSON.stringify({ type: 'assistant/attempt', time: baseTs + 6500, data: { turn: 2, step: 1 } }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 11,
        time: baseTs + 9000,
        data: {
          turn: 2,
          step: 1,
          message: { id: 'msg-2' },
          usage: {
            inputTokens: 200,
            outputTokens: 300,
          },
          stream: [
            { type: 'chunk', time: baseTs + 7000, chunk: { type: 'text-delta', text: 'ok' } },
            { type: 'chunk', time: baseTs + 9000, chunk: { type: 'finish', reason: { kind: 'stop' } } },
          ],
        },
      }),
      // Noise event skipped before JSON.parse
      JSON.stringify({ type: 'tool/result', time: baseTs + 9100, data: { content: 'huge output' } }),
    ];

    const summary = parseDshTranscriptText(lines.join('\n'), '/tmp/session.v4.jsonl', 'sig-1');
    expect(summary.sessionId).toBe('abc');
    expect(summary.events).toHaveLength(2);

    const [ev1, ev2] = summary.events;
    // Disjoint counters preserved exactly
    expect(ev1![2]).toBe('deepseek-v4.1-flash');
    expect(ev1![3]).toBe(1000);
    expect(ev1![4]).toBe(4000);
    expect(ev1![5]).toBe(500);
    expect(ev1![6]).toBe(600);
    expect(ev1![7]).toBe(200);
    expect(ev1![8]).toBe(4000); // duration: 5000 - 1000
    expect(ev1![9]).toBe(500); // ttft: (1450 + 50) - 1000 (empty first text skipped!)

    // Fallback model from request/header; failed step excluded from TPS/TTFT (-1)
    expect(ev2![2]).toBe('deepseek-v4.1-flash');
    expect(ev2![8]).toBe(-1);
    expect(ev2![9]).toBe(-1);
  });

  test('firstStreamTokenTime handles raw chunks and tool-call-chunks', () => {
    const t0 = Date.UTC(2026, 9, 10, 12, 0, 0);
    expect(
      firstStreamTokenTime([
        { type: 'chunk', time: t0 + 100, chunk: { type: 'text-delta', text: '' } },
        { type: 'chunk', time: t0 + 250, chunk: { type: 'text-delta', text: 'Hi' } },
      ]),
    ).toBe(t0 + 250);

    expect(
      firstStreamTokenTime([
        { type: 'tool-call-chunks', time0: t0 + 300, name: 'read_file', args: ['{"a":1}'], dt: [] },
      ]),
    ).toBe(t0 + 300);
  });

  test('filters forked/seeded prefixes and deduplicates cross-session replayed assistant messages', () => {
    const t0 = Date.UTC(2026, 9, 10, 8, 0, 0);
    const parentText = [
      JSON.stringify({ type: 'session', id: 'parent', createdAt: t0 }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 1,
        time: t0 + 1000,
        data: {
          message: { id: 'shared-msg', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 500, outputTokens: 250 },
        },
      }),
    ].join('\n');

    const childSeededText = [
      JSON.stringify({ type: 'session', id: 'child', createdAt: t0 + 5000, isSeeded: true }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 1,
        time: t0 + 1000,
        data: {
          message: { id: 'inherited-msg', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 9999, outputTokens: 9999 },
        },
      }),
      JSON.stringify({ type: 'session/end-seed', data: { inherited: true } }),
      // Replayed shared-msg after end-seed -> must be deduped against parent!
      JSON.stringify({
        type: 'assistant/message',
        seq: 2,
        time: t0 + 1000,
        data: {
          message: { id: 'shared-msg', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 500, outputTokens: 250 },
        },
      }),
      // Child's own unique message -> must be counted!
      JSON.stringify({
        type: 'assistant/message',
        seq: 3,
        time: t0 + 6000,
        data: {
          message: { id: 'child-own-msg', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 100, outputTokens: 50 },
        },
      }),
    ].join('\n');

    const parentSummary = parseDshTranscriptText(parentText, '/sessions/p/parent/session.v4.jsonl', 's1');
    const childSummary = parseDshTranscriptText(childSeededText, '/sessions/p/child/session.v4.jsonl', 's2');

    // inherited-msg filtered at parse time
    expect(childSummary.events.map((e) => e[1])).toEqual(['a:shared-msg', 'a:child-own-msg']);

    const pricing = new PricingEngine();
    const { events, activeSessions } = deduplicateSessionEvents(
      [childSummary, parentSummary],
      pricing,
    );
    expect(activeSessions).toBe(2);
    expect(events).toHaveLength(2);
    expect(events.reduce((sum, e) => sum + e.total, 0)).toBe(750 + 150);
  });

  test('uses the serialized seedLength header when an end-seed marker is absent', () => {
    const t0 = Date.UTC(2026, 9, 10, 8, 0, 0);
    const text = [
      JSON.stringify({ type: 'session', id: 'seeded', seedLength: 2 }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 0,
        time: t0 + 1000,
        data: {
          message: { id: 'inherited-1', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 1000, outputTokens: 100 },
        },
      }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 1,
        time: t0 + 2000,
        data: {
          message: { id: 'inherited-2', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 1000, outputTokens: 100 },
        },
      }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 2,
        time: t0 + 3000,
        data: {
          message: { id: 'child-message', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 200, outputTokens: 50 },
        },
      }),
    ].join('\n');

    const summary = parseDshTranscriptText(text, '/sessions/p/seeded/session.v4.jsonl', 'sig');

    expect(summary.events.map((event) => event[1])).toEqual(['a:child-message']);
  });

  test('discovers and parses multi-frame .jsonl.zstd files from <dshHome>/sessions', async () => {
    const zstdCompressSync = (
      zlib as unknown as { zstdCompressSync: (buf: Buffer) => Buffer }
    ).zstdCompressSync;
    const dshHome = makeTempDir('dsh-usage-home-');
    const sessionDir = path.join(dshHome, 'sessions', 'proj-a', 'sess-1');
    fs.mkdirSync(sessionDir, { recursive: true });

    const ts = Date.UTC(2026, 9, 10, 15, 0, 0);
    const f1 = zstdCompressSync(
      Buffer.from(`${JSON.stringify({ type: 'session', id: 'sess-1', createdAt: ts })}\n`, 'utf8'),
    );
    const f2 = zstdCompressSync(
      Buffer.from(
        `${JSON.stringify({
          type: 'assistant/message',
          time: ts + 2000,
          data: {
            message: { id: 'm1', source: { model: 'claude-sonnet-4-6' } },
            usage: { inputTokens: 300, cacheReadTokens: 700, outputTokens: 200 },
          },
        })}\n`,
        'utf8',
      ),
    );
    const zstdPath = path.join(sessionDir, 'session.v4.jsonl.zstd');
    fs.writeFileSync(zstdPath, Buffer.concat([f1, f2]));

    const files = await discoverDshSessionFiles(dshHome);
    expect(files).toHaveLength(1);
    expect(files[0]!.filePath).toBe(zstdPath);

    const parsed = await parseDshTranscriptFile(files[0]!.filePath, files[0]!.sig);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]![2]).toBe('claude-sonnet-4-6');
    expect(parsed.events[0]![3] + parsed.events[0]![4] + parsed.events[0]![6]).toBe(1200);
  });
});
