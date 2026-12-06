import { Image, StyleSheet, View } from 'react-native';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const brandLogo = require('../../assets/images/brand-logo-transparent.png');

export function BrandLogo() {
  return (
    <View style={styles.frame}>
      <Image
        accessibilityLabel="Sâmera Braga, profissional de educação física"
        alt="Sâmera Braga, profissional de educação física"
        resizeMode="cover"
        source={brandLogo}
        style={styles.image}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 240, height: 70, alignSelf: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
});
