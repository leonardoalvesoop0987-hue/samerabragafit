import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { Mp4Player } from './mp4-player';
import { YouTubePlayer } from './youtube-player';

export function ExerciseMediaPlayer({
  provider,
  url,
  videoId,
}: {
  provider: 'youtube' | 'mp4';
  url: string;
  videoId?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const reportError = useCallback(() => setFailed(true), []);
  const externalUrl = provider === 'youtube' && videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : url;

  async function openExternally() {
    try {
      await Linking.openURL(externalUrl);
    } catch {
      setFailed(true);
    }
  }

  return (
    <View style={styles.wrap}>
      {provider === 'youtube' && videoId
        ? <YouTubePlayer videoId={videoId} onError={reportError} />
        : provider === 'mp4'
          ? <Mp4Player url={url} onError={reportError} />
          : <Text accessibilityRole="alert" style={styles.error}>A mídia desta versão não está disponível.</Text>}
      <Pressable accessibilityRole="link" onPress={() => void openExternally()} style={styles.link}>
        <Text style={styles.linkText}>{provider === 'youtube' ? 'Abrir no YouTube' : failed ? 'Tentar abrir fora do app' : 'Abrir vídeo fora do app'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  link: { minHeight: 42, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  linkText: { color: colors.purpleDark, fontSize: 14, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14 },
});
