import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import { resolveAccountArea, type AccountArea } from './account-area';
import { getCoachMfaState, type CoachMfaState } from './coach-mfa';
import { clearTrainingDataForAccount } from '@/features/training/training-session-sqlite';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

type AuthState = {
  session: Session | null;
  isLoading: boolean;
  area: AccountArea | null;
  mfaState: CoachMfaState | null;
  refreshAccountArea: (userId: string) => Promise<AccountArea | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null,
  isLoading: false,
  area: null,
  mfaState: null,
  refreshAccountArea: async () => null,
  signOut: async () => undefined,
});

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [area, setArea] = useState<AccountArea | null>(null);
  const [mfaState, setMfaState] = useState<CoachMfaState | null>(null);
  const [areaLoading, setAreaLoading] = useState(false);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let mounted = true;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setAreaLoading(Boolean(nextSession));
      if (!nextSession) {
        setArea(null);
        setMfaState(null);
      }
      setAuthLoading(false);
    });

    void client.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      const nextSession = error ? null : data.session;
      setSession(nextSession);
      setAreaLoading(Boolean(nextSession));
      if (!nextSession) {
        setArea(null);
        setMfaState(null);
      }
      setAuthLoading(false);
    }).catch(() => {
      if (!mounted) return;
      setSession(null);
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
      if (resolvedArea === 'coach') {
        const resolvedMfaState = await getCoachMfaState(client);
        if (mounted) setMfaState(resolvedMfaState);
      } else {
        setMfaState(null);
      }
    }).catch(() => {
      if (mounted) setArea(null);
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
      if (resolvedArea === 'coach') setMfaState(await getCoachMfaState(client));
      else setMfaState(null);
      return resolvedArea;
    } catch (error) {
      setArea(null);
      setMfaState(null);
      throw error;
    } finally {
      setAreaLoading(false);
    }
  }, []);

  async function signOut() {
    const client = getSupabaseClient();
    if (!client) return;
    const userId = session?.user.id;
    if (userId) await clearTrainingDataForAccount(userId);
    const { error } = await client.auth.signOut();
    if (error) throw error;
    setSession(null);
    setArea(null);
  }

  return <AuthContext.Provider value={{ session, isLoading: authLoading || areaLoading, area, mfaState, refreshAccountArea, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
