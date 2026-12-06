import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { colors, radius, spacing } from '@/constants/theme';

function playerHtml(videoId: string) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>html,body,#player{margin:0;width:100%;height:220px;min-width:200px;overflow:hidden;background:#09090b}iframe{width:100%;height:220px;border:0}</style></head><body><div id="player"></div><script>var tag=document.createElement('script');tag.src='https://www.youtube.com/iframe_api';document.head.appendChild(tag);function onYouTubeIframeAPIReady(){new YT.Player('player',{height:'220',width:'100%',videoId:'${videoId}',playerVars:{playsinline:1,rel:0},events:{onError:function(){window.ReactNativeWebView.postMessage('youtube-error')}}})}</script></body></html>`;
}

export function YouTubePlayer({ videoId, onError }: { videoId: string; onError: () => void }) {
  const [failed, setFailed] = useState(false);

  function fail() {
    setFailed(true);
    onError();
  }

  return (
    <View style={styles.container}>
      <WebView
        originWhitelist={['*']}
        source={{ html: playerHtml(videoId), baseUrl: 'https://www.youtube-nocookie.com' }}
        javaScriptEnabled
        domStorageEnabled
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction
        onError={fail}
        onHttpError={(event) => { if (event.nativeEvent.statusCode >= 400) fail(); }}
        onMessage={(event) => { if (event.nativeEvent.data === 'youtube-error') fail(); }}
        style={styles.webview}
      />
      {failed ? <Text accessibilityRole="alert" style={styles.error}>O vídeo não abriu incorporado. Use a opção de abrir no YouTube.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', minWidth: 200, overflow: 'hidden', borderRadius: radius.sm, backgroundColor: colors.ink },
  webview: { width: '100%', minWidth: 200, height: 220, backgroundColor: colors.ink },
  error: { color: colors.surface, padding: spacing.sm, fontSize: 13 },
});
