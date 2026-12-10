import { afterEach, describe, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry';
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway';
import { UsageRpcService } from '../src/host/rpc.js';
import { UsageService } from '../src/host/service.js';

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

describe('UsageService and UsageRpcService', () => {
  test('redacts the local DSH path for an explicitly identified non-owner peer', async () => {
    const ctx = new Context() as any;
    new TypertRegistry(ctx);
    ctx.provide('invocation', { peer: { principal: { kind: 'guest' } } });
    const service = {
      getSnapshot: vi.fn(async () => ({ dshHome: 'C:\\Users\\private\\.dsh' })),
    } as unknown as UsageService;
    const rpc = new UsageRpcService(ctx, service);

    await expect(rpc.snapshot({}, new AbortController().signal)).resolves.toEqual({
      dshHome: '',
    });
    expect(service.getSnapshot).toHaveBeenCalledOnce();
  });

  test('rejects usage refreshes from an explicitly identified non-owner peer', async () => {
    const ctx = new Context() as any;
    new TypertRegistry(ctx);
    ctx.provide('invocation', { peer: { principal: { kind: 'guest' }, interactions: 'answer' } });
    const service = {
      getSnapshot: vi.fn(),
      refreshPricingAndReprice: vi.fn(),
    } as unknown as UsageService;
    const rpc = new UsageRpcService(ctx, service);
    const signal = new AbortController().signal;

    await expect(rpc.refresh({}, signal)).rejects.toMatchObject({
      code: 'usage/unauthorized',
    });
    await expect(rpc.refreshPricing({}, signal)).rejects.toMatchObject({
      code: 'usage/unauthorized',
    });
    await expect(rpc.snapshot({ forceScan: true }, signal)).rejects.toMatchObject({
      code: 'usage/unauthorized',
    });
    expect(service.getSnapshot).not.toHaveBeenCalled();
    expect(service.refreshPricingAndReprice).not.toHaveBeenCalled();
  });

  test('falls back to the local timezone for out-of-range RPC offsets', async () => {
    const ctx = new Context() as any;
    new TypertRegistry(ctx);
    let request: Record<string, unknown> | undefined;
    const service = {
      getSnapshot: vi.fn(async (options: Record<string, unknown>) => {
        request = options;
        return { dshHome: 'C:\\Users\\private\\.dsh' };
      }),
    } as unknown as UsageService;
    const rpc = new UsageRpcService(ctx, service);

    await rpc.snapshot({ tzOffsetMinutes: 10_000 }, new AbortController().signal);
    expect(request).not.toHaveProperty('tzOffsetMinutes');
  });

  test('serves hot memory snapshot in <1ms and reprices in-memory on refreshPricingAndReprice', async () => {
    const root = makeTempDir('dsh-usage-svc-');
    const dshHome = path.join(root, 'home');
    const dataDir = path.join(root, 'data');
    const sessionDir = path.join(dshHome, 'sessions', 'proj', 's1');
    fs.mkdirSync(sessionDir, { recursive: true });
    const now = Date.now();
    fs.writeFileSync(
      path.join(sessionDir, 'session.v4.jsonl'),
      `${[
        JSON.stringify({ type: 'session', id: 's1', createdAt: now - 60_000 }),
        JSON.stringify({
          type: 'assistant/message',
          time: now - 30_000,
          data: {
            message: { id: 'm1', source: { model: 'my-upstream-priced-model' } },
            usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
          },
        }),
      ].join('\n')}\n`,
      'utf8',
    );

    let priceVersion = 0;
    const service = new UsageService({
      dshHome,
      dataDir,
      fetchImpl: async () => {
        priceVersion += 1;
        return new Response(
          JSON.stringify({
            'my-upstream-priced-model': {
              input_cost_per_token: priceVersion * 0.000001,
              output_cost_per_token: priceVersion * 0.000004,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    // Cold read: unpriced initially (seed doesn't know my-upstream-priced-model)
    const snap1 = await service.getSnapshot({ forceScan: false, refreshPricing: false });
    expect(snap1.periods.total.tokens.total).toBe(2_000_000);
    expect(snap1.periods.total.costUsd).toBe(0);

    // Hot memory serve: zero scan/aggregate latency
    const snapHot = await service.getSnapshot({ forceScan: false, refreshPricing: false });
    expect(snapHot.stats.cacheHit).toBe(true);
    expect(snapHot.stats.scanMs).toBe(0);
    expect(snapHot.stats.parsedFiles).toBe(0);

    // Reprice from upstream v1 ($1 + $4 = $5) without re-parsing disk
    const repriced1 = await service.refreshPricingAndReprice();
    expect(repriced1.pricing.source).toBe('upstream');
    expect(repriced1.stats.parsedFiles).toBe(0);
    expect(repriced1.periods.total.costUsd).toBeCloseTo(5, 5);

    // Reprice again from upstream v2 ($2 + $8 = $10)
    const repriced2 = await service.refreshPricingAndReprice();
    expect(repriced2.periods.total.costUsd).toBeCloseTo(10, 5);

    await service.dispose();
  });

  test('exposes dshUsage RPC endpoints', async () => {
    const root = makeTempDir('dsh-usage-rpc-');
    const dshHome = path.join(root, 'home');
    const dataDir = path.join(root, 'data');

    const ctx = new Context() as any;
    new TypertRegistry(ctx);
    ctx.provide('remoteAccess', { decide: () => ({ allowed: true }) });
    new TypertGatewayService(ctx, {
      websocketHeartbeatIntervalMs: 2000,
      streamInboxBytes: 262144,
      websocketCompression: 'deflate',
    });

    const service = new UsageService({
      dshHome,
      dataDir,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            'deepseek/deepseek-chat': { input_cost_per_token: 0.00000027, output_cost_per_token: 0.0000011 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });

    const rpc = new UsageRpcService(ctx, service);
    const controller = new AbortController();

    const status = (await rpc.status({}, controller.signal)) as any;
    expect(status.totals.total.tokens).toBe(0);
    expect(status.pricing).toBeTruthy();

    await expect(rpc.call('nonexistent', {}, controller.signal)).rejects.toThrow(/Unknown dshUsage endpoint/);

    await service.dispose();
  });
});
