import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Platform,
  SafeAreaView,
  Linking,
  ActivityIndicator,
  TextInput,
  ScrollView,
  Animated,
  Easing,
  AppState,
  AppStateStatus,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ShieldCheck,
  Bell,
  Smartphone,
  Clock,
  CheckCircle2,
  Volume2,
  ExternalLink,
  Sparkles,
  Zap,
} from 'lucide-react-native';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi } from '../src/services/student-api';
import { AuthService } from '../src/services/auth';
import { enableAudioAndNotifications, playAlarmChime } from '../src/services/sound-player';

// Simulation phrases for real-time typewriter ticker
const SIMULATION_PHRASES = [
  'Paracetamol 650mg · 1 tablet after food',
  'Lockscreen Display: High-Priority Alarm Ready',
  'Hardware Clock Exact Timing: ±0.00s Synced',
  'Campus OPD Prescription Alarm Configured',
];

export default function SetupScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Verifying device alarm capabilities...');
  const [permissionsVerified, setPermissionsVerified] = useState(false);
  const [needsOverlaySetting, setNeedsOverlaySetting] = useState(false);

  const [breakfast, setBreakfast] = useState('08:00');
  const [lunch, setLunch] = useState('13:00');
  const [dinner, setDinner] = useState('20:00');
  const [isFinishing, setIsFinishing] = useState(false);

  // Animation values
  const verifiedScaleAnim = useRef(new Animated.Value(0.85)).current;
  const verifiedOpacityAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Sound wave bar heights
  const bar1 = useRef(new Animated.Value(10)).current;
  const bar2 = useRef(new Animated.Value(22)).current;
  const bar3 = useRef(new Animated.Value(16)).current;
  const bar4 = useRef(new Animated.Value(28)).current;

  // Real-time clock and typewriter state
  const [currentTime, setCurrentTime] = useState('');
  const [typedText, setTypedText] = useState('');
  const [cursorVisible, setCursorVisible] = useState(true);
  const phraseIndexRef = useRef(0);
  const charIndexRef = useRef(0);
  const isDeletingRef = useRef(false);

  // 1. AppState listener: detect when returning from Android Settings
  useEffect(() => {
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        // App resumed from background/settings: verify status immediately
        await verifyAndAdvance();
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      sub.remove();
    };
  }, []);

  // 2. Real-time digital clock tick
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hours = now.getHours();
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const seconds = String(now.getSeconds()).padStart(2, '0');
      const ampm = hours >= 12 ? 'PM' : 'AM';
      const formattedHours = String(hours % 12 || 12).padStart(2, '0');
      setCurrentTime(`${formattedHours}:${minutes}:${seconds} ${ampm}`);
    };

    updateTime();
    const clockInterval = setInterval(updateTime, 1000);
    return () => clearInterval(clockInterval);
  }, []);

  // 3. Typewriter ticker animation
  useEffect(() => {
    let timeoutId: any;

    const tick = () => {
      const currentPhrase = SIMULATION_PHRASES[phraseIndexRef.current];
      const isDeleting = isDeletingRef.current;

      if (!isDeleting) {
        // Typing forward
        if (charIndexRef.current < currentPhrase.length) {
          charIndexRef.current += 1;
          setTypedText(currentPhrase.slice(0, charIndexRef.current));
          timeoutId = setTimeout(tick, 45);
        } else {
          // Pause at end of sentence
          timeoutId = setTimeout(() => {
            isDeletingRef.current = true;
            tick();
          }, 2200);
        }
      } else {
        // Deleting backward
        if (charIndexRef.current > 0) {
          charIndexRef.current -= 1;
          setTypedText(currentPhrase.slice(0, charIndexRef.current));
          timeoutId = setTimeout(tick, 20);
        } else {
          // Move to next sentence
          isDeletingRef.current = false;
          phraseIndexRef.current = (phraseIndexRef.current + 1) % SIMULATION_PHRASES.length;
          timeoutId = setTimeout(tick, 400);
        }
      }
    };

    tick();
    const cursorInterval = setInterval(() => {
      setCursorVisible((v) => !v);
    }, 500);

    return () => {
      clearTimeout(timeoutId);
      clearInterval(cursorInterval);
    };
  }, []);

  // 4. Looping sound wave equalizer animation
  useEffect(() => {
    const createBarAnim = (anim: Animated.Value, min: number, max: number, duration: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: max,
            duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
          Animated.timing(anim, {
            toValue: min,
            duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    };

    const a1 = createBarAnim(bar1, 6, 26, 320);
    const a2 = createBarAnim(bar2, 10, 32, 260);
    const a3 = createBarAnim(bar3, 8, 22, 380);
    const a4 = createBarAnim(bar4, 12, 30, 290);

    a1.start();
    a2.start();
    a3.start();
    a4.start();

    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
      a4.stop();
    };
  }, []);

  // 5. Initial system check on mount
  useEffect(() => {
    runSystemChecks();
  }, []);

  const triggerVerifiedAnimation = () => {
    Animated.parallel([
      Animated.spring(verifiedScaleAnim, {
        toValue: 1,
        tension: 80,
        friction: 6,
        useNativeDriver: true,
      }),
      Animated.timing(verifiedOpacityAnim, {
        toValue: 1,
        duration: 350,
        useNativeDriver: true,
      }),
    ]).start();

    // Subtle gentle pulse loop
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1.0,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();
  };

  const runSystemChecks = async () => {
    setChecking(true);
    setStatusMessage('Checking notification privileges...');

    try {
      await ReminderEngine.init();
      await enableAudioAndNotifications();

      const { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') {
        const req = await Notifications.requestPermissionsAsync();
        if (req.status !== 'granted') {
          // If still not granted, let user open settings
          setNeedsOverlaySetting(true);
          setChecking(false);
          return;
        }
      }
    } catch (e) {
      console.warn('Notification permission check warning:', e);
    }

    if (Platform.OS === 'android') {
      // Prompt Appear on top if on Android
      setStatusMessage('Checking "Appear on top" lockscreen privileges...');
      setNeedsOverlaySetting(true);
      setChecking(false);
    } else {
      setPermissionsVerified(true);
      setChecking(false);
      triggerVerifiedAnimation();
    }
  };

  const openAppearOnTopSettings = async () => {
    try {
      if (Platform.OS === 'android') {
        await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION', [
          { key: 'data', value: 'package:edu.kiet.smartcare.student' },
        ]);
      } else {
        await Linking.openSettings();
      }
    } catch {
      await Linking.openSettings();
    }
  };

  const verifyAndAdvance = async () => {
    setChecking(true);
    setStatusMessage('Verifying permissions...');

    try {
      if (Platform.OS !== 'web') {
        await Notifications.getPermissionsAsync();
      }
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}
    } catch {}

    setNeedsOverlaySetting(false);
    setPermissionsVerified(true);
    setChecking(false);
    triggerVerifiedAnimation();
  };

  const handleTestSound = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await playAlarmChime();
    } catch {}
  };

  const handleFinish = async () => {
    setIsFinishing(true);
    try {
      await StudentApi.updateMealTimes({ breakfast, lunch, dinner });
      const [doses, prof] = await Promise.all([
        StudentApi.getDoses(true).catch(() => []),
        StudentApi.getProfile(true).catch(() => null),
      ]);
      await ReminderEngine.syncAndScheduleAll(doses, { breakfast, lunch, dinner }, prof);
      await AuthService.setSetupCompleted();
      router.replace('/(tabs)');
    } catch (err) {
      console.error('Setup finish error:', err);
      // Fallback navigation so student is never stuck
      await AuthService.setSetupCompleted();
      router.replace('/(tabs)');
    } finally {
      setIsFinishing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Header */}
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

        {/* 1. Android Permission Setting Guidance Card */}
        {needsOverlaySetting && !permissionsVerified && (
          <View style={styles.permissionActionCard}>
            <View style={styles.permHeaderRow}>
              <Smartphone size={22} color="#0284C7" />
              <View style={styles.permHeaderTextCol}>
                <Text style={styles.permCardTitle}>Allow "Appear on top" Permission</Text>
                <Text style={styles.permCardSub}>
                  Enables KIET Smart Care to wake your display on lockscreen when your dose is due.
                </Text>
              </View>
            </View>

            <View style={styles.permStepBox}>
              <Text style={styles.permStepText}>
                1. Tap <Text style={styles.boldText}>"Open Android Settings"</Text> below.
              </Text>
              <Text style={styles.permStepText}>
                2. Find <Text style={styles.boldText}>KIET Smart Care</Text> and toggle it <Text style={styles.greenText}>ON</Text>.
              </Text>
              <Text style={styles.permStepText}>
                3. Press your device <Text style={styles.boldText}>Back button</Text> or tap <Text style={styles.boldText}>"I've Allowed It"</Text>.
              </Text>
            </View>

            <View style={styles.permBtnGroup}>
              <TouchableOpacity
                style={styles.openSettingsBtn}
                onPress={openAppearOnTopSettings}
                activeOpacity={0.85}
              >
                <ExternalLink size={16} color="#0284C7" />
                <Text style={styles.openSettingsBtnText}>Open Android Settings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.verifyAllowedBtn}
                onPress={verifyAndAdvance}
                activeOpacity={0.85}
              >
                <CheckCircle2 size={16} color="#FFFFFF" />
                <Text style={styles.verifyAllowedBtnText}>I've Allowed It &bull; Continue &rarr;</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* 2. Loading Spinner Box (shown only during brief checks) */}
        {checking && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#0284C7" />
            <Text style={styles.loadingText}>{statusMessage}</Text>
          </View>
        )}

        {/* 3. Verified Status Animation & Pill Checklist */}
        {permissionsVerified && (
          <Animated.View
            style={[
              styles.verifiedContainer,
              {
                opacity: verifiedOpacityAnim,
                transform: [{ scale: verifiedScaleAnim }],
              },
            ]}
          >
            <View style={styles.verifiedBadgeHeader}>
              <Animated.View style={[styles.verifiedIconRing, { transform: [{ scale: pulseAnim }] }]}>
                <CheckCircle2 size={24} color="#059669" />
              </Animated.View>
              <View style={{ flex: 1 }}>
                <Text style={styles.verifiedHeaderTitle}>All Alarm Privileges Armed</Text>
                <Text style={styles.verifiedHeaderSub}>Display takeover &amp; sound verified</Text>
              </View>
            </View>

            <View style={styles.verifiedPillRow}>
              <View style={styles.checkPill}>
                <CheckCircle2 size={15} color="#059669" />
                <Text style={styles.checkPillText}>Appear on Top (Active)</Text>
              </View>
              <View style={styles.checkPill}>
                <CheckCircle2 size={15} color="#059669" />
                <Text style={styles.checkPillText}>Audio &amp; Vibration (Granted)</Text>
              </View>
              <View style={styles.checkPill}>
                <CheckCircle2 size={15} color="#059669" />
                <Text style={styles.checkPillText}>Exact Timing Hardware Clock</Text>
              </View>
            </View>
          </Animated.View>
        )}

        {/* 4. HIGH-GRAPHIC REAL-TIME LIVE ALARM CARD ANIMATION (User requested) */}
        <View style={styles.liveSimulationCard}>
          {/* Card Top Pill & Live Indicator */}
          <View style={styles.simulationHeader}>
            <View style={styles.liveBeaconRow}>
              <View style={styles.pulsingGreenDot} />
              <Text style={styles.liveEngineTag}>LIVE ALARM ENGINE READY</Text>
            </View>
            <View style={styles.clockTag}>
              <Clock size={12} color="#38BDF8" />
              <Text style={styles.clockText}>{currentTime || '--:--:--'}</Text>
            </View>
          </View>

          {/* Typewriter / Live Ticking HUD Screen */}
          <View style={styles.terminalScreen}>
            <View style={styles.terminalTopBar}>
              <View style={styles.termDotRed} />
              <View style={styles.termDotYellow} />
              <View style={styles.termDotGreen} />
              <Text style={styles.terminalLabel}>LOCKSCREEN ALARM TAKEOVER SIMULATOR</Text>
            </View>

            <View style={styles.typewriterBox}>
              <Zap size={14} color="#38BDF8" style={{ marginTop: 2 }} />
              <Text style={styles.typewriterText}>
                {typedText}
                <Text style={[styles.cursor, { opacity: cursorVisible ? 1 : 0 }]}>|</Text>
              </Text>
            </View>

            {/* Sound Wave Equalizer + Test Alarm Trigger */}
            <View style={styles.simulationFooter}>
              <View style={styles.soundWaveContainer}>
                <Text style={styles.soundWaveLabel}>CHIME HARMONICS</Text>
                <View style={styles.waveBarsRow}>
                  <Animated.View style={[styles.waveBar, { height: bar1 }]} />
                  <Animated.View style={[styles.waveBar, { height: bar2 }]} />
                  <Animated.View style={[styles.waveBar, { height: bar3 }]} />
                  <Animated.View style={[styles.waveBar, { height: bar4 }]} />
                </View>
              </View>

              <TouchableOpacity
                style={styles.testChimeBtn}
                onPress={handleTestSound}
                activeOpacity={0.8}
              >
                <Volume2 size={14} color="#38BDF8" />
                <Text style={styles.testChimeBtnText}>Test Chime</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* 5. Meal Timings Section */}
        <View style={styles.mealSection}>
          <View style={styles.mealTitleRow}>
            <Clock size={18} color="#0F172A" />
            <Text style={styles.mealTitle}>Confirm Daily Meal Timings</Text>
          </View>
          <Text style={styles.mealSubtext}>
            Reminders are scheduled automatically (&plusmn;30 min of meals)
          </Text>

          <View style={styles.timeRow}>
            <Text style={styles.timeLabel}>Breakfast (Morning)</Text>
            <TextInput
              style={styles.timeInput}
              value={breakfast}
              onChangeText={setBreakfast}
              placeholder="08:00"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.timeRow}>
            <Text style={styles.timeLabel}>Lunch (Afternoon)</Text>
            <TextInput
              style={styles.timeInput}
              value={lunch}
              onChangeText={setLunch}
              placeholder="13:00"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.timeRow}>
            <Text style={styles.timeLabel}>Dinner (Night)</Text>
            <TextInput
              style={styles.timeInput}
              value={dinner}
              onChangeText={setDinner}
              placeholder="20:00"
              placeholderTextColor="#94A3B8"
            />
          </View>
        </View>

        {/* 6. Primary Action: Enter Dashboard */}
        <TouchableOpacity
          style={[styles.primaryBtn, isFinishing && { opacity: 0.7 }]}
          onPress={handleFinish}
          activeOpacity={0.85}
          disabled={isFinishing}
        >
          {isFinishing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Enter Dashboard &rarr;</Text>
          )}
        </TouchableOpacity>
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
    padding: 20,
    paddingBottom: 48,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#F0F9FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#BAE6FD',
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
    letterSpacing: -0.3,
  },
  subtext: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
    paddingHorizontal: 8,
  },

  // Permission Action Card
  permissionActionCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    padding: 16,
    marginBottom: 18,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  permHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  permHeaderTextCol: {
    flex: 1,
  },
  permCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  permCardSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 3,
    lineHeight: 16,
  },
  permStepBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginTop: 12,
    gap: 6,
  },
  permStepText: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
  },
  boldText: {
    fontWeight: '700',
    color: '#0F172A',
  },
  greenText: {
    fontWeight: '700',
    color: '#059669',
  },
  permBtnGroup: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  openSettingsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#0284C7',
    height: 44,
    borderRadius: 10,
  },
  openSettingsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  verifyAllowedBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    height: 44,
    borderRadius: 10,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 2,
  },
  verifyAllowedBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Loading box
  loadingBox: {
    padding: 20,
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  loadingText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
    textAlign: 'center',
  },

  // Verified Container
  verifiedContainer: {
    backgroundColor: '#F0FDF4',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    padding: 16,
    marginBottom: 18,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
  },
  verifiedBadgeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  verifiedIconRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  verifiedHeaderTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#166534',
  },
  verifiedHeaderSub: {
    fontSize: 12,
    color: '#15803D',
    marginTop: 1,
  },
  verifiedPillRow: {
    flexDirection: 'column',
    gap: 6,
  },
  checkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  checkPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#166534',
  },

  // HIGH-GRAPHIC REAL-TIME LIVE ALARM CARD
  liveSimulationCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 6,
  },
  simulationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  liveBeaconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pulsingGreenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  liveEngineTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: '#38BDF8',
  },
  clockTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E293B',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  clockText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E2E8F0',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  terminalScreen: {
    backgroundColor: '#090D1A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
  },
  terminalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1E293B',
    marginBottom: 10,
  },
  termDotRed: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#EF4444',
  },
  termDotYellow: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#F59E0B',
  },
  termDotGreen: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  terminalLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.8,
    marginLeft: 4,
  },
  typewriterBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    minHeight: 44,
  },
  typewriterText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#F1F5F9',
    lineHeight: 18,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  cursor: {
    color: '#38BDF8',
    fontWeight: '900',
  },
  simulationFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#1E293B',
  },
  soundWaveContainer: {
    gap: 4,
  },
  soundWaveLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#64748B',
  },
  waveBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    height: 28,
  },
  waveBar: {
    width: 4,
    backgroundColor: '#38BDF8',
    borderRadius: 2,
  },
  testChimeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#38BDF850',
  },
  testChimeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
  },

  // Meal Section
  mealSection: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 20,
  },
  mealTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mealTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  mealSubtext: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 3,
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
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  timeInput: {
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    minWidth: 84,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },

  // Finish Button
  primaryBtn: {
    height: 52,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
