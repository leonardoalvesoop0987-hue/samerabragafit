import { act, renderHook, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { PropsWithChildren } from 'react';

import { AuthProvider, useAuth } from './auth-context';

type TestSession = { user: { id: string }; access_token: string; expires_at: number };
type Listener = (event: string, session: TestSession | null) => void;
let mockClient: ReturnType<typeof createClient>;
let listener: Listener;

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabaseClient: () => mockClient,
}));
jest.mock('@/features/account/push-service', () => ({ disablePushForSession: jest.fn(async () => true) }));
jest.mock('@/features/training/training-session-sqlite', () => ({
  openTrainingSessionStorage: jest.fn(async () => ({
    listOutbox: async () => [], loadRecoverable: async () => null,
  })),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function createClient() {
  const initial = deferred<{ data: { session: TestSession | null }; error: null }>();
  const rpc = jest.fn<(name: string) => Promise<{ data: string | null; error: { status: number; message: string } | null }>>();
  return {
    initial, rpc,
    auth: {
      getSession: () => initial.promise,
      onAuthStateChange: (callback: Listener) => {
        listener = callback;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      },
      signOut: jest.fn(async () => ({ error: null })),
    },
  };
}

function session(id: string): TestSession {
  return { user: { id }, access_token: 'test-token', expires_at: Math.floor(Date.now() / 1000) + 3600 };
}

function Wrapper({ children }: PropsWithChildren) { return <AuthProvider>{children}</AuthProvider>; }

beforeEach(() => { mockClient = createClient(); });

describe('retomada da sessão', () => {
  it('aguarda getSession após INITIAL_SESSION vazio e não repete a área no refresh', async () => {
    mockClient.rpc.mockResolvedValue({ data: 'coach', error: null });
    const { result } = await renderHook(() => useAuth(), { wrapper: Wrapper });
    await act(async () => listener('INITIAL_SESSION', null));
    expect(result.current.isLoading).toBe(true);
    await act(async () => mockClient.initial.resolve({ data: { session: session('a') }, error: null }));
    await waitFor(() => expect(result.current.area).toBe('coach'));
    await act(async () => listener('TOKEN_REFRESHED', session('a')));
    expect(mockClient.rpc).toHaveBeenCalledTimes(1);
  });

  it('ignora a resposta de área que chega depois da saída ou troca de conta', async () => {
    const slow = deferred<{ data: string; error: null }>();
    mockClient.rpc.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ data: 'student', error: null });
    const { result } = await renderHook(() => useAuth(), { wrapper: Wrapper });
    await act(async () => { listener('SIGNED_IN', session('a')); });
    await act(async () => { listener('SIGNED_OUT', null); listener('SIGNED_IN', session('b')); });
    await waitFor(() => expect(result.current.area).toBe('student'));
    await act(async () => slow.resolve({ data: 'coach', error: null }));
    expect(result.current.session?.user.id).toBe('b');
    expect(result.current.area).toBe('student');
  });

  it('preserva a sessão em 503 e distingue vínculo ausente', async () => {
    mockClient.rpc.mockResolvedValueOnce({ data: null, error: { status: 503, message: 'unavailable' } })
      .mockResolvedValueOnce({ data: null, error: null });
    const { result } = await renderHook(() => useAuth(), { wrapper: Wrapper });
    await act(async () => { listener('SIGNED_IN', session('a')); });
    await waitFor(() => expect(result.current.areaError).toBe(true));
    expect(result.current.session?.user.id).toBe('a');
    await act(async () => { await result.current.refreshAccountArea('a'); });
    expect(result.current.area).toBeNull();
    expect(result.current.areaError).toBe(false);
  });
});
