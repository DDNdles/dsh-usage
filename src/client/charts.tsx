import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ActivityHeatmap, HeatmapDay, ModelBreakdownRow, SeriesBucket } from '../core/types.js';
import {
  OTHER_SLICE_COLOR,
  formatCurrency,
  formatPercent,
  formatTokensCompact,
  formatTokensExact,
  formatTps,
  formatTtft,
  modelSliceColor,
  type CurrencyCode,
} from './format.js';

export type Translator = (key: string, params?: Record<string, unknown>) => string;
export type MetricKind = 'tokens' | 'cost';
export type ChartStyle = 'area' | 'bar';
export type TpsScope = 'avgTps' | 'decodeTps' | 'meanReqTps' | 'p50Tps';
export type TtftScope = 'avgTtftMs' | 'p50TtftMs' | 'p90TtftMs' | 'p95TtftMs';

/** Official DeepSeek whale silhouette reused from dsh-workflow (`whale-avatar.tsx`). */
export const DEEPSEEK_WHALE_PATH =
  'M22.9168 1.43018C22.6713 1.31018 22.5658 1.53918 22.4223 1.65519C22.3733 1.69269 22.3318 1.74169 22.2903 1.78669C21.9317 2.1697 21.5127 2.42121 20.9657 2.39121C20.1657 2.34621 19.4827 2.59771 18.8787 3.20973C18.7502 2.45521 18.3236 2.0047 17.6746 1.71569C17.3351 1.56568 16.9916 1.41518 16.7536 1.08867C16.5876 0.856163 16.5421 0.597155 16.4591 0.341647C16.4061 0.187643 16.3536 0.0301382 16.1761 0.00363739C15.9836 -0.0263635 15.9081 0.135141 15.8326 0.270145C15.5306 0.822162 15.4136 1.43018 15.4251 2.0462C15.4516 3.43174 16.0366 4.53527 17.1991 5.3203C17.3311 5.4103 17.3651 5.5003 17.3236 5.63181C17.2441 5.90231 17.1501 6.16482 17.0671 6.43533C17.0141 6.60784 16.9351 6.64584 16.7501 6.57033C16.1121 6.30383 15.5611 5.90931 15.074 5.4328C14.2475 4.63328 13.5 3.75075 12.568 3.05973C12.349 2.89822 12.13 2.74822 11.9034 2.60522C10.9524 1.68169 12.028 0.923165 12.277 0.833162C12.5375 0.739159 12.3675 0.41615 11.5259 0.42015C10.6844 0.42365 9.91439 0.705658 8.93286 1.08117C8.78935 1.13767 8.63835 1.17867 8.48384 1.21267C7.59332 1.04367 6.66829 1.00617 5.70226 1.11517C3.88321 1.31768 2.43016 2.1777 1.36213 3.64575C0.0790928 5.4103 -0.222916 7.41536 0.146595 9.50642C0.535106 11.7105 1.66014 13.535 3.38869 14.9616C5.18125 16.4406 7.24581 17.1657 9.60138 17.0266C11.0319 16.9441 12.6245 16.7526 14.421 15.2321C14.874 15.4576 15.3496 15.5476 16.1381 15.6151C16.7456 15.6716 17.3306 15.5851 17.7836 15.4911C18.4931 15.3411 18.4441 14.6841 18.1876 14.5636C16.1081 13.595 16.5646 13.9891 16.1496 13.67C17.2061 12.42 18.8202 10.1979 19.3182 7.17235C19.3672 6.83834 19.4297 6.36783 19.4222 6.09732C19.4182 5.93231 19.4562 5.86831 19.6447 5.84931C20.1657 5.78931 20.6712 5.64681 21.1357 5.3913C22.4833 4.65528 23.0268 3.44624 23.1548 1.9972C23.1738 1.77569 23.1508 1.54668 22.9168 1.43018ZM11.1749 14.4736C9.15936 12.889 8.18184 12.3675 7.77832 12.39C7.40081 12.4125 7.46881 12.8445 7.55182 13.126C7.63882 13.404 7.75182 13.5955 7.91033 13.8396C8.01983 14.0011 8.09533 14.2411 7.80083 14.4216C7.15181 14.8231 6.02327 14.2866 5.97027 14.2601C4.65673 13.4865 3.5587 12.4655 2.78467 11.069C2.03715 9.72493 1.60314 8.28289 1.53164 6.74384C1.51264 6.37233 1.62214 6.24082 1.99215 6.17332C2.47916 6.08332 2.98118 6.06432 3.46769 6.13582C5.52476 6.43633 7.27581 7.35586 8.74385 8.8129C9.58188 9.64243 10.2159 10.634 10.8689 11.6025C11.5634 12.631 12.3105 13.611 13.262 14.4146C13.598 14.6961 13.866 14.9101 14.1225 15.0681C13.349 15.1546 12.058 15.1731 11.1749 14.4746L11.1749 14.4736ZM12.141 8.25988C12.141 8.09488 12.273 7.96338 12.439 7.96338C12.4765 7.96338 12.5105 7.97088 12.541 7.98188C12.5825 7.99688 12.6205 8.01938 12.6505 8.05338C12.7035 8.10588 12.7335 8.18088 12.7335 8.25988C12.7335 8.42489 12.6015 8.55639 12.4355 8.55639C12.2695 8.55639 12.141 8.42489 12.141 8.25988ZM15.1415 9.79893C14.949 9.87793 14.7565 9.94544 14.5715 9.95294C14.2845 9.96794 13.9715 9.85143 13.8015 9.70893C13.5375 9.48742 13.3485 9.36342 13.2695 8.97691C13.2355 8.8119 13.2545 8.55639 13.2845 8.40989C13.3525 8.09438 13.277 7.89187 13.0545 7.70787C12.8735 7.55786 12.643 7.51636 12.39 7.51636C12.2955 7.51636 12.209 7.47486 12.1445 7.44136C12.039 7.38886 11.9519 7.25735 12.035 7.09585C12.0615 7.04335 12.19 6.91584 12.22 6.89334C12.5635 6.69784 12.9595 6.76184 13.326 6.90834C13.6655 7.04735 13.9225 7.30236 14.292 7.66287C14.6695 8.09838 14.7375 8.21838 14.9525 8.54539C15.1225 8.8009 15.277 9.06341 15.3831 9.36392C15.4471 9.55142 15.3641 9.70493 15.1415 9.79893Z';

export function ModelWhaleIcon({
  color,
  size = 15,
  className,
}: {
  color: string;
  size?: number;
  className?: string;
}) {
  const height = Math.round(size * (17.04 / 23.16) * 100) / 100;
  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 23.16 17.04"
      fill="none"
      aria-hidden="true"
      className={className ? `du-whale-icon ${className}` : 'du-whale-icon'}
      style={{ width: size, height, flexShrink: 0, display: 'block' }}
    >
      <path d={DEEPSEEK_WHALE_PATH} fill={color} />
    </svg>
  );
}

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
                <ModelWhaleIcon color={slice.color} size={15} />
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

const HEATMAP_CELL = 11.5;
const HEATMAP_GAP = 3;
const HEATMAP_PITCH = HEATMAP_CELL + HEATMAP_GAP;
const HEATMAP_PAD_LEFT = 28;
const HEATMAP_PAD_TOP = 18;

export function UsageHeatmap({
  heatmap,
  currency,
  t,
}: {
  heatmap: ActivityHeatmap;
  currency: CurrencyCode;
  t: Translator;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const days = heatmap.days;
  const weekCount = Math.max(1, Math.ceil(days.length / 7));
  const svgW = HEATMAP_PAD_LEFT + weekCount * HEATMAP_PITCH + 2;
  const svgH = HEATMAP_PAD_TOP + 7 * HEATMAP_PITCH + 2;

  const monthLabels = useMemo(() => {
    const rawMonths = t('heatmap.months').split(',');
    const labels: Array<{ week: number; text: string }> = [];
    let lastMonth = -1;
    let lastWeek = -10;
    for (let w = 0; w < weekCount; w += 1) {
      // Find first day in this week column
      const day = days[w * 7];
      if (!day) continue;
      const month = Number(day.date.slice(5, 7));
      if (month !== lastMonth) {
        if (w - lastWeek >= 3) {
          const text = rawMonths[month - 1]?.trim() || String(month);
          labels.push({ week: w, text });
          lastWeek = w;
        }
        lastMonth = month;
      }
    }
    return labels;
  }, [days, weekCount, t]);

  const weekdays = useMemo(() => {
    const parts = t('heatmap.weekdays').split(',');
    return [
      { row: 1, label: parts[0]?.trim() || 'Mon' },
      { row: 3, label: parts[1]?.trim() || 'Wed' },
      { row: 5, label: parts[2]?.trim() || 'Fri' },
    ];
  }, [t]);

  const hoveredDay: HeatmapDay | undefined = hoverIdx !== null ? days[hoverIdx] : undefined;
  const hoverCol = hoverIdx !== null ? Math.floor(hoverIdx / 7) : 0;
  const hoverRow = hoverIdx !== null ? hoverIdx % 7 : 0;
  const hoverXRatio = (HEATMAP_PAD_LEFT + hoverCol * HEATMAP_PITCH + HEATMAP_CELL / 2) / svgW;
  const hoverYRatio = (HEATMAP_PAD_TOP + hoverRow * HEATMAP_PITCH) / svgH;
  const tooltipOnLeft = hoverXRatio > 0.62;

  return (
    <div
      className="du-heatmap-wrap"
      onMouseLeave={() => setHoverIdx(null)}
      data-testid="usage-heatmap"
    >
      <div className="du-heatmap-stage">
        <svg
          className="du-heatmap-svg"
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="img"
          aria-label={t('heatmap.title')}
        >
          {monthLabels.map((m) => (
            <text
              key={`${m.week}-${m.text}`}
              x={HEATMAP_PAD_LEFT + m.week * HEATMAP_PITCH}
              y={11}
              className="du-heatmap-label"
            >
              {m.text}
            </text>
          ))}

          {weekdays.map((wd) => (
            <text
              key={wd.row}
              x={HEATMAP_PAD_LEFT - 6}
              y={HEATMAP_PAD_TOP + wd.row * HEATMAP_PITCH + HEATMAP_CELL - 2}
              textAnchor="end"
              className="du-heatmap-label"
            >
              {wd.label}
            </text>
          ))}

          {days.map((day, idx) => {
            const col = Math.floor(idx / 7);
            const row = idx % 7;
            const x = HEATMAP_PAD_LEFT + col * HEATMAP_PITCH;
            const y = HEATMAP_PAD_TOP + row * HEATMAP_PITCH;
            const isHovered = hoverIdx === idx;
            return (
              <rect
                key={day.date}
                x={x}
                y={y}
                width={HEATMAP_CELL}
                height={HEATMAP_CELL}
                rx={2.6}
                className={`du-heatmap-cell du-hm-l${day.level}${isHovered ? ' is-hovered' : ''}`}
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>

        {hoveredDay && (
          <div
            className={`du-heatmap-tooltip ${tooltipOnLeft ? 'is-left' : 'is-right'}`}
            style={{
              left: `${(hoverXRatio * 100).toFixed(2)}%`,
              top: `${Math.max(0, hoverYRatio * 100).toFixed(2)}%`,
            }}
            role="status"
          >
            <div className="du-tip-head">
              <span className="du-tip-title du-num">{hoveredDay.date}</span>
              {hoveredDay.requests > 0 && (
                <span className="du-tip-reqs">
                  {t('common.requestsCount', { count: hoveredDay.requests })}
                </span>
              )}
            </div>
            {hoveredDay.tokens > 0 ? (
              <div className="du-hm-tip-body">
                <div className="du-hm-tip-main">
                  <span className="du-num du-strong">{formatTokensExact(hoveredDay.tokens)}</span>
                  <span className="du-tip-cost du-num">
                    {formatCurrency(hoveredDay.costUsd, currency)}
                  </span>
                </div>
                <div className="du-hm-tip-sub">
                  {t('common.sessionsCount', { count: hoveredDay.sessions })}
                </div>
              </div>
            ) : (
              <div className="du-hm-tip-empty">{t('heatmap.noActivity')}</div>
            )}
          </div>
        )}
      </div>

      <div className="du-heatmap-foot">
        <div className="du-heatmap-stats du-num">
          <span>{t('heatmap.activeDays', { count: heatmap.activeDays })}</span>
          <span>·</span>
          <span>{t('heatmap.currentStreak', { count: heatmap.currentStreak })}</span>
          <span>·</span>
          <span>{t('heatmap.longestStreak', { count: heatmap.longestStreak })}</span>
          {heatmap.peakDate && heatmap.peakTokens > 0 && (
            <>
              <span>·</span>
              <span>
                {t('heatmap.peakDay', {
                  date: heatmap.peakDate.slice(5),
                  tokens: formatTokensCompact(heatmap.peakTokens),
                })}
              </span>
            </>
          )}
        </div>

        <div className="du-heatmap-legend" aria-hidden="true">
          <span>{t('heatmap.less')}</span>
          <span className="du-hm-swatch du-hm-l0" />
          <span className="du-hm-swatch du-hm-l1" />
          <span className="du-hm-swatch du-hm-l2" />
          <span className="du-hm-swatch du-hm-l3" />
          <span className="du-hm-swatch du-hm-l4" />
          <span>{t('heatmap.more')}</span>
        </div>
      </div>
    </div>
  );
}

export function PerfTrendChart({
  series,
  kind,
  scope,
  t,
}: {
  series: readonly SeriesBucket[];
  kind: 'tps' | 'ttft';
  scope: TpsScope | TtftScope;
  t: Translator;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 560, height: 196 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const applySize = (w: number, h: number) => {
      const nextW = Math.max(240, Math.round(w));
      const nextH = Math.max(160, Math.round(h));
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
  const padLeft = 58;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 24;
  const plotW = Math.max(100, width - padLeft - padRight);
  const plotH = Math.max(80, height - padTop - padBottom);
  const baselineY = padTop + plotH;

  const values = useMemo<(number | null)[]>(() => {
    return series.map((bucket) => {
      const p = bucket.perf;
      if (!p) return null;
      if (kind === 'tps') {
        const s = scope as TpsScope;
        return p[s] ?? null;
      }
      const s = scope as TtftScope;
      return p[s] ?? null;
    });
  }, [series, kind, scope]);

  const rawMax = useMemo(
    () => values.reduce<number>((acc, v) => (v !== null && v > acc ? v : acc), 0),
    [values],
  );
  const maxVal = useMemo(() => niceUpperBound(rawMax), [rawMax]);
  const hasAnyData = rawMax > 0;

  const coords = useMemo<Array<Point | null>>(() => {
    const count = series.length;
    if (count === 0) return [];
    return values.map((v, i) => {
      if (v === null || !Number.isFinite(v)) return null;
      const x = count === 1 ? padLeft + plotW / 2 : padLeft + (i / (count - 1)) * plotW;
      const ratio = maxVal > 0 ? Math.min(1, Math.max(0, v / maxVal)) : 0;
      const y = baselineY - ratio * plotH;
      return { x, y };
    });
  }, [series.length, values, maxVal, padLeft, plotW, baselineY, plotH]);

  // Split into contiguous segments so gaps with 0 samples do not fabricate misleading lines.
  const segments = useMemo(() => {
    const out: Point[][] = [];
    let current: Point[] = [];
    for (const pt of coords) {
      if (pt) {
        current.push(pt);
      } else if (current.length > 0) {
        out.push(current);
        current = [];
      }
    }
    if (current.length > 0) out.push(current);
    return out;
  }, [coords]);

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const ratio = i / steps;
      const val = maxVal * (1 - ratio);
      const y = padTop + ratio * plotH;
      const label =
        kind === 'tps'
          ? val <= 0
            ? '0'
            : `${Math.round(val)}`
          : val <= 0
            ? '0ms'
            : formatTtft(val);
      return { y, label };
    });
  }, [maxVal, padTop, plotH, kind]);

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

  const accentStroke = kind === 'tps' ? '#3A7BE0' : '#0EA5A4';
  const accentLight = kind === 'tps' ? '#60A5FA' : '#2DD4BF';
  const areaGradId = `du-perf-area-${uid}`;
  const lineGradId = `du-perf-line-${uid}`;

  const activeBucket = hoverIdx !== null ? series[hoverIdx] : undefined;
  const activePoint = hoverIdx !== null ? coords[hoverIdx] ?? undefined : undefined;
  const tooltipOnLeft = activePoint ? activePoint.x > width * 0.56 : false;

  if (!hasAnyData) {
    return (
      <div className="du-chart-empty du-perf-empty" data-testid="perf-trend-empty">
        {t('perf.noSamples')}
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      className="du-perf-chart-wrap"
      onMouseLeave={() => setHoverIdx(null)}
      data-testid="perf-trend-chart"
    >
      <svg
        className="du-trend-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={kind === 'tps' ? t('perf.tpsDetailTitle') : t('perf.ttftDetailTitle')}
      >
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentStroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={accentStroke} stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id={lineGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accentLight} />
            <stop offset="100%" stopColor={accentStroke} />
          </linearGradient>
        </defs>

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

        {segments.map((seg, sIdx) => {
          if (seg.length === 1) {
            return (
              <circle
                key={`seg-${sIdx}`}
                cx={seg[0]!.x}
                cy={seg[0]!.y}
                r={3.5}
                fill={accentStroke}
              />
            );
          }
          const line = buildMonotonePath(seg);
          const first = seg[0]!;
          const last = seg[seg.length - 1]!;
          const area = `${line} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
          return (
            <g key={`seg-${sIdx}`}>
              <path d={area} fill={`url(#${areaGradId})`} />
              <path
                d={line}
                fill="none"
                stroke={`url(#${lineGradId})`}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          );
        })}

        {coords.map((pt, i) =>
          pt && series.length <= 24 ? (
            <circle
              key={series[i]!.key}
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === i ? 4.2 : 2.3}
              fill={accentStroke}
              className="du-point-dot"
            />
          ) : null,
        )}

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
            <circle cx={activePoint.x} cy={activePoint.y} r="7" fill={accentStroke} opacity="0.18" />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3.5"
              fill="var(--dsw-alias-bg-base, #fff)"
              stroke={accentStroke}
              strokeWidth="2"
            />
          </g>
        )}

        {xTickIndices.map((idx) => {
          const bucket = series[idx];
          if (!bucket) return null;
          const x =
            series.length === 1
              ? padLeft + plotW / 2
              : padLeft + (idx / (series.length - 1)) * plotW;
          return (
            <text
              key={bucket.key}
              x={x}
              y={height - 6}
              textAnchor={idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}
              className="du-axis-label"
            >
              {bucket.label}
            </text>
          );
        })}

        {series.map((bucket, i) => {
          const x =
            series.length === 1
              ? padLeft + plotW / 2
              : padLeft + (i / (series.length - 1)) * plotW;
          const prevX =
            i === 0
              ? padLeft
              : padLeft + ((i - 1) / Math.max(1, series.length - 1)) * plotW;
          const nextX =
            i === series.length - 1
              ? width - padRight
              : padLeft + ((i + 1) / Math.max(1, series.length - 1)) * plotW;
          const left = i === 0 ? padLeft : (prevX + x) / 2;
          const right = i === series.length - 1 ? width - padRight : (x + nextX) / 2;
          return (
            <rect
              key={`hit-${bucket.key}`}
              x={left}
              y={padTop}
              width={Math.max(4, right - left)}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => {
                if (coords[i]) setHoverIdx(i);
                else setHoverIdx(null);
              }}
            />
          );
        })}
      </svg>

      {activeBucket && activePoint && activeBucket.perf && (
        <div
          className={`du-chart-tooltip ${tooltipOnLeft ? 'is-left' : 'is-right'}`}
          style={{ left: `${(activePoint.x / width) * 100}%` }}
          role="status"
        >
          <div className="du-tip-head">
            <span className="du-tip-title">{activeBucket.key.replace('T', ' ')}</span>
            <span className="du-tip-reqs du-num">
              n={kind === 'tps' ? activeBucket.perf.tpsSamples : activeBucket.perf.ttftSamples}
            </span>
          </div>
          {kind === 'tps' ? (
            <div className="du-tip-grid">
              <span>{t('perf.scopeEndToEnd')}</span>
              <span className="du-num">{formatTps(activeBucket.perf.avgTps)} tok/s</span>
              <span>{t('perf.scopeDecode')}</span>
              <span className="du-num">{formatTps(activeBucket.perf.decodeTps)} tok/s</span>
              <span>{t('perf.scopeMeanReq')}</span>
              <span className="du-num">{formatTps(activeBucket.perf.meanReqTps)} tok/s</span>
              <span>{t('perf.scopeP50')}</span>
              <span className="du-num">{formatTps(activeBucket.perf.p50Tps)} tok/s</span>
            </div>
          ) : (
            <div className="du-tip-grid">
              <span>{t('perf.scopeMean')}</span>
              <span className="du-num">{formatTtft(activeBucket.perf.avgTtftMs)}</span>
              <span>P50</span>
              <span className="du-num">{formatTtft(activeBucket.perf.p50TtftMs)}</span>
              <span>P90</span>
              <span className="du-num">{formatTtft(activeBucket.perf.p90TtftMs)}</span>
              <span>P95</span>
              <span className="du-num">{formatTtft(activeBucket.perf.p95TtftMs)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
