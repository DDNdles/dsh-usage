import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  HoverCard,
  IconChevronRightOutlineRegular,
  IconClockOutlineRegular,
  IconGaugeOutlineRegular,
  IconRefreshOutlineRegular,
  IconWarningOutlineRegular,
  Modal,
  SegmentedControl,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives';
import type {
  ModelBreakdownRow,
  PeriodKey,
  PeriodSnapshot,
  UsageDashboardSnapshot,
} from '../core/types.js';
import {
  GradientTrendChart,
  ModelDonutChart,
  ModelWhaleIcon,
  PerfTrendChart,
  UsageHeatmap,
  type ChartStyle,
  type MetricKind,
  type TpsScope,
  type Translator,
  type TtftScope,
} from './charts.js';
import {
  formatCurrency,
  formatPercent,
  formatRatePerMTok,
  formatTokensCompact,
  formatTokensExact,
  formatTps,
  formatTtft,
  modelSliceColor,
  type CurrencyCode,
} from './format.js';
import { rpc } from './rpc.js';

const SNAPSHOT_STORAGE_KEY = 'dsh-usage:snapshot:v2';
const CURRENCY_STORAGE_KEY = 'dsh-usage:currency:v1';
const PERIOD_STORAGE_KEY = 'dsh-usage:period:v1';
const PERIODS: readonly PeriodKey[] = ['day', 'week', 'month', 'total'];

type SortKey = 'tokens' | 'cost' | 'tps' | 'ttft' | 'requests' | 'cacheHit';

/** Module-level memory cache so re-opening the sidebar renders on frame 1 with 0ms delay. */
let memorySnapshot: UsageDashboardSnapshot | null = null;

function readStorage(key: string): string | null {
  try {
    return typeof globalThis.localStorage?.getItem === 'function'
      ? globalThis.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem?.(key, value);
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

function loadInitialSnapshot(): UsageDashboardSnapshot | null {
  if (memorySnapshot) return memorySnapshot;
  const raw = readStorage(SNAPSHOT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as UsageDashboardSnapshot;
    if (parsed?.version === 1 && parsed.periods?.total && parsed.heatmap) {
      memorySnapshot = parsed;
      return parsed;
    }
  } catch {
    // Ignore invalid cache payload.
  }
  return null;
}

function persistSnapshot(snap: UsageDashboardSnapshot): void {
  memorySnapshot = snap;
  writeStorage(SNAPSHOT_STORAGE_KEY, JSON.stringify(snap));
}

function loadInitialCurrency(): CurrencyCode {
  const saved = readStorage(CURRENCY_STORAGE_KEY);
  return saved === 'CNY' ? 'CNY' : 'USD';
}

function loadInitialPeriod(): PeriodKey {
  const saved = readStorage(PERIOD_STORAGE_KEY);
  return saved === 'day' || saved === 'week' || saved === 'month' || saved === 'total'
    ? saved
    : 'week';
}

function currentTzOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

export function UsageDashboardPage({ ctx, t }: { ctx: any; t: Translator }) {
  const [snapshot, setSnapshot] = useState<UsageDashboardSnapshot | null>(() =>
    loadInitialSnapshot(),
  );
  const [period, setPeriod] = useState<PeriodKey>(() => loadInitialPeriod());
  const [currency, setCurrency] = useState<CurrencyCode>(() => loadInitialCurrency());
  const [trendMetric, setTrendMetric] = useState<MetricKind>('tokens');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('area');
  const [donutMetric, setDonutMetric] = useState<MetricKind>('tokens');
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('tokens');
  const [sortDesc, setSortDesc] = useState(true);
  const [perfModal, setPerfModal] = useState<'tps' | 'ttft' | null>(null);
  const [tpsScope, setTpsScope] = useState<TpsScope>('avgTps');
  const [ttftScope, setTtftScope] = useState<TtftScope>('avgTtftMs');

  const [loading, setLoading] = useState(snapshot === null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const mountedRef = useRef(true);

  const updatePeriod = useCallback((next: PeriodKey) => {
    setPeriod(next);
    setSelectedModel(null);
    writeStorage(PERIOD_STORAGE_KEY, next);
  }, []);

  const updateCurrency = useCallback((next: CurrencyCode) => {
    setCurrency(next);
    writeStorage(CURRENCY_STORAGE_KEY, next);
  }, []);

  // Fast open flow:
  // 1) Frame 1 renders cached snapshot immediately (0ms).
  // 2) Fast RPC `snapshot` gets fresh local DSH token totals (<5ms from warm host index).
  // 3) Non-blocking `refreshPricing` updates upstream LiteLLM prices without blocking first paint.
  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    const tzOffsetMinutes = currentTzOffsetMinutes();

    void (async () => {
      try {
        const fast = await rpc<UsageDashboardSnapshot>(
          ctx,
          'snapshot',
          { forceScan: false, refreshPricing: false, tzOffsetMinutes },
          controller.signal,
        );
        if (!mountedRef.current || controller.signal.aborted) return;
        persistSnapshot(fast);
        setSnapshot(fast);
        setError('');
        setLoading(false);

        // Background upstream LiteLLM pricing refresh on every open (non-blocking).
        try {
          const repriced = await rpc<UsageDashboardSnapshot>(
            ctx,
            'refreshPricing',
            { tzOffsetMinutes },
            controller.signal,
          );
          if (!mountedRef.current || controller.signal.aborted) return;
          persistSnapshot(repriced);
          setSnapshot(repriced);
        } catch {
          // Offline / upstream timeout keeps cached prices cleanly without surfacing a hard error.
        }
      } catch (cause) {
        if (!mountedRef.current || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      }
    })();

    return () => {
      mountedRef.current = false;
      controller.abort();
    };
  }, [ctx]);

  const handleManualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setError('');
    try {
      const fresh = await rpc<UsageDashboardSnapshot>(ctx, 'refresh', {
        forceScan: true,
        refreshPricing: true,
        tzOffsetMinutes: currentTzOffsetMinutes(),
      });
      if (!mountedRef.current) return;
      persistSnapshot(fresh);
      setSnapshot(fresh);
    } catch (cause) {
      if (!mountedRef.current) return;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (mountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [ctx, refreshing]);

  const activePeriod = snapshot?.periods[period] ?? null;

  const modelColorIndex = useMemo(() => {
    const map = new Map<string, string>();
    const list = activePeriod?.models ?? [];
    for (let i = 0; i < list.length; i += 1) {
      map.set(list[i]!.model, modelSliceColor(i));
    }
    return map;
  }, [activePeriod]);

  const sortedModels = useMemo(() => {
    const rows = [...(activePeriod?.models ?? [])];
    const dir = sortDesc ? -1 : 1;
    rows.sort((a, b) => {
      let diff = 0;
      switch (sortKey) {
        case 'cost':
          diff = a.costUsd - b.costUsd;
          break;
        case 'tps':
          diff = (a.performance.avgTps ?? -1) - (b.performance.avgTps ?? -1);
          break;
        case 'ttft':
          diff = (a.performance.avgTtftMs ?? Number.MAX_SAFE_INTEGER) - (b.performance.avgTtftMs ?? Number.MAX_SAFE_INTEGER);
          break;
        case 'requests':
          diff = a.requests - b.requests;
          break;
        case 'cacheHit':
          diff = a.cacheHitRate - b.cacheHitRate;
          break;
        case 'tokens':
        default:
          diff = a.tokens.total - b.tokens.total;
          break;
      }
      return diff !== 0 ? diff * dir : b.tokens.total - a.tokens.total;
    });
    return rows;
  }, [activePeriod, sortKey, sortDesc]);

  const toggleSort = useCallback(
    (nextKey: SortKey) => {
      if (sortKey === nextKey) {
        setSortDesc((prev) => !prev);
      } else {
        setSortKey(nextKey);
        setSortDesc(nextKey !== 'ttft');
      }
    },
    [sortKey],
  );

  const fmtTok = useCallback((value: number) => formatTokensCompact(value), []);

  return (
    <div className="du-page" data-testid="dsh-usage-page">
      <div className="du-scroll">
        <div className="du-content">
          {/* Native DSH page header (matching Plugins & Schedules geometry) */}
          <header className="du-head">
            <div className="du-head-copy">
              <div className="du-title-row">
                <h1 className="du-title">{t('page.title')}</h1>
              </div>
            </div>

            <div className="du-toolbar">
              <SegmentedControl
                id="du-currency-control"
                label={t('controls.currency')}
                value={currency}
                onChange={updateCurrency}
                className="du-seg-compact"
                options={[
                  { value: 'USD', label: 'USD $' },
                  { value: 'CNY', label: 'CNY ¥' },
                ]}
              />

              <Tooltip label={t('controls.refreshTooltip')} side="bottom" align="end">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={refreshing}
                  onClick={() => void handleManualRefresh()}
                  className="du-refresh-btn"
                  icon={
                    <span className={`du-spin-wrap ${refreshing ? 'is-spinning' : ''}`}>
                      <IconRefreshOutlineRegular size={14} />
                    </span>
                  }
                >
                  {refreshing ? t('controls.refreshing') : t('controls.refresh')}
                </Button>
              </Tooltip>
            </div>
          </header>

          {error && (
            <div className="du-alert" role="alert">
              <IconWarningOutlineRegular size={15} />
              <span>{error}</span>
            </div>
          )}

          {loading && !snapshot ? (
            <div className="du-skeleton-stack" aria-busy="true">
              <div className="du-period-grid">
                {PERIODS.map((p) => (
                  <div className="du-period-card du-skeleton-card" key={p} />
                ))}
              </div>
              <div className="du-charts-grid">
                <div className="du-card du-skeleton-chart" />
                <div className="du-card du-skeleton-chart" />
              </div>
            </div>
          ) : snapshot && activePeriod ? (
            <>
              {/* 1. Interactive 4-Period Overview Strip (Today / 7D / 30D / Total) */}
              <section className="du-period-grid" aria-label={t('periods.ariaLabel')}>
                {PERIODS.map((key) => {
                  const data = snapshot.periods[key];
                  const isActive = period === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`du-period-card ${isActive ? 'is-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => updatePeriod(key)}
                      data-period={key}
                    >
                      <div className="du-period-top">
                        <span className="du-period-name">{t(`periods.${key}`)}</span>
                        <span className="du-period-cost du-num">
                          {formatCurrency(data.costUsd, currency)}
                        </span>
                      </div>
                      <div
                        className="du-period-tokens du-num"
                        title={formatTokensExact(data.tokens.total)}
                      >
                        {fmtTok(data.tokens.total)}
                      </div>
                      <div className="du-period-meta">
                        <span>{t('common.requestsCount', { count: data.requests })}</span>
                        <span>·</span>
                        <span>{t('common.sessionsCount', { count: data.sessions })}</span>
                      </div>
                    </button>
                  );
                })}
              </section>

              {/* 2. Gradient Token Usage Chart + Donut Per-Model Share Chart */}
              <section className="du-charts-grid">
                <div className="du-card du-card-trend">
                  <div className="du-card-head">
                    <div>
                      <h2 className="du-card-title">
                        {trendMetric === 'cost' ? t('chart.costTrendTitle') : t('chart.trendTitle')}
                      </h2>
                      <p className="du-card-desc">
                        {t(`periods.${period}`)} · {t(`granularity.${activePeriod.granularity}`)}
                      </p>
                    </div>
                    <div className="du-card-controls">
                      <SegmentedControl
                        id="du-trend-metric"
                        label={t('chart.metricSwitch')}
                        value={trendMetric}
                        onChange={setTrendMetric}
                        className="du-seg-compact"
                        options={[
                          { value: 'tokens', label: t('chart.tokens') },
                          { value: 'cost', label: t('chart.cost') },
                        ]}
                      />
                      <SegmentedControl
                        id="du-trend-style"
                        label={t('chart.styleSwitch')}
                        value={chartStyle}
                        onChange={setChartStyle}
                        className="du-seg-compact"
                        options={[
                          { value: 'area', label: t('chart.area') },
                          { value: 'bar', label: t('chart.bar') },
                        ]}
                      />
                    </div>
                  </div>
                  <GradientTrendChart
                    series={activePeriod.series}
                    metric={trendMetric}
                    chartStyle={chartStyle}
                    currency={currency}
                    t={t}
                  />
                </div>

                <div className="du-card du-card-donut">
                  <div className="du-card-head">
                    <div>
                      <h2 className="du-card-title">{t('chart.donutTitle')}</h2>
                      <p className="du-card-desc">
                        {t('chart.modelsCount', { count: activePeriod.models.length })}
                      </p>
                    </div>
                    <SegmentedControl
                      id="du-donut-metric"
                      label={t('chart.metricSwitch')}
                      value={donutMetric}
                      onChange={setDonutMetric}
                      className="du-seg-compact"
                      options={[
                        { value: 'tokens', label: t('chart.tokens') },
                        { value: 'cost', label: t('chart.cost') },
                      ]}
                    />
                  </div>
                  <ModelDonutChart
                    models={activePeriod.models}
                    totalTokens={activePeriod.tokens.total}
                    totalCostUsd={activePeriod.costUsd}
                    metric={donutMetric}
                    currency={currency}
                    selectedModel={selectedModel}
                    onSelectModel={setSelectedModel}
                    t={t}
                  />
                </div>
              </section>

              {/* 3. Daily Activity Heatmap */}
              {snapshot.heatmap && (
                <section className="du-card du-heatmap-card" aria-label={t('heatmap.title')}>
                  <div className="du-card-head">
                    <div>
                      <h2 className="du-card-title">{t('heatmap.title')}</h2>
                      <p className="du-card-desc">{t('heatmap.subtitle')}</p>
                    </div>
                  </div>
                  <UsageHeatmap heatmap={snapshot.heatmap} currency={currency} t={t} />
                </section>
              )}

              {/* 4. Performance Strip (TPS & TTFT) — click to inspect trends & multi-scope breakdown */}
              <section className="du-telemetry-grid" aria-label={t('perf.sectionLabel')}>
                <button
                  type="button"
                  className="du-card du-metric-card du-metric-btn"
                  onClick={() => setPerfModal('tps')}
                  data-testid="tps-metric-card"
                >
                  <div className="du-metric-head">
                    <span className="du-metric-label">{t('perf.tpsLabel')}</span>
                    <span className="du-metric-icons">
                      <IconGaugeOutlineRegular size={15} className="du-metric-icon" />
                      <IconChevronRightOutlineRegular size={14} className="du-metric-chevron" />
                    </span>
                  </div>
                  <div className="du-metric-value du-num">
                    {formatTps(activePeriod.performance.avgTps)}
                    {activePeriod.performance.avgTps !== null && (
                      <span className="du-metric-unit">tok/s</span>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  className="du-card du-metric-card du-metric-btn"
                  onClick={() => setPerfModal('ttft')}
                  data-testid="ttft-metric-card"
                >
                  <div className="du-metric-head">
                    <span className="du-metric-label">{t('perf.ttftLabel')}</span>
                    <span className="du-metric-icons">
                      <IconClockOutlineRegular size={15} className="du-metric-icon" />
                      <IconChevronRightOutlineRegular size={14} className="du-metric-chevron" />
                    </span>
                  </div>
                  <div className="du-metric-value du-num">
                    {formatTtft(activePeriod.performance.avgTtftMs)}
                  </div>
                </button>
              </section>

              {/* 4. Per-Model Breakdown Table with Pricing & TPS/TTFT */}
              <section className="du-card du-table-card">
                <div className="du-card-head">
                  <div>
                    <h2 className="du-card-title">{t('table.title')}</h2>
                  </div>
                  {selectedModel && (
                    <div className="du-table-actions">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedModel(null)}
                      >
                        {t('table.clearFilter')}
                      </Button>
                    </div>
                  )}
                </div>

                {sortedModels.length === 0 ? (
                  <div className="du-empty-table">{t('table.empty')}</div>
                ) : (
                  <div className="du-table-scroll">
                    <table className="du-table">
                      <thead>
                        <tr>
                          <th className="du-col-model">{t('table.colModel')}</th>
                          <th>
                            <SortHeader
                              active={sortKey === 'tokens'}
                              desc={sortDesc}
                              label={t('table.colTokens')}
                              onClick={() => toggleSort('tokens')}
                            />
                          </th>
                          <th>
                            <SortHeader
                              active={sortKey === 'cacheHit'}
                              desc={sortDesc}
                              label={t('table.colInputCache')}
                              onClick={() => toggleSort('cacheHit')}
                            />
                          </th>
                          <th>{t('table.colOutput')}</th>
                          <th>
                            <SortHeader
                              active={sortKey === 'cost'}
                              desc={sortDesc}
                              label={t('table.colCost')}
                              onClick={() => toggleSort('cost')}
                            />
                          </th>
                          <th>
                            <SortHeader
                              active={sortKey === 'tps'}
                              desc={sortDesc}
                              label="TPS"
                              onClick={() => toggleSort('tps')}
                            />
                          </th>
                          <th>
                            <SortHeader
                              active={sortKey === 'ttft'}
                              desc={sortDesc}
                              label="TTFT"
                              onClick={() => toggleSort('ttft')}
                            />
                          </th>
                          <th>
                            <SortHeader
                              active={sortKey === 'requests'}
                              desc={sortDesc}
                              label={t('table.colReqs')}
                              onClick={() => toggleSort('requests')}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedModels.map((row) => (
                          <ModelTableRow
                            key={row.model}
                            row={row}
                            color={modelColorIndex.get(row.model) ?? '#94A3B8'}
                            currency={currency}
                            fmtTok={fmtTok}
                            selected={selectedModel === row.model}
                            dimmed={selectedModel !== null && selectedModel !== row.model}
                            onToggleSelect={() =>
                              setSelectedModel((prev) => (prev === row.model ? null : row.model))
                            }
                            t={t}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <Modal
                open={perfModal !== null}
                onClose={() => setPerfModal(null)}
                title={perfModal === 'ttft' ? t('perf.ttftDetailTitle') : t('perf.tpsDetailTitle')}
                description={`${t(`periods.${period}`)} · ${t(`granularity.${activePeriod.granularity}`)}`}
                closeLabel={t('common.close')}
                className="du-perf-modal"
              >
                {perfModal === 'tps' ? (
                  <TpsDetailContent
                    period={activePeriod}
                    scope={tpsScope}
                    onScopeChange={setTpsScope}
                    modelColorIndex={modelColorIndex}
                    t={t}
                  />
                ) : perfModal === 'ttft' ? (
                  <TtftDetailContent
                    period={activePeriod}
                    scope={ttftScope}
                    onScopeChange={setTtftScope}
                    modelColorIndex={modelColorIndex}
                    t={t}
                  />
                ) : null}
              </Modal>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SortHeader({
  label,
  active,
  desc,
  onClick,
}: {
  label: string;
  active: boolean;
  desc: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`du-sort-btn ${active ? 'is-active' : ''}`}
      onClick={onClick}
    >
      <span>{label}</span>
      {active && <span className="du-sort-arrow">{desc ? '↓' : '↑'}</span>}
    </button>
  );
}

function ModelTableRow({
  row,
  color,
  currency,
  fmtTok,
  selected,
  dimmed,
  onToggleSelect,
  t,
}: {
  row: ModelBreakdownRow;
  color: string;
  currency: CurrencyCode;
  fmtTok: (n: number) => string;
  selected: boolean;
  dimmed: boolean;
  onToggleSelect: () => void;
  t: Translator;
}) {
  const pricingCard = (
    <div className="du-hover-card">
      <div className="du-hover-title">{row.model}</div>
      <div className="du-hover-kv">
        <span>{t('pricing.statusLabel')}</span>
        <code>{row.pricing.status}</code>
        {row.pricing.source && (
          <>
            <span>{t('pricing.matchLabel')}</span>
            <code>{row.pricing.source}</code>
          </>
        )}
        <span>{t('tokens.input')} / 1M</span>
        <span className="du-num">{formatRatePerMTok(row.pricing.input, currency)}</span>
        <span>{t('tokens.cacheRead')} / 1M</span>
        <span className="du-num">{formatRatePerMTok(row.pricing.cacheRead, currency)}</span>
        <span>{t('tokens.output')} / 1M</span>
        <span className="du-num">{formatRatePerMTok(row.pricing.output, currency)}</span>
      </div>
      {row.pricing.timePriced && (
        <div className="du-hover-note">
          {t('pricing.offPeakNote', {
            offPeak: row.offPeakRequests,
            peak: row.peakRequests,
          })}
        </div>
      )}
    </div>
  );

  return (
    <tr
      className={`du-row ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}`}
      onClick={onToggleSelect}
    >
      <td className="du-col-model">
        <div className="du-model-cell">
          <ModelWhaleIcon color={color} size={15} />
          <HoverCard
            inline
            variant="compact"
            anchor={<span className="du-model-name">{row.model}</span>}
            content={pricingCard}
          />
        </div>
      </td>
      <td className="du-num-cell">
        <div className="du-tok-stack">
          <span className="du-num du-strong" title={formatTokensExact(row.tokens.total)}>
            {fmtTok(row.tokens.total)}
          </span>
          <span className="du-sub-cell du-num">{formatPercent(row.shareTokens, 1)}</span>
        </div>
        <div className="du-mini-bar" aria-hidden="true">
          <span
            style={{
              width: `${Math.max(2, Math.min(100, row.shareTokens * 100))}%`,
              background: color,
            }}
          />
        </div>
      </td>
      <td className="du-num-cell">
        <div className="du-tok-stack">
          <span className="du-num">{fmtTok(row.tokens.input + row.tokens.cacheRead)}</span>
          <span className="du-sub-cell du-num">
            {t('tokens.cacheShort')} {formatPercent(row.cacheHitRate, 0)}
          </span>
        </div>
      </td>
      <td className="du-num-cell">
        <div className="du-tok-stack">
          <span className="du-num">{fmtTok(row.tokens.output + row.tokens.reasoning)}</span>
          {row.tokens.reasoning > 0 && (
            <span className="du-sub-cell du-num">
              {t('tokens.reasonShort')} {fmtTok(row.tokens.reasoning)}
            </span>
          )}
        </div>
      </td>
      <td className="du-num-cell">
        <span className="du-num du-strong">
          {row.pricing.status === 'unpriced'
            ? '—'
            : formatCurrency(row.costUsd, currency)}
        </span>
      </td>
      <td className="du-num-cell">
        <div className="du-tok-stack">
          <span className="du-num">
            {row.performance.avgTps !== null ? `${formatTps(row.performance.avgTps)}` : '—'}
          </span>
          {row.performance.tpsSamples > 0 && (
            <span className="du-sub-cell du-num">tok/s</span>
          )}
        </div>
      </td>
      <td className="du-num-cell">
        <div className="du-tok-stack">
          <span className="du-num">{formatTtft(row.performance.avgTtftMs)}</span>
          {row.performance.p50TtftMs !== null && (
            <span className="du-sub-cell du-num">
              P50 {formatTtft(row.performance.p50TtftMs)}
            </span>
          )}
        </div>
      </td>
      <td className="du-num-cell">
        <div className="du-tok-stack">
          <span className="du-num">{row.requests.toLocaleString()}</span>
          <span className="du-sub-cell du-num">
            {t('common.sessionsCount', { count: row.sessions })}
          </span>
        </div>
      </td>
    </tr>
  );
}

function TpsDetailContent({
  period,
  scope,
  onScopeChange,
  modelColorIndex,
  t,
}: {
  period: PeriodSnapshot;
  scope: TpsScope;
  onScopeChange: (next: TpsScope) => void;
  modelColorIndex: ReadonlyMap<string, string>;
  t: Translator;
}) {
  const perf = period.performance;
  const rows = useMemo(
    () =>
      period.models
        .filter((m) => m.performance.tpsSamples > 0)
        .sort((a, b) => (b.performance.avgTps ?? 0) - (a.performance.avgTps ?? 0)),
    [period.models],
  );

  return (
    <div className="du-perf-modal-body">
      <div className="du-perf-kpi-grid">
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">{t('perf.scopeEndToEnd')}</span>
          <span className="du-perf-kpi-val du-num">
            {formatTps(perf.avgTps)}
            {perf.avgTps !== null && <span className="du-perf-kpi-unit">tok/s</span>}
          </span>
          <span className="du-perf-kpi-hint">{t('perf.hintEndToEnd')}</span>
        </div>
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">{t('perf.scopeDecode')}</span>
          <span className="du-perf-kpi-val du-num">
            {formatTps(perf.decodeTps)}
            {perf.decodeTps !== null && <span className="du-perf-kpi-unit">tok/s</span>}
          </span>
          <span className="du-perf-kpi-hint">{t('perf.hintDecode')}</span>
        </div>
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">{t('perf.scopeMeanReq')}</span>
          <span className="du-perf-kpi-val du-num">
            {formatTps(perf.meanReqTps)}
            {perf.meanReqTps !== null && <span className="du-perf-kpi-unit">tok/s</span>}
          </span>
          <span className="du-perf-kpi-hint du-num">
            {t('perf.samplesOnly', { count: perf.tpsSamples })}
          </span>
        </div>
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">P50 / P95</span>
          <span className="du-perf-kpi-val du-num">
            {formatTps(perf.p50Tps)}
            <span className="du-perf-kpi-unit"> / {formatTps(perf.p95Tps)}</span>
          </span>
          <span className="du-perf-kpi-hint du-num">
            {formatTokensCompact(perf.outputTokensMeasured)} tok
          </span>
        </div>
      </div>

      <div className="du-perf-section">
        <div className="du-perf-section-head">
          <span className="du-perf-section-title">{t('perf.trendTitle')}</span>
          <SegmentedControl
            id="du-tps-scope"
            label={t('perf.scopeSwitch')}
            value={scope}
            onChange={onScopeChange}
            className="du-seg-compact"
            options={[
              { value: 'avgTps', label: t('perf.scopeEndToEnd') },
              { value: 'decodeTps', label: t('perf.scopeDecode') },
              { value: 'meanReqTps', label: t('perf.scopeMeanReq') },
              { value: 'p50Tps', label: 'P50' },
            ]}
          />
        </div>
        <PerfTrendChart series={period.series} kind="tps" scope={scope} t={t} />
      </div>

      {rows.length > 0 && (
        <div className="du-perf-section">
          <div className="du-perf-section-head">
            <span className="du-perf-section-title">{t('perf.byModelTitle')}</span>
          </div>
          <div className="du-perf-table-scroll">
            <table className="du-table du-perf-table">
              <thead>
                <tr>
                  <th className="du-col-model">{t('table.colModel')}</th>
                  <th>{t('perf.scopeEndToEnd')}</th>
                  <th>{t('perf.scopeDecode')}</th>
                  <th>{t('perf.scopeMeanReq')}</th>
                  <th>P50</th>
                  <th>P95</th>
                  <th>{t('perf.colSamples')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.model} className="du-perf-row">
                    <td className="du-col-model">
                      <div className="du-model-cell">
                        <ModelWhaleIcon
                          color={modelColorIndex.get(row.model) ?? '#94A3B8'}
                          size={14}
                        />
                        <span className="du-model-name">{row.model}</span>
                      </div>
                    </td>
                    <td className="du-num-cell du-num du-strong">
                      {formatTps(row.performance.avgTps)}
                    </td>
                    <td className="du-num-cell du-num">{formatTps(row.performance.decodeTps)}</td>
                    <td className="du-num-cell du-num">{formatTps(row.performance.meanReqTps)}</td>
                    <td className="du-num-cell du-num">{formatTps(row.performance.p50Tps)}</td>
                    <td className="du-num-cell du-num">{formatTps(row.performance.p95Tps)}</td>
                    <td className="du-num-cell du-num">{row.performance.tpsSamples}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function TtftDetailContent({
  period,
  scope,
  onScopeChange,
  modelColorIndex,
  t,
}: {
  period: PeriodSnapshot;
  scope: TtftScope;
  onScopeChange: (next: TtftScope) => void;
  modelColorIndex: ReadonlyMap<string, string>;
  t: Translator;
}) {
  const perf = period.performance;
  const rows = useMemo(
    () =>
      period.models
        .filter((m) => m.performance.ttftSamples > 0)
        .sort(
          (a, b) =>
            (a.performance.avgTtftMs ?? Number.MAX_SAFE_INTEGER) -
            (b.performance.avgTtftMs ?? Number.MAX_SAFE_INTEGER),
        ),
    [period.models],
  );

  return (
    <div className="du-perf-modal-body">
      <div className="du-perf-kpi-grid">
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">{t('perf.scopeMean')}</span>
          <span className="du-perf-kpi-val du-num">{formatTtft(perf.avgTtftMs)}</span>
          <span className="du-perf-kpi-hint du-num">
            {t('perf.samplesOnly', { count: perf.ttftSamples })}
          </span>
        </div>
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">{t('perf.scopeP50')}</span>
          <span className="du-perf-kpi-val du-num">{formatTtft(perf.p50TtftMs)}</span>
          <span className="du-perf-kpi-hint">{t('perf.hintP50')}</span>
        </div>
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">P90 / P95</span>
          <span className="du-perf-kpi-val du-num">
            {formatTtft(perf.p90TtftMs)}
            <span className="du-perf-kpi-unit"> / {formatTtft(perf.p95TtftMs)}</span>
          </span>
          <span className="du-perf-kpi-hint">{t('perf.hintTail')}</span>
        </div>
        <div className="du-perf-kpi">
          <span className="du-perf-kpi-label">{t('perf.scopeRange')}</span>
          <span className="du-perf-kpi-val du-num">
            {formatTtft(perf.minTtftMs)}
            <span className="du-perf-kpi-unit"> ~ {formatTtft(perf.maxTtftMs)}</span>
          </span>
          <span className="du-perf-kpi-hint">{t('perf.hintRange')}</span>
        </div>
      </div>

      <div className="du-perf-section">
        <div className="du-perf-section-head">
          <span className="du-perf-section-title">{t('perf.trendTitle')}</span>
          <SegmentedControl
            id="du-ttft-scope"
            label={t('perf.scopeSwitch')}
            value={scope}
            onChange={onScopeChange}
            className="du-seg-compact"
            options={[
              { value: 'avgTtftMs', label: t('perf.scopeMean') },
              { value: 'p50TtftMs', label: 'P50' },
              { value: 'p90TtftMs', label: 'P90' },
              { value: 'p95TtftMs', label: 'P95' },
            ]}
          />
        </div>
        <PerfTrendChart series={period.series} kind="ttft" scope={scope} t={t} />
      </div>

      {rows.length > 0 && (
        <div className="du-perf-section">
          <div className="du-perf-section-head">
            <span className="du-perf-section-title">{t('perf.byModelTitle')}</span>
          </div>
          <div className="du-perf-table-scroll">
            <table className="du-table du-perf-table">
              <thead>
                <tr>
                  <th className="du-col-model">{t('table.colModel')}</th>
                  <th>{t('perf.scopeMean')}</th>
                  <th>P50</th>
                  <th>P90</th>
                  <th>P95</th>
                  <th>{t('perf.colSamples')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.model} className="du-perf-row">
                    <td className="du-col-model">
                      <div className="du-model-cell">
                        <ModelWhaleIcon
                          color={modelColorIndex.get(row.model) ?? '#94A3B8'}
                          size={14}
                        />
                        <span className="du-model-name">{row.model}</span>
                      </div>
                    </td>
                    <td className="du-num-cell du-num du-strong">
                      {formatTtft(row.performance.avgTtftMs)}
                    </td>
                    <td className="du-num-cell du-num">{formatTtft(row.performance.p50TtftMs)}</td>
                    <td className="du-num-cell du-num">{formatTtft(row.performance.p90TtftMs)}</td>
                    <td className="du-num-cell du-num">{formatTtft(row.performance.p95TtftMs)}</td>
                    <td className="du-num-cell du-num">{row.performance.ttftSamples}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
