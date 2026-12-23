import React, { useState } from 'react';
import { StyleSheet, StatusBar, ActivityIndicator, View, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function App() {
  // Set EXPO_PUBLIC_WEB_URL to your deployed EcoTwin India URL or local LAN IP (e.g. http://192.168.1.5:5173/dashboard)
  const PRODUCT_URL =
    process.env.EXPO_PUBLIC_WEB_URL || 'https://eco-blocks-pec-hackathon-ypr6.vercel.app/dashboard';

  const [isLoading, setIsLoading] = useState(true);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0b1220" />

      <View style={styles.webviewContainer}>
        <WebView
          source={{ uri: PRODUCT_URL }}
          style={{ flex: 1, backgroundColor: '#0b1220' }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          startInLoadingState={true}
          allowsInlineMediaPlayback={true}
          mediaPlaybackRequiresUserAction={false}
          onLoadEnd={() => setIsLoading(false)}
        />

        {isLoading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#10b981" />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b1220',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  webviewContainer: {
    flex: 1,
    position: 'relative',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0b1220',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
});
