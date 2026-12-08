export type PeriodKey = 'day' | 'week' | 'month' | 'total';
export type SeriesGranularity = 'hour' | 'day' | 'week';
export type PricingStatus = 'priced' | 'free' | 'unpriced';
export type PricingSourceKind =
  | 'upstream'
  | 'disk-cache'
  | 'stale-cache'
  | 'seed-snapshot'
  | 'seed-snapshot:sync';

export interface TokenCounters {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
  total: number;
}

/**
 * Compact per-event tuple stored in the incremental disk cache:
 * [0] ts          - epoch ms of assistant/message
 * [1] key         - deduplication identity ("a:<msgId>" or "a:#<file>#<seq>")
 * [2] model       - normalized model name
 * [3] input       - uncached input tokens
 * [4] cacheRead   - cache read tokens
 * [5] cacheWrite  - cache creation tokens
 * [6] output      - output tokens
 * [7] reasoning   - reasoning output tokens
 * [8] durationMs  - clean step wall-clock ms, or -1 if unmeasured/failed/interrupted
 * [9] ttftMs      - time to first stream token in ms, or -1 if unavailable
 */
export type CompactUsageEvent = [
  ts: number,
  key: string,
  model: string,
  input: number,
  cacheRead: number,
  cacheWrite: number,
  output: number,
  reasoning: number,
  durationMs: number,
  ttftMs: number,
];

export interface ParsedSessionSummary {
  filePath: string;
  sig: string;
  sessionId: string | null;
  createdAt: number | null;
  events: CompactUsageEvent[];
}

export interface ModelPricingRates {
  input?: number;
  output?: number;
  cache_read?: number;
  cache_write?: number;
  priority_multiplier?: number;
  ultrafast_multiplier?: number;
  ultrafast_regular_multiplier?: number;
  ultrafast_promotion_ends_at?: string;
}

export interface PricingLookupInfo {
  status: PricingStatus;
  source: string | null;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  timePriced: boolean;
}

export interface PricingHealth {
  source: PricingSourceKind;
  fetchedAt: string | null;
  knownModels: number;
  upstreamUrl: string;
  lastRefreshMs: number | null;
  refreshError: string | null;
  revision: number;
}

export interface PerformanceSummary {
  /** TokenTracker-parity end-to-end output+reasoning tokens/sec (reqs >=200 tok, 1s..1h). */
  avgTps: number | null;
  /** Post-first-token decode speed when TTFT is known: output / (duration - ttft). */
  decodeTps: number | null;
  /** Unweighted arithmetic mean of per-request TPS. */
  meanReqTps: number | null;
  /** Median (P50) per-request TPS. */
  p50Tps: number | null;
  /** P95 per-request TPS. */
  p95Tps: number | null;
  tpsSamples: number;
  /** Mean Time To First Token (ms). */
  avgTtftMs: number | null;
  /** Median (P50) Time To First Token (ms). */
  p50TtftMs: number | null;
  /** P90 Time To First Token (ms). */
  p90TtftMs: number | null;
  /** P95 Time To First Token (ms). */
  p95TtftMs: number | null;
  /** Fastest observed TTFT (ms). */
  minTtftMs: number | null;
  /** Slowest observed TTFT (ms). */
  maxTtftMs: number | null;
  ttftSamples: number;
  outputTokensMeasured: number;
  durationMsMeasured: number;
}

export interface SeriesBucketPerf {
  avgTps: number | null;
  decodeTps: number | null;
  meanReqTps: number | null;
  p50Tps: number | null;
  tpsSamples: number;
  avgTtftMs: number | null;
  p50TtftMs: number | null;
  p90TtftMs: number | null;
  p95TtftMs: number | null;
  ttftSamples: number;
}

export interface HeatmapDay {
  /** Local YYYY-MM-DD date string */
  date: string;
  /** Local day of week: 0 = Sunday .. 6 = Saturday */
  weekday: number;
  tokens: number;
  costUsd: number;
  requests: number;
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface ActivityHeatmap {
  days: HeatmapDay[];
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  peakDate: string | null;
  peakTokens: number;
  maxTokens: number;
  totalTokens: number;
}

export interface ModelBreakdownRow {
  model: string;
  tokens: TokenCounters;
  costUsd: number;
  requests: number;
  sessions: number;
  shareTokens: number;
  shareCost: number;
  cacheHitRate: number;
  performance: PerformanceSummary;
  pricing: PricingLookupInfo;
  peakRequests: number;
  offPeakRequests: number;
}

export interface SeriesModelSlice {
  model: string;
  tokens: number;
  costUsd: number;
}

export interface SeriesBucket {
  key: string;
  label: string;
  startMs: number;
  endMs: number;
  tokens: TokenCounters;
  costUsd: number;
  requests: number;
  topModels: SeriesModelSlice[];
  perf: SeriesBucketPerf;
}

export interface PeriodSnapshot {
  period: PeriodKey;
  rangeStartMs: number;
  rangeEndMs: number;
  granularity: SeriesGranularity;
  tokens: TokenCounters;
  costUsd: number;
  requests: number;
  sessions: number;
  cacheHitRate: number;
  performance: PerformanceSummary;
  series: SeriesBucket[];
  models: ModelBreakdownRow[];
}

export interface ScanStats {
  totalFiles: number;
  activeSessions: number;
  parsedFiles: number;
  cachedFiles: number;
  skippedFiles: number;
  scanMs: number;
  aggregateMs: number;
  totalMs: number;
  cacheHit: boolean;
}

export interface UsageDashboardSnapshot {
  version: 1;
  generatedAt: string;
  tzOffsetMinutes: number;
  dshHome: string;
  periods: Record<PeriodKey, PeriodSnapshot>;
  heatmap: ActivityHeatmap;
  pricing: PricingHealth;
  stats: ScanStats;
}

export function emptyTokens(): TokenCounters {
  return {
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    reasoning: 0,
    total: 0,
  };
}

export function addTokens(target: TokenCounters, delta: TokenCounters): void {
  target.input += delta.input;
  target.cacheRead += delta.cacheRead;
  target.cacheWrite += delta.cacheWrite;
  target.output += delta.output;
  target.reasoning += delta.reasoning;
  target.total += delta.total;
}

export function computeCacheHitRate(tokens: TokenCounters): number {
  const promptTotal = tokens.input + tokens.cacheRead + tokens.cacheWrite;
  if (promptTotal <= 0) return 0;
  return tokens.cacheRead / promptTotal;
}
