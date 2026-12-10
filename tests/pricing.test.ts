import { afterEach, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PricingEngine } from '../src/core/pricing-engine.js';
import {
  isBeijingWeekendOffPeak,
  isDeepSeekOffPeakAt,
  isDeepSeekTimePricedModel,
} from '../src/core/pricing-matcher.js';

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

describe('pricing engine & DeepSeek off-peak discounts', () => {
  test('aborts the shared upstream request when its only caller cancels', async () => {
    let requestSignal: AbortSignal | undefined;
    let markStarted: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const engine = new PricingEngine({
      fetchImpl: async (_url, init) => {
        requestSignal = init?.signal;
        markStarted();
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(init.signal?.reason),
            { once: true },
          );
        });
      },
    });
    const caller = new AbortController();
    const pending = engine.refreshUpstream(caller.signal);

    await started;
    caller.abort();

    await expect(pending).rejects.toBeDefined();
    expect(requestSignal?.aborted).toBe(true);
  });

  test('resolves curated overrides, canonical providers, free suffixes, and unpriced models', () => {
    const engine = new PricingEngine();

    const flash = engine.getModelPricingInfo('deepseek-v4.1-flash');
    expect(flash.status).toBe('priced');
    expect(flash.source).toBe('curated:exact');
    expect(flash.input).toBeGreaterThan(0);
    expect(flash.timePriced).toBe(true);

    const r1 = engine.getModelPricingInfo('deepseek-r1');
    expect(r1.status).toBe('priced');
    expect(r1.input).toBeGreaterThan(0);

    const freeModel = engine.getModelPricingInfo('my-local-model-free');
    expect(freeModel.status).toBe('free');
    expect(freeModel.input).toBe(0);

    const unknown = engine.getModelPricingInfo('completely-unknown-private-model-xyz');
    expect(unknown.status).toBe('unpriced');
    expect(unknown.input).toBe(0);
  });

  test('applies DeepSeek 50% off-peak discount during off-peak UTC hours and Beijing weekends', () => {
    expect(isDeepSeekTimePricedModel('deepseek-v4.1-flash')).toBe(true);
    expect(isDeepSeekTimePricedModel('deepseek-v4-pro')).toBe(true);
    expect(isDeepSeekTimePricedModel('claude-sonnet-4-6')).toBe(false);

    // Wednesday 2026-10-07 02:30 UTC (10:30 Beijing) -> Peak
    const weekdayPeak = Date.UTC(2026, 9, 7, 2, 30, 0);
    // Wednesday 2026-10-07 07:00 UTC (15:00 Beijing) -> Peak
    const weekdayPeakAfternoon = Date.UTC(2026, 9, 7, 7, 0, 0);
    // Wednesday 2026-10-07 14:00 UTC (22:00 Beijing) -> Off-peak
    const weekdayOffPeak = Date.UTC(2026, 9, 7, 14, 0, 0);
    // Saturday 2026-10-10 02:30 UTC (10:30 Beijing, after 2026-08-23) -> Weekend Off-peak!
    const weekendPeakHour = Date.UTC(2026, 9, 10, 2, 30, 0);

    expect(isDeepSeekOffPeakAt(weekdayPeak)).toBe(false);
    expect(isDeepSeekOffPeakAt(weekdayPeakAfternoon)).toBe(false);
    expect(isDeepSeekOffPeakAt(weekdayOffPeak)).toBe(true);
    expect(isBeijingWeekendOffPeak(weekendPeakHour)).toBe(true);
    expect(isDeepSeekOffPeakAt(weekendPeakHour)).toBe(true);

    const engine = new PricingEngine();
    const peakResult = engine.computeEventCostUsd(
      'deepseek-v4.1-flash',
      weekdayPeak,
      1_000_000,
      0,
      0,
      1_000_000,
      0,
    );
    const offPeakResult = engine.computeEventCostUsd(
      'deepseek-v4.1-flash',
      weekdayOffPeak,
      1_000_000,
      0,
      0,
      1_000_000,
      0,
    );
    expect(peakResult.offPeak).toBe(false);
    expect(offPeakResult.offPeak).toBe(true);
    expect(offPeakResult.costUsd).toBeCloseTo(peakResult.costUsd * 0.5, 8);
  });

  test('refreshes upstream LiteLLM catalog, persists disk cache, and falls back gracefully on errors', async () => {
    const dir = makeTempDir('dsh-usage-price-');
    const cachePath = path.join(dir, 'pricing-cache.json');
    let fetchCalls = 0;

    const mockUpstream = {
      'custom-upstream-model': {
        input_cost_per_token: 0.000002,
        output_cost_per_token: 0.000008,
        cache_read_input_token_cost: 0.0000005,
        cache_creation_input_token_cost: 0.0000025,
      },
    };

    const engine = new PricingEngine({
      cachePath,
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(JSON.stringify(mockUpstream), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    expect(engine.getModelPricingInfo('custom-upstream-model').status).toBe('unpriced');
    const ok = await engine.refreshUpstream();
    expect(ok).toBe(true);
    expect(fetchCalls).toBe(1);
    expect(engine.getHealth().source).toBe('upstream');
    expect(engine.getHealth().knownModels).toBe(1);

    const info = engine.getModelPricingInfo('custom-upstream-model');
    expect(info.status).toBe('priced');
    expect(info.input).toBe(2);
    expect(info.output).toBe(8);
    expect(info.cacheRead).toBe(0.5);
    expect(info.cacheWrite).toBe(2.5);

    // Wait briefly for async atomic cache write and verify a fresh engine loads from disk cache
    await new Promise((r) => setTimeout(r, 120));
    expect(fs.existsSync(cachePath)).toBe(true);

    const offlineEngine = new PricingEngine({
      cachePath,
      fetchImpl: async () => {
        throw new Error('network offline');
      },
    });
    await offlineEngine.loadFromDiskCache();
    expect(offlineEngine.getHealth().source).toBe('disk-cache');
    expect(offlineEngine.getModelPricingInfo('custom-upstream-model').input).toBe(2);

    const refreshFailed = await offlineEngine.refreshUpstream();
    expect(refreshFailed).toBe(false);
    expect(offlineEngine.getHealth().refreshError).toContain('network offline');
    // Previous cached pricing remains intact after failed refresh
    expect(offlineEngine.getModelPricingInfo('custom-upstream-model').input).toBe(2);
  });

  test('falls back to jsDelivr mirror when raw.githubusercontent.com fails', async () => {
    const requestedUrls: string[] = [];
    const engine = new PricingEngine({
      fetchImpl: async (url) => {
        requestedUrls.push(url);
        if (url.includes('raw.githubusercontent.com')) {
          throw new Error('primary timeout');
        }
        return new Response(
          JSON.stringify({
            'mirror-only-model': {
              input_cost_per_token: 0.0000015,
              output_cost_per_token: 0.000006,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    const ok = await engine.refreshUpstream();
    expect(ok).toBe(true);
    expect(requestedUrls).toHaveLength(2);
    expect(requestedUrls[0]).toContain('raw.githubusercontent.com');
    expect(requestedUrls[1]).toContain('cdn.jsdelivr.net');
    expect(engine.getHealth().source).toBe('upstream');
    expect(engine.getModelPricingInfo('mirror-only-model').input).toBe(1.5);
  });
});
