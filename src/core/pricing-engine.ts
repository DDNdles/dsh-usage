import fsp from 'node:fs/promises';
import path from 'node:path';
import curatedOverridesRaw from './data/curated-overrides.json' with { type: 'json' };
import seedSnapshotRaw from './data/seed-snapshot.json' with { type: 'json' };
import {
  ZERO_PRICING,
  buildLitellmPerMillionMap,
  isDeepSeekOffPeakAt,
  isDeepSeekTimePricedModel,
  lookupPricing,
  type CuratedOverrides,
} from './pricing-matcher.js';
import {
  createSharedAbortableOperation,
  joinSharedAbortableOperation,
  type SharedAbortableOperation,
} from './shared-abortable.js';
import type {
  ModelPricingRates,
  PricingHealth,
  PricingLookupInfo,
  PricingSourceKind,
} from './types.js';

export const LITELLM_PRICING_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
export const LITELLM_PRICING_MIRROR_URL =
  'https://cdn.jsdelivr.net/gh/BerriAI/litellm@main/model_prices_and_context_window.json';
export const DEFAULT_PRICING_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_FETCH_TIMEOUT_MS = 8_000;

const RATE_FIELDS = [
  'input_cost_per_token',
  'output_cost_per_token',
  'cache_read_input_token_cost',
  'cache_creation_input_token_cost',
] as const;

export interface PricingEngineOptions {
  cachePath?: string;
  upstreamUrl?: string;
  ttlMs?: number;
  fetchTimeoutMs?: number;
  fetchImpl?: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
}

const curatedOverrides = curatedOverridesRaw as unknown as CuratedOverrides;
const bundledSeedMap = buildLitellmPerMillionMap(
  seedSnapshotRaw as unknown as Record<string, unknown>,
);

function validateCatalog(data: unknown): Record<string, Record<string, number>> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid LiteLLM pricing catalog');
  }
  const slim: Record<string, Record<string, number>> = {};
  let hasInput = false;
  for (const [name, entry] of Object.entries(data as Record<string, unknown>)) {
    if (name.startsWith('_') || !entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    const out: Record<string, number> = {};
    let hasAny = false;
    for (const key of RATE_FIELDS) {
      const val = raw[key];
      if (val == null) continue;
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        throw new Error(`Invalid rate value for ${name}.${key}`);
      }
      out[key] = val;
      hasAny = true;
      if (key === 'input_cost_per_token') hasInput = true;
    }
    if (hasAny) slim[name] = out;
  }
  if (!hasInput) throw new Error('Invalid LiteLLM pricing catalog: no input rates found');
  return slim;
}

async function writeAtomicJson(filePath: string, payload: unknown): Promise<void> {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tempPath, `${JSON.stringify(payload)}\n`, 'utf8');
  try {
    await fsp.rename(tempPath, filePath);
  } catch {
    await fsp.copyFile(tempPath, filePath);
    await fsp.rm(tempPath, { force: true });
  }
}

export class PricingEngine {
  private litellmMap: Record<string, ModelPricingRates> = { ...bundledSeedMap };
  private source: PricingSourceKind = 'seed-snapshot:sync';
  private fetchedAt: string | null = null;
  private lastRefreshMs: number | null = null;
  private refreshError: string | null = null;
  private revision = 1;
  private loaded = false;
  private infoMemo = new Map<string, PricingLookupInfo>();
  private inFlightRefresh: SharedAbortableOperation<boolean> | null = null;

  private readonly cachePath: string | null;
  private readonly upstreamUrl: string;
  private readonly ttlMs: number;
  private readonly fetchTimeoutMs: number;
  private readonly fetchImpl: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;

  constructor(options: PricingEngineOptions = {}) {
    this.cachePath = options.cachePath ?? null;
    this.upstreamUrl = options.upstreamUrl ?? LITELLM_PRICING_URL;
    this.ttlMs = options.ttlMs ?? DEFAULT_PRICING_TTL_MS;
    this.fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  /**
   * Fast startup loader: reads disk cache immediately (zero network blocking when fresh or stale)
   * so opening the UI never waits on GitHub/network I/O.
   */
  async loadFromDiskCache(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.cachePath) return;

    try {
      const stat = await fsp.stat(this.cachePath);
      const raw = JSON.parse(await fsp.readFile(this.cachePath, 'utf8')) as Record<string, unknown>;
      const meta =
        raw._meta && typeof raw._meta === 'object'
          ? (raw._meta as Record<string, unknown>)
          : null;
      const slim = validateCatalog(raw);
      const map = buildLitellmPerMillionMap(slim);
      if (Object.keys(map).length > 0) {
        this.litellmMap = map;
        const fresh = this.ttlMs > 0 && Date.now() - stat.mtimeMs < this.ttlMs;
        this.source = fresh ? 'disk-cache' : 'stale-cache';
        this.fetchedAt =
          typeof meta?.cached_at === 'string'
            ? meta.cached_at
            : new Date(stat.mtimeMs).toISOString();
        this.revision += 1;
        this.infoMemo.clear();
      }
    } catch {
      // Missing or corrupted cache: stay cleanly on bundled seed-snapshot.
    }
  }

  /**
   * Fetch the latest upstream LiteLLM pricing JSON, validate & slim it, persist to disk cache,
   * and refresh the in-memory lookup table. Always bypasses TTL when called.
   * When using the default GitHub raw URL, automatically falls back to jsDelivr CDN mirror
   * if `raw.githubusercontent.com` is unreachable or times out.
   */
  async refreshUpstream(signal?: AbortSignal): Promise<boolean> {
    signal?.throwIfAborted();
    if (this.inFlightRefresh) {
      return joinSharedAbortableOperation(this.inFlightRefresh, signal);
    }

    const candidateUrls =
      this.upstreamUrl === LITELLM_PRICING_URL
        ? [LITELLM_PRICING_URL, LITELLM_PRICING_MIRROR_URL]
        : [this.upstreamUrl];

    let task: SharedAbortableOperation<boolean>;
    task = createSharedAbortableOperation(async (operationSignal) => {
      const started = Date.now();
      let lastError: unknown = null;

      try {
        for (const url of candidateUrls) {
          const controller = new AbortController();
          const onAbort = () => controller.abort(operationSignal.reason);
          operationSignal.addEventListener('abort', onAbort, { once: true });
          if (operationSignal.aborted) onAbort();
          const timer = setTimeout(() => controller.abort(), this.fetchTimeoutMs);
          try {
            const res = await this.fetchImpl(url, { signal: controller.signal });
            if (!res.ok) {
              throw new Error(`HTTP ${res.status} ${res.statusText}`);
            }
            const raw = await res.json();
            const slim = validateCatalog(raw);
            const map = buildLitellmPerMillionMap(slim);
            if (Object.keys(map).length === 0) {
              throw new Error('Upstream pricing catalog contained no usable models');
            }
            this.litellmMap = map;
            this.source = 'upstream';
            this.fetchedAt = new Date().toISOString();
            this.lastRefreshMs = Date.now() - started;
            this.refreshError = null;
            this.revision += 1;
            this.loaded = true;
            this.infoMemo.clear();

            if (this.cachePath) {
              const payload = {
                _meta: {
                  source: url,
                  cached_at: this.fetchedAt,
                  kept_models: Object.keys(slim).length,
                },
                ...slim,
              };
              void writeAtomicJson(this.cachePath, payload).catch(() => undefined);
            }
            return true;
          } catch (error) {
            if (operationSignal.aborted) throw error;
            lastError = error;
          } finally {
            clearTimeout(timer);
            operationSignal.removeEventListener('abort', onAbort);
          }
        }

        this.lastRefreshMs = Date.now() - started;
        this.refreshError = lastError instanceof Error ? lastError.message : String(lastError);
        return false;
      } finally {
        task.settled = true;
        if (this.inFlightRefresh === task) this.inFlightRefresh = null;
      }
    });

    this.inFlightRefresh = task;
    return joinSharedAbortableOperation(task, signal);
  }

  getHealth(): PricingHealth {
    return {
      source: this.source,
      fetchedAt: this.fetchedAt,
      knownModels: Object.keys(this.litellmMap).length,
      upstreamUrl: this.upstreamUrl,
      lastRefreshMs: this.lastRefreshMs,
      refreshError: this.refreshError,
      revision: this.revision,
    };
  }

  getRevision(): number {
    return this.revision;
  }

  getModelPricingInfo(model: string): PricingLookupInfo {
    const key = model || '';
    const cached = this.infoMemo.get(key);
    if (cached) return cached;

    const result = lookupPricing(key, {
      curated: curatedOverrides,
      litellm: this.litellmMap,
    });
    const rates = result.hit && result.value ? result.value : ZERO_PRICING;
    const input = Number(rates.input) || 0;
    const output = Number(rates.output) || 0;
    const cacheRead = Number(rates.cache_read) || 0;
    const cacheWrite = Number(rates.cache_write) || 0;
    const status = !result.hit
      ? 'unpriced'
      : input > 0 || output > 0 || cacheRead > 0 || cacheWrite > 0
        ? 'priced'
        : 'free';

    const info: PricingLookupInfo = {
      status,
      source: result.hit || result.source === 'ambiguous' ? result.source : null,
      input,
      output,
      cacheRead,
      cacheWrite,
      timePriced: isDeepSeekTimePricedModel(key),
    };
    this.infoMemo.set(key, info);
    return info;
  }

  /**
   * Compute USD cost for one DSH usage event, honoring DeepSeek time-of-use off-peak 50% discount.
   */
  computeEventCostUsd(
    model: string,
    ts: number,
    input: number,
    cacheRead: number,
    cacheWrite: number,
    output: number,
    reasoning: number,
  ): { costUsd: number; offPeak: boolean; pricing: PricingLookupInfo } {
    const pricing = this.getModelPricingInfo(model);
    const offPeak = pricing.timePriced && isDeepSeekOffPeakAt(ts);
    if (pricing.status !== 'priced') {
      return { costUsd: 0, offPeak, pricing };
    }
    const factor = offPeak ? 0.5 : 1;
    const costUsd =
      ((input * pricing.input +
        cacheRead * pricing.cacheRead +
        cacheWrite * pricing.cacheWrite +
        (output + reasoning) * pricing.output) *
        factor) /
      1_000_000;
    return { costUsd, offPeak, pricing };
  }
}
