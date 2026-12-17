import React, { useMemo } from 'react';
import { StyleSheet, View, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import doctorLottieData from '../constants/doctor-lottie.json';
import { LOTTIE_LIGHT_JS } from '../constants/lottie-player-js';

const LOTTIE_EMBED_URL =
  'https://lottie.host/embed/e04eb132-ffdf-4d3a-af62-9c3fa0d475a8/aJztvBSfdA.json';

interface PeekingDoctorBannerProps {
  height?: number;
}

/**
 * Peeking Doctor Lottie Animation at the top border of the screen.
 * Uses bundled lottie_light + JSON on native so it plays offline at 60fps in Android WebView.
 */
export function PeekingDoctorBanner({ height = 132 }: PeekingDoctorBannerProps) {
  const html = useMemo(() => {
    const animJsonStr = JSON.stringify(doctorLottieData);
    return `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: transparent;
        overflow: hidden;
        display: flex;
        align-items: flex-start;
        justify-content: center;
      }
      #lottie {
        width: 380px;
        height: 380px;
        background: transparent;
        transform: rotate(180deg) translateY(188px) scale(1.22);
      }
    </style>
  </head>
  <body>
    <div id="lottie"></div>
    <script>${LOTTIE_LIGHT_JS}</script>
    <script>
      try {
        lottie.loadAnimation({
          container: document.getElementById('lottie'),
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData: ${animJsonStr}
        });
      } catch (e) {}
    </script>
  </body>
</html>`;
  }, []);

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { height }]} pointerEvents="none">
        <View style={styles.rotatedBox}>
          {/* @ts-ignore web iframe fallback */}
          <iframe
            src={LOTTIE_EMBED_URL}
            style={{ width: 380, height: 380, border: 'none', background: 'transparent' }}
            title="Campus Doctor"
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { height }]} pointerEvents="none">
      <WebView
        source={{ html }}
        style={[styles.webview, { height: height + 30 }]}
        scrollEnabled={false}
        bounces={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        androidLayerType="hardware"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  rotatedBox: {
    transform: [{ rotate: '180deg' }, { scale: 1.22 }],
    marginTop: -230,
  },
  webview: {
    width: 380,
    height: 195,
    backgroundColor: 'transparent',
  },
});
