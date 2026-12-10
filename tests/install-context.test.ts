import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { Context } from '@deepseek-ai/cordis';
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry';
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const installRoot = path.join(root, '.tmp-install');
const extractDir = path.join(installRoot, 'package');
const home = path.join(installRoot, 'home');

const RPC_ENDPOINTS = ['call', 'snapshot', 'refresh', 'refreshPricing', 'status'];
const LOCALES = ['zh', 'en', 'ja', 'de', 'es', 'fr', 'pt', 'ru'];

let fiber: any;
let ctx: any;
let gateway: TypertGatewayService;
let tarball: string;
const registeredCommands: any[] = [];

beforeAll(async () => {
  tarball = process.env.DSH_USAGE_TARBALL ?? packTarball();
  expect(fs.existsSync(tarball), `tarball must exist: ${tarball}`).toBe(true);
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  extractTarball(tarball);

  const pluginPath = path.join(extractDir, 'package', 'dist', 'host', 'index.js');
  expect(fs.existsSync(pluginPath), 'packed host entry must exist').toBe(true);
  const plugin = await import(pathToFileURL(pluginPath).href);

  ctx = new Context();
  new TypertRegistry(ctx);
  ctx.provide('remoteAccess', { decide: () => ({ allowed: true }) });
  gateway = new TypertGatewayService(ctx, {
    websocketHeartbeatIntervalMs: 2000,
    streamInboxBytes: 262144,
    websocketCompression: 'deflate',
  });
  ctx.provide('commands', {
    register: (definition: any) => {
      registeredCommands.push(definition);
      return () => undefined;
    },
  });

  fiber = ctx.plugin(plugin, { dshHome: home, dataDir: path.join(home, 'dsh-usage') });
  await fiber;
}, 120000);

afterAll(async () => {
  try {
    await fiber?.dispose?.();
  } catch {
    // Already disposed.
  }
  fs.rmSync(installRoot, { recursive: true, force: true });
});

describe('packed dsh-usage in a minimal dsh context', () => {
  test('the tarball carries every runtime, locale, and plugin-detail file', () => {
    for (const relative of [
      'dist/host/index.js',
      'dist/client.js',
      'icon.svg',
      'cordis.patch.yml',
      'README.md',
      'LICENSE',
      'THIRD_PARTY_NOTICES.md',
      'docs/DETAIL.zh.md',
      'docs/DETAIL.md',
      'docs/preview.zh.svg',
      'docs/preview.svg',
      ...LOCALES.map((loc) => `locale/${loc}.json`),
    ]) {
      expect(
        fs.existsSync(path.join(extractDir, 'package', relative)),
        `${relative} must be in the tarball`,
      ).toBe(true);
    }
  });

  test('all 8 locale JSON files share the exact same leaf key set', () => {
    const collectKeys = (obj: Record<string, unknown>, prefix = ''): string[] => {
      const out: string[] = [];
      for (const [key, val] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${key}` : key;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          out.push(...collectKeys(val as Record<string, unknown>, next));
        } else {
          out.push(next);
        }
      }
      return out.sort();
    };
    const enKeys = collectKeys(
      JSON.parse(fs.readFileSync(path.join(extractDir, 'package', 'locale', 'en.json'), 'utf8')),
    );
    expect(enKeys.length).toBeGreaterThan(20);
    for (const loc of LOCALES) {
      const keys = collectKeys(
        JSON.parse(fs.readFileSync(path.join(extractDir, 'package', 'locale', `${loc}.json`), 'utf8')),
      );
      expect(keys, `locale/${loc}.json keys must match en.json`).toEqual(enKeys);
    }
  });

  test('the packed manifest stays inside the engines.dsh window', () => {
    const installed = JSON.parse(
      fs.readFileSync(path.join(extractDir, 'package', 'package.json'), 'utf8'),
    );
    expect(installed.engines.dsh).toBe('>=0.2.2-rc.1 <0.3.0');
    expect(installed.peerDependencies['@deepseek-ai/cordis']).toBe('>=4.1.0 <5.0.0');
    expect(installed.peerDependencies['@deepseek-ai/schemastery']).toBe('>=3.19.0 <4.0.0');
    expect(installed.dsh.client.inject).toContain('@deepseek-ai/dsh-client-ui-primitives');
  });

  test('loads and renders the packed client through the DSH module loader', () => {
    const clientPath = path.join(extractDir, 'package', 'dist', 'client.js');
    const clientSource = fs.readFileSync(clientPath, 'utf8');
    const requireFromProject = createRequire(import.meta.url);
    const styleElement = { dataset: {} as Record<string, string>, textContent: '', remove() {} };
    const icon = ({ size = 16 }: { size?: number }) =>
      React.createElement('svg', { width: size, height: size });
    const primitives = {
      Button: ({ children, ...props }: Record<string, any>) =>
        React.createElement('button', props, children),
      HoverCard: ({ anchor }: { anchor: React.ReactNode }) =>
        React.createElement('span', null, anchor),
      Modal: () => null,
      SegmentedControl: ({ label }: { label: string }) =>
        React.createElement('div', { role: 'tablist', 'aria-label': label }),
      IconChevronRightOutlineRegular: icon,
      IconClockOutlineRegular: icon,
      IconGaugeOutlineRegular: icon,
      IconRefreshOutlineRegular: icon,
      IconWarningOutlineRegular: icon,
    };
    const externalModules = new Map<string, unknown>([
      ['react', React],
      ['react/jsx-runtime', requireFromProject('react/jsx-runtime')],
      ['@deepseek-ai/dsh-client-ui-primitives', primitives],
    ]);
    const capturedModule: { exports?: Record<string, any> } = {};

    vm.runInNewContext(
      clientSource,
      {
        document: {
          createElement: () => styleElement,
          head: { append() {} },
        },
        window: {
          __ModuleLoader__: {
            load(definition: { id: string; factory: (require: (name: string) => unknown) => unknown }) {
              expect(definition.id).toBe('dsh-usage');
              capturedModule.exports = definition.factory((name) => {
                if (!externalModules.has(name)) throw new Error(`Unexpected client dependency: ${name}`);
                return externalModules.get(name);
              }) as Record<string, any>;
            },
          },
        },
      },
      { filename: clientPath },
    );

    const clientExports = capturedModule.exports;
    expect(clientExports?.apply).toBeTypeOf('function');

    const registered: Array<{
      definition: Record<string, any>;
      component: React.ComponentType<any>;
    }> = [];
    const ctx = {
      effect(setup: () => unknown) {
        return setup();
      },
      locale: {
        register() {
          return () => undefined;
        },
        bind() {
          return (key: string) => key;
        },
      },
      slots: {
        inject(_name: string, setup: () => unknown) {
          return setup();
        },
        register(definition: Record<string, any>, component: React.ComponentType<any>) {
          registered.push({ definition, component });
          return () => undefined;
        },
      },
    };

    clientExports!.apply(ctx);
    expect(registered.map((slot) => slot.definition.name)).toEqual([
      'sidebar.panellist',
      'main',
    ]);
    const mainSlot = registered.find((slot) => slot.definition.name === 'main')!;
    const props = mainSlot.definition.inject();
    const markup = renderToString(React.createElement(mainSlot.component, props));
    expect(markup).toContain('data-testid="dsh-usage-page"');
    expect(markup).toContain('du-skeleton-stack');
    expect(styleElement.dataset.plugin).toBe('dsh-usage');
  });

  test('the tarball ships no source maps or sourceMappingURL comments', () => {
    const files = walkFiles(path.join(extractDir, 'package'));
    expect(files.filter((file) => file.endsWith('.map'))).toEqual([]);
    const textFiles = files.filter(
      (file) => file.endsWith('.d.ts') || /\.(?:js|mjs|cjs|css)$/.test(file),
    );
    expect(textFiles.length).toBeGreaterThan(0);
    const offenders = textFiles
      .filter((file) => fs.readFileSync(file, 'utf8').includes('sourceMappingURL'))
      .map((file) => path.relative(extractDir, file));
    expect(offenders).toEqual([]);
  });

  test('the host entry reaches the active fiber state (state === 2)', () => {
    expect(fiber.state).toBe(2);
  });

  test('the dshUsage Remote service is mounted and every RPC endpoint is claimed', () => {
    expect(ctx.get('dshUsage')).toBeTruthy();
    const claims = (endpoint: string) =>
      (gateway as unknown as { claimsEndpoint(endpoint: string): boolean }).claimsEndpoint(endpoint);
    for (const endpoint of RPC_ENDPOINTS) {
      expect(claims(`dshUsage/${endpoint}`), `dshUsage/${endpoint} must be claimed`).toBe(true);
    }
    expect(claims('dshUsage/nonexistent')).toBe(false);
  });

  test('does not register any slash command', () => {
    expect(registeredCommands).toHaveLength(0);
  });
});

function packTarball(): string {
  const destination = path.join(installRoot, 'pack');
  fs.rmSync(destination, { recursive: true, force: true });
  fs.mkdirSync(destination, { recursive: true });
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const result = fs.existsSync(cli)
    ? spawnSync(process.execPath, [cli, 'pack', '--json', '--pack-destination', destination], {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      })
    : spawnSync(`npm pack --json --pack-destination "${destination.replaceAll('\\', '/')}"`, {
        cwd: root,
        shell: true,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
  if (result.status !== 0) throw new Error(`npm pack failed:\n${result.stderr || result.stdout}`);
  const start = result.stdout.indexOf('[');
  const end = result.stdout.lastIndexOf(']');
  const records = JSON.parse(result.stdout.slice(start, end + 1));
  const filename = records[0]?.filename;
  if (!filename) throw new Error('npm pack produced no tarball');
  return path.isAbsolute(filename) ? filename : path.join(destination, filename);
}

function walkFiles(directory: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(target));
    else out.push(target);
  }
  return out;
}

function extractTarball(file: string): void {
  const systemTar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  const tar = process.platform === 'win32' && fs.existsSync(systemTar) ? systemTar : 'tar';
  const args =
    process.platform === 'win32' && tar === 'tar'
      ? ['--force-local', '-xf', file, '-C', extractDir]
      : ['-xf', file, '-C', extractDir];
  const result = spawnSync(tar, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Could not extract ${file}:\n${result.stderr || result.stdout}`);
}
