import type { ExpoConfig } from 'expo/config';

const appEnvironment = process.env.APP_ENV ?? 'development';
const suffix = appEnvironment === 'production' ? '' : `.${appEnvironment}`;
const appName = appEnvironment === 'production' ? 'Sâmera Braga Treinos' : `Sâmera Braga Treinos (${appEnvironment})`;

const config: ExpoConfig = {
  name: appName,
  slug: 'samera-braga-treinos',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'samerabragatreinos',
  userInterfaceStyle: 'light',
  icon: './assets/images/app-icon.png',
  ios: {
    bundleIdentifier: `br.com.samerabraga.treinos${suffix}`,
    supportsTablet: true,
  },
  android: {
    package: `br.com.samerabraga.treinos${suffix}`,
    adaptiveIcon: {
      foregroundImage: './assets/images/app-icon.png',
      backgroundColor: '#E3E1E3',
    },
    predictiveBackGestureEnabled: true,
  },
  web: {
    bundler: 'metro',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    ['expo-router', {
      headers: {
        'Cross-Origin-Embedder-Policy': 'credentialless',
        'Cross-Origin-Opener-Policy': 'same-origin',
      },
    }],
    'expo-dev-client',
    'expo-secure-store',
    'expo-sqlite',
    'expo-video',
    ['expo-splash-screen', { image: './assets/images/brand-logo.png', imageWidth: 460, backgroundColor: '#E3E1E3' }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    appEnvironment,
    eas: { projectId: process.env.EAS_PROJECT_ID ?? undefined },
  },
};

export default config;
