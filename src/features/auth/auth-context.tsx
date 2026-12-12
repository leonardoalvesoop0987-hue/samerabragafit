import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { resolveAccountArea, type AccountArea } from './account-area';
import { getCoachMfaState, type CoachMfaState } from './coach-mfa';
import { isFreshConfirmedStudentArea } from './offline-account-cache';
import { disablePushForSession } from '@/features/account/push-service';
import { clearTrainingDataForAccount } from '@/features/training/training-session-sqlite';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

type AuthState = {
  session: Session | null;
  isLoading: boolean;
  isOffline: boolean;
  area: AccountArea | null;
  mfaState: CoachMfaState | null;
  refreshAccountArea: (userId: string) => Promise<AccountArea | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null,
  isLoading: false,
  isOffline: false,
  area: null,
  mfaState: null,
  refreshAccountArea: async () => null,
  signOut: async () => undefined,
});

const confirmedAreaKey = (userId: string) => `samera-confirmed-account-area:${userId}`;

function isBrowserOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isNetworkUnavailable(error: unknown) {
  if (isBrowserOffline()) return true;
  if (!(error instanceof TypeError)) return false;
  return /fetch|network|load failed|connection/i.test(error.message);
}

function hasFreshSession(session: Session | null) {
  return Boolean(session?.expires_at && session.expires_at > Math.floor(Date.now() / 1000));
}

function cacheStudentArea(userId: string) {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(confirmedAreaKey(userId), JSON.stringify({
      userId,
      area: 'student',
      confirmedAt: Date.now(),
    }));
  } catch {
    // Storage can be disabled by browser privacy settings.
  }
}

function clearCachedArea(userId: string) {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(confirmedAreaKey(userId));
  } catch {
    // Storage can be disabled by browser privacy settings.
  }
}

function canUseCachedStudentArea(userId: string, session: Session | null) {
  if (!userId || session?.user.id !== userId || !hasFreshSession(session) || typeof localStorage === 'undefined') return false;
  try {
    const value = localStorage.getItem(confirmedAreaKey(userId));
    if (!value) return false;
    return isFreshConfirmedStudentArea(JSON.parse(value), userId, session.expires_at);
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [area, setArea] = useState<AccountArea | null>(null);
  const [mfaState, setMfaState] = useState<CoachMfaState | null>(null);
  const [areaLoading, setAreaLoading] = useState(false);
  const [isOffline, setIsOffline] = useState(isBrowserOffline);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let mounted = true;
    let authEventSeen = false;
    let sessionRevision = 0;
    const commitSession = (nextSession: Session | null) => {
      const previousSession = sessionRef.current;
      const previousUserId = previousSession?.user.id;
      const nextUserId = nextSession?.user.id;
      if (previousUserId && previousUserId !== nextUserId) {
        clearCachedArea(previousUserId);
        void clearTrainingDataForAccount(previousUserId).catch(() => undefined);
        setArea(null);
        setMfaState(null);
      }
      sessionRef.current = nextSession;
      setSession(nextSession);
      setAreaLoading(Boolean(nextSession));
      setIsOffline(false);
      if (!nextSession) {
        setArea(null);
        setMfaState(null);
      }
    };
    const applySession = (nextSession: Session | null) => {
      const revision = ++sessionRevision;
      const previousSession = sessionRef.current;
      if (previousSession?.user.id && previousSession.user.id !== nextSession?.user.id) {
        void disablePushForSession(previousSession.access_token)
          .catch(() => undefined)
          .finally(() => {
            if (mounted && revision === sessionRevision) commitSession(nextSession);
          });
        return;
      }
      commitSession(nextSession);
    };
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      authEventSeen = true;
      applySession(nextSession);
      setAuthLoading(false);
    });

    void client.auth.getSession().then(({ data, error }) => {
      if (!mounted || authEventSeen) return;
      const retainedSession = error && isNetworkUnavailable(error) && hasFreshSession(sessionRef.current)
        ? sessionRef.current
        : null;
      const nextSession = error ? retainedSession : data.session;
      applySession(nextSession);
      setAuthLoading(false);
    }).catch((error) => {
      if (!mounted || authEventSeen) return;
      const retainedSession = isNetworkUnavailable(error) && hasFreshSession(sessionRef.current)
        ? sessionRef.current
        : null;
      applySession(retainedSession);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !session) return;

    let mounted = true;
    void resolveAccountArea(client, session.user.id).then(async (resolvedArea) => {
      if (!mounted) return;
      setArea(resolvedArea);
      setIsOffline(false);
      if (resolvedArea === 'student') cacheStudentArea(session.user.id);
      else clearCachedArea(session.user.id);
      if (resolvedArea === 'coach') {
        const resolvedMfaState = await getCoachMfaState(client);
        if (mounted) setMfaState(resolvedMfaState);
      } else {
        setMfaState(null);
      }
    }).catch((error) => {
      if (!mounted) return;
      const canResumeStudent = isNetworkUnavailable(error)
        && canUseCachedStudentArea(session.user.id, session);
      setArea(canResumeStudent ? 'student' : null);
      setIsOffline(canResumeStudent);
      if (mounted) setMfaState(null);
    }).finally(() => {
      if (mounted) setAreaLoading(false);
    });

    return () => { mounted = false; };
  }, [session]);

  const refreshAccountArea = useCallback(async (userId: string) => {
    const client = getSupabaseClient();
    if (!client || !userId) return null;

    setAreaLoading(true);
    try {
      const resolvedArea = await resolveAccountArea(client, userId);
      setArea(resolvedArea);
      setIsOffline(false);
      if (resolvedArea === 'student') cacheStudentArea(userId);
      else clearCachedArea(userId);
      if (resolvedArea === 'coach') setMfaState(await getCoachMfaState(client));
      else setMfaState(null);
      return resolvedArea;
    } catch (error) {
      const canResumeStudent = isNetworkUnavailable(error) && canUseCachedStudentArea(userId, sessionRef.current);
      setArea(canResumeStudent ? 'student' : null);
      setIsOffline(canResumeStudent);
      setMfaState(null);
      if (!canResumeStudent) throw error;
      return 'student';
    } finally {
      setAreaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOffline = () => {
      const current = sessionRef.current;
      if (current && canUseCachedStudentArea(current.user.id, current)) {
        setArea('student');
        setMfaState(null);
      }
      setIsOffline(true);
    };
    const onOnline = () => {
      setIsOffline(false);
      const current = sessionRef.current;
      if (current) void refreshAccountArea(current.user.id).catch(() => undefined);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshAccountArea]);

  async function signOut() {
    const client = getSupabaseClient();
    if (!client) return;
    const userId = session?.user.id;
    if (userId) {
      if (session?.access_token) await disablePushForSession(session.access_token).catch(() => false);
      await clearTrainingDataForAccount(userId);
      clearCachedArea(userId);
    }
    const { error } = await client.auth.signOut();
    if (error) throw error;
    setSession(null);
    sessionRef.current = null;
    setArea(null);
    setIsOffline(false);
  }

  return <AuthContext.Provider value={{ session, isLoading: authLoading || areaLoading, isOffline, area, mfaState, refreshAccountArea, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
