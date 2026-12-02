import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from './auth-context';

export function PrivateAreaScreen({ title }: { title: string }) {
  const { signOut } = useAuth();
  const [error, setError] = useState('');

  async function exit() {
    try {
      await signOut();
      router.replace('/');
    } catch {
      setError('Não foi possível encerrar a sessão. Tente novamente.');
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.content}>
        <Text style={styles.eyebrow}>ÁREA PRIVADA</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>Sua conta está confirmada. Este módulo depende dos dados do servidor de teste, então a área de demonstração não aparece aqui.</Text>
        <Text style={styles.body}>Nenhuma ficha fictícia será mostrada na sua sessão.</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={() => void exit()} style={styles.button}>
          <Text style={styles.buttonText}>Sair da conta</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, padding: spacing.lg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', flex: 1, justifyContent: 'center', gap: spacing.md },
  eyebrow: { color: colors.purpleDark, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  error: { color: colors.danger, fontSize: 14 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md, borderRadius: radius.sm, backgroundColor: colors.purple },
  buttonText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
});
