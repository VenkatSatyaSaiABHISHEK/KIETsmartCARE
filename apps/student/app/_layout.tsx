import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerBackgroundServices } from '../src/services/background-handler';

registerBackgroundServices();

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>KIET Health Care</Text>
      <Text style={styles.message}>{error?.message || 'Temporary display issue.'}</Text>
      <TouchableOpacity style={styles.button} onPress={retry} activeOpacity={0.8}>
        <Text style={styles.buttonText}>Reload</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F5',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  message: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 20 },
  button: {
    backgroundColor: '#0F172A',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
});
