import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Modal,
  Linking,
  AppState,
} from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { registerBackgroundServices } from '../src/services/background-handler';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi, getApiBaseUrl } from '../src/services/student-api';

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
  const [requiredUpdate, setRequiredUpdate] = useState<{
    latest_version: string;
    apk_url: string;
    release_notes?: string;
  } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const checkAppUpdate = useCallback(async () => {
    if (Platform.OS === 'web') return;
    setCheckingUpdate(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/student/app-version`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.latest_version_code || !data?.apk_url) return;
      const currentCode =
        Number(Application.nativeBuildVersion) ||
        Number(Constants.expoConfig?.android?.versionCode) ||
        7;
      if (Number(data.latest_version_code) > currentCode) {
        setRequiredUpdate({
          latest_version: data.latest_version || 'New',
          apk_url: data.apk_url,
          release_notes: data.release_notes,
        });
      } else {
        setRequiredUpdate(null);
      }
    } catch {
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    checkAppUpdate();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkAppUpdate();
      }
    });
    Notifications.getLastNotificationResponseAsync()
      .then((res) => handleExpoNotifResponse(res))
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      handleExpoNotifResponse(res).catch(() => {});
    });
    return () => {
      appStateSub.remove();
      sub.remove();
    };
  }, [checkAppUpdate]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
      <Modal
        visible={Boolean(requiredUpdate)}
        transparent={false}
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View style={styles.updateContainer}>
          <Text style={styles.updateBadge}>UPDATE REQUIRED</Text>
          <Text style={styles.updateTitle}>
            New Version Available (v{requiredUpdate?.latest_version})
          </Text>
          <Text style={styles.updateMessage}>
            A mandatory update of KIET Healthcare is available. Please download and install the latest version to continue using the app.
          </Text>
          {requiredUpdate?.release_notes ? (
            <View style={styles.notesBox}>
              <Text style={styles.notesText}>{requiredUpdate.release_notes}</Text>
            </View>
          ) : null}
          <TouchableOpacity
            style={styles.updateButton}
            activeOpacity={0.85}
            onPress={() => {
              if (requiredUpdate?.apk_url) {
                Linking.openURL(requiredUpdate.apk_url).catch(() => {});
              }
            }}
          >
            <Text style={styles.updateButtonText}>Download &amp; Install Update</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.recheckButton}
            activeOpacity={0.75}
            onPress={checkAppUpdate}
            disabled={checkingUpdate}
          >
            <Text style={styles.recheckButtonText}>
              {checkingUpdate ? 'Checking...' : 'I Updated — Check Again'}
            </Text>
          </TouchableOpacity>
        </View>
      </Modal>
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
  updateContainer: {
    flex: 1,
    backgroundColor: '#FAF9F5',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  updateBadge: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: '#B91C1C',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 14,
  },
  updateTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 10,
  },
  updateMessage: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
    textAlign: 'center',
    marginBottom: 18,
  },
  notesBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 22,
  },
  notesText: { fontSize: 13, color: '#334155', lineHeight: 19, textAlign: 'center' },
  updateButton: {
    width: '100%',
    backgroundColor: '#0F172A',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  updateButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  recheckButton: { paddingVertical: 10, paddingHorizontal: 16 },
  recheckButtonText: { color: '#0284C7', fontWeight: '600', fontSize: 13 },
});
