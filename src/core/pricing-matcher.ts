import type { ModelPricingRates } from './types.js';

export interface CuratedOverrides {
  exact: Record<string, ModelPricingRates>;
  alias?: Record<string, string>;
  source_exact?: Record<string, Record<string, ModelPricingRates>>;
  fuzzy?: Array<{ match: string; ref: string }>;
}

export interface PricingLookupResult {
  hit: boolean;
  source: string;
  value: ModelPricingRates | null;
}

export const ZERO_PRICING: Required<Pick<ModelPricingRates, 'input' | 'output' | 'cache_read' | 'cache_write'>> = {
  input: 0,
  output: 0,
  cache_read: 0,
  cache_write: 0,
};

const SUFFIX_STRIP_PATTERNS = [
  /-xhigh-fast$/,
  /-high-fast$/,
  /-medium-fast$/,
  /-low-fast$/,
  /-xhigh$/,
  /-high$/,
  /-medium$/,
  /-low$/,
  /-fast$/,
];

const DEEPSEEK_TIME_PRICED_MODELS = [
  'deepseek-v4-flash',
  'deepseek-v4.1-flash',
  'deepseek-flash',
  'deepseek-v4-pro',
];

// From 00:00 Beijing time on 2026-08-23 (16:00Z on 2026-08-22), DeepSeek bills whole
// Beijing weekends off-peak (50% discount), peak hours included.
const DEEPSEEK_WEEKEND_OFF_PEAK_FROM_MS = Date.UTC(2026, 7, 22, 16, 0, 0);

const MODEL_VENDORS = new Set([
  'openai',
  'anthropic',
  'xai',
  'google',
  'gemini',
  'deepseek',
  'mistral',
  'cohere',
  'meta',
  'qwen',
  'moonshot',
  'xiaomi',
  'zai',
]);
const MODEL_ROUTERS = new Set(['openrouter', 'litellm', 'bedrock', 'vertex_ai', 'azure']);

const sortedKeysCache = new WeakMap<Record<string, ModelPricingRates>, string[]>();

function getSortedKeys(litellm: Record<string, ModelPricingRates>): string[] {
  let cached = sortedKeysCache.get(litellm);
  if (!cached) {
    cached = Object.keys(litellm).sort((a, b) => b.length - a.length);
    sortedKeysCache.set(litellm, cached);
  }
  return cached;
}

export function stripReasoningSuffix(model: string): string {
  for (const re of SUFFIX_STRIP_PATTERNS) {
    if (re.test(model)) return model.replace(re, '');
  }
  return model;
}

function buildDotRestoredModel(model: string): string {
  const lower = model.toLowerCase();
  const restored = lower.replace(/(\d+)-(\d+)/g, '$1.$2');
  return restored === lower ? '' : restored;
}

function hasDeliveryTier(model: string): boolean {
  return /(?:^|[-/:_\s.(])(?:batch|flex)(?:$|[-/:_\s.)])/i.test(model);
}

function lookupExactCaseInsensitive(
  table: Record<string, ModelPricingRates> | undefined,
  model: string,
): ModelPricingRates | null {
  if (!table || !model) return null;
  if (table[model]) return table[model]!;
  const lower = model.toLowerCase();
  for (const key of Object.keys(table)) {
    if (key.toLowerCase() === lower) return table[key]!;
  }
  return null;
}

function lookupContainedExactCaseInsensitive(
  table: Record<string, ModelPricingRates> | undefined,
  model: string,
): ModelPricingRates | null {
  if (!table || !model) return null;
  const lower = model.toLowerCase();
  const keys = Object.keys(table).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const start = lower.indexOf(key.toLowerCase());
    if (start < 0) continue;
    const suffix = lower.slice(start + key.length);
    if (/^[.\d]/.test(suffix)) continue;
    if (/(?:^|-)(?:preview|next|exp|experimental|beta|alpha|fast|healthcare)(?:-|$)/.test(suffix)) {
      continue;
    }
    return table[key]!;
  }
  return null;
}

function canonicalModelProvider(model: string): string | null {
  if (/^claude-/.test(model)) return 'anthropic';
  if (/^grok-(?!bot-)/.test(model)) return 'xai';
  if (/^(?:gpt-|o[1-9](?:-|$))/.test(model)) return 'openai';
  if (/^gemini-/.test(model)) return 'google';
  if (/^deepseek-/.test(model)) return 'deepseek';
  return null;
}

function explicitModelProvider(model: string): string | null {
  const prefixes = model.toLowerCase().split('/').slice(0, -1);
  for (let i = prefixes.length - 1; i >= 0; i -= 1) {
    if (MODEL_VENDORS.has(prefixes[i]!)) return prefixes[i]!;
  }
  const last = prefixes[prefixes.length - 1];
  return last && !MODEL_ROUTERS.has(last) ? last : null;
}

/**
 * Pure multi-tier pricing lookup adapted from xiufengsun/TokenTracker `src/lib/pricing/matcher.js`.
 */
export function lookupPricing(
  model: string,
  {
    curated,
    litellm,
  }: {
    curated: CuratedOverrides;
    litellm: Record<string, ModelPricingRates>;
  },
): PricingLookupResult {
  if (!model || typeof model !== 'string') {
    return { hit: false, source: 'empty', value: null };
  }

  const lookupModel = model.trim();
  if (!lookupModel) return { hit: false, source: 'empty', value: null };

  const rawHasDelivery = hasDeliveryTier(lookupModel);
  const lower = lookupModel.toLowerCase();
  const dotForm = buildDotRestoredModel(lookupModel);

  // 1. CURATED exact
  if (curated.exact?.[lookupModel]) {
    return { hit: true, source: 'curated:exact', value: curated.exact[lookupModel]! };
  }
  const curatedCaseExact = lookupExactCaseInsensitive(curated.exact, lookupModel);
  if (curatedCaseExact) {
    return { hit: true, source: 'curated:exact', value: curatedCaseExact };
  }
  const curatedDotExact = lookupExactCaseInsensitive(curated.exact, dotForm);
  if (curatedDotExact) {
    return { hit: true, source: 'curated:exact-dot', value: curatedDotExact };
  }

  // Qwen exact family guards
  if (/(?:^|\/)qwen3[.-]8-flash(?:-\d{4}-\d{2}-\d{2})?$/.test(lower) && curated.exact['qwen3.8-flash']) {
    return { hit: true, source: 'curated:exact', value: curated.exact['qwen3.8-flash']! };
  }
  if (/(?:^|\/)qwen3[.-]8-max(?:-0902|-\d{4}-\d{2}-\d{2})?$/.test(lower) && curated.exact['qwen3.8-max']) {
    return { hit: true, source: 'curated:exact', value: curated.exact['qwen3.8-max']! };
  }
  if (/(?:^|\/)qwen4-max(?:-\d{4}-\d{2}-\d{2})?$/.test(lower) && curated.exact['qwen4-max']) {
    return { hit: true, source: 'curated:exact', value: curated.exact['qwen4-max']! };
  }
  const deliverySku = rawHasDelivery || /(?:^|[-/:_])(?:batch|flex)(?:$|[-/:_])/.test(lower);
  if (curated.exact['qwen4-max-preview'] && !deliverySku && /(?:^|[/._-])qwen4-max-preview$/.test(lower)) {
    return { hit: true, source: 'curated:exact', value: curated.exact['qwen4-max-preview']! };
  }
  if (/(?:^|[/._-])qwen4-max-preview-/.test(lower)) {
    return { hit: false, source: 'unverified-preview-snapshot', value: null };
  }

  // 2. LiteLLM exact
  if (litellm[lookupModel]) {
    return { hit: true, source: 'litellm:exact', value: litellm[lookupModel]! };
  }
  const litellmCaseExact = lookupExactCaseInsensitive(litellm, lookupModel);
  if (litellmCaseExact) {
    return { hit: true, source: 'litellm:exact', value: litellmCaseExact };
  }
  const bareModel = lower.split('/').at(-1) ?? lower;
  if (
    lookupModel.includes('/') &&
    explicitModelProvider(lookupModel) === canonicalModelProvider(bareModel) &&
    canonicalModelProvider(bareModel) &&
    litellm[bareModel]
  ) {
    return { hit: true, source: 'litellm:canonical-provider', value: litellm[bareModel]! };
  }
  // Canonical vendor-qualified key in LiteLLM (e.g. `deepseek-r1` -> `deepseek/deepseek-r1`)
  const canonicalProv = canonicalModelProvider(bareModel);
  if (!lookupModel.includes('/') && canonicalProv) {
    const qualified = `${canonicalProv}/${bareModel}`;
    const directQualified = lookupExactCaseInsensitive(litellm, qualified);
    if (directQualified) {
      return { hit: true, source: 'litellm:canonical-provider', value: directQualified };
    }
  }
  const litellmDotExact = lookupExactCaseInsensitive(litellm, dotForm);
  if (litellmDotExact) {
    return { hit: true, source: 'litellm:exact-dot', value: litellmDotExact };
  }

  if (deliverySku) {
    return { hit: false, source: 'unverified-delivery-tier', value: null };
  }

  // Free gateway SKUs (`*-free`)
  if (lower.endsWith('-free') || lower === 'free') {
    return { hit: true, source: 'curated:free-suffix', value: { ...ZERO_PRICING } };
  }

  // Floating aliases without pinned rates
  if (/(?:^|\/)claude-fable-latest(?:$|[^a-z0-9])/.test(lower)) {
    return { hit: false, source: 'miss', value: null };
  }
  if (/(?:^|\/)claude-mythos-(?:latest|preview)(?:$|[^a-z0-9])/.test(lower)) {
    return { hit: false, source: 'miss', value: null };
  }
  if (/(?:^|\/)(?:kimicoding(?:\/k2\.8)?|kimi-k2\.8|k2\.8)(?:-|\.|$)/.test(lower) || lower === 'kimicoding') {
    return { hit: false, source: 'miss', value: null };
  }

  // Gemini 4 Carbon / Hydrogen / Neon effort-decorated IDs
  const gemini4 = lower.match(/(?:^|[^a-z0-9])gemini-4[.-](carbon|hydrogen|neon)(.*)$/);
  if (gemini4) {
    if (
      !/^(?:-(?:control|tiered)(?:-(?:minimal|low|medium|high|xhigh))?|-(?:minimal|low|medium|high|xhigh)(?:-(?:control|tiered))?)?$/.test(
        gemini4[2] ?? '',
      )
    ) {
      return { hit: false, source: 'miss', value: null };
    }
    const key = `gemini-4-${gemini4[1]}`;
    const hasPrefix = (gemini4.index ?? 0) > 0 || !/^gemini-4[.-]/.test(lower);
    if ((!hasPrefix || gemini4[1] === 'neon') && curated.exact[key]) {
      return { hit: true, source: `curated:${key}`, value: curated.exact[key]! };
    }
  }

  // Gemini 3.6/3.7/3.8 Flash effort-decorated IDs
  const gemini3Flash = (dotForm || lower).match(/(?:^|[^a-z0-9])(gemini-3\.[678]-flash)(.*)$/);
  if (gemini3Flash) {
    if (
      !/^(?:-(?:control|tiered)(?:-(?:thinking|minimal|low|medium|high|xhigh|fast))*|(?:-(?:thinking|minimal|low|medium|high|xhigh|fast))+(?:-(?:control|tiered))?)?$/.test(
        gemini3Flash[2] ?? '',
      )
    ) {
      return { hit: false, source: 'miss', value: null };
    }
    const key = gemini3Flash[1]!;
    if (curated.exact[key]) {
      return { hit: true, source: `curated:${key}`, value: curated.exact[key]! };
    }
  }

  // GPT-6.2 family
  const gpt62 = (dotForm || lower).match(/gpt-6\.2(?:-(.*))?$/);
  if (gpt62) {
    const known = /^(astra-law|astra-healthcare|sol-healthcare|astra|sol)(?:-?(?:low|medium|high|xhigh|max)(?:-fast)?|-fast)?$/.exec(
      gpt62[1] ?? '',
    );
    const val = known ? curated.exact[`gpt-6.2-${known[1]}`] : undefined;
    return val ? { hit: true, source: 'curated:gpt-6.2', value: val } : { hit: false, source: 'miss', value: null };
  }

  const curatedDotContained = lookupContainedExactCaseInsensitive(curated.exact, dotForm);
  if (curatedDotContained) {
    return { hit: true, source: 'curated:exact-dot', value: curatedDotContained };
  }

  // 3. CURATED alias
  if (curated.alias?.[lookupModel] && curated.exact[curated.alias[lookupModel]!]) {
    return {
      hit: true,
      source: 'curated:alias',
      value: curated.exact[curated.alias[lookupModel]!]!,
    };
  }

  // 4. CURATED fuzzy substring
  if (Array.isArray(curated.fuzzy)) {
    for (const { match, ref } of curated.fuzzy) {
      if (!match || !ref || !curated.exact[ref]) continue;
      const needle = match.toLowerCase();
      const bounded =
        /^fable-5[.-]2(?:-fast)?$/.test(needle) || /^mythos-5(?:[.-][12](?:-fast)?)?$/.test(needle)
          ? new RegExp(`${needle.replaceAll('.', '\\.')}${needle === 'mythos-5' ? '(?:$|[^0-9.-])' : '(?:$|[^0-9])'}`)
          : null;
      const matches = (value: string): boolean => {
        if (!(bounded ? bounded.test(value) : value.includes(needle))) return false;
        if (/(?:^|[-/])healthcare(?:-|$)/.test(value) && !/healthcare/.test(needle) && !/healthcare/.test(ref)) {
          return false;
        }
        return true;
      };
      if (matches(lower)) {
        return { hit: true, source: 'curated:fuzzy', value: curated.exact[ref]! };
      }
      if (dotForm && matches(dotForm)) {
        return { hit: true, source: 'curated:fuzzy', value: curated.exact[ref]! };
      }
      if (bounded && bounded.test(lower.replace(/[^a-z0-9.]+/g, '-'))) {
        return { hit: true, source: 'curated:fuzzy', value: curated.exact[ref]! };
      }
    }
  }

  // 5. LiteLLM suffix-strip
  const stripped = stripReasoningSuffix(lookupModel);
  if (stripped !== lookupModel) {
    const strippedHit = lookupExactCaseInsensitive(litellm, stripped);
    if (strippedHit) {
      return { hit: true, source: 'litellm:strip', value: strippedHit };
    }
  }

  // 5b. LiteLLM provider-prefix strip
  const provider = explicitModelProvider(lookupModel) ?? canonicalModelProvider(bareModel);
  const suffix = `/${bareModel}`;
  let candidates = Object.keys(litellm).filter(
    (key) => key.length > suffix.length && key.toLowerCase().endsWith(suffix),
  );
  if (provider) {
    const provMatches = candidates.filter((key) => explicitModelProvider(key) === provider);
    if (provMatches.length > 0) candidates = provMatches;
  }
  if (candidates.length > 0) {
    const fields: Array<keyof ModelPricingRates> = ['input', 'output', 'cache_read', 'cache_write'];
    const signature = (key: string) =>
      JSON.stringify(fields.map((field) => litellm[key]?.[field] ?? null));
    if (new Set(candidates.map(signature)).size > 1) {
      return { hit: false, source: 'ambiguous', value: null };
    }
    candidates.sort();
    return { hit: true, source: 'litellm:prefix-strip', value: litellm[candidates[0]!]! };
  }
  if (provider && Object.keys(litellm).some((key) => key.toLowerCase().endsWith(suffix))) {
    return { hit: false, source: 'provider-mismatch', value: null };
  }

  // 6. LiteLLM reverse substring (longest-key first)
  const sorted = getSortedKeys(litellm);
  const matches: string[] = [];
  for (const key of sorted) {
    const keyLower = key.toLowerCase();
    const keyProvider = explicitModelProvider(key) ?? canonicalModelProvider(keyLower);
    if (provider && keyProvider && keyProvider !== provider) continue;
    if (
      (/(?:^|[-/])healthcare(?:-|$)/.test(lower) || (dotForm && /(?:^|[-/])healthcare(?:-|$)/.test(dotForm))) &&
      !/healthcare/.test(keyLower)
    ) {
      continue;
    }
    if (lower.includes(keyLower) || (dotForm && dotForm.includes(keyLower))) {
      matches.push(key);
    }
  }
  const bestLen = matches[0]?.length;
  const best = bestLen ? matches.filter((key) => key.length === bestLen) : [];
  if (best.length > 0) {
    const rates = (key: string) =>
      JSON.stringify(
        (['input', 'output', 'cache_read', 'cache_write'] as const).map(
          (field) => litellm[key]?.[field] ?? null,
        ),
      );
    if (new Set(best.map(rates)).size > 1) {
      return { hit: false, source: 'ambiguous', value: null };
    }
    best.sort();
    return { hit: true, source: 'litellm:fuzzy', value: litellm[best[0]!]! };
  }

  return { hit: false, source: 'miss', value: null };
}

function roundToTenDecimals(n: number): number {
  return Math.round(n * 1e10) / 1e10;
}

export function convertLitellmEntry(entry: unknown): ModelPricingRates | null {
  if (!entry || typeof entry !== 'object') return null;
  const raw = entry as Record<string, unknown>;
  const out: ModelPricingRates = {};
  if (typeof raw.input_cost_per_token === 'number' && Number.isFinite(raw.input_cost_per_token)) {
    out.input = roundToTenDecimals(raw.input_cost_per_token * 1_000_000);
  }
  if (typeof raw.output_cost_per_token === 'number' && Number.isFinite(raw.output_cost_per_token)) {
    out.output = roundToTenDecimals(raw.output_cost_per_token * 1_000_000);
  }
  if (
    typeof raw.cache_read_input_token_cost === 'number' &&
    Number.isFinite(raw.cache_read_input_token_cost)
  ) {
    out.cache_read = roundToTenDecimals(raw.cache_read_input_token_cost * 1_000_000);
  }
  if (
    typeof raw.cache_creation_input_token_cost === 'number' &&
    Number.isFinite(raw.cache_creation_input_token_cost)
  ) {
    out.cache_write = roundToTenDecimals(raw.cache_creation_input_token_cost * 1_000_000);
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function buildLitellmPerMillionMap(
  rawData: Record<string, unknown>,
): Record<string, ModelPricingRates> {
  const out: Record<string, ModelPricingRates> = {};
  for (const [name, entry] of Object.entries(rawData)) {
    if (name.startsWith('_')) continue;
    const converted = convertLitellmEntry(entry);
    if (converted) out[name] = converted;
  }
  return out;
}

export function isDeepSeekTimePricedModel(model: string): boolean {
  const lower = String(model || '').toLowerCase();
  return DEEPSEEK_TIME_PRICED_MODELS.some((name) => lower.includes(name));
}

export function isBeijingWeekendOffPeak(timestampMs: number): boolean {
  if (timestampMs < DEEPSEEK_WEEKEND_OFF_PEAK_FROM_MS) return false;
  const beijingDay = new Date(timestampMs + 8 * 60 * 60 * 1000).getUTCDay();
  return beijingDay === 0 || beijingDay === 6;
}

/**
 * DeepSeek V4 / V4.1 time-of-use off-peak discount (50% off):
 * - Whole Beijing weekends (since 2026-08-23 00:00 UTC+8)
 * - Weekdays outside peak hours 01:00-04:00 UTC (09:00-12:00 UTC+8) and 06:00-10:00 UTC (14:00-18:00 UTC+8).
 */
export function isDeepSeekOffPeakAt(timestampMs: number): boolean {
  if (!Number.isFinite(timestampMs)) return false;
  if (isBeijingWeekendOffPeak(timestampMs)) return true;
  const hour = new Date(timestampMs).getUTCHours();
  return !((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10));
}
