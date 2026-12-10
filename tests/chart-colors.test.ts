import { describe, expect, test } from 'vitest';
import { buildDonutSlices } from '../src/client/charts.js';

describe('model chart colors', () => {
  test('keeps model colors stable when the donut metric changes the sort order', () => {
    const models = [
      {
        model: 'model-alpha',
        costUsd: 1,
        tokens: {
          total: 100,
          input: 100,
          cacheRead: 0,
          cacheWrite: 0,
          output: 0,
          reasoning: 0,
        },
      },
      {
        model: 'model-beta',
        costUsd: 10,
        tokens: {
          total: 200,
          input: 200,
          cacheRead: 0,
          cacheWrite: 0,
          output: 0,
          reasoning: 0,
        },
      },
    ] as any;

    const tokenColors = new Map(
      buildDonutSlices(models, 'tokens', 'Other').map((slice) => [slice.id, slice.color]),
    );
    const costColors = new Map(
      buildDonutSlices(models, 'cost', 'Other').map((slice) => [slice.id, slice.color]),
    );

    expect(costColors).toEqual(tokenColors);
  });
});
