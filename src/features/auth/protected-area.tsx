import { Redirect, usePathname } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import type { AccountArea } from './account-area';
import { useAuth } from './auth-context';

export function ProtectedArea({ expected, allowed, returnTo, children }: PropsWithChildren<{
  expected?: AccountArea;
  allowed?: readonly AccountArea[];
  returnTo?: string;
}>) {
  const pathname = usePathname();
  const { session, isLoading, isOffline, area, mfaState } = useAuth();

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator color={colors.purple} /><Text style={styles.label}>Conferindo seu acesso…</Text></View>;
  }

  if (!session || !area) {
    return <Redirect href={returnTo ? { pathname: '/login', params: { returnTo } } : '/login'} />;
  }
  if (isOffline && area === 'student' && pathname !== '/training') return <Redirect href="/training" />;
  const permitted = expected ? area === expected : Boolean(allowed?.includes(area));
  if (!permitted) return <Redirect href={area === 'coach' ? '/(coach)' : '/(student)'} />;
  if (area === 'coach' && mfaState !== 'ready') {
    const pathname = mfaState === 'setup-required' ? '/mfa-enroll' : '/mfa-challenge';
    return <Redirect href={returnTo ? { pathname, params: { next: returnTo } } : pathname} />;
  }
  return children;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.canvas },
  label: { color: colors.muted, fontSize: 14 },
});
