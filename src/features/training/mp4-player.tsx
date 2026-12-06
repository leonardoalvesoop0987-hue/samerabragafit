import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

export function Mp4Player({ url, onError }: { url: string; onError: () => void }) {
  const player = useVideoPlayer(url);
  const event = useEvent(player, 'statusChange', { status: player.status, error: undefined });
  const status = event?.status ?? player.status;
  const error = event?.error;
  const failed = status === 'error';

  useEffect(() => {
    if (failed) onError();
  }, [failed, onError]);

  return (
    <View style={styles.container}>
      <VideoView style={styles.video} player={player} nativeControls contentFit="contain" />
      {failed ? <Text accessibilityRole="alert" style={styles.error}>{error?.message ?? 'Este vídeo não pôde ser carregado.'}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', overflow: 'hidden', borderRadius: radius.sm, backgroundColor: colors.ink },
  video: { width: '100%', minHeight: 220, aspectRatio: 16 / 9, backgroundColor: colors.ink },
  error: { color: colors.surface, padding: spacing.sm, fontSize: 13 },
});
