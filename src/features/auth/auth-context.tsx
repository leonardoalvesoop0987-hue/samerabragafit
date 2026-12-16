import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Alert, Platform } from 'react-native';

import { resolveAccountArea, type AccountArea } from './account-area';
import { isFreshConfirmedStudentArea } from './offline-account-cache';
import { disablePushForSession } from '@/features/account/push-service';
import { openTrainingSessionStorage } from '@/features/training/training-session-sqlite';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

type AuthState = {
  session: Session | null;
  isLoading: boolean;
  isOffline: boolean;
  area: AccountArea | null;
  areaError: boolean;
  refreshAccountArea: (userId: string) => Promise<AccountArea | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null, isLoading: false, isOffline: false, area: null, areaError: false,
  refreshAccountArea: async () => null, signOut: async () => undefined,
});

const confirmedAreaKey = (id: string) => `samera-confirmed-account-area:${id}`;
const isBrowserOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const freshSession = (session: Session | null) => Boolean(session?.expires_at && session.expires_at > Date.now() / 1000);

function isNetworkUnavailable(error: unknown) {
  if (isBrowserOffline()) return true;
  if (error && typeof error === 'object' && 'status' in error && [502, 503, 504].includes(Number(error.status))) return true;
  const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  return /fetch|network|load failed|connection|timeout/i.test(message);
}

function cacheStudentArea(id: string) {
  try {
    localStorage.setItem(confirmedAreaKey(id), JSON.stringify({ userId: id, area: 'student', confirmedAt: Date.now() }));
  } catch { /* Storage may be unavailable. */ }
}

function clearCachedArea(id: string) {
  try { localStorage.removeItem(confirmedAreaKey(id)); } catch { /* Storage may be unavailable. */ }
}

function canResumeStudent(id: string, session: Session | null) {
  if (session?.user.id !== id || !freshSession(session)) return false;
  try {
    const value = localStorage.getItem(confirmedAreaKey(id));
    return Boolean(value && isFreshConfirmedStudentArea(JSON.parse(value), id, session.expires_at));
  } catch { return false; }
}

async function confirmTrainingSignOut(id: string) {
  let message = '';
  try {
    const storage = await openTrainingSessionStorage();
    const [outbox, draft] = await Promise.all([storage.listOutbox(id), storage.loadRecoverable(id)]);
    if (outbox.length || draft) message = 'Há treinos salvos neste aparelho. Eles ficam vinculados a esta conta e poderão ser retomados ou sincronizados quando você entrar novamente.';
  } catch {
    message = 'Não foi possível conferir os treinos locais. Os dados existentes serão preservados neste aparelho.';
  }
  if (!message) return true;
  if (Platform.OS === 'web') return typeof window !== 'undefined' && window.confirm(message + ' Deseja sair?');
  return new Promise<boolean>((resolve) => {
    Alert.alert('Sair da conta', message, [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Sair', onPress: () => resolve(true) },
    ], { cancelable: false });
  });
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [areaLoading, setAreaLoading] = useState(false);
  const [area, setArea] = useState<AccountArea | null>(null);
  const [areaError, setAreaError] = useState(false);
  const [isOffline, setIsOffline] = useState(isBrowserOffline);
  const sessionRef = useRef<Session | null>(null);
  const requestVersion = useRef(0);
  const pending = useRef<{ id: string; promise: Promise<AccountArea | null> } | null>(null);
  const resolvedId = useRef<string | null>(null);

  const refreshAccountArea = useCallback((id: string): Promise<AccountArea | null> => {
    const client = getSupabaseClient();
    if (!client || !id || sessionRef.current?.user.id !== id) return Promise.resolve(null);
    if (pending.current?.id === id) return pending.current.promise;
    const version = ++requestVersion.current;
    const current = () => version === requestVersion.current && sessionRef.current?.user.id === id;
    setAreaLoading(true);
    setAreaError(false);
    const promise = resolveAccountArea(client, id).then((result) => {
      if (!current()) return null;
      resolvedId.current = id;
      setArea(result);
      setIsOffline(false);
      if (result === 'student') cacheStudentArea(id);
      else clearCachedArea(id);
      return result;
    }).catch((error: unknown) => {
      if (!current()) return null;
      const resume = isNetworkUnavailable(error) && canResumeStudent(id, sessionRef.current);
      setArea(resume ? 'student' : null);
      setIsOffline(isNetworkUnavailable(error));
      setAreaError(!resume);
      if (resume) return 'student' as const;
      throw error;
    }).finally(() => {
      if (current()) {
        pending.current = null;
        setAreaLoading(false);
      }
    });
    pending.current = { id, promise };
    return promise;
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let mounted = true;
    let decisiveEvent = false;
    const apply = (next: Session | null) => {
      const previousId = sessionRef.current?.user.id;
      const nextId = next?.user.id;
      if (previousId !== nextId) {
        ++requestVersion.current;
        pending.current = null;
        resolvedId.current = null;
        setArea(null);
        setAreaError(false);
        setAreaLoading(Boolean(next));
        if (previousId) clearCachedArea(previousId);
      }
      sessionRef.current = next;
      setSession(next);
      setAuthLoading(false);
      if (!next) {
        setAreaLoading(false);
        setIsOffline(isBrowserOffline());
      } else if (resolvedId.current !== nextId) {
        void Promise.resolve().then(() => refreshAccountArea(next.user.id)).catch(() => undefined);
      }
    };
    const { data: { subscription } } = client.auth.onAuthStateChange((event, next) => {
      if (!mounted) return;
      // The SDK may emit an empty initial session while restoring storage.
      if (event === 'INITIAL_SESSION' && !next) return;
      decisiveEvent = true;
      apply(event === 'SIGNED_OUT' ? null : next);
    });
    void client.auth.getSession().then(({ data, error }) => {
      if (!mounted || decisiveEvent) return;
      if (error && isNetworkUnavailable(error)) {
        setIsOffline(true);
        setAuthLoading(false);
        setAreaError(true);
        return;
      }
      apply(error ? null : data.session);
    }).catch(() => {
      if (mounted && !decisiveEvent) {
        setAuthLoading(false);
        setAreaError(true);
      }
    });
    return () => {
      mounted = false;
      ++requestVersion.current;
      pending.current = null;
      subscription.unsubscribe();
    };
  }, [refreshAccountArea]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const offline = () => {
      setIsOffline(true);
      const current = sessionRef.current;
      if (current && canResumeStudent(current.user.id, current)) setArea('student');
      else if (current) {
        ++requestVersion.current;
        pending.current = null;
        resolvedId.current = null;
        setArea(null);
        setAreaLoading(false);
        setAreaError(true);
      }
    };
    const online = () => {
      setIsOffline(false);
      const current = sessionRef.current;
      if (current) void refreshAccountArea(current.user.id).catch(() => undefined);
      else {
        const client = getSupabaseClient();
        if (client) void client.auth.getSession().then(({ data }) => {
          if (data.session) {
            sessionRef.current = data.session;
            setSession(data.session);
            setAuthLoading(false);
            void refreshAccountArea(data.session.user.id).catch(() => undefined);
          } else setAreaError(false);
        }).catch(() => setAreaError(true));
      }
    };
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [refreshAccountArea]);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const current = sessionRef.current;
    if (current && resolvedId.current === current.user.id && area === 'student') {
      if (!await confirmTrainingSignOut(current.user.id)) throw new Error('Saída cancelada.');
      if (sessionRef.current?.user.id !== current.user.id) return;
    }
    // Invalidate in-flight area requests before awaiting SDK or push operations.
    ++requestVersion.current;
    pending.current = null;
    resolvedId.current = null;
    sessionRef.current = null;
    setSession(null);
    setArea(null);
    setAreaError(false);
    setAreaLoading(false);
    setIsOffline(false);
    if (current) {
      clearCachedArea(current.user.id);
      void disablePushForSession(current.access_token).catch(() => undefined);
    }
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }, [area]);

  return <AuthContext.Provider value={{ session, isLoading: authLoading || areaLoading, isOffline, area, areaError, refreshAccountArea, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
