import { afterEach, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildDashboardSnapshot } from '../src/core/aggregator.js';
import { SessionIndexCache } from '../src/core/index-cache.js';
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

function writeSessionFile(
  dshHome: string,
  project: string,
  session: string,
  events: Array<Record<string, unknown>>,
): string {
  const dir = path.join(dshHome, 'sessions', project, session);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, 'session.v4.jsonl');
  fs.writeFileSync(filePath, `${events.map((e) => JSON.stringify(e)).join('\n')}\n`, 'utf8');
  return filePath;
}

describe('incremental session index cache & 4-period aggregator', () => {
  test('caches unchanged files across restarts, reparses only modified files, and prunes deleted files', async () => {
    const root = makeTempDir('dsh-usage-cache-');
    const dshHome = path.join(root, 'home');
    const indexPath = path.join(root, 'session-index-v2.json');
    const now = Date.UTC(2026, 9, 15, 10, 0, 0);

    const fileA = writeSessionFile(dshHome, 'p1', 's1', [
      { type: 'session', id: 's1', createdAt: now - 3600_000 },
      {
        type: 'assistant/message',
        time: now - 3500_000,
        data: {
          message: { id: 'm-a1', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 1000, outputTokens: 500 },
        },
      },
    ]);
    const fileB = writeSessionFile(dshHome, 'p1', 's2', [
      { type: 'session', id: 's2', createdAt: now - 1800_000 },
      {
        type: 'assistant/message',
        time: now - 1700_000,
        data: {
          message: { id: 'm-b1', source: { model: 'claude-sonnet-4-6' } },
          usage: { inputTokens: 2000, outputTokens: 400 },
        },
      },
    ]);

    // Cold scan parses both files
    const cache1 = new SessionIndexCache(indexPath);
    const res1 = await cache1.sync(dshHome);
    expect(res1.totalFiles).toBe(2);
    expect(res1.parsedFiles).toBe(2);
    expect(res1.cachedFiles).toBe(0);
    await cache1.flushToDisk();

    // Warm reload from disk parses 0 files
    const cache2 = new SessionIndexCache(indexPath);
    const res2 = await cache2.sync(dshHome);
    expect(res2.totalFiles).toBe(2);
    expect(res2.parsedFiles).toBe(0);
    expect(res2.cachedFiles).toBe(2);
    expect(res2.cacheHit).toBe(true);

    // Append to fileA -> only fileA reparses
    fs.appendFileSync(
      fileA,
      `${JSON.stringify({
        type: 'assistant/message',
        time: now - 600_000,
        data: {
          message: { id: 'm-a2', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 500, outputTokens: 500 },
        },
      })}\n`,
    );
    const res3 = await cache2.sync(dshHome);
    expect(res3.parsedFiles).toBe(1);
    expect(res3.cachedFiles).toBe(1);

    // Delete fileB -> pruned cleanly
    fs.rmSync(fileB);
    const res4 = await cache2.sync(dshHome);
    expect(res4.totalFiles).toBe(1);
    expect(res4.summaries).toHaveLength(1);
    await cache2.dispose();
  });

  test('rejects an invalid cached event and reparses the affected session', async () => {
    const root = makeTempDir('dsh-usage-invalid-cache-');
    const dshHome = path.join(root, 'home');
    const indexPath = path.join(root, 'session-index-v2.json');
    const now = Date.UTC(2026, 9, 15, 10, 0, 0);
    writeSessionFile(dshHome, 'p1', 's1', [
      { type: 'session', id: 's1', createdAt: now - 60_000 },
      {
        type: 'assistant/message',
        time: now - 30_000,
        data: {
          message: { id: 'm1', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 100, outputTokens: 50 },
        },
      },
    ]);

    const initial = new SessionIndexCache(indexPath);
    await initial.sync(dshHome);
    await initial.flushToDisk();
    await initial.dispose();

    const persisted = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const cachedSummary = Object.values(persisted.files)[0] as {
      events: unknown[][];
    };
    cachedSummary.events[0]![3] = 'invalid token count';
    fs.writeFileSync(indexPath, JSON.stringify(persisted), 'utf8');

    const reloaded = new SessionIndexCache(indexPath);
    const result = await reloaded.sync(dshHome);
    expect(result.parsedFiles).toBe(1);
    expect(result.cachedFiles).toBe(0);
    expect(result.summaries[0]?.events[0]?.[3]).toBe(100);
    await reloaded.dispose();
  });

  test('rebuilds the index when the persisted parser schema version is old', async () => {
    const root = makeTempDir('dsh-usage-old-cache-');
    const dshHome = path.join(root, 'home');
    const indexPath = path.join(root, 'session-index-v2.json');
    const now = Date.UTC(2026, 9, 15, 10, 0, 0);
    writeSessionFile(dshHome, 'p1', 's1', [
      { type: 'session', id: 's1', createdAt: now - 60_000 },
      {
        type: 'assistant/message',
        time: now - 30_000,
        data: {
          message: { id: 'm1', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 100, outputTokens: 50 },
        },
      },
    ]);
    fs.writeFileSync(
      indexPath,
      JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), files: {} }),
      'utf8',
    );

    const cache = new SessionIndexCache(indexPath);
    const result = await cache.sync(dshHome);

    expect(result.parsedFiles).toBe(1);
    expect(result.cachedFiles).toBe(0);
    expect(result.summaries[0]?.events).toHaveLength(1);
    await cache.dispose();
  });

  test('aggregates day/week/month/total windows, buckets, cache hit rate, TPS, and TTFT quantiles', async () => {
    const root = makeTempDir('dsh-usage-agg-');
    const dshHome = path.join(root, 'home');
    // Fixed timestamp: 2026-10-15 16:30 UTC+8 (08:30 UTC)
    const nowMs = Date.UTC(2026, 9, 15, 8, 30, 0);
    const tzOffsetMinutes = 480;
    const dayMs = 24 * 60 * 60 * 1000;

    // Event 1: Today (1 hour ago) - deepseek-v4.1-flash, clean step with 400 output tokens in 4s, TTFT 500ms
    const tToday = nowMs - 60 * 60 * 1000;
    // Event 2: 3 days ago (in week, month, total) - claude-sonnet-4-6, clean step 1000 output tokens in 10s, TTFT 2000ms
    const tWeek = nowMs - 3 * dayMs;
    // Event 3: 15 days ago (in month, total) - deepseek-v4.1-flash, TTFT 1000ms, 600 tokens in 5s
    const tMonth = nowMs - 15 * dayMs;
    // Event 4: 45 days ago (only in total) - deepseek-v4-pro
    const tOld = nowMs - 45 * dayMs;

    writeSessionFile(dshHome, 'p1', 's-all', [
      { type: 'session', id: 's-all', createdAt: tOld - 10_000 },
      // Today
      { type: 'step/start', time: tToday - 4000, data: { turn: 1, step: 1 } },
      {
        type: 'assistant/message',
        time: tToday,
        data: {
          turn: 1,
          step: 1,
          message: { id: 'e-today', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 1000, cacheReadTokens: 3000, outputTokens: 300, reasoningTokens: 100 },
          stream: [
            { type: 'chunk', time: tToday - 3500, chunk: { type: 'text-delta', text: 'hi' } },
            { type: 'chunk', time: tToday, chunk: { type: 'finish', reason: { kind: 'stop' } } },
          ],
        },
      },
      // 3 days ago
      { type: 'step/start', time: tWeek - 10_000, data: { turn: 2, step: 1 } },
      {
        type: 'assistant/message',
        time: tWeek,
        data: {
          turn: 2,
          step: 1,
          message: { id: 'e-week', source: { model: 'claude-sonnet-4-6' } },
          usage: { inputTokens: 2000, cacheReadTokens: 2000, outputTokens: 1000 },
          stream: [
            { type: 'chunk', time: tWeek - 8000, chunk: { type: 'text-delta', text: 'ok' } },
            { type: 'chunk', time: tWeek, chunk: { type: 'finish', reason: { kind: 'stop' } } },
          ],
        },
      },
      // 15 days ago
      { type: 'step/start', time: tMonth - 5000, data: { turn: 3, step: 1 } },
      {
        type: 'assistant/message',
        time: tMonth,
        data: {
          turn: 3,
          step: 1,
          message: { id: 'e-month', source: { model: 'deepseek-v4.1-flash' } },
          usage: { inputTokens: 500, cacheReadTokens: 1500, outputTokens: 600 },
          stream: [
            { type: 'chunk', time: tMonth - 4000, chunk: { type: 'text-delta', text: 'yo' } },
            { type: 'chunk', time: tMonth, chunk: { type: 'finish', reason: { kind: 'stop' } } },
          ],
        },
      },
      // 45 days ago
      {
        type: 'assistant/message',
        time: tOld,
        data: {
          message: { id: 'e-old', source: { model: 'deepseek-v4-pro' } },
          usage: { inputTokens: 1000, outputTokens: 500 },
        },
      },
    ]);

    const cache = new SessionIndexCache(null);
    const sync = await cache.sync(dshHome);
    const pricing = new PricingEngine();
    const snap = buildDashboardSnapshot({
      summaries: sync.summaries,
      pricingEngine: pricing,
      dshHome,
      scanStats: {
        totalFiles: sync.totalFiles,
        parsedFiles: sync.parsedFiles,
        cachedFiles: sync.cachedFiles,
        skippedFiles: sync.skippedFiles,
        scanMs: sync.scanMs,
        cacheHit: sync.cacheHit,
      },
      nowMs,
      tzOffsetMinutes,
    });

    // Bucket counts
    expect(snap.periods.day.series).toHaveLength(24);
    expect(snap.periods.day.granularity).toBe('hour');
    expect(snap.periods.week.series).toHaveLength(7);
    expect(snap.periods.month.series).toHaveLength(30);
    expect(snap.periods.total.granularity).toBe('day');

    // Window token sums
    expect(snap.periods.day.tokens.total).toBe(4400);
    expect(snap.periods.day.cacheHitRate).toBeCloseTo(3000 / 4000, 6);
    expect(snap.periods.week.tokens.total).toBe(4400 + 5000);
    expect(snap.periods.month.tokens.total).toBe(4400 + 5000 + 2600);
    expect(snap.periods.total.tokens.total).toBe(4400 + 5000 + 2600 + 1500);

    // Today TPS & TTFT: 400 out tokens / 4s = 100 tok/s; decode = 400 / 3.5s = 114.29 tok/s; TTFT = 500ms
    expect(snap.periods.day.performance.avgTps).toBe(100);
    expect(snap.periods.day.performance.decodeTps).toBeCloseTo(114.29, 2);
    expect(snap.periods.day.performance.meanReqTps).toBe(100);
    expect(snap.periods.day.performance.p50Tps).toBe(100);
    expect(snap.periods.day.performance.p95Tps).toBe(100);
    expect(snap.periods.day.performance.avgTtftMs).toBe(500);
    expect(snap.periods.day.performance.p50TtftMs).toBe(500);
    expect(snap.periods.day.performance.minTtftMs).toBe(500);
    expect(snap.periods.day.performance.maxTtftMs).toBe(500);

    // Per-bucket perf trend is populated on the active hour bucket
    const activeHour = snap.periods.day.series.find((b) => b.requests > 0);
    expect(activeHour?.perf.avgTps).toBe(100);
    expect(activeHour?.perf.avgTtftMs).toBe(500);

    // Month TTFT samples: [500, 1000, 2000] -> avg 1167, p50 1000, min 500, max 2000
    expect(snap.periods.month.performance.ttftSamples).toBe(3);
    expect(snap.periods.month.performance.p50TtftMs).toBe(1000);
    expect(snap.periods.month.performance.p90TtftMs).toBeGreaterThanOrEqual(1000);
    expect(snap.periods.month.performance.minTtftMs).toBe(500);
    expect(snap.periods.month.performance.maxTtftMs).toBe(2000);
    expect(snap.periods.month.performance.avgTtftMs).toBe(1167);
    expect(snap.periods.month.models.length).toBe(2);
    expect(snap.periods.total.models.length).toBe(3);

    // Daily activity heatmap covers 53 weeks (~365..371 days) and records all 4 active days
    expect(snap.heatmap.days.length).toBeGreaterThanOrEqual(365);
    expect(snap.heatmap.days.length).toBeLessThanOrEqual(371);
    expect(snap.heatmap.activeDays).toBe(4);
    expect(snap.heatmap.currentStreak).toBe(1);
    expect(snap.heatmap.longestStreak).toBe(1);
    expect(snap.heatmap.peakTokens).toBe(5000);
    expect(snap.heatmap.peakDate).toBe('2026-10-12');
    const todayCell = snap.heatmap.days[snap.heatmap.days.length - 1]!;
    expect(todayCell.date).toBe('2026-10-15');
    expect(todayCell.tokens).toBe(4400);
    expect(todayCell.level).toBeGreaterThanOrEqual(1);
  });
});
