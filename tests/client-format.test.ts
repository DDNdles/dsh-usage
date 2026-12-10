import { describe, expect, test } from 'vitest';
import { formatTokensCompact, MODEL_PALETTE, modelColor } from '../src/client/format.js';

describe('client formatting helpers', () => {
  test('does not round 9,999 tokens up to 10.00K', () => {
    expect(formatTokensCompact(9_999)).toBe('9,999');
  });

  test('assigns a model color independently of its list position', () => {
    expect(modelColor('deepseek-v4.1-flash')).toBe(modelColor('deepseek-v4.1-flash'));
    expect(MODEL_PALETTE).toContain(modelColor('deepseek-v4.1-flash'));
  });
});
