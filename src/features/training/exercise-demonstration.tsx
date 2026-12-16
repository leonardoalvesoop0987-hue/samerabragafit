import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { findExerciseGif, type ExerciseGif } from './exercise-gif-catalog';
import { ExerciseMediaPlayer } from './exercise-media-player';

type DemonstrationProps = {
  name: string;
  expanded: boolean;
  onToggle: () => void;
  provider?: 'youtube' | 'mp4' | null;
  url?: string | null;
  videoId?: string | null;
  unavailableMessage?: string;
  showGif?: boolean;
};

function GifPreview({ gif, name }: { gif: ExerciseGif; name: string }) {
  const [failed, setFailed] = useState(false);
  const credit = gif.credit;

  return (
    <>
      {failed ? (
        <Text accessibilityRole="alert" style={styles.error}>Não foi possível carregar a demonstração.</Text>
      ) : (
        <Image
          source={gif.asset}
          style={[styles.image, gif.portrait && styles.portrait]}
          contentFit="contain"
          accessible
          alt={`Demonstração de ${name}`}
          accessibilityLabel={`Demonstração de ${name}`}
          onError={() => setFailed(true)}
        />
      )}
      {gif.caption ? <Text style={styles.muted}>{gif.caption}</Text> : null}
      {credit ? (
        <Text accessibilityRole="link" onPress={() => void Linking.openURL(credit.url).catch(() => undefined)} style={styles.credit}>
          {credit.label}
        </Text>
      ) : null}
      {credit?.note ? <Text style={styles.notice}>{credit.note}</Text> : null}
    </>
  );
}

export function ExerciseDemonstration({ name, expanded, onToggle, provider, url, videoId, unavailableMessage, showGif = true }: DemonstrationProps) {
  const gif = showGif ? findExerciseGif(name) : undefined;
  const hasVideo = Boolean(url && (provider === 'mp4' || (provider === 'youtube' && videoId)));

  if (!hasVideo && !gif) {
    return unavailableMessage ? <Text style={styles.muted}>{unavailableMessage}</Text> : null;
  }

  const label = expanded ? 'Fechar demonstração' : hasVideo ? 'Ver vídeo do exercício' : 'Ver GIF do exercício';

  return (
    <View style={styles.preview}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} de ${name}`}
        aria-expanded={expanded}
        onPress={onToggle}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{label}</Text>
      </Pressable>
      {expanded && (
        hasVideo && provider && url
          ? <ExerciseMediaPlayer key={url} provider={provider} url={url} videoId={videoId} />
          : gif && <GifPreview key={gif.asset} gif={gif} name={name} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { gap: spacing.xs },
  button: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: '#F1E9FA',
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.sm,
  },
  buttonText: { color: colors.purpleDark, fontSize: 14, fontWeight: '700' },
  image: { width: '100%', maxWidth: 440, aspectRatio: 4 / 3, backgroundColor: colors.surface, borderRadius: radius.sm },
  portrait: { maxWidth: 230, aspectRatio: 3 / 4 },
  muted: { color: colors.muted, fontSize: 13 },
  credit: { color: colors.muted, fontSize: 12, textDecorationLine: 'underline', paddingBottom: spacing.sm },
  notice: { color: colors.muted, fontSize: 12, paddingBottom: spacing.sm },
  error: { color: colors.danger, fontSize: 14 },
});
