import { Remote, RemoteError, TypertRemoteService, type RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol';
import type { UsageService } from './service.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'usage/invalid': Record<string, unknown>;
    'usage/error': Record<string, unknown>;
    'usage/unauthorized': Record<string, unknown>;
  }
}

type Payload = Record<string, unknown>;

function optionalTzOffset(payload: Payload): number | undefined {
  const val = payload?.tzOffsetMinutes;
  return typeof val === 'number' && Number.isFinite(val) && val >= -720 && val <= 840
    ? val
    : undefined;
}

export class UsageRpcService extends TypertRemoteService {
  constructor(
    ctx: any,
    private readonly service: UsageService,
  ) {
    super(ctx, 'dshUsage');
  }

  private forCurrentCaller<T extends { dshHome: string }>(snapshot: T): T {
    const principalKind = this.ctx?.invocation?.peer?.principal?.kind;
    if (principalKind === undefined || principalKind === 'owner') return snapshot;
    return { ...snapshot, dshHome: '' };
  }

  private requireOwner(endpoint: string): void {
    const peer = this.ctx?.invocation?.peer;
    if (
      peer?.principal?.kind !== undefined &&
      (peer.principal.kind !== 'owner' ||
        (peer.interactions !== undefined && peer.interactions !== 'answer'))
    ) {
      throw new RemoteError(
        'usage/unauthorized' as RemoteErrorCode,
        'Only the session owner can refresh usage data.',
        { endpoint },
      );
    }
  }

  private async invoke(
    endpoint: string,
    payload: Payload = {},
    signal?: AbortSignal,
  ): Promise<unknown> {
    try {
      signal?.throwIfAborted();
      if (
        endpoint === 'refresh' ||
        endpoint === 'refreshPricing' ||
        (endpoint === 'snapshot' &&
          (payload?.forceScan === true || payload?.refreshPricing === true))
      ) {
        this.requireOwner(endpoint);
      }
      const tzOffsetMinutes = optionalTzOffset(payload);
      switch (endpoint) {
        case 'snapshot':
          return this.forCurrentCaller(
            await this.service.getSnapshot({
              forceScan: payload?.forceScan === true,
              refreshPricing: payload?.refreshPricing === true,
              ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
              signal,
            }),
          );
        case 'refresh':
          return this.forCurrentCaller(
            await this.service.getSnapshot({
              forceScan: true,
              refreshPricing: payload?.refreshPricing !== false,
              ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
              signal,
            }),
          );
        case 'refreshPricing':
          return this.forCurrentCaller(
            await this.service.refreshPricingAndReprice({
              ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
              signal,
            }),
          );
        case 'status': {
          const snap = await this.service.getSnapshot({
            forceScan: false,
            refreshPricing: false,
            ...(tzOffsetMinutes !== undefined ? { tzOffsetMinutes } : {}),
            signal,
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
  async call(endpoint: string, payload: Payload, signal: AbortSignal) {
    return this.invoke(endpoint, payload, signal);
  }

  @Remote
  async snapshot(payload: Payload, signal: AbortSignal) {
    return this.invoke('snapshot', payload, signal);
  }

  @Remote
  async refresh(payload: Payload, signal: AbortSignal) {
    return this.invoke('refresh', payload, signal);
  }

  @Remote
  async refreshPricing(payload: Payload, signal: AbortSignal) {
    return this.invoke('refreshPricing', payload, signal);
  }

  @Remote
  async status(payload: Payload, signal: AbortSignal) {
    return this.invoke('status', payload, signal);
  }
}
