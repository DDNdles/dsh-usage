import { Remote, RemoteError, TypertRemoteService, type RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol';
import type { UsageService } from './service.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'usage/invalid': Record<string, unknown>;
    'usage/error': Record<string, unknown>;
  }
}

type Payload = Record<string, unknown>;

function optionalTzOffset(payload: Payload): number | undefined {
  const val = payload?.tzOffsetMinutes;
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

export class UsageRpcService extends TypertRemoteService {
  constructor(
    ctx: any,
    private readonly service: UsageService,
  ) {
    super(ctx, 'dshUsage');
  }

  private async invoke(endpoint: string, payload: Payload = {}): Promise<unknown> {
    try {
      const tzOffsetMinutes = optionalTzOffset(payload);
      switch (endpoint) {
        case 'snapshot':
          return await this.service.getSnapshot({
            forceScan: payload?.forceScan === true,
            refreshPricing: payload?.refreshPricing === true,
            ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
          });
        case 'refresh':
          return await this.service.getSnapshot({
            forceScan: true,
            refreshPricing: payload?.refreshPricing !== false,
            ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
          });
        case 'refreshPricing':
          return await this.service.refreshPricingAndReprice({
            ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
          });
        case 'status': {
          const snap = await this.service.getSnapshot({
            forceScan: false,
            refreshPricing: false,
            ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
          });
          return {
            generatedAt: snap.generatedAt,
            pricing: snap.pricing,
            stats: snap.stats,
            totals: {
              day: { tokens: snap.periods.day.tokens.total, costUsd: snap.periods.day.costUsd },
              week: { tokens: snap.periods.week.tokens.total, costUsd: snap.periods.week.costUsd },
              month: { tokens: snap.periods.month.tokens.total, costUsd: snap.periods.month.costUsd },
              total: { tokens: snap.periods.total.tokens.total, costUsd: snap.periods.total.costUsd },
            },
          };
        }
        default:
          throw new RemoteError(
            'usage/invalid' as RemoteErrorCode,
            `Unknown dshUsage endpoint "${endpoint}".`,
            { endpoint },
          );
      }
    } catch (error) {
      if ((error as any)?.isDSHRemoteError) throw error;
      throw new RemoteError(
        'usage/error' as RemoteErrorCode,
        error instanceof Error ? error.message : String(error),
        { endpoint },
        { cause: error },
      );
    }
  }

  @Remote
  async call(endpoint: string, payload: Payload, _signal: AbortSignal) {
    return this.invoke(endpoint, payload);
  }

  @Remote
  async snapshot(payload: Payload, _signal: AbortSignal) {
    return this.invoke('snapshot', payload);
  }

  @Remote
  async refresh(payload: Payload, _signal: AbortSignal) {
    return this.invoke('refresh', payload);
  }

  @Remote
  async refreshPricing(payload: Payload, _signal: AbortSignal) {
    return this.invoke('refreshPricing', payload);
  }

  @Remote
  async status(payload: Payload, _signal: AbortSignal) {
    return this.invoke('status', payload);
  }
}
