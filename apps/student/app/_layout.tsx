import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { registerBackgroundServices } from '../src/services/background-handler';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi } from '../src/services/student-api';

registerBackgroundServices();

async function handleExpoNotifResponse(response: Notifications.NotificationResponse | null) {
  if (!response) return;
  const data: any = response.notification?.request?.content?.data || {};
  const isDose = data.type === 'PRIMARY_REMINDER' || data.type === 'FOLLOWUP_REMINDER';
  const idsStr = String(data.doseIds || data.doseId || '');
  const doseIds = idsStr.split(',').filter(Boolean);
  if (!isDose || doseIds.length === 0) return;

  const actionId = response.actionIdentifier;
  const answer: 'taken' | 'not_taken' = actionId === 'not_taken' ? 'not_taken' : 'taken';
  await Promise.all(
    doseIds.map(async (id) => {
      await ReminderEngine.recordDoseResponse(id, answer).catch(() => {});
      await StudentApi.submitDoseAnswer(id, answer).catch(() => {});
    })
  );
}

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
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Notifications.getLastNotificationResponseAsync()
      .then((res) => handleExpoNotifResponse(res))
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      handleExpoNotifResponse(res).catch(() => {});
    });
    return () => sub.remove();
  }, []);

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
