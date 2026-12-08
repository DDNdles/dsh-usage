import path from 'node:path';
import { buildDashboardSnapshot } from '../core/aggregator.js';
import { SessionIndexCache, type IndexSyncResult } from '../core/index-cache.js';
import { LITELLM_PRICING_URL, PricingEngine } from '../core/pricing-engine.js';
import type { UsageDashboardSnapshot } from '../core/types.js';

export interface UsageServiceOptions {
  dshHome: string;
  dataDir: string;
  pricingUrl?: string;
  hotTtlMs?: number;
  fetchImpl?: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
}

export interface SnapshotRequestOptions {
  forceScan?: boolean;
  refreshPricing?: boolean;
  tzOffsetMinutes?: number;
  nowMs?: number;
}

const DEFAULT_HOT_TTL_MS = 15_000;

export class UsageService {
  private readonly indexCache: SessionIndexCache;
  private readonly pricingEngine: PricingEngine;
  private readonly hotTtlMs: number;

  private hotSnapshot: UsageDashboardSnapshot | null = null;
  private lastSyncResult: IndexSyncResult | null = null;
  private lastSyncAt = 0;
  private lastTzOffsetMinutes: number | null = null;
  private lastPricingRevision = -1;
  private dirty = true;
  private disposed = false;

  private inFlightSync: Promise<UsageDashboardSnapshot> | null = null;
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  private dirtyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: UsageServiceOptions) {
    this.hotTtlMs = options.hotTtlMs ?? DEFAULT_HOT_TTL_MS;
    const persistent = Boolean(options.dataDir && options.dataDir !== ':memory:');
    this.indexCache = new SessionIndexCache(
      persistent ? path.join(options.dataDir, 'session-index-v1.json') : null,
    );
    this.pricingEngine = new PricingEngine({
      ...(persistent ? { cachePath: path.join(options.dataDir, 'pricing-cache.json') } : {}),
      upstreamUrl: options.pricingUrl || LITELLM_PRICING_URL,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    });
  }

  /**
   * Schedule non-blocking background pre-warm after host plugin activation so the
   * first sidebar open returns instantaneously from warm memory + disk index.
   */
  scheduleWarmUp(delayMs = 50): void {
    if (this.disposed || this.warmTimer) return;
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      if (this.disposed) return;
      void this.getSnapshot({ forceScan: false, refreshPricing: false }).catch(() => undefined);
    }, delayMs);
    if (typeof this.warmTimer.unref === 'function') {
      this.warmTimer.unref();
    }
  }

  /**
   * Observe live DSH session events to incrementally refresh only the changed session
   * in the background when a new assistant message settles.
   */
  onSessionEvent(event: unknown): void {
    if (this.disposed || !event || typeof event !== 'object') return;
    const type = (event as Record<string, unknown>).type;
    if (
      type !== 'assistant/message' &&
      type !== 'message/assistant' &&
      type !== 'step/end' &&
      type !== 'turn/end'
    ) {
      return;
    }
    this.dirty = true;
    if (this.dirtyTimer) clearTimeout(this.dirtyTimer);
    this.dirtyTimer = setTimeout(() => {
      this.dirtyTimer = null;
      if (this.disposed) return;
      void this.getSnapshot({ forceScan: true, refreshPricing: false }).catch(() => undefined);
    }, 1500);
    if (typeof this.dirtyTimer.unref === 'function') {
      this.dirtyTimer.unref();
    }
  }

  /**
   * Return the complete 4-period DSH usage dashboard snapshot.
   * Serves directly from hot memory (<1ms) whenever clean and within TTL.
   */
  async getSnapshot(req: SnapshotRequestOptions = {}): Promise<UsageDashboardSnapshot> {
    const nowMs = req.nowMs ?? Date.now();
    const tzOffsetMinutes =
      typeof req.tzOffsetMinutes === 'number' && Number.isFinite(req.tzOffsetMinutes)
        ? Math.round(req.tzOffsetMinutes)
        : -new Date(nowMs).getTimezoneOffset();

    const wantFreshPrice = req.refreshPricing === true;
    const wantScan = req.forceScan === true;

    const hotFresh =
      this.hotSnapshot !== null &&
      !this.dirty &&
      !wantScan &&
      !wantFreshPrice &&
      this.lastTzOffsetMinutes === tzOffsetMinutes &&
      this.lastPricingRevision === this.pricingEngine.getRevision() &&
      nowMs - this.lastSyncAt < this.hotTtlMs;

    if (hotFresh && this.hotSnapshot) {
      return {
        ...this.hotSnapshot,
        stats: {
          ...this.hotSnapshot.stats,
          parsedFiles: 0,
          scanMs: 0,
          aggregateMs: 0,
          totalMs: 0,
          cacheHit: true,
        },
      };
    }

    if (this.inFlightSync && !wantFreshPrice && !wantScan) {
      return this.inFlightSync;
    }

    const work = (async () => {
      const [syncResult] = await Promise.all([
        this.indexCache.sync(this.options.dshHome),
        wantFreshPrice
          ? this.pricingEngine.refreshUpstream()
          : this.pricingEngine.loadFromDiskCache(),
      ]);

      this.lastSyncResult = syncResult;
      this.lastSyncAt = Date.now();
      this.lastTzOffsetMinutes = tzOffsetMinutes;
      this.lastPricingRevision = this.pricingEngine.getRevision();
      this.dirty = false;

      const snapshot = buildDashboardSnapshot({
        summaries: syncResult.summaries,
        pricingEngine: this.pricingEngine,
        dshHome: this.options.dshHome,
        scanStats: {
          totalFiles: syncResult.totalFiles,
          parsedFiles: syncResult.parsedFiles,
          cachedFiles: syncResult.cachedFiles,
          skippedFiles: syncResult.skippedFiles,
          scanMs: syncResult.scanMs,
          cacheHit: syncResult.cacheHit,
        },
        nowMs,
        tzOffsetMinutes,
      });

      this.hotSnapshot = snapshot;
      return snapshot;
    })();

    this.inFlightSync = work;
    try {
      return await work;
    } finally {
      if (this.inFlightSync === work) {
        this.inFlightSync = null;
      }
    }
  }

  /**
   * Force-refresh upstream LiteLLM pricing and re-price the already-indexed session summaries
   * in memory (zero disk decompression) so opening/refreshing always picks up latest prices fast.
   */
  async refreshPricingAndReprice(req: {
    tzOffsetMinutes?: number;
    nowMs?: number;
  } = {}): Promise<UsageDashboardSnapshot> {
    const nowMs = req.nowMs ?? Date.now();
    const tzOffsetMinutes =
      typeof req.tzOffsetMinutes === 'number' && Number.isFinite(req.tzOffsetMinutes)
        ? Math.round(req.tzOffsetMinutes)
        : this.lastTzOffsetMinutes ?? -new Date(nowMs).getTimezoneOffset();

    await this.pricingEngine.refreshUpstream();

    if (!this.lastSyncResult) {
      return this.getSnapshot({ forceScan: false, refreshPricing: false, tzOffsetMinutes, nowMs });
    }

    this.lastPricingRevision = this.pricingEngine.getRevision();
    this.lastTzOffsetMinutes = tzOffsetMinutes;

    const snapshot = buildDashboardSnapshot({
      summaries: this.lastSyncResult.summaries,
      pricingEngine: this.pricingEngine,
      dshHome: this.options.dshHome,
      scanStats: {
        totalFiles: this.lastSyncResult.totalFiles,
        parsedFiles: 0,
        cachedFiles: this.lastSyncResult.totalFiles,
        skippedFiles: this.lastSyncResult.skippedFiles,
        scanMs: 0,
        cacheHit: true,
      },
      nowMs,
      tzOffsetMinutes,
    });

    this.hotSnapshot = snapshot;
    return snapshot;
  }

  getPricingHealth() {
    return this.pricingEngine.getHealth();
  }

  async flushCache(): Promise<void> {
    await this.indexCache.flushToDisk();
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.warmTimer) {
      clearTimeout(this.warmTimer);
      this.warmTimer = null;
    }
    if (this.dirtyTimer) {
      clearTimeout(this.dirtyTimer);
      this.dirtyTimer = null;
    }
    await this.indexCache.dispose();
  }
}
