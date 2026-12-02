import { describe, expect, it } from '@jest/globals';

import { effortLabel, effortLabels } from './effort-scale';

describe('escala de esforço', () => {
  it('oferece oito níveis em ordem', () => {
    expect(effortLabels).toHaveLength(8);
    expect(effortLabel(1)).toBe('Muito leve');
    expect(effortLabel(8)).toBe('Máximo');
  });

  it('rejeita valores fora da escala inteira', () => {
    expect(effortLabel(0)).toBeUndefined();
    expect(effortLabel(9)).toBeUndefined();
    expect(effortLabel(2.5)).toBeUndefined();
  });
});
