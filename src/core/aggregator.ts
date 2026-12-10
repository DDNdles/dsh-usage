import type { PricingEngine } from './pricing-engine.js';
import {
  computeCacheHitRate,
  emptyTokens,
  type ActivityHeatmap,
  type CompactUsageEvent,
  type HeatmapDay,
  type ModelBreakdownRow,
  type ParsedSessionSummary,
  type PerformanceSummary,
  type PeriodKey,
  type PeriodSnapshot,
  type PricingLookupInfo,
  type ScanStats,
  type SeriesBucket,
  type SeriesBucketPerf,
  type SeriesGranularity,
  type TokenCounters,
  type UsageDashboardSnapshot,
} from './types.js';

const MIN_TPS_OUTPUT_TOKENS = 200;
const MIN_TPS_DURATION_MS = 1000;
const MAX_TPS_DURATION_MS = 60 * 60 * 1000;
const MIN_DECODE_MS = 500;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

interface OwnedEvent {
  sessionKey: string;
  ts: number;
  model: string;
  modelKey: string;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
  total: number;
  durationMs: number;
  ttftMs: number;
  costUsd: number;
  offPeak: boolean;
  pricing: PricingLookupInfo;
}

interface PerfAccumulator {
  outputTokens: number;
  durationMs: number;
  tpsSamples: number;
  tpsSum: number;
  tpsValues: number[];
  decodeOutputTokens: number;
  decodeDurationMs: number;
  ttftSumMs: number;
  ttftValues: number[];
}

function createPerfAccumulator(): PerfAccumulator {
  return {
    outputTokens: 0,
    durationMs: 0,
    tpsSamples: 0,
    tpsSum: 0,
    tpsValues: [],
    decodeOutputTokens: 0,
    decodeDurationMs: 0,
    ttftSumMs: 0,
    ttftValues: [],
  };
}

function addPerfSample(
  acc: PerfAccumulator,
  outputAndReasoning: number,
  durationMs: number,
  ttftMs: number,
): void {
  if (
    outputAndReasoning >= MIN_TPS_OUTPUT_TOKENS &&
    durationMs >= MIN_TPS_DURATION_MS &&
    durationMs <= MAX_TPS_DURATION_MS
  ) {
    acc.outputTokens += outputAndReasoning;
    acc.durationMs += durationMs;
    acc.tpsSamples += 1;
    const reqTps = outputAndReasoning / (durationMs / 1000);
    acc.tpsSum += reqTps;
    acc.tpsValues.push(reqTps);

    if (ttftMs >= 0 && durationMs - ttftMs >= MIN_DECODE_MS) {
      acc.decodeOutputTokens += outputAndReasoning;
      acc.decodeDurationMs += durationMs - ttftMs;
    }
  }
  if (ttftMs >= 0 && durationMs >= 0 && ttftMs <= durationMs) {
    acc.ttftSumMs += ttftMs;
    acc.ttftValues.push(ttftMs);
  }
}

function quantile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0]!;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function finishPerf(acc: PerfAccumulator): PerformanceSummary {
  const avgTps =
    acc.tpsSamples > 0 && acc.outputTokens > 0 && acc.durationMs > 0
      ? round2(acc.outputTokens / (acc.durationMs / 1000))
      : null;
  const decodeTps =
    acc.decodeOutputTokens > 0 && acc.decodeDurationMs > 0
      ? round2(acc.decodeOutputTokens / (acc.decodeDurationMs / 1000))
      : null;
  const meanReqTps = acc.tpsSamples > 0 ? round2(acc.tpsSum / acc.tpsSamples) : null;
  let p50Tps: number | null = null;
  let p95Tps: number | null = null;
  if (acc.tpsValues.length > 0) {
    acc.tpsValues.sort((a, b) => a - b);
    p50Tps = round2(quantile(acc.tpsValues, 0.5)!);
    p95Tps = round2(quantile(acc.tpsValues, 0.95)!);
  }
  const ttftCount = acc.ttftValues.length;
  let p50TtftMs: number | null = null;
  let p90TtftMs: number | null = null;
  let p95TtftMs: number | null = null;
  let minTtftMs: number | null = null;
  let maxTtftMs: number | null = null;
  if (ttftCount > 0) {
    acc.ttftValues.sort((a, b) => a - b);
    minTtftMs = Math.round(acc.ttftValues[0]!);
    maxTtftMs = Math.round(acc.ttftValues[ttftCount - 1]!);
    p50TtftMs = Math.round(quantile(acc.ttftValues, 0.5)!);
    p90TtftMs = Math.round(quantile(acc.ttftValues, 0.9)!);
    p95TtftMs = Math.round(quantile(acc.ttftValues, 0.95)!);
  }
  const avgTtftMs = ttftCount > 0 ? Math.round(acc.ttftSumMs / ttftCount) : null;
  return {
    avgTps,
    decodeTps,
    meanReqTps,
    p50Tps,
    p95Tps,
    tpsSamples: acc.tpsSamples,
    avgTtftMs,
    p50TtftMs,
    p90TtftMs,
    p95TtftMs,
    minTtftMs,
    maxTtftMs,
    ttftSamples: ttftCount,
    outputTokensMeasured: acc.outputTokens,
    durationMsMeasured: acc.durationMs,
  };
}

function toBucketPerf(summary: PerformanceSummary): SeriesBucketPerf {
  return {
    avgTps: summary.avgTps,
    decodeTps: summary.decodeTps,
    meanReqTps: summary.meanReqTps,
    p50Tps: summary.p50Tps,
    tpsSamples: summary.tpsSamples,
    avgTtftMs: summary.avgTtftMs,
    p50TtftMs: summary.p50TtftMs,
    p90TtftMs: summary.p90TtftMs,
    p95TtftMs: summary.p95TtftMs,
    ttftSamples: summary.ttftSamples,
  };
}

/**
 * Attribute every assistant message id to the earliest session transcript that created it
 * so forks and seeded subagents never double-count parent tokens.
 */
export function deduplicateSessionEvents(
  summaries: readonly ParsedSessionSummary[],
  pricingEngine: PricingEngine,
): { events: OwnedEvent[]; activeSessions: number } {
  const ordered = [...summaries].sort((left, right) => {
    const lAt = left.createdAt ?? Number.MAX_SAFE_INTEGER;
    const rAt = right.createdAt ?? Number.MAX_SAFE_INTEGER;
    return lAt - rAt || left.filePath.localeCompare(right.filePath);
  });

  const owners = new Map<string, string>();
  for (const summary of ordered) {
    for (const tuple of summary.events) {
      const key = tuple[1];
      if (!owners.has(key)) owners.set(key, summary.filePath);
    }
  }

  const events: OwnedEvent[] = [];
  const activeSessionFiles = new Set<string>();

  for (const summary of ordered) {
    const seenInFile = new Set<string>();
    const sessionKey = summary.sessionId ?? summary.filePath;
    for (const tuple of summary.events as readonly CompactUsageEvent[]) {
      const [ts, key, model, input, cacheRead, cacheWrite, output, reasoning, durationMs, ttftMs] =
        tuple;
      if (owners.get(key) !== summary.filePath) continue;
      if (seenInFile.has(key)) continue;
      seenInFile.add(key);

      const total = input + cacheRead + cacheWrite + output + reasoning;
      if (total <= 0) continue;

      const { costUsd, offPeak, pricing } = pricingEngine.computeEventCostUsd(
        model,
        ts,
        input,
        cacheRead,
        cacheWrite,
        output,
        reasoning,
      );

      activeSessionFiles.add(summary.filePath);
      events.push({
        sessionKey,
        ts,
        model,
        modelKey: model.trim().toLowerCase() || 'unknown',
        input,
        cacheRead,
        cacheWrite,
        output,
        reasoning,
        total,
        durationMs,
        ttftMs,
        costUsd,
        offPeak,
        pricing,
      });
    }
  }

  return { events, activeSessions: activeSessionFiles.size };
}

function localStartOfDayMs(nowMs: number, tzOffsetMinutes: number): number {
  const offsetMs = tzOffsetMinutes * 60 * 1000;
  const shifted = nowMs + offsetMs;
  const dayFloor = Math.floor(shifted / DAY_MS) * DAY_MS;
  return dayFloor - offsetMs;
}

function formatLocalDate(ms: number, tzOffsetMinutes: number): { y: number; m: number; d: number; h: number } {
  const dt = new Date(ms + tzOffsetMinutes * 60 * 1000);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    h: dt.getUTCHours(),
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

interface MutableBucket {
  key: string;
  label: string;
  startMs: number;
  endMs: number;
  tokens: TokenCounters;
  costUsd: number;
  requests: number;
  models: Map<string, { display: string; weight: number; tokens: number; costUsd: number }>;
  perf: PerfAccumulator;
}

interface MutableModel {
  display: string;
  displayWeight: number;
  tokens: TokenCounters;
  costUsd: number;
  requests: number;
  sessions: Set<string>;
  perf: PerfAccumulator;
  pricing: PricingLookupInfo;
  peakRequests: number;
  offPeakRequests: number;
}

function buildPeriodSnapshot(
  period: PeriodKey,
  events: readonly OwnedEvent[],
  nowMs: number,
  tzOffsetMinutes: number,
): PeriodSnapshot {
  const todayStartMs = localStartOfDayMs(nowMs, tzOffsetMinutes);
  let rangeStartMs: number;
  let rangeEndMs: number;
  let granularity: SeriesGranularity;

  if (period === 'day') {
    rangeStartMs = todayStartMs;
    rangeEndMs = todayStartMs + DAY_MS;
    granularity = 'hour';
  } else if (period === 'week') {
    rangeStartMs = todayStartMs - 6 * DAY_MS;
    rangeEndMs = todayStartMs + DAY_MS;
    granularity = 'day';
  } else if (period === 'month') {
    rangeStartMs = todayStartMs - 29 * DAY_MS;
    rangeEndMs = todayStartMs + DAY_MS;
    granularity = 'day';
  } else {
    let minTs = Number.MAX_SAFE_INTEGER;
    for (const ev of events) {
      if (ev.ts < minTs) minTs = ev.ts;
    }
    if (minTs === Number.MAX_SAFE_INTEGER) {
      rangeStartMs = todayStartMs - 6 * DAY_MS;
      rangeEndMs = todayStartMs + DAY_MS;
      granularity = 'day';
    } else {
      const firstDayStart = localStartOfDayMs(minTs, tzOffsetMinutes);
      const spanDays = Math.max(1, Math.ceil((todayStartMs + DAY_MS - firstDayStart) / DAY_MS));
      rangeStartMs = firstDayStart;
      rangeEndMs = todayStartMs + DAY_MS;
      granularity = spanDays > 60 ? 'week' : 'day';
    }
  }

  // Pre-seed contiguous time buckets so the gradient chart has smooth, gapless ticks.
  const bucketStepMs = granularity === 'hour' ? HOUR_MS : granularity === 'day' ? DAY_MS : 7 * DAY_MS;
  const bucketCount = Math.max(1, Math.ceil((rangeEndMs - rangeStartMs) / bucketStepMs));
  const buckets: MutableBucket[] = new Array(bucketCount);
  for (let i = 0; i < bucketCount; i += 1) {
    const startMs = rangeStartMs + i * bucketStepMs;
    const endMs = Math.min(rangeEndMs, startMs + bucketStepMs);
    const parts = formatLocalDate(startMs, tzOffsetMinutes);
    const key =
      granularity === 'hour'
        ? `${parts.y}-${pad2(parts.m)}-${pad2(parts.d)}T${pad2(parts.h)}`
        : `${parts.y}-${pad2(parts.m)}-${pad2(parts.d)}`;
    const label =
      granularity === 'hour' ? `${pad2(parts.h)}:00` : `${pad2(parts.m)}/${pad2(parts.d)}`;
    buckets[i] = {
      key,
      label,
      startMs,
      endMs,
      tokens: emptyTokens(),
      costUsd: 0,
      requests: 0,
      models: new Map(),
      perf: createPerfAccumulator(),
    };
  }

  const totalTokens = emptyTokens();
  let totalCostUsd = 0;
  let totalRequests = 0;
  const sessionSet = new Set<string>();
  const totalPerf = createPerfAccumulator();
  const modelMap = new Map<string, MutableModel>();

  for (const ev of events) {
    if (ev.ts < rangeStartMs || ev.ts >= rangeEndMs) continue;

    totalTokens.input += ev.input;
    totalTokens.cacheRead += ev.cacheRead;
    totalTokens.cacheWrite += ev.cacheWrite;
    totalTokens.output += ev.output;
    totalTokens.reasoning += ev.reasoning;
    totalTokens.total += ev.total;
    totalCostUsd += ev.costUsd;
    totalRequests += 1;
    sessionSet.add(ev.sessionKey);

    const outAndReason = ev.output + ev.reasoning;
    addPerfSample(totalPerf, outAndReason, ev.durationMs, ev.ttftMs);

    // Model bucket (case-folded key, keep heaviest spelling for display)
    let mRow = modelMap.get(ev.modelKey);
    if (!mRow) {
      mRow = {
        display: ev.model,
        displayWeight: ev.total,
        tokens: emptyTokens(),
        costUsd: 0,
        requests: 0,
        sessions: new Set(),
        perf: createPerfAccumulator(),
        pricing: ev.pricing,
        peakRequests: 0,
        offPeakRequests: 0,
      };
      modelMap.set(ev.modelKey, mRow);
    } else if (ev.total > mRow.displayWeight) {
      mRow.display = ev.model;
      mRow.displayWeight = ev.total;
    }

    mRow.tokens.input += ev.input;
    mRow.tokens.cacheRead += ev.cacheRead;
    mRow.tokens.cacheWrite += ev.cacheWrite;
    mRow.tokens.output += ev.output;
    mRow.tokens.reasoning += ev.reasoning;
    mRow.tokens.total += ev.total;
    mRow.costUsd += ev.costUsd;
    mRow.requests += 1;
    mRow.sessions.add(ev.sessionKey);
    if (ev.pricing.timePriced) {
      if (ev.offPeak) mRow.offPeakRequests += 1;
      else mRow.peakRequests += 1;
    }
    addPerfSample(mRow.perf, outAndReason, ev.durationMs, ev.ttftMs);

    // Series bucket
    const bIdx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((ev.ts - rangeStartMs) / bucketStepMs)),
    );
    const bucket = buckets[bIdx]!;
    bucket.tokens.input += ev.input;
    bucket.tokens.cacheRead += ev.cacheRead;
    bucket.tokens.cacheWrite += ev.cacheWrite;
    bucket.tokens.output += ev.output;
    bucket.tokens.reasoning += ev.reasoning;
    bucket.tokens.total += ev.total;
    bucket.costUsd += ev.costUsd;
    bucket.requests += 1;
    addPerfSample(bucket.perf, outAndReason, ev.durationMs, ev.ttftMs);

    const bm = bucket.models.get(ev.modelKey);
    if (!bm) {
      bucket.models.set(ev.modelKey, {
        display: ev.model,
        weight: ev.total,
        tokens: ev.total,
        costUsd: ev.costUsd,
      });
    } else {
      bm.tokens += ev.total;
      bm.costUsd += ev.costUsd;
      if (ev.total > bm.weight) {
        bm.display = ev.model;
        bm.weight = ev.total;
      }
    }
  }

  const series: SeriesBucket[] = buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    startMs: bucket.startMs,
    endMs: bucket.endMs,
    tokens: bucket.tokens,
    costUsd: Math.round(bucket.costUsd * 1e6) / 1e6,
    requests: bucket.requests,
    topModels: [...bucket.models.values()]
      .sort((a, b) => b.tokens - a.tokens)
      .slice(0, 5)
      .map((item) => ({
        model: item.display,
        tokens: item.tokens,
        costUsd: Math.round(item.costUsd * 1e6) / 1e6,
      })),
    perf: toBucketPerf(finishPerf(bucket.perf)),
  }));

  const models: ModelBreakdownRow[] = [...modelMap.values()]
    .sort((a, b) => b.tokens.total - a.tokens.total || b.costUsd - a.costUsd)
    .map((m) => ({
      model: m.display,
      tokens: m.tokens,
      costUsd: Math.round(m.costUsd * 1e6) / 1e6,
      requests: m.requests,
      sessions: m.sessions.size,
      shareTokens: totalTokens.total > 0 ? m.tokens.total / totalTokens.total : 0,
      shareCost: totalCostUsd > 0 ? m.costUsd / totalCostUsd : 0,
      cacheHitRate: computeCacheHitRate(m.tokens),
      performance: finishPerf(m.perf),
      pricing: m.pricing,
      peakRequests: m.peakRequests,
      offPeakRequests: m.offPeakRequests,
    }));

  return {
    period,
    rangeStartMs,
    rangeEndMs,
    granularity,
    tokens: totalTokens,
    costUsd: Math.round(totalCostUsd * 1e6) / 1e6,
    requests: totalRequests,
    sessions: sessionSet.size,
    cacheHitRate: computeCacheHitRate(totalTokens),
    performance: finishPerf(totalPerf),
    series,
    models,
  };
}

function buildActivityHeatmap(
  events: readonly OwnedEvent[],
  nowMs: number,
  tzOffsetMinutes: number,
): ActivityHeatmap {
  const todayStartMs = localStartOfDayMs(nowMs, tzOffsetMinutes);
  const todayDt = new Date(todayStartMs + tzOffsetMinutes * 60 * 1000);
  const todayDow = todayDt.getUTCDay(); // 0=Sun..6=Sat
  const totalWeeks = 53;
  const totalDays = (totalWeeks - 1) * 7 + todayDow + 1;
  const startMs = todayStartMs - (totalDays - 1) * DAY_MS;
  const endMs = todayStartMs + DAY_MS;

  const cells: Array<{
    date: string;
    weekday: number;
    tokens: number;
    costUsd: number;
    requests: number;
    sessions: Set<string>;
  }> = new Array(totalDays);

  for (let i = 0; i < totalDays; i += 1) {
    const dayMs = startMs + i * DAY_MS;
    const parts = formatLocalDate(dayMs, tzOffsetMinutes);
    cells[i] = {
      date: `${parts.y}-${pad2(parts.m)}-${pad2(parts.d)}`,
      weekday: i % 7,
      tokens: 0,
      costUsd: 0,
      requests: 0,
      sessions: new Set(),
    };
  }

  for (const ev of events) {
    if (ev.ts < startMs || ev.ts >= endMs) continue;
    const idx = Math.floor((ev.ts - startMs) / DAY_MS);
    const cell = cells[idx];
    if (!cell) continue;
    cell.tokens += ev.total;
    cell.costUsd += ev.costUsd;
    cell.requests += 1;
    cell.sessions.add(ev.sessionKey);
  }

  const positives: number[] = [];
  let maxTokens = 0;
  let peakDate: string | null = null;
  let peakTokens = 0;
  let totalTokens = 0;

  for (const cell of cells) {
    if (cell.tokens > 0) {
      positives.push(cell.tokens);
      totalTokens += cell.tokens;
      if (cell.tokens > maxTokens) {
        maxTokens = cell.tokens;
        peakTokens = cell.tokens;
        peakDate = cell.date;
      }
    }
  }

  positives.sort((a, b) => a - b);
  let q25 = 0;
  let q50 = 0;
  let q75 = 0;
  if (positives.length >= 4) {
    q25 = quantile(positives, 0.25)!;
    q50 = quantile(positives, 0.5)!;
    q75 = quantile(positives, 0.75)!;
  } else if (maxTokens > 0) {
    q25 = maxTokens * 0.25;
    q50 = maxTokens * 0.5;
    q75 = maxTokens * 0.75;
  }

  let longestStreak = 0;
  let run = 0;
  const days: HeatmapDay[] = cells.map((cell) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (cell.tokens > 0) {
      if (cell.tokens <= q25) level = 1;
      else if (cell.tokens <= q50) level = 2;
      else if (cell.tokens <= q75) level = 3;
      else level = 4;
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 0;
    }
    return {
      date: cell.date,
      weekday: cell.weekday,
      tokens: cell.tokens,
      costUsd: Math.round(cell.costUsd * 1e6) / 1e6,
      requests: cell.requests,
      sessions: cell.sessions.size,
      level,
    };
  });

  // Current streak: consecutive active days ending today (or yesterday if today hasn't started yet)
  let currentStreak = 0;
  let cursor = days.length - 1;
  if (cursor >= 0 && days[cursor]!.tokens === 0 && cursor > 0 && days[cursor - 1]!.tokens > 0) {
    cursor -= 1;
  }
  while (cursor >= 0 && days[cursor]!.tokens > 0) {
    currentStreak += 1;
    cursor -= 1;
  }

  return {
    days,
    activeDays: positives.length,
    currentStreak,
    longestStreak,
    peakDate,
    peakTokens,
    maxTokens,
    totalTokens,
  };
}

export function buildDashboardSnapshot(params: {
  summaries: readonly ParsedSessionSummary[];
  pricingEngine: PricingEngine;
  dshHome: string;
  scanStats: Omit<ScanStats, 'activeSessions' | 'aggregateMs' | 'totalMs'>;
  nowMs?: number;
  tzOffsetMinutes?: number;
}): UsageDashboardSnapshot {
  const aggStart = performance.now();
  const nowMs = params.nowMs ?? Date.now();
  // JS getTimezoneOffset() is minutes behind UTC (e.g. -480 for UTC+8); invert so UTC+8 = +480.
  const tzOffsetMinutes = params.tzOffsetMinutes ?? -new Date(nowMs).getTimezoneOffset();

  const { events, activeSessions } = deduplicateSessionEvents(
    params.summaries,
    params.pricingEngine,
  );

  const periods: Record<PeriodKey, PeriodSnapshot> = {
    day: buildPeriodSnapshot('day', events, nowMs, tzOffsetMinutes),
    week: buildPeriodSnapshot('week', events, nowMs, tzOffsetMinutes),
    month: buildPeriodSnapshot('month', events, nowMs, tzOffsetMinutes),
    total: buildPeriodSnapshot('total', events, nowMs, tzOffsetMinutes),
  };

  const heatmap = buildActivityHeatmap(events, nowMs, tzOffsetMinutes);

  const aggregateMs = Math.round((performance.now() - aggStart) * 100) / 100;
  const totalMs = Math.round((params.scanStats.scanMs + aggregateMs) * 100) / 100;

  return {
    version: 2,
    generatedAt: new Date(nowMs).toISOString(),
    tzOffsetMinutes,
    dshHome: params.dshHome,
    periods,
    heatmap,
    pricing: params.pricingEngine.getHealth(),
    stats: {
      ...params.scanStats,
      activeSessions,
      aggregateMs,
      totalMs,
    },
  };
}
