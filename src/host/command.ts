import type { PeriodKey } from '../core/types.js';
import type { UsageService } from './service.js';

export const USAGE_COMMAND_NAME = 'usage';

function formatTokensCompact(value: number): string {
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return String(Math.round(value));
}

function formatUsd(value: number): string {
  if (value <= 0) return '$0.00';
  if (value < 0.01) return '<$0.01';
  return `$${value.toFixed(2)}`;
}

function formatTtft(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

export function registerUsageCommand(ctx: any, service: UsageService): () => void {
  const commands = typeof ctx?.get === 'function' ? ctx.get('commands') : ctx?.commands;
  if (!commands || typeof commands.register !== 'function') return () => undefined;

  return commands.register({
    name: USAGE_COMMAND_NAME,
    description: 'Inspect DeepSeek Harness token usage, cost, TPS & TTFT (today | week | month | total | refresh)',
    input: { hint: '[today | week | month | total | refresh]' },
    handler: async ({ rawInput }: { rawInput?: string }) => {
      const arg = String(rawInput ?? '').trim().toLowerCase();
      const forceRefresh = arg === 'refresh';
      const periodMap: Record<string, PeriodKey> = {
        '': 'total',
        today: 'day',
        day: 'day',
        week: 'week',
        '7d': 'week',
        month: 'month',
        '30d': 'month',
        total: 'total',
        all: 'total',
        refresh: 'total',
      };
      const period = periodMap[arg];
      if (!period) {
        return {
          kind: 'error',
          text: 'Usage: /usage [today | week | month | total | refresh]',
        };
      }

      const snap = await service.getSnapshot({
        forceScan: forceRefresh,
        refreshPricing: forceRefresh,
      });
      const p = snap.periods[period];
      const top = p.models
        .slice(0, 5)
        .map(
          (m) =>
            `  - ${m.model}: ${formatTokensCompact(m.tokens.total)} (${(m.shareTokens * 100).toFixed(1)}%, ${formatUsd(m.costUsd)}, TPS ${m.performance.avgTps !== null ? m.performance.avgTps.toFixed(1) : '—'}, TTFT ${formatTtft(m.performance.avgTtftMs)})`,
        );

      const lines = [
        `dsh-usage · Today ${formatTokensCompact(snap.periods.day.tokens.total)} (${formatUsd(snap.periods.day.costUsd)}) · 7D ${formatTokensCompact(snap.periods.week.tokens.total)} (${formatUsd(snap.periods.week.costUsd)}) · 30D ${formatTokensCompact(snap.periods.month.tokens.total)} (${formatUsd(snap.periods.month.costUsd)}) · Total ${formatTokensCompact(snap.periods.total.tokens.total)} (${formatUsd(snap.periods.total.costUsd)})`,
        `Window [${period}]: ${formatTokensCompact(p.tokens.total)} tokens (${p.requests} reqs, ${p.sessions} sessions, cache hit ${(p.cacheHitRate * 100).toFixed(1)}%) · Est. ${formatUsd(p.costUsd)}`,
        `Performance: TPS ${p.performance.avgTps !== null ? `${p.performance.avgTps.toFixed(1)} tok/s` : '—'} · Avg TTFT ${formatTtft(p.performance.avgTtftMs)} · P50 TTFT ${formatTtft(p.performance.p50TtftMs)} · P95 TTFT ${formatTtft(p.performance.p95TtftMs)}`,
        `Pricing: ${snap.pricing.source} (${snap.pricing.knownModels} models) · Scan ${snap.stats.totalMs.toFixed(1)}ms (${snap.stats.cachedFiles}/${snap.stats.totalFiles} cached)`,
      ];
      if (top.length > 0) {
        lines.push('Top models:', ...top);
      }
      return { kind: 'success', text: lines.join('\n') };
    },
  });
}
