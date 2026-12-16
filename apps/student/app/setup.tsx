import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Bell, CheckCircle2, Volume2, Square, Clock, ArrowRight } from 'lucide-react-native';
import {
  SOUND_OPTIONS,
  SoundTheme,
  getSelectedSoundTheme,
  setSelectedSoundTheme,
  previewSound,
  stopAlarm,
  enableAudioAndNotifications,
} from '../src/services/sound-player';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi, getApiBaseUrl } from '../src/services/student-api';
import { AuthService } from '../src/services/auth';

export default function SetupScreen() {
  const router = useRouter();
  const [notifGranted, setNotifGranted] = useState(false);
  const [selectedSound, setSelectedSound] = useState<SoundTheme>(getSelectedSoundTheme());
  const [playingSound, setPlayingSound] = useState<SoundTheme | null>(null);
  const [breakfast, setBreakfast] = useState('08:00');
  const [lunch, setLunch] = useState('13:00');
  const [dinner, setDinner] = useState('20:00');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    checkPermissions();
    loadMealTimes();
    return () => {
      stopAlarm().catch(() => {});
    };
  }, []);

  const checkPermissions = async () => {
    if (Platform.OS === 'web') {
      setNotifGranted(true);
      return;
    }
    try {
      const settings = await Notifications.getPermissionsAsync();
      setNotifGranted(
        settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
      );
    } catch {}
  };

  const loadMealTimes = async () => {
    try {
      const profile = await StudentApi.getProfile();
      if (profile?.meal_times) {
        if (profile.meal_times.breakfast) setBreakfast(profile.meal_times.breakfast.slice(0, 5));
        if (profile.meal_times.lunch) setLunch(profile.meal_times.lunch.slice(0, 5));
        if (profile.meal_times.dinner) setDinner(profile.meal_times.dinner.slice(0, 5));
      }
    } catch {}
  };

  const handleRequestNotifications = async () => {
    await enableAudioAndNotifications();
    await ReminderEngine.init();
    if (Platform.OS === 'web') {
      setNotifGranted(true);
      return;
    }
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      setNotifGranted(status === 'granted');
    } catch {}
  };

  const handleSelectAndPreview = async (theme: SoundTheme) => {
    setSelectedSound(theme);
    await setSelectedSoundTheme(theme);

    if (playingSound === theme) {
      await stopAlarm();
      setPlayingSound(null);
    } else {
      setPlayingSound(theme);
      await previewSound(theme);
    }
  };

  const handleSaveAndContinue = async () => {
    setIsSaving(true);
    try {
      await stopAlarm();
      await setSelectedSoundTheme(selectedSound);
      await enableAudioAndNotifications();
      await ReminderEngine.init();

      const mealTimes = { breakfast, lunch, dinner };
      await StudentApi.updateMealTimes(mealTimes).catch(() => {});

      const doses = await StudentApi.getDoses(true).catch(() => []);
      const profile = await StudentApi.getProfile(true).catch(() => null);
      if (doses.length > 0) {
        await ReminderEngine.syncAndScheduleAll(doses, mealTimes, profile).catch(() => {});
      }

      // Register Expo Push Token for remote prescriptions from campus clinic
      if (Platform.OS !== 'web') {
        try {
          const session = await AuthService.getCurrentSession();
          const projectId = Constants.expoConfig?.extra?.eas?.projectId;
          const tokenData = await Notifications.getExpoPushTokenAsync(
            projectId ? { projectId } : undefined
          );
          if (tokenData?.data && session?.roll_number) {
            await fetch(`${getApiBaseUrl()}/api/student/alarms`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                roll_number: session.roll_number,
                expo_push_token: tokenData.data,
                platform: Platform.OS,
              }),
            }).catch(() => {});
          }
        } catch {}
      }

      await AuthService.setSetupCompleted();
      router.replace('/(tabs)');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.brandTag}>ALARM & SOUND SETUP</Text>
        <Text style={styles.title}>Configure Medicine Alarms</Text>
        <Text style={styles.subtitle}>
          Enable notifications, pick your preferred alarm sound, and confirm your meal schedule.
        </Text>

        {/* 1. Notification Permission */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowLeft}>
              <Bell size={20} color="#0F172A" />
              <View style={styles.textWrap}>
                <Text style={styles.cardTitle}>Alarm Notifications</Text>
                <Text style={styles.cardSub}>
                  {notifGranted ? 'Permissions enabled' : 'Required to ring at exact medicine time'}
                </Text>
              </View>
            </View>
            {notifGranted ? (
              <View style={styles.grantedPill}>
                <CheckCircle2 size={14} color="#059669" />
                <Text style={styles.grantedText}>Ready</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.enableBtn}
                onPress={handleRequestNotifications}
                activeOpacity={0.8}
              >
                <Text style={styles.enableBtnText}>Enable</Text>
              </TouchableOpacity>
            )}
          </View>

          {Platform.OS === 'android' && (
            <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
              <Text style={[styles.cardSub, { marginBottom: 8 }]}>
                For alarms when the app is closed or screen is off (APK build):
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <TouchableOpacity
                  style={[styles.enableBtn, { backgroundColor: '#F1F5F9' }]}
                  onPress={() => {
                    try {
                      const notifee = require('@notifee/react-native').default;
                      notifee?.openAlarmPermissionSettings?.().catch(() => {});
                    } catch {}
                  }}
                >
                  <Text style={[styles.enableBtnText, { color: '#0F172A' }]}>Exact Alarms</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.enableBtn, { backgroundColor: '#F1F5F9' }]}
                  onPress={() => {
                    try {
                      const notifee = require('@notifee/react-native').default;
                      notifee?.openBatteryOptimizationSettings?.().catch(() => {});
                    } catch {}
                  }}
                >
                  <Text style={[styles.enableBtnText, { color: '#0F172A' }]}>Unrestricted Battery</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* 2. Choose Alarm Sound (4 built-in sounds) */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>CHOOSE ALARM SOUND (TAP TO PREVIEW)</Text>
          <View style={styles.soundList}>
            {SOUND_OPTIONS.map((opt) => {
              const isSelected = selectedSound === opt.id;
              const isPlaying = playingSound === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => handleSelectAndPreview(opt.id)}
                  activeOpacity={0.85}
                  style={[styles.soundRow, isSelected && styles.soundRowActive]}
                >
                  <View style={styles.soundInfo}>
                    <View style={styles.soundTitleRow}>
                      <Text style={styles.soundTitle}>{opt.title}</Text>
                      <View style={styles.soundBadge}>
                        <Text style={styles.soundBadgeText}>{opt.badge}</Text>
                      </View>
                    </View>
                    <Text style={styles.soundSub}>{opt.subtitle}</Text>
                  </View>

                  <View style={[styles.playIconBtn, isPlaying && styles.playIconBtnActive]}>
                    {isPlaying ? (
                      <Square size={14} color="#FFFFFF" />
                    ) : (
                      <Volume2 size={16} color={isSelected ? '#FFFFFF' : '#0F172A'} />
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 3. Meal Schedule */}
        <View style={styles.card}>
          <View style={styles.rowLeft}>
            <Clock size={18} color="#0F172A" />
            <Text style={styles.cardTitle}>Daily Meal Times</Text>
          </View>
          <Text style={[styles.cardSub, { marginTop: 4, marginBottom: 14 }]}>
            Alarms ring 30 min before or after your meal times.
          </Text>

          <View style={styles.mealGrid}>
            <View style={styles.mealCol}>
              <Text style={styles.mealLabel}>BREAKFAST</Text>
              <TextInput
                style={styles.mealInput}
                value={breakfast}
                onChangeText={setBreakfast}
                placeholder="08:00"
              />
            </View>
            <View style={styles.mealCol}>
              <Text style={styles.mealLabel}>LUNCH</Text>
              <TextInput
                style={styles.mealInput}
                value={lunch}
                onChangeText={setLunch}
                placeholder="13:00"
              />
            </View>
            <View style={styles.mealCol}>
              <Text style={styles.mealLabel}>DINNER</Text>
              <TextInput
                style={styles.mealInput}
                value={dinner}
                onChangeText={setDinner}
                placeholder="20:00"
              />
            </View>
          </View>
        </View>

        {/* Save & Continue */}
        <TouchableOpacity
          style={[styles.primaryBtn, isSaving && styles.disabledBtn]}
          onPress={handleSaveAndContinue}
          disabled={isSaving}
          activeOpacity={0.85}
        >
          {isSaving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <View style={styles.btnContent}>
              <Text style={styles.primaryBtnText}>Save & Enable Alarms</Text>
              <ArrowRight size={18} color="#FFFFFF" />
            </View>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF9F5',
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingBottom: 32,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  brandTag: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: '#64748B',
    marginBottom: 6,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  textWrap: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  grantedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  grantedText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#059669',
  },
  enableBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  enableBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#64748B',
    marginBottom: 12,
  },
  soundList: {
    gap: 10,
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    gap: 10,
  },
  soundRowActive: {
    borderColor: '#0F172A',
    backgroundColor: '#F1F5F9',
  },
  soundInfo: {
    flex: 1,
  },
  soundTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  soundTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  soundBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  soundBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#334155',
  },
  soundSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  playIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconBtnActive: {
    backgroundColor: '#DC2626',
  },
  mealGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  mealCol: {
    flex: 1,
  },
  mealLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 6,
  },
  mealInput: {
    height: 42,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
    backgroundColor: '#F8FAFC',
  },
  primaryBtn: {
    marginTop: 8,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
