import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { colors, radius, spacing } from '@/constants/theme';
import { InstallAppPrompt } from '@/features/pwa/install-app-prompt';

function EntryAction({ label, href, primary = false }: { label: string; href: Href; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.action, primary ? styles.primary : styles.secondary, pressed && styles.pressed]}>
      <Text style={[styles.actionText, primary ? styles.primaryText : styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

export default function PublicWelcomeScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <BrandLogo />
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Sâmera Braga Treinos</Text>
            <Text style={styles.body}>Entre para consultar seus treinos ou acessar a área da consultoria.</Text>
          </View>
          <View style={styles.actions}>
            <EntryAction label="Entrar" href="/login" primary />
            <EntryAction label="Criar conta de aluna" href="/student-registration" />
          </View>
          <InstallAppPrompt />
          <View style={styles.help}>
            <Text style={styles.helpTitle}>Precisa de ajuda com o acesso?</Text>
            <Text style={styles.body}>Consulte as orientações para receber um convite ou recuperar sua conta.</Text>
            <EntryAction label="Ajuda com acesso" href="/help" />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing.lg },
  heading: { gap: spacing.sm },
  title: { fontFamily: 'InstrumentSans_700Bold', fontSize: 30, color: colors.ink },
  body: { fontFamily: 'InstrumentSans_400Regular', fontSize: 16, lineHeight: 24, color: colors.muted },
  actions: { gap: spacing.sm },
  action: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.md },
  primary: { backgroundColor: colors.purpleDark, borderColor: colors.purpleDark },
  secondary: { backgroundColor: colors.surface, borderColor: colors.line },
  actionText: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 16 },
  primaryText: { color: '#FFFFFF' },
  secondaryText: { color: colors.purpleDark },
  pressed: { opacity: 0.75 },
  help: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.lg },
  helpTitle: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 18, color: colors.ink },
});
