export function flattenDictionary(
  source: Record<string, unknown>,
  prefix = '',
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flattenDictionary(value as Record<string, unknown>, next));
    } else if (typeof value === 'string') {
      out[next] = value;
    }
  }
  return out;
}
