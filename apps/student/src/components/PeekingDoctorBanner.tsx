import React from 'react';
import { StyleSheet, View, Platform } from 'react-native';
import { WebView } from 'react-native-webview';

const LOTTIE_EMBED_URL =
  'https://lottie.host/embed/e04eb132-ffdf-4d3a-af62-9c3fa0d475a8/aJztvBSfdA.json';

interface PeekingDoctorBannerProps {
  height?: number;
}

/**
 * Peeking Doctor Lottie Animation at the top border of the screen,
 * matching the KIET Health Care web landing page.
 */
export function PeekingDoctorBanner({ height = 132 }: PeekingDoctorBannerProps) {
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

  const html = `
    <!DOCTYPE html>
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
            align-items: center;
            justify-content: center;
          }
          iframe {
            width: 380px;
            height: 380px;
            border: 0;
            background: transparent;
            transform: rotate(180deg) translateY(188px) scale(1.22);
          }
        </style>
      </head>
      <body>
        <iframe src="${LOTTIE_EMBED_URL}" allowtransparency="true"></iframe>
      </body>
    </html>
  `;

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
