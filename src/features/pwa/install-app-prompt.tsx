import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

type InstallChoice = { outcome: 'accepted' | 'dismissed'; platform: string };
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

type InstallHelp = 'ios' | 'android' | 'other';

export function InstallAppPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installHelp, setInstallHelp] = useState<InstallHelp>('other');

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean };
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches === true
      || navigatorWithStandalone.standalone === true;
    setInstalled(standalone);

    const userAgent = navigatorWithStandalone.userAgent;
    const isIOS = /iPhone|iPad|iPod/i.test(userAgent)
      || (navigatorWithStandalone.platform === 'MacIntel' && navigatorWithStandalone.maxTouchPoints > 1);
    setInstallHelp(isIOS ? 'ios' : /Android/i.test(userAgent) ? 'android' : 'other');

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
      setShowInstructions(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (Platform.OS !== 'web' || installed) return null;

  async function install() {
    setShowInstructions(false);
    if (!installEvent) {
      setShowInstructions(true);
      return;
    }

    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      setInstallEvent(null);
      if (choice.outcome === 'accepted') setInstalled(true);
    } catch {
      setInstallEvent(null);
      setShowInstructions(true);
    }
  }

  const instructions = installHelp === 'ios'
    ? 'No Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.'
    : installHelp === 'android'
      ? 'No menu do Chrome, toque em “Instalar app” ou “Adicionar à tela inicial”.'
      : 'Abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.';

  return (
    <View style={styles.card}>
      <View style={styles.copy}>
        <Text style={styles.title}>Tenha o app na tela inicial</Text>
        <Text style={styles.body}>Instale o aplicativo para abrir seus treinos direto da tela inicial.</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void install()}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
        <Text style={styles.actionText}>Instalar aplicativo</Text>
      </Pressable>
      {showInstructions ? <Text accessibilityRole="status" style={styles.instructions}>{instructions}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.lg },
  copy: { gap: spacing.xs },
  title: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 17, color: colors.ink },
  body: { fontFamily: 'InstrumentSans_400Regular', fontSize: 14, lineHeight: 20, color: colors.muted },
  action: { minHeight: 44, borderRadius: radius.md, backgroundColor: colors.purpleDark, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.md },
  actionText: { fontFamily: 'InstrumentSans_600SemiBold', fontSize: 15, color: '#FFFFFF' },
  pressed: { opacity: 0.75 },
  instructions: { fontFamily: 'InstrumentSans_400Regular', fontSize: 14, lineHeight: 20, color: colors.ink },
});
