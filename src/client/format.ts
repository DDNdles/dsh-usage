export type CurrencyCode = 'USD' | 'CNY';

export const CNY_PER_USD = 7.2;

export function formatTokensCompact(value: number): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return Math.round(n).toLocaleString();
}

export function formatTokensExact(value: number): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Math.round(n).toLocaleString();
}

export function formatCurrency(usd: number, currency: CurrencyCode): string {
  const n = Number(usd);
  const symbol = currency === 'CNY' ? '¥' : '$';
  if (!Number.isFinite(n) || n <= 0) return `${symbol}0.00`;
  const converted = currency === 'CNY' ? n * CNY_PER_USD : n;
  if (converted < 0.01) return `<${symbol}0.01`;
  if (converted >= 1000) {
    return `${symbol}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${symbol}${converted.toFixed(2)}`;
}

export function formatRatePerMTok(usd: number, currency: CurrencyCode): string {
  const n = Number(usd);
  const symbol = currency === 'CNY' ? '¥' : '$';
  if (!Number.isFinite(n) || n <= 0) return `${symbol}0`;
  const converted = currency === 'CNY' ? n * CNY_PER_USD : n;
  if (converted < 0.01) return `${symbol}${converted.toFixed(4)}`;
  if (converted < 1) return `${symbol}${converted.toFixed(3)}`;
  return `${symbol}${converted.toFixed(2)}`;
}

export function formatPercent(ratio: number, digits = 1): string {
  const n = Number(ratio);
  if (!Number.isFinite(n) || n <= 0) return '0%';
  const pct = n * 100;
  if (pct > 0 && pct < 0.1) return '<0.1%';
  return `${pct.toFixed(digits)}%`;
}

export function formatTps(tps: number | null | undefined): string {
  if (tps == null || !Number.isFinite(tps) || tps <= 0) return '—';
  return `${tps.toFixed(1)}`;
}

export function formatTtft(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

export function formatTimeAgo(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'just now';
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

export const MODEL_PALETTE = [
  '#3A7BE0', // DeepSeek brand blue
  '#0EA5E9', // Sky cyan
  '#14B8A6', // Teal
  '#6366F1', // Indigo
  '#F59E0B', // Amber
  '#8B5CF6', // Violet
  '#F43F5E', // Rose
  '#10B981', // Emerald
];

export const OTHER_SLICE_COLOR = '#94A3B8';

export function modelSliceColor(index: number): string {
  return MODEL_PALETTE[index % MODEL_PALETTE.length]!;
}
