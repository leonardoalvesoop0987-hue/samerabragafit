import { Redirect, type Href } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { useAuth } from './auth-context';
import { safePostLoginPath } from './return-path';

export function AccountAccessNotice() {
  const { areaError, session, signOut } = useAuth();
  return <View style={styles.page}>
    <Text style={styles.text}>{areaError
      ? 'Não foi possível confirmar seu acesso. Confira a conexão e tente novamente.'
      : 'Esta conta ainda não está vinculada à consultoria. Fale com a Sâmera.'}</Text>
    {areaError ? <Pressable accessibilityRole="button" onPress={() => {
      if (typeof window !== 'undefined') window.location.reload();
    }}><Text style={styles.link}>Tentar novamente</Text></Pressable> : null}
    {session ? <Pressable accessibilityRole="button" onPress={() => void signOut().catch(() => undefined)}>
      <Text style={styles.link}>Sair da conta</Text>
    </Pressable> : null}
  </View>;
}

export function AccountEntry({ children, next }: { children: React.ReactNode; next?: string | null }) {
  const { session, isLoading, area, areaError } = useAuth();
  if (isLoading) return <View style={styles.page}><ActivityIndicator color={colors.purple} /><Text style={styles.text}>Conferindo seu acesso…</Text></View>;
  if (areaError || (session && !area)) return <AccountAccessNotice />;
  if (session && area) return <Redirect href={(safePostLoginPath(next, area) ?? (area === 'coach' ? '/painel' : '/hoje')) as Href} />;
  return children;
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, padding: 24, backgroundColor: colors.canvas },
  text: { color: colors.ink, fontSize: 16, textAlign: 'center' },
  link: { color: colors.purpleDark, fontWeight: '600', padding: 8 },
});
