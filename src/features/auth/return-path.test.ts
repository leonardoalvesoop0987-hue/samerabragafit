import { describe, expect, it } from '@jest/globals';

import { safeEmailCallbackPath, safePostLoginPath } from './return-path';

describe('safePostLoginPath', () => {
  it.each(['/finance', '/team', '/coach-settings'])('allows %s for the coach', (path) => {
    expect(safePostLoginPath(path, 'coach')).toBe(path);
  });

  it.each(['/finance', '/team', '/coach-settings'])('keeps %s exclusive to the coach', (path) => {
    expect(safePostLoginPath(path, 'student')).toBeNull();
  });

  it.each(['/notifications', '/assessments', '/files'])('allows the shared route %s to both areas', (path) => {
    expect(safePostLoginPath(path, 'coach')).toBe(path);
    expect(safePostLoginPath(path, 'student')).toBe(path);
  });

  it('rejects external, malformed, and unlisted destinations', () => {
    expect(safePostLoginPath('https://example.invalid', 'coach')).toBeNull();
    expect(safePostLoginPath('//example.invalid', 'coach')).toBeNull();
    expect(safePostLoginPath('/finance?next=https://example.invalid', 'coach')).toBeNull();
    expect(safePostLoginPath('/unlisted', 'coach')).toBeNull();
  });
});

describe('safeEmailCallbackPath', () => {
  it('preserves its explicit callback allowlist', () => {
    expect(safeEmailCallbackPath('/student-settings')).toBe('/student-settings');
    expect(safeEmailCallbackPath('/finance')).toBeNull();
    expect(safeEmailCallbackPath('/notifications')).toBeNull();
  });
});

describe('destinos de entrada', () => {
  it('aceita somente rotas permitidas para a área', () => {
    expect(safePostLoginPath('/painel', 'coach')).toBe('/painel');
    expect(safePostLoginPath('/hoje', 'student')).toBe('/hoje');
    expect(safePostLoginPath('/training', 'student')).toBe('/training');
    expect(safePostLoginPath('/painel', 'student')).toBeNull();
    expect(safePostLoginPath('/hoje', 'coach')).toBeNull();
  });

  it('recusa destinos externos e parâmetros com credenciais', () => {
    for (const path of ['//example.test', 'https://example.test', '/training?token=secret', '/training#token']) {
      expect(safePostLoginPath(path, 'student')).toBeNull();
      expect(safeEmailCallbackPath(path)).toBeNull();
    }
  });
});

describe('retorno ao detalhe do treino', () => {
  const path = '/training-session-detail?sessionId=123e4567-e89b-12d3-a456-426614174000';
  it('preserva apenas o detalhe permitido para a consultoria', () => {
    expect(safePostLoginPath(path, 'coach')).toBe(path);
    expect(safePostLoginPath(path, 'student')).toBeNull();
    expect(safePostLoginPath(path + '&next=evil', 'coach')).toBeNull();
    expect(safePostLoginPath('/training-session-detail?sessionId=invalid', 'coach')).toBeNull();
    expect(safeEmailCallbackPath(path)).toBeNull();
  });
});
