import { describe, expect, it } from '@jest/globals';
import { amountToCents } from './amount-to-cents';

describe('amountToCents', () => {
  it.each([['180', 18000], ['180,00', 18000], ['1.234,00', 123400], ['1.234', 123400], ['0,01', 1]])('converts %s', (value, expected) => {
    expect(amountToCents(value)).toBe(expected);
  });
  it.each(['-180', 'abc180', '1,234', '1.23', '1,2,3', '0', '', '21474836,48'])('rejects %s', value => {
    expect(amountToCents(value)).toBe(0);
  });
});
