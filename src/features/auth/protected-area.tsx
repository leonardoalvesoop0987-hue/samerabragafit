import { Redirect, usePathname, type Href } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import type { AccountArea } from './account-area';
import { useAuth } from './auth-context';
import { AccountAccessNotice } from './account-entry';

export function ProtectedArea({ expected, allowed, returnTo, children }: PropsWithChildren<{
  expected?: AccountArea;
  allowed?: readonly AccountArea[];
  returnTo?: string;
}>) {
  const pathname = usePathname();
  const { session, isLoading, isOffline, area, areaError } = useAuth();

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator color={colors.purple} /><Text style={styles.label}>Conferindo seu acesso…</Text></View>;
  }

  if (areaError || (session && !area)) return <AccountAccessNotice />;
  if (!session || !area) {
    return <Redirect href={returnTo ? { pathname: '/login', params: { returnTo } } : '/login'} />;
  }
  if (isOffline && area === 'student' && pathname !== '/training') return <Redirect href="/training" />;
  const permitted = expected ? area === expected : Boolean(allowed?.includes(area));
  if (!permitted) return <Redirect href={(area === 'coach' ? '/painel' : '/hoje') as Href} />;
  return children;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.canvas },
  label: { color: colors.muted, fontSize: 14 },
});
