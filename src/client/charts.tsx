import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ModelBreakdownRow, SeriesBucket } from '../core/types.js';
import {
  OTHER_SLICE_COLOR,
  formatCurrency,
  formatPercent,
  formatTokensCompact,
  formatTokensExact,
  modelSliceColor,
  type CurrencyCode,
} from './format.js';

export type Translator = (key: string, params?: Record<string, unknown>) => string;
export type MetricKind = 'tokens' | 'cost';
export type ChartStyle = 'area' | 'bar';

interface Point {
  x: number;
  y: number;
}

/**
 * Monotone cubic Bezier path (Fritsch-Carlson) so non-negative usage curves stay smooth
 * and never dip below the baseline.
 */
function buildMonotonePath(points: readonly Point[]): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)}`;
  if (n === 2) {
    return `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)} L ${points[1]!.x.toFixed(2)} ${points[1]!.y.toFixed(2)}`;
  }

  const dx = new Array<number>(n - 1);
  const dy = new Array<number>(n - 1);
  const slope = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = points[i + 1]!.x - points[i]!.x;
    dy[i] = points[i + 1]!.y - points[i]!.y;
    slope[i] = dx[i]! !== 0 ? dy[i]! / dx[i]! : 0;
  }

  const m = new Array<number>(n);
  m[0] = slope[0]!;
  m[n - 1] = slope[n - 2]!;
  for (let i = 1; i < n - 1; i += 1) {
    const prev = slope[i - 1]!;
    const next = slope[i]!;
    if (prev * next <= 0) {
      m[i] = 0;
    } else {
      m[i] = (prev + next) / 2;
    }
  }

  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(slope[i]!) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i]! / slope[i]!;
      const b = m[i + 1]! / slope[i]!;
      const sumSq = a * a + b * b;
      if (sumSq > 9) {
        const tau = 3 / Math.sqrt(sumSq);
        m[i] = tau * a * slope[i]!;
        m[i + 1] = tau * b * slope[i]!;
      }
    }
  }

  let d = `M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const h = dx[i]! / 3;
    const cp1x = p0.x + h;
    const cp1y = p0.y + m[i]! * h;
    const cp2x = p1.x - h;
    const cp2y = p1.y - m[i + 1]! * h;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function niceUpperBound(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 1;
  const exponent = Math.floor(Math.log10(rawMax));
  const base = 10 ** exponent;
  const fraction = rawMax / base;
  let nice: number;
  if (fraction <= 1) nice = 1;
  else if (fraction <= 1.5) nice = 1.5;
  else if (fraction <= 2) nice = 2;
  else if (fraction <= 3) nice = 3;
  else if (fraction <= 5) nice = 5;
  else if (fraction <= 7.5) nice = 7.5;
  else nice = 10;
  return nice * base;
}

export function GradientTrendChart({
  series,
  metric,
  chartStyle,
  currency,
  t,
}: {
  series: readonly SeriesBucket[];
  metric: MetricKind;
  chartStyle: ChartStyle;
  currency: CurrencyCode;
  t: Translator;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 520, height: 280 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const applySize = (w: number, h: number) => {
      const nextW = Math.max(240, Math.round(w));
      const nextH = Math.max(200, Math.round(h));
      setBox((prev) =>
        Math.abs(prev.width - nextW) <= 1 && Math.abs(prev.height - nextH) <= 1
          ? prev
          : { width: nextW, height: nextH },
      );
    };
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) applySize(rect.width, rect.height);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width: w, height: h } = entry.contentRect;
      if (w > 0 && h > 0) applySize(w, h);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = box.width;
  const height = box.height;
  const padLeft = 56;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = Math.max(100, width - padLeft - padRight);
  const plotH = Math.max(100, height - padTop - padBottom);
  const baselineY = padTop + plotH;

  const values = useMemo(
    () => series.map((bucket) => (metric === 'cost' ? bucket.costUsd : bucket.tokens.total)),
    [series, metric],
  );
  const rawMax = useMemo(() => values.reduce((acc, v) => (v > acc ? v : acc), 0), [values]);
  const maxVal = useMemo(() => niceUpperBound(rawMax), [rawMax]);
  const hasAnyData = rawMax > 0;

  const points = useMemo<Point[]>(() => {
    const count = series.length;
    if (count === 0) return [];
    return values.map((v, i) => {
      const ratio = maxVal > 0 ? Math.min(1, Math.max(0, v / maxVal)) : 0;
      const x =
        count === 1
          ? padLeft + plotW / 2
          : chartStyle === 'bar'
            ? padLeft + ((i + 0.5) / count) * plotW
            : padLeft + (i / (count - 1)) * plotW;
      const y = baselineY - ratio * plotH;
      return { x, y };
    });
  }, [series.length, values, maxVal, padLeft, plotW, chartStyle, baselineY, plotH]);

  const linePath = useMemo(() => buildMonotonePath(points), [points]);
  const areaPath = useMemo(() => {
    if (points.length === 0 || !linePath) return '';
    const first = points[0]!;
    const last = points[points.length - 1]!;
    return `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
  }, [points, linePath, baselineY]);

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const ratio = i / steps;
      const val = maxVal * (1 - ratio);
      const y = padTop + ratio * plotH;
      const label =
        metric === 'cost' ? formatCurrency(val, currency) : formatTokensCompact(val);
      return { y, label, ratio };
    });
  }, [maxVal, padTop, plotH, metric, currency]);

  const xTickIndices = useMemo(() => {
    const count = series.length;
    if (count === 0) return [];
    if (count <= 7) return series.map((_, i) => i);
    const maxLabels = 6;
    const step = Math.ceil((count - 1) / (maxLabels - 1));
    const indices: number[] = [];
    for (let i = 0; i < count; i += step) indices.push(i);
    if (indices[indices.length - 1] !== count - 1) indices.push(count - 1);
    return indices;
  }, [series]);

  const activeBucket = hoverIdx !== null ? series[hoverIdx] : undefined;
  const activePoint = hoverIdx !== null ? points[hoverIdx] : undefined;
  const tooltipOnLeft = activePoint ? activePoint.x > width * 0.58 : false;

  const accentStroke = metric === 'cost' ? '#0EA5A4' : '#3A7BE0';
  const accentLight = metric === 'cost' ? '#2DD4BF' : '#60A5FA';
  const areaGradId = `du-area-${uid}`;
  const barGradId = `du-bar-${uid}`;
  const lineGradId = `du-line-${uid}`;

  if (!hasAnyData) {
    return (
      <div className="du-chart-empty" data-testid="trend-chart-empty">
        {t('chart.empty')}
      </div>
    );
  }

  const slotW = series.length > 0 ? plotW / series.length : plotW;
  const barW = Math.max(4, Math.min(28, slotW * 0.62));

  return (
    <div
      ref={wrapRef}
      className="du-trend-wrap"
      onMouseLeave={() => setHoverIdx(null)}
      data-testid="gradient-trend-chart"
    >
      <svg
        className="du-trend-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t('chart.trendTitle')}
      >
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentStroke} stopOpacity="0.34" />
            <stop offset="55%" stopColor={accentLight} stopOpacity="0.11" />
            <stop offset="100%" stopColor={accentStroke} stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id={lineGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accentLight} />
            <stop offset="50%" stopColor={accentStroke} />
            <stop offset="100%" stopColor={metric === 'cost' ? '#0D9488' : '#2563EB'} />
          </linearGradient>
          <linearGradient id={barGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentLight} stopOpacity="0.95" />
            <stop offset="100%" stopColor={accentStroke} stopOpacity="0.62" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed gridlines & Y-axis ticks */}
        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              className={idx === yTicks.length - 1 ? 'du-grid-baseline' : 'du-grid-line'}
            />
            <text
              x={padLeft - 8}
              y={tick.y + 3.5}
              textAnchor="end"
              className="du-axis-label"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* Main series geometry */}
        {chartStyle === 'area' ? (
          <>
            <path d={areaPath} fill={`url(#${areaGradId})`} />
            <path
              d={linePath}
              fill="none"
              stroke={`url(#${lineGradId})`}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {points.length <= 16 &&
              points.map((pt, i) =>
                values[i]! > 0 ? (
                  <circle
                    key={series[i]!.key}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoverIdx === i ? 4.5 : 2.5}
                    fill={accentStroke}
                    className="du-point-dot"
                  />
                ) : null,
              )}
          </>
        ) : (
          points.map((pt, i) => {
            const val = values[i] ?? 0;
            const barH = val > 0 ? Math.max(3, baselineY - pt.y) : 1.5;
            const y = baselineY - barH;
            const isHovered = hoverIdx === i;
            return (
              <rect
                key={series[i]!.key}
                x={pt.x - barW / 2}
                y={y}
                width={barW}
                height={barH}
                rx={Math.min(4, barW / 2)}
                fill={val > 0 ? `url(#${barGradId})` : 'var(--dsw-alias-border-l2)'}
                opacity={hoverIdx === null || isHovered ? 1 : 0.45}
              />
            );
          })
        )}

        {/* Active hover guide & luminous marker */}
        {activePoint && (
          <g className="du-hover-guide" pointerEvents="none">
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={baselineY}
              stroke={accentStroke}
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.65"
            />
            <circle cx={activePoint.x} cy={activePoint.y} r="7.5" fill={accentStroke} opacity="0.18" />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3.8"
              fill="var(--dsw-alias-bg-base, #fff)"
              stroke={accentStroke}
              strokeWidth="2.2"
            />
          </g>
        )}

        {/* X-axis ticks */}
        {xTickIndices.map((idx) => {
          const pt = points[idx];
          const bucket = series[idx];
          if (!pt || !bucket) return null;
          return (
            <text
              key={bucket.key}
              x={pt.x}
              y={height - 8}
              textAnchor={idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}
              className="du-axis-label"
            >
              {bucket.label}
            </text>
          );
        })}

        {/* Invisible pointer hit bands */}
        {points.map((pt, i) => {
          const left =
            i === 0 ? padLeft : (points[i - 1]!.x + pt.x) / 2;
          const right =
            i === points.length - 1 ? width - padRight : (pt.x + points[i + 1]!.x) / 2;
          return (
            <rect
              key={`hit-${series[i]!.key}`}
              x={left}
              y={padTop}
              width={Math.max(4, right - left)}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
              onFocus={() => setHoverIdx(i)}
            />
          );
        })}
      </svg>

      {activeBucket && activePoint && (
        <div
          className={`du-chart-tooltip ${tooltipOnLeft ? 'is-left' : 'is-right'}`}
          style={{
            left: `${(activePoint.x / width) * 100}%`,
          }}
          role="status"
        >
          <div className="du-tip-head">
            <span className="du-tip-title">{activeBucket.key.replace('T', ' ')}</span>
            <span className="du-tip-reqs">
              {t('common.requestsCount', { count: activeBucket.requests })}
            </span>
          </div>
          <div className="du-tip-main">
            <span className="du-num">{formatTokensExact(activeBucket.tokens.total)}</span>
            <span className="du-tip-cost du-num">
              {formatCurrency(activeBucket.costUsd, currency)}
            </span>
          </div>
          <div className="du-tip-grid">
            <span>{t('tokens.input')}</span>
            <span className="du-num">{formatTokensCompact(activeBucket.tokens.input)}</span>
            <span>{t('tokens.cacheRead')}</span>
            <span className="du-num">{formatTokensCompact(activeBucket.tokens.cacheRead)}</span>
            <span>{t('tokens.output')}</span>
            <span className="du-num">{formatTokensCompact(activeBucket.tokens.output)}</span>
            {activeBucket.tokens.reasoning > 0 && (
              <>
                <span>{t('tokens.reasoning')}</span>
                <span className="du-num">{formatTokensCompact(activeBucket.tokens.reasoning)}</span>
              </>
            )}
          </div>
          {activeBucket.topModels.length > 0 && (
            <div className="du-tip-models">
              {activeBucket.topModels.slice(0, 3).map((slice) => (
                <div className="du-tip-model-row" key={slice.model}>
                  <span className="du-tip-model-name">{slice.model}</span>
                  <span className="du-num">{formatTokensCompact(slice.tokens)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  tokens: number;
  costUsd: number;
  share: number;
  color: string;
  isOther: boolean;
}

const MAX_DONUT_SLICES = 6;

export function buildDonutSlices(
  models: readonly ModelBreakdownRow[],
  metric: MetricKind,
  otherLabel: string,
): DonutSlice[] {
  const sorted = [...models]
    .map((m) => ({
      row: m,
      value: metric === 'cost' ? m.costUsd : m.tokens.total,
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  const total = sorted.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return [];

  const slices: DonutSlice[] = [];
  const primary = sorted.slice(0, MAX_DONUT_SLICES);
  const remainder = sorted.slice(MAX_DONUT_SLICES);

  for (let i = 0; i < primary.length; i += 1) {
    const item = primary[i]!;
    slices.push({
      id: item.row.model,
      label: item.row.model,
      value: item.value,
      tokens: item.row.tokens.total,
      costUsd: item.row.costUsd,
      share: item.value / total,
      color: modelSliceColor(i),
      isOther: false,
    });
  }

  if (remainder.length > 0) {
    const remValue = remainder.reduce((s, item) => s + item.value, 0);
    const remTokens = remainder.reduce((s, item) => s + item.row.tokens.total, 0);
    const remCost = remainder.reduce((s, item) => s + item.row.costUsd, 0);
    slices.push({
      id: '__other__',
      label: `${otherLabel} (${remainder.length})`,
      value: remValue,
      tokens: remTokens,
      costUsd: remCost,
      share: remValue / total,
      color: OTHER_SLICE_COLOR,
      isOther: true,
    });
  }

  return slices;
}

export function ModelDonutChart({
  models,
  totalTokens,
  totalCostUsd,
  metric,
  currency,
  selectedModel,
  onSelectModel,
  t,
}: {
  models: readonly ModelBreakdownRow[];
  totalTokens: number;
  totalCostUsd: number;
  metric: MetricKind;
  currency: CurrencyCode;
  selectedModel: string | null;
  onSelectModel: (model: string | null) => void;
  t: Translator;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const slices = useMemo(
    () => buildDonutSlices(models, metric, t('chart.others')),
    [models, metric, t],
  );

  if (slices.length === 0) {
    return (
      <div className="du-chart-empty" data-testid="donut-chart-empty">
        {t('chart.empty')}
      </div>
    );
  }

  const size = 176;
  const cx = size / 2;
  const cy = size / 2;
  const r = 66;
  const strokeWidth = 20;
  const circumference = 2 * Math.PI * r;
  const gap = slices.length > 1 ? 2.6 : 0;

  let cumulative = 0;
  const arcs = slices.map((slice) => {
    const rawLen = slice.share * circumference;
    const drawLen = Math.max(2, rawLen - gap);
    const offset = -cumulative;
    cumulative += rawLen;
    return { slice, drawLen, offset };
  });

  const activeId = hoveredId ?? selectedModel;
  const activeSlice = activeId ? slices.find((s) => s.id === activeId) : undefined;

  return (
    <div className="du-donut-layout" data-testid="model-donut-chart">
      <div className="du-donut-stage" onMouseLeave={() => setHoveredId(null)}>
        <svg
          className="du-donut-svg"
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={t('chart.donutTitle')}
        >
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--dsw-alias-bg-module-platform, rgba(128,128,128,0.12))"
            strokeWidth={strokeWidth}
          />
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {arcs.map(({ slice, drawLen, offset }) => {
              const isHighlighted = activeId === null || activeId === slice.id;
              const isFocused = activeId === slice.id;
              return (
                <circle
                  key={slice.id}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isFocused ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${drawLen.toFixed(2)} ${(circumference - drawLen).toFixed(2)}`}
                  strokeDashoffset={offset.toFixed(2)}
                  strokeLinecap="butt"
                  opacity={isHighlighted ? 1 : 0.3}
                  className="du-donut-arc"
                  onMouseEnter={() => setHoveredId(slice.id)}
                  onClick={() => {
                    if (slice.isOther) return;
                    onSelectModel(selectedModel === slice.id ? null : slice.id);
                  }}
                />
              );
            })}
          </g>
        </svg>

        <div className="du-donut-center" aria-live="polite">
          {activeSlice ? (
            <>
              <span className="du-donut-center-label" title={activeSlice.label}>
                {activeSlice.label}
              </span>
              <span className="du-donut-center-value du-num">
                {formatPercent(activeSlice.share, 1)}
              </span>
              <span className="du-donut-center-sub du-num">
                {metric === 'cost'
                  ? formatCurrency(activeSlice.costUsd, currency)
                  : formatTokensCompact(activeSlice.tokens)}
              </span>
            </>
          ) : (
            <>
              <span className="du-donut-center-label">
                {t('chart.modelsCount', { count: models.length })}
              </span>
              <span className="du-donut-center-value du-num">
                {metric === 'cost'
                  ? formatCurrency(totalCostUsd, currency)
                  : formatTokensCompact(totalTokens)}
              </span>
              <span className="du-donut-center-sub du-num">
                {metric === 'cost'
                  ? formatTokensCompact(totalTokens)
                  : formatCurrency(totalCostUsd, currency)}
              </span>
            </>
          )}
        </div>
      </div>

      <ul className="du-donut-legend" aria-label={t('chart.donutTitle')}>
        {slices.map((slice) => {
          const isSelected = selectedModel === slice.id;
          const isDimmed = activeId !== null && activeId !== slice.id;
          return (
            <li key={slice.id}>
              <button
                type="button"
                className={`du-legend-row ${isSelected ? 'is-selected' : ''} ${isDimmed ? 'is-dimmed' : ''}`}
                onMouseEnter={() => setHoveredId(slice.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => {
                  if (slice.isOther) return;
                  onSelectModel(selectedModel === slice.id ? null : slice.id);
                }}
              >
                <span className="du-legend-dot" style={{ background: slice.color }} />
                <span className="du-legend-name" title={slice.label}>
                  {slice.label}
                </span>
                <span className="du-legend-pct du-num">{formatPercent(slice.share, 1)}</span>
                <span className="du-legend-val du-num">
                  {metric === 'cost'
                    ? formatCurrency(slice.costUsd, currency)
                    : formatTokensCompact(slice.tokens)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
