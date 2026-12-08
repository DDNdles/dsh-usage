import React from 'react';
import de from '../../locale/de.json' with { type: 'json' };
import en from '../../locale/en.json' with { type: 'json' };
import es from '../../locale/es.json' with { type: 'json' };
import fr from '../../locale/fr.json' with { type: 'json' };
import ja from '../../locale/ja.json' with { type: 'json' };
import pt from '../../locale/pt.json' with { type: 'json' };
import ru from '../../locale/ru.json' with { type: 'json' };
import zh from '../../locale/zh.json' with { type: 'json' };
import { flattenDictionary } from './locale.js';
import { USAGE_CSS } from './styles.js';
import { UsageDashboardPage } from './UsagePage.js';
import type { Translator } from './charts.js';

export { RemoteCallError, rpc } from './rpc.js';

const NS = 'dsh-usage';
const PANEL_ID = 'dsh-usage';
const COMMAND_NAME = 'usage';

/**
 * Crisp DSH-proportioned sidebar icon (16px viewBox, 1.45px stroke matching native sidebar rows).
 */
export function UsageNavIcon({ size, active }: { size?: number; active?: boolean }) {
  const s = size ?? 16;
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? '1.6' : '1.4'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <circle cx="8" cy="8" r="5.75" opacity="0.32" />
      <path d="M8 2.25 A5.75 5.75 0 0 1 13.55 9.5" />
      <path d="M5.1 9.8 L7.1 7.8 L8.7 9.1 L11.1 6.3" />
    </svg>
  );
}

function matchesCommandLabel(label: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return false;
  const haystack = label.toLowerCase();
  if (haystack.includes(needle)) return true;
  let at = 0;
  for (const ch of needle) {
    const found = haystack.indexOf(ch, at);
    if (found < 0) return false;
    at = found + 1;
  }
  return true;
}

function registerCommandFace(ctx: any, t: Translator): void {
  if (typeof ctx?.inject !== 'function') return;
  ctx.inject(['commandUi'], (scope: any) => {
    const commandUi = scope?.commandUi ?? scope?.get?.('commandUi');
    if (!commandUi || typeof commandUi.candidates !== 'function') return;
    const ownDesc = Object.getOwnPropertyDescriptor(commandUi, 'candidates');
    const proto = Object.getPrototypeOf(commandUi);
    const original = ownDesc ? ownDesc.value : proto?.candidates ?? commandUi.candidates;
    if (typeof original !== 'function') return;

    let disposed = false;
    const decorate = (row: any) => ({
      ...row,
      label: t('command.label'),
      description: t('command.description'),
      icon: UsageNavIcon,
    });

    const wrapped = async function (this: any, session: any, req: any) {
      const rows = await original.call(this, session, req);
      if (disposed || !Array.isArray(rows)) return rows;

      let matched = false;
      const next = rows.map((row: any) => {
        if (row?.name !== COMMAND_NAME) return row;
        matched = true;
        return decorate(row);
      });
      if (matched) return next;

      const query = typeof req?.query === 'string' ? req.query : '';
      const label = t('command.label');
      if (!query || !matchesCommandLabel(label, query)) return next;

      const sessionId = typeof session?.sessionId === 'string' ? session.sessionId : '';
      const descriptor = sessionId ? this?.directory?.resolve?.(sessionId, COMMAND_NAME) : undefined;
      if (!descriptor) return next;
      if (req?.position !== 'leading' && descriptor.input !== undefined) return next;

      return [
        ...next,
        decorate({
          name: descriptor.name,
          description: descriptor.description,
          ...(descriptor.input !== undefined ? { hint: descriptor.input.hint } : {}),
        }),
      ];
    };

    scope.effect(() => {
      commandUi.candidates = wrapped;
      return () => {
        disposed = true;
        const currentDesc = Object.getOwnPropertyDescriptor(commandUi, 'candidates');
        if (currentDesc?.value === wrapped) {
          if (ownDesc) Object.defineProperty(commandUi, 'candidates', ownDesc);
          else delete commandUi.candidates;
        }
      };
    });
  });
}

export const inject = ['connection', 'locale', 'slots'];

export function apply(ctx: any) {
  ctx.effect(() =>
    ctx.locale.register(NS, {
      de: flattenDictionary(de),
      en: flattenDictionary(en),
      es: flattenDictionary(es),
      fr: flattenDictionary(fr),
      ja: flattenDictionary(ja),
      pt: flattenDictionary(pt),
      ru: flattenDictionary(ru),
      zh: flattenDictionary(zh),
    }),
  );
  const t = ctx.locale.bind(NS);

  ctx.effect(() => {
    const style = document.createElement('style');
    style.dataset.plugin = PANEL_ID;
    style.textContent = USAGE_CSS;
    document.head.append(style);
    return () => style.remove();
  });

  // Left global navigation sidebar item
  ctx.effect(() =>
    ctx.slots.inject('sidebar.panellist', () =>
      ctx.slots.register(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 15,
          label: () => t('panel.nav'),
          locale: NS,
        },
        UsageNavIcon,
      ),
    ),
  );

  // Main workspace panel for DSH-only token usage analytics
  ctx.effect(() =>
    ctx.slots.inject('main', () =>
      ctx.slots.register(
        {
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ ctx, t }),
        },
        UsageDashboardPage,
      ),
    ),
  );

  registerCommandFace(ctx, t);
}
