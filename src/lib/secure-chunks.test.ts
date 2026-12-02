import { describe, expect, it } from '@jest/globals';

import { secureValueByteLength, splitSecureValue } from './secure-chunks';

describe('fragmentos para SecureStore', () => {
  it('preserva texto e mantém cada parte abaixo do limite em bytes UTF-8', () => {
    const session = `${'token-'.repeat(420)} Sâmera Braga 🏋️`;
    const chunks = splitSecureValue(session);

    expect(chunks.join('')).toBe(session);
    expect(chunks.every((chunk) => secureValueByteLength(chunk) <= 1800)).toBe(true);
  });

  it('representa valor vazio sem perder a leitura', () => {
    expect(splitSecureValue('')).toEqual(['']);
  });
});
