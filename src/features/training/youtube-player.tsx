import { createElement, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

export function YouTubePlayer({ videoId, onError }: { videoId: string; onError: () => void }) {
  const [failed, setFailed] = useState(false);
  const origin = typeof window === 'undefined' ? '' : `&origin=${encodeURIComponent(window.location.origin)}`;
  const frame = createElement('iframe', {
    title: 'Demonstração do exercício no YouTube',
    src: `https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1&rel=0${origin}`,
    allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
    allowFullScreen: true,
    referrerPolicy: 'strict-origin-when-cross-origin',
    onError: () => { setFailed(true); onError(); },
    style: { width: '100%', height: 220, minWidth: 200, border: 0, borderRadius: 16, backgroundColor: '#09090B' },
  } as never);

  return (
    <View style={styles.container}>
      {frame}
      {failed ? <Text accessibilityRole="alert" style={styles.error}>O vídeo não abriu incorporado. Use a opção de abrir no YouTube.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', minWidth: 200, overflow: 'hidden', borderRadius: radius.sm, backgroundColor: colors.ink },
  error: { color: colors.surface, padding: spacing.sm, fontSize: 13 },
});
