import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Platform,
  SafeAreaView,
  Linking,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Bell,
  ShieldAlert,
  Clock,
  BatteryCharging,
  Sparkles,
  Utensils,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Smartphone,
  Play,
  RotateCcw,
} from 'lucide-react-native';
import * as Notifications from 'expo-notifications';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi } from '../src/services/student-api';
import { AuthService } from '../src/services/auth';
import { enableAudioAndNotifications } from '../src/services/sound-player';

type StepId = 1 | 2 | 3 | 4 | 5 | 6;

export default function SetupScreen() {
  const router = useRouter();

  // Current active step in the wizard (1 through 6)
  const [currentStep, setCurrentStep] = useState<StepId>(1);

  // Status flags for each step
  const [step1Done, setStep1Done] = useState(false);
  const [step2Done, setStep2Done] = useState(false);
  const [step3Done, setStep3Done] = useState(false);
  const [step4Done, setStep4Done] = useState(false);
  const [step5Done, setStep5Done] = useState(false);

  // Meal schedule inputs
  const [breakfast, setBreakfast] = useState('08:00');
  const [lunch, setLunch] = useState('13:00');
  const [dinner, setDinner] = useState('20:00');

  // Test countdown state for Step 5
  const [testCountdown, setTestCountdown] = useState<number | null>(null);
  const [hasTriggeredTest, setHasTriggeredTest] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Initial check on mount
  useEffect(() => {
    checkInitialPermissions();
  }, []);

  const checkInitialPermissions = async () => {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      if (status === 'granted') {
        setStep1Done(true);
      }
    } catch {}
  };

  // STEP 1: Request Notification Permission
  const handleRequestNotifications = async () => {
    try {
      await ReminderEngine.init();
      await enableAudioAndNotifications();
      const { status } = await Notifications.requestPermissionsAsync();
      if (status === 'granted') {
        setStep1Done(true);
        setCurrentStep(2);
      } else {
        Alert.alert(
          'Permission Required',
          'Notification permission is necessary so campus doctors can deliver medication alerts. Please enable it in Settings.',
          [
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
            { text: 'Cancel', style: 'cancel' },
          ]
        );
      }
    } catch (e) {
      console.warn('Step 1 error:', e);
      setStep1Done(true);
      setCurrentStep(2);
    }
  };

  // STEP 2: Open "Appear on Top" / Display Over Other Apps Settings
  const handleOpenOverlaySettings = async () => {
    if (Platform.OS === 'android') {
      try {
        await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION', [
          { key: 'data', value: 'package:edu.kiet.smartcare.student' },
        ]);
      } catch {
        try {
          await Linking.openURL('package:edu.kiet.smartcare.student');
        } catch {
          await Linking.openSettings();
        }
      }
    } else {
      await Linking.openSettings();
    }
  };

  const handleVerifyStep2 = () => {
    setStep2Done(true);
    setCurrentStep(3);
  };

  // STEP 3: Open Exact Alarms & Reminders Settings
  const handleOpenAlarmSettings = async () => {
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        if (notifee?.openAlarmPermissionSettings) {
          await notifee.openAlarmPermissionSettings();
          return;
        }
      } catch {}
      try {
        await Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', [
          { key: 'data', value: 'package:edu.kiet.smartcare.student' },
        ]);
      } catch {
        await Linking.openSettings();
      }
    } else {
      await Linking.openSettings();
    }
  };

  const handleVerifyStep3 = () => {
    setStep3Done(true);
    setCurrentStep(4);
  };

  // STEP 4: Battery Optimization / Sleep Exemption
  const handleOpenBatterySettings = async () => {
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        if (notifee?.openBatteryOptimizationSettings) {
          await notifee.openBatteryOptimizationSettings();
          return;
        }
      } catch {}
      try {
        await Linking.sendIntent('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', [
          { key: 'data', value: 'package:edu.kiet.smartcare.student' },
        ]);
      } catch {
        await Linking.openSettings();
      }
    } else {
      await Linking.openSettings();
    }
  };

  const handleVerifyStep4 = () => {
    setStep4Done(true);
    setCurrentStep(5);
  };

  // STEP 5: Live 5-Second Screen Wakeup Diagnostic Test
  const handleRunAlarmTest = async () => {
    setHasTriggeredTest(true);
    setTestCountdown(5);

    await ReminderEngine.triggerImmediateAlarmTest(5, 'Student');

    let count = 5;
    const timer = setInterval(() => {
      count -= 1;
      setTestCountdown(count);
      if (count <= 0) {
        clearInterval(timer);
        setTestCountdown(null);
      }
    }, 1000);
  };

  const handleConfirmAlarmWorked = () => {
    setStep5Done(true);
    setCurrentStep(6);
  };

  // STEP 6: Complete Setup & Enter Dashboard
  const handleCompleteSetup = async () => {
    setIsSubmitting(true);
    try {
      await ReminderEngine.init();
      await enableAudioAndNotifications();
      await StudentApi.updateMealTimes({ breakfast, lunch, dinner });
      const [doses, prof] = await Promise.all([
        StudentApi.getDoses(true),
        StudentApi.getProfile(true).catch(() => null),
      ]);
      await ReminderEngine.syncAndScheduleAll(doses, { breakfast, lunch, dinner }, prof);
      await AuthService.setSetupCompleted();
      router.replace('/(tabs)');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Top Header */}
        <View style={styles.header}>
          <Text style={styles.brandTitle}>SYSTEM SETUP &amp; PERMISSION ANALYZER</Text>
          <Text style={styles.title}>Configure Alarm Privileges</Text>
          <Text style={styles.subtext}>
            To ring on time and display full-screen medicine alerts even when your phone is locked, follow these steps in order.
          </Text>
        </View>

        {/* Step Progression Pills */}
        <View style={styles.stepperBar}>
          {[1, 2, 3, 4, 5, 6].map((s) => (
            <View
              key={s}
              style={[
                styles.stepDot,
                currentStep === s && styles.stepDotActive,
                (s === 1 && step1Done) ||
                (s === 2 && step2Done) ||
                (s === 3 && step3Done) ||
                (s === 4 && step4Done) ||
                (s === 5 && step5Done)
                  ? styles.stepDotCompleted
                  : null,
              ]}
            >
              <Text
                style={[
                  styles.stepDotText,
                  currentStep === s && styles.stepDotTextActive,
                  (s === 1 && step1Done) ||
                  (s === 2 && step2Done) ||
                  (s === 3 && step3Done) ||
                  (s === 4 && step4Done) ||
                  (s === 5 && step5Done)
                    ? styles.stepDotTextCompleted
                    : null,
                ]}
              >
                {s}
              </Text>
            </View>
          ))}
        </View>

        {/* ----------------- STEP 1: NOTIFICATIONS ----------------- */}
        <View style={[styles.card, currentStep === 1 && styles.cardActive]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconWrap, step1Done && styles.iconWrapDone]}>
              <Bell size={20} color={step1Done ? '#059669' : '#0284C7'} />
            </View>
            <View style={styles.cardTitleWrap}>
              <Text style={styles.stepNumber}>STEP 1</Text>
              <Text style={styles.cardTitle}>Notifications &amp; Chime Channel</Text>
            </View>
            {step1Done && (
              <View style={styles.doneBadge}>
                <CheckCircle2 size={16} color="#059669" />
                <Text style={styles.doneText}>Allowed</Text>
              </View>
            )}
          </View>

          <Text style={styles.cardDesc}>
            Enables high-priority alarm chimes and push alerts for campus prescriptions.
          </Text>

          {currentStep === 1 && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={handleRequestNotifications}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnText}>Allow Notifications [1-Tap]</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ----------------- STEP 2: APPEAR ON TOP (FULL-SCREEN TAKEOVER) ----------------- */}
        <View
          style={[
            styles.card,
            currentStep === 2 && styles.cardActive,
            !step1Done && styles.cardLocked,
          ]}
        >
          <View style={styles.cardHeader}>
            <View style={[styles.iconWrap, step2Done && styles.iconWrapDone]}>
              <Smartphone size={20} color={step2Done ? '#059669' : '#D97706'} />
            </View>
            <View style={styles.cardTitleWrap}>
              <Text style={styles.stepNumber}>STEP 2 (CRITICAL FOR LOCKSCREEN)</Text>
              <Text style={styles.cardTitle}>Appear on Top (Display over other apps)</Text>
            </View>
            {step2Done && (
              <View style={styles.doneBadge}>
                <CheckCircle2 size={16} color="#059669" />
                <Text style={styles.doneText}>Verified</Text>
              </View>
            )}
          </View>

          <View style={styles.alertBox}>
            <Text style={styles.alertText}>
              <Text style={{ fontWeight: '700' }}>Crucial for Samsung &amp; Android 14: </Text>
              Without &quot;Appear on top&quot;, Android blocks the medicine alarm from displaying on top of your lock screen.
            </Text>
          </View>

          <Text style={styles.instructionsText}>
            1. Tap the button below to open system settings.{'\n'}
            2. Find <Text style={{ fontWeight: '700' }}>KIET Smart Care</Text> in the list and toggle switch to <Text style={{ fontWeight: '700', color: '#059669' }}>ON</Text>.{'\n'}
            3. On Android 14, also check &quot;Full-screen notifications&quot; is Allowed.
          </Text>

          {currentStep === 2 && (
            <View style={styles.buttonStack}>
              <TouchableOpacity
                style={styles.settingsBtn}
                onPress={handleOpenOverlaySettings}
                activeOpacity={0.8}
              >
                <ExternalLink size={16} color="#0284C7" />
                <Text style={styles.settingsBtnText}>Open &quot;Appear on Top&quot; Settings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.verifyBtn}
                onPress={handleVerifyStep2}
                activeOpacity={0.8}
              >
                <Text style={styles.verifyBtnText}>I Have Enabled &quot;Appear on Top&quot; &rarr;</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* ----------------- STEP 3: EXACT ALARM TIMING ----------------- */}
        <View
          style={[
            styles.card,
            currentStep === 3 && styles.cardActive,
            !step2Done && styles.cardLocked,
          ]}
        >
          <View style={styles.cardHeader}>
            <View style={[styles.iconWrap, step3Done && styles.iconWrapDone]}>
              <Clock size={20} color={step3Done ? '#059669' : '#0284C7'} />
            </View>
            <View style={styles.cardTitleWrap}>
              <Text style={styles.stepNumber}>STEP 3</Text>
              <Text style={styles.cardTitle}>Alarms &amp; Reminders (Exact Timing)</Text>
            </View>
            {step3Done && (
              <View style={styles.doneBadge}>
                <CheckCircle2 size={16} color="#059669" />
                <Text style={styles.doneText}>Verified</Text>
              </View>
            )}
          </View>

          <Text style={styles.cardDesc}>
            Allows KIET Smart Care to schedule exact-second alarms even when your phone is in deep sleep (Doze mode).
          </Text>

          {currentStep === 3 && (
            <View style={styles.buttonStack}>
              <TouchableOpacity
                style={styles.settingsBtn}
                onPress={handleOpenAlarmSettings}
                activeOpacity={0.8}
              >
                <ExternalLink size={16} color="#0284C7" />
                <Text style={styles.settingsBtnText}>Open &quot;Alarms &amp; Reminders&quot; Settings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.verifyBtn}
                onPress={handleVerifyStep3}
                activeOpacity={0.8}
              >
                <Text style={styles.verifyBtnText}>I Have Enabled Exact Alarms &rarr;</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* ----------------- STEP 4: BATTERY OPTIMIZATION ----------------- */}
        <View
          style={[
            styles.card,
            currentStep === 4 && styles.cardActive,
            !step3Done && styles.cardLocked,
          ]}
        >
          <View style={styles.cardHeader}>
            <View style={[styles.iconWrap, step4Done && styles.iconWrapDone]}>
              <BatteryCharging size={20} color={step4Done ? '#059669' : '#0284C7'} />
            </View>
            <View style={styles.cardTitleWrap}>
              <Text style={styles.stepNumber}>STEP 4</Text>
              <Text style={styles.cardTitle}>Background Battery Exemption</Text>
            </View>
            {step4Done && (
              <View style={styles.doneBadge}>
                <CheckCircle2 size={16} color="#059669" />
                <Text style={styles.doneText}>Verified</Text>
              </View>
            )}
          </View>

          <Text style={styles.cardDesc}>
            Prevents Samsung One UI and Android from putting KIET Smart Care to sleep when the screen is turned off.
          </Text>

          {currentStep === 4 && (
            <View style={styles.buttonStack}>
              <TouchableOpacity
                style={styles.settingsBtn}
                onPress={handleOpenBatterySettings}
                activeOpacity={0.8}
              >
                <ExternalLink size={16} color="#0284C7" />
                <Text style={styles.settingsBtnText}>Set Battery to &quot;Unrestricted&quot;</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.verifyBtn}
                onPress={handleVerifyStep4}
                activeOpacity={0.8}
              >
                <Text style={styles.verifyBtnText}>I Have Set Unrestricted Battery &rarr;</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* ----------------- STEP 5: LIVE 5S WAKEUP TEST ----------------- */}
        <View
          style={[
            styles.card,
            currentStep === 5 && styles.cardActive,
            !step4Done && styles.cardLocked,
          ]}
        >
          <View style={styles.cardHeader}>
            <View style={[styles.iconWrap, step5Done && styles.iconWrapDone]}>
              <Sparkles size={20} color={step5Done ? '#059669' : '#0284C7'} />
            </View>
            <View style={styles.cardTitleWrap}>
              <Text style={styles.stepNumber}>STEP 5 (DIAGNOSTIC)</Text>
              <Text style={styles.cardTitle}>Live 5-Second Screen Wakeup Test</Text>
            </View>
            {step5Done && (
              <View style={styles.doneBadge}>
                <CheckCircle2 size={16} color="#059669" />
                <Text style={styles.doneText}>Passed</Text>
              </View>
            )}
          </View>

          <Text style={styles.cardDesc}>
            Tap below and <Text style={{ fontWeight: '700' }}>lock your phone immediately</Text>. In 5 seconds, your phone will ring and wake up the screen with the full alarm UI.
          </Text>

          {currentStep === 5 && (
            <View style={styles.buttonStack}>
              {testCountdown !== null ? (
                <View style={styles.countdownBox}>
                  <Text style={styles.countdownTitle}>Lock your phone now!</Text>
                  <Text style={styles.countdownNumber}>{testCountdown}s</Text>
                  <Text style={styles.countdownSub}>Screen will turn ON at 0</Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={handleRunAlarmTest}
                  activeOpacity={0.8}
                >
                  <Play size={16} color="#FFFFFF" />
                  <Text style={styles.actionBtnText}>
                    {hasTriggeredTest ? 'Re-run 5s Alarm Test' : 'Run 5-Second Alarm Test'}
                  </Text>
                </TouchableOpacity>
              )}

              {hasTriggeredTest && testCountdown === null && (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.confirmPrompt}>Did the alarm ring and wake up your screen?</Text>
                  <TouchableOpacity
                    style={styles.successConfirmBtn}
                    onPress={handleConfirmAlarmWorked}
                    activeOpacity={0.8}
                  >
                    <CheckCircle2 size={18} color="#FFFFFF" />
                    <Text style={styles.successConfirmText}>Yes, Worked Perfectly!</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={handleRunAlarmTest}
                    activeOpacity={0.8}
                  >
                    <RotateCcw size={14} color="#555555" />
                    <Text style={styles.retryText}>Didn&apos;t wake screen? Retry Test</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </View>

        {/* ----------------- STEP 6: MEAL SCHEDULE & FINISH ----------------- */}
        <View
          style={[
            styles.card,
            currentStep === 6 && styles.cardActive,
            !step5Done && styles.cardLocked,
          ]}
        >
          <View style={styles.cardHeader}>
            <View style={styles.iconWrap}>
              <Utensils size={20} color="#0284C7" />
            </View>
            <View style={styles.cardTitleWrap}>
              <Text style={styles.stepNumber}>STEP 6</Text>
              <Text style={styles.cardTitle}>Your Daily Meal Schedule</Text>
            </View>
          </View>

          <Text style={styles.cardDesc}>
            Used to schedule medicine reminders automatically (&plusmn;30 minutes).
          </Text>

          {currentStep === 6 && (
            <>
              <View style={styles.scheduleBox}>
                <View style={styles.row}>
                  <View>
                    <Text style={styles.rowLabel}>Breakfast</Text>
                    <Text style={styles.rowSub}>Morning medication</Text>
                  </View>
                  <TextInput
                    style={styles.timeInput}
                    value={breakfast}
                    onChangeText={setBreakfast}
                    placeholder="08:00"
                  />
                </View>

                <View style={styles.row}>
                  <View>
                    <Text style={styles.rowLabel}>Lunch</Text>
                    <Text style={styles.rowSub}>Afternoon medication</Text>
                  </View>
                  <TextInput
                    style={styles.timeInput}
                    value={lunch}
                    onChangeText={setLunch}
                    placeholder="13:00"
                  />
                </View>

                <View style={styles.row}>
                  <View>
                    <Text style={styles.rowLabel}>Dinner</Text>
                    <Text style={styles.rowSub}>Night medication</Text>
                  </View>
                  <TextInput
                    style={styles.timeInput}
                    value={dinner}
                    onChangeText={setDinner}
                    placeholder="20:00"
                  />
                </View>
              </View>

              <TouchableOpacity
                style={styles.finalSubmitBtn}
                onPress={handleCompleteSetup}
                disabled={isSubmitting}
                activeOpacity={0.8}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.finalSubmitText}>Complete Setup &amp; Enter Dashboard &rarr;</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 60,
  },
  header: {
    marginBottom: 20,
  },
  brandTitle: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '700',
    color: '#0284C7',
    marginBottom: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  subtext: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 6,
    lineHeight: 18,
  },
  stepperBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  stepDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepDotActive: {
    backgroundColor: '#0284C7',
  },
  stepDotCompleted: {
    backgroundColor: '#059669',
  },
  stepDotText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  stepDotTextActive: {
    color: '#FFFFFF',
  },
  stepDotTextCompleted: {
    color: '#FFFFFF',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardActive: {
    borderColor: '#0284C7',
    borderWidth: 2,
    shadowColor: '#0284C7',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  cardLocked: {
    opacity: 0.5,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  iconWrapDone: {
    backgroundColor: '#DCFCE7',
  },
  cardTitleWrap: {
    flex: 1,
  },
  stepNumber: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#0284C7',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 1,
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  doneText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  cardDesc: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  alertBox: {
    backgroundColor: '#FEF3C7',
    borderLeftWidth: 4,
    borderLeftColor: '#D97706',
    padding: 10,
    borderRadius: 6,
    marginVertical: 10,
  },
  alertText: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
  },
  instructionsText: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 18,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 8,
    marginVertical: 10,
  },
  buttonStack: {
    marginTop: 14,
    gap: 8,
  },
  actionBtn: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  settingsBtn: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#0284C7',
    backgroundColor: '#F0F9FF',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  settingsBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0284C7',
  },
  verifyBtn: {
    height: 44,
    borderRadius: 10,
    backgroundColor: '#0284C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  verifyBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  countdownBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  countdownTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FEF08A',
  },
  countdownNumber: {
    fontSize: 36,
    fontWeight: '900',
    color: '#FFFFFF',
    marginVertical: 4,
  },
  countdownSub: {
    fontSize: 12,
    color: '#94A3B8',
  },
  confirmPrompt: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  successConfirmBtn: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#059669',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  successConfirmText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  retryBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  scheduleBox: {
    marginTop: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  rowSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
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
    borderColor: '#E2E8F0',
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
  },
  finalSubmitBtn: {
    height: 52,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  finalSubmitText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
