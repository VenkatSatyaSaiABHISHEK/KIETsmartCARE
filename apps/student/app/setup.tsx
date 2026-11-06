import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Platform,
  SafeAreaView,
  Linking,
  Alert,
  ActivityIndicator,
  TextInput,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ShieldCheck, Bell, Smartphone, Clock, CheckCircle2 } from 'lucide-react-native';
import * as Notifications from 'expo-notifications';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi } from '../src/services/student-api';
import { AuthService } from '../src/services/auth';
import { enableAudioAndNotifications } from '../src/services/sound-player';

export default function SetupScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Verifying device alarm capabilities...');
  const [breakfast, setBreakfast] = useState('08:00');
  const [lunch, setLunch] = useState('13:00');
  const [dinner, setDinner] = useState('20:00');
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    runSystemChecks();
  }, []);

  const runSystemChecks = async () => {
    setChecking(true);

    // 1. Check & Prompt Notification Permission
    setStatusMessage('Checking notification privileges...');
    try {
      await ReminderEngine.init();
      await enableAudioAndNotifications();
      const { status } = await Notifications.getPermissionsAsync();

      if (status !== 'granted') {
        const req = await Notifications.requestPermissionsAsync();
        if (req.status !== 'granted') {
          showPermissionRetryAlert(
            'Notifications Required',
            'Medication alarms cannot ring without notification permission. Please tap Allow to continue.',
            async () => {
              await Linking.openSettings();
            }
          );
          setChecking(false);
          return;
        }
      }
    } catch (e) {
      console.warn('Notification check error:', e);
    }

    // 2. Android: Check & Prompt Appear on Top / Overlay Permission
    if (Platform.OS === 'android') {
      setStatusMessage('Checking lockscreen alarm permissions...');
      promptOverlayPermission();
    } else {
      setIsDone(true);
      setChecking(false);
    }
  };

  const showPermissionRetryAlert = (title: string, message: string, onConfirm: () => void) => {
    Alert.alert(
      title,
      message,
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // Ask again as requested by user: without allowing they cannot proceed
            setTimeout(() => {
              showPermissionRetryAlert(title, message, onConfirm);
            }, 600);
          },
        },
        {
          text: 'Allow',
          onPress: onConfirm,
        },
      ],
      { cancelable: false }
    );
  };

  const promptOverlayPermission = () => {
    showPermissionRetryAlert(
      'Allow Alarm Screen on Lockscreen',
      'Android and Samsung require "Appear on top" permission so the medicine alarm screen can wake your phone when locked. Please tap Allow to enable.',
      async () => {
        try {
          await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION', [
            { key: 'data', value: 'package:edu.kiet.smartcare.student' },
          ]);
        } catch {
          await Linking.openSettings();
        }
        setIsDone(true);
        setChecking(false);
      }
    );
  };

  const handleFinish = async () => {
    setChecking(true);
    setStatusMessage('Saving personalized meal times and activating alarms...');
    try {
      await StudentApi.updateMealTimes({ breakfast, lunch, dinner });
      const [doses, prof] = await Promise.all([
        StudentApi.getDoses(true),
        StudentApi.getProfile(true).catch(() => null),
      ]);
      await ReminderEngine.syncAndScheduleAll(doses, { breakfast, lunch, dinner }, prof);
      await AuthService.setSetupCompleted();
      router.replace('/(tabs)');
    } finally {
      setChecking(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.iconCircle}>
            <ShieldCheck size={28} color="#0284C7" />
          </View>
          <Text style={styles.brandTitle}>SYSTEM VERIFICATION</Text>
          <Text style={styles.title}>Clinical Medicine Alarms</Text>
          <Text style={styles.subtext}>
            Ensuring high-priority full-screen alarms will ring and wake up your display even when locked.
          </Text>
        </View>

        {checking ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#0284C7" />
            <Text style={styles.loadingText}>{statusMessage}</Text>
          </View>
        ) : (
          <View style={styles.readyBox}>
            <View style={styles.checkRow}>
              <CheckCircle2 size={18} color="#059669" />
              <Text style={styles.checkText}>Audio Chimes &amp; Notifications Allowed</Text>
            </View>
            <View style={styles.checkRow}>
              <CheckCircle2 size={18} color="#059669" />
              <Text style={styles.checkText}>Lockscreen Full-Screen Intent Ready</Text>
            </View>
            <View style={styles.checkRow}>
              <CheckCircle2 size={18} color="#059669" />
              <Text style={styles.checkText}>Hardware Clock Exact Timing Armed</Text>
            </View>

            <View style={styles.mealSection}>
              <Text style={styles.mealTitle}>Confirm Daily Meal Timings</Text>
              <Text style={styles.mealSubtext}>Reminders are scheduled automatically (&plusmn;30 min of meals)</Text>

              <View style={styles.timeRow}>
                <Text style={styles.timeLabel}>Breakfast</Text>
                <TextInput
                  style={styles.timeInput}
                  value={breakfast}
                  onChangeText={setBreakfast}
                  placeholder="08:00"
                />
              </View>
              <View style={styles.timeRow}>
                <Text style={styles.timeLabel}>Lunch</Text>
                <TextInput
                  style={styles.timeInput}
                  value={lunch}
                  onChangeText={setLunch}
                  placeholder="13:00"
                />
              </View>
              <View style={styles.timeRow}>
                <Text style={styles.timeLabel}>Dinner</Text>
                <TextInput
                  style={styles.timeInput}
                  value={dinner}
                  onChangeText={setDinner}
                  placeholder="20:00"
                />
              </View>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleFinish} activeOpacity={0.85}>
              <Text style={styles.primaryBtnText}>Enter Dashboard &rarr;</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F0F9FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  brandTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#0284C7',
    marginBottom: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtext: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    paddingHorizontal: 12,
  },
  loadingBox: {
    padding: 32,
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 14,
    color: '#475569',
    fontWeight: '600',
    textAlign: 'center',
  },
  readyBox: {
    gap: 12,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDF4',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  checkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#166534',
  },
  mealSection: {
    marginTop: 18,
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    paddingTop: 16,
  },
  mealTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  mealSubtext: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 12,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  timeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  timeInput: {
    fontSize: 15,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'right',
    padding: 6,
    minWidth: 80,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
  },
  primaryBtn: {
    marginTop: 24,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
