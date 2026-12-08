import os from 'node:os';
import path from 'node:path';
import Schema from '@deepseek-ai/schemastery';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { registerUsageCommand } from './command.js';
import { UsageRpcService } from './rpc.js';
import { UsageService } from './service.js';

export const name = 'dsh-usage';
export const inject = ['typertGateway'];
export const Config = Schema.object({
  dataDir: Schema.string().default(''),
  dshHome: Schema.string().default(''),
  pricingUrl: Schema.string().default(''),
});

export interface UsagePluginConfig {
  dataDir?: string;
  dshHome?: string;
  pricingUrl?: string;
}

function resolveEffectiveDshHome(config: UsagePluginConfig): string {
  const explicit = typeof config?.dshHome === 'string' ? config.dshHome.trim() : '';
  if (explicit) return path.resolve(explicit);
  try {
    return resolveDshHome();
  } catch {
    const envHome = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : '';
    return envHome ? path.resolve(envHome) : path.join(os.homedir(), '.dsh');
  }
}

function resolveDataDir(dshHome: string, config: UsagePluginConfig): string {
  const configured = typeof config?.dataDir === 'string' ? config.dataDir.trim() : '';
  if (configured) return configured;
  return path.join(dshHome, 'dsh-usage');
}

export function apply(ctx: any, config: UsagePluginConfig = {}) {
  const dshHome = resolveEffectiveDshHome(config);
  const dataDir = resolveDataDir(dshHome, config);
  const pricingUrl = typeof config?.pricingUrl === 'string' ? config.pricingUrl.trim() : '';

  const service = new UsageService({
    dshHome,
    dataDir,
    ...(pricingUrl ? { pricingUrl } : {}),
  });

  // Dispose background timers and flush incremental cache cleanly on plugin unload/HMR.
  ctx.effect(() => () => service.dispose(), 'dsh-usage: service lifecycle');

  // Observe live DSH session events to keep the warm snapshot up to date with minimal I/O.
  if (typeof ctx.on === 'function') {
    ctx.on('session/event', (_session: unknown, event: unknown) => {
      service.onSessionEvent(event);
    });
  }

  // Register optional `/usage` slash command when commands service is available.
  ctx.effect(() => registerUsageCommand(ctx, service), 'dsh-usage: /usage command');

  // Expose Host<->Client Typert RPC service (`dshUsage`).
  new UsageRpcService(ctx, service);

  // Pre-warm the disk index and in-memory snapshot in the background without slowing DSH boot.
  service.scheduleWarmUp(50);

  ctx.logger?.info?.(`[dsh-usage] active (dshHome=${dshHome}, dataDir=${dataDir})`);
}
