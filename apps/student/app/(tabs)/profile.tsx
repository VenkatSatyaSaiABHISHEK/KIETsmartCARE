import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  Linking,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  User,
  Phone,
  LogOut,
  Clock,
  Volume2,
  VolumeX,
  Play,
  Square,
  Check,
  CheckCircle2,
  Sparkles,
  Bell,
  Mic,
  Radio,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Settings,
} from 'lucide-react-native';
import { StudentApi } from '../../src/services/student-api';
import { AuthService } from '../../src/services/auth';
import { StudentProfileData } from '../../src/types/student';
import { ReminderEngine } from '../../src/services/reminder-engine';
import {
  SOUND_OPTIONS,
  SoundTheme,
  SoundOption,
  getSelectedSoundTheme,
  setSelectedSoundTheme,
  previewSound,
  stopPreviewSound,
} from '../../src/services/sound-player';
import { formatTime12h } from '../../src/constants/shared';
import Constants from 'expo-constants';

export default function ProfileScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [breakfast, setBreakfast] = useState('08:00');
  const [lunch, setLunch] = useState('13:00');
  const [dinner, setDinner] = useState('20:00');
  const [isSavingMeals, setIsSavingMeals] = useState(false);
  const [mealSaveSuccess, setMealSaveSuccess] = useState(false);

  const [activeTheme, setActiveTheme] = useState<SoundTheme>(getSelectedSoundTheme());
  const [previewingTheme, setPreviewingTheme] = useState<SoundTheme | null>(null);
  const [isTestingAlarm, setIsTestingAlarm] = useState(false);

  const contacts = [
    { label: 'Campus Health Clinic', role: 'OPD Desk & Triage', phone: '+91-120-2983555' },
    { label: 'Campus OPD Doctor', role: 'Medical Officer On Duty', phone: '+91-9876543211' },
    { label: 'Health Officer', role: 'Compliance & Student Welfare', phone: '+91-9876543210' },
  ];

  useEffect(() => {
    async function load() {
      const data = await StudentApi.getProfile(true);
      setProfile(data);
      if (data?.meal_times) {
        setBreakfast(data.meal_times.breakfast || '08:00');
        setLunch(data.meal_times.lunch || '13:00');
        setDinner(data.meal_times.dinner || '20:00');
      }
      setActiveTheme(getSelectedSoundTheme());
    }
    load();

    return () => {
      stopPreviewSound();
    };
  }, []);

  const handleSelectSoundTheme = async (theme: SoundTheme) => {
    setActiveTheme(theme);
    await setSelectedSoundTheme(theme);
    await ReminderEngine.init();
    try {
      const doses = await StudentApi.getDoses();
      if (doses && doses.length > 0) {
        await ReminderEngine.syncAndScheduleAll(doses, { breakfast, lunch, dinner }, profile);
      }
    } catch {}
  };

  const handleTogglePreview = async (theme: SoundTheme) => {
    if (previewingTheme === theme) {
      await stopPreviewSound();
      setPreviewingTheme(null);
    } else {
      await stopPreviewSound();
      setPreviewingTheme(theme);
      await previewSound(theme);
      // Auto-clear previewing state after 4 seconds
      setTimeout(() => {
        setPreviewingTheme((curr) => (curr === theme ? null : curr));
      }, 4200);
    }
  };

  const handleSaveMealTimes = async () => {
    setIsSavingMeals(true);
    try {
      await StudentApi.updateMealTimes({ breakfast, lunch, dinner });
      const doses = await StudentApi.getDoses(true);
      await ReminderEngine.syncAndScheduleAll(doses, { breakfast, lunch, dinner }, profile);
      setMealSaveSuccess(true);
      setTimeout(() => setMealSaveSuccess(false), 2400);
    } catch {
      Alert.alert('Error', 'Failed to update meal timings. Please try again.');
    } finally {
      setIsSavingMeals(false);
    }
  };

  const handleTestWakeupAlarm = async () => {
    setIsTestingAlarm(true);
    await ReminderEngine.triggerImmediateAlarmTest(5, profile?.full_name || 'Student');
    Alert.alert(
      'Wakeup Alarm Scheduled (5s)',
      'Lock your phone now or press Home! In 5 seconds, your display will wake up with the full-screen medicine takeover and your loud alarm tone.',
      [{ text: 'Got it, locking phone' }]
    );
    setTimeout(() => setIsTestingAlarm(false), 5500);
  };

  const getAppPackage = () => {
    return Constants.appOwnership === 'expo'
      ? 'host.exp.exponent'
      : (Constants.expoConfig?.android?.package || 'edu.kiet.smartcare.student');
  };

  const handleOpenAppInfo = async () => {
    try {
      await Linking.openSettings();
    } catch {
      Alert.alert('Settings', 'Please open Android Settings > Apps > KIET Smart Care.');
    }
  };

  const handleOpenExactAlarmSettings = async () => {
    if (Platform.OS === 'android') {
      try {
        const pkg = getAppPackage();
        await Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', [
          { key: 'data', value: `package:${pkg}` },
        ]);
        return;
      } catch {}
    }
    await handleOpenAppInfo();
  };

  const handleOpenOverlaySettings = async () => {
    if (Platform.OS === 'android') {
      try {
        const pkg = getAppPackage();
        await Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION', [
          { key: 'data', value: `package:${pkg}` },
        ]);
        return;
      } catch {}
    }
    await handleOpenAppInfo();
  };

  const handleDial = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => {
      Alert.alert('Helpline Number', phone);
    });
  };

  const handleLogout = async () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out from your student account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await AuthService.logout();
          router.replace('/login');
        },
      },
    ]);
  };

  const renderSoundIcon = (iconName: string, isSelected: boolean) => {
    const color = isSelected ? '#0284C7' : '#64748B';
    const size = 18;
    switch (iconName) {
      case 'Radio':
        return <Radio size={size} color={color} />;
      case 'Volume2':
        return <Volume2 size={size} color={color} />;
      case 'Mic':
        return <Mic size={size} color={color} />;
      case 'Sparkles':
        return <Sparkles size={size} color={color} />;
      case 'Bell':
      default:
        return <Bell size={size} color={color} />;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* =========================================================================
            1. IDENTITY CARD: EXECUTIVE CLOUD HEADER
        ========================================================================= */}
        <View style={styles.identityCard}>
          <View style={styles.avatarRing}>
            <View style={styles.avatarInner}>
              <User size={28} color="#0284C7" />
            </View>
          </View>

          <View style={styles.identityDetails}>
            <View style={styles.nameRow}>
              <Text style={styles.studentName} numberOfLines={1}>
                {profile?.full_name || 'Student'}
              </Text>
              <View style={styles.verifiedDotBadge}>
                <View style={styles.pulsingGreenDot} />
                <Text style={styles.verifiedText}>Active</Text>
              </View>
            </View>

            <View style={styles.chipsRow}>
              <View style={styles.chipMono}>
                <Text style={styles.chipMonoText}>{profile?.roll_number || 'KIET-STUDENT'}</Text>
              </View>
              <View style={styles.chipSecondary}>
                <Text style={styles.chipSecondaryText}>
                  {profile?.department || 'CSE'} &bull; Year {profile?.year || 1}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* =========================================================================
            2. SOUND LAB: HIGH-DECIBEL AUDIO SETTINGS
        ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>HIGH-DECIBEL ALARM AUDIO</Text>
          <Text style={styles.sectionSubtitle}>
            Engineered high-frequency tones designed to wake students across noisy dormitories
          </Text>
        </View>

        <View style={styles.cardContainer}>
          {SOUND_OPTIONS.map((option, idx) => {
            const isSelected = activeTheme === option.id;
            const isPreviewing = previewingTheme === option.id;
            const isLast = idx === SOUND_OPTIONS.length - 1;

            return (
              <TouchableOpacity
                key={option.id}
                style={[
                  styles.soundRow,
                  isSelected && styles.soundRowActive,
                  !isLast && styles.borderDivider,
                ]}
                onPress={() => handleSelectSoundTheme(option.id)}
                activeOpacity={0.7}
              >
                {/* Radio selection circle */}
                <View style={[styles.radioCircle, isSelected && styles.radioCircleActive]}>
                  {isSelected && <View style={styles.radioDot} />}
                </View>

                {/* Sound Info */}
                <View style={styles.soundInfoCol}>
                  <View style={styles.soundTitleRow}>
                    <Text style={[styles.soundTitle, isSelected && styles.soundTitleActive]}>
                      {option.title}
                    </Text>
                    {option.badge && (
                      <View
                        style={[
                          styles.badgePill,
                          option.badge === 'RECOMMENDED' && styles.badgePillEmerald,
                          option.badge === 'EXTRA LOUD' && styles.badgePillAmber,
                          option.badge === 'VOICE' && styles.badgePillSky,
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            option.badge === 'RECOMMENDED' && styles.badgeTextEmerald,
                            option.badge === 'EXTRA LOUD' && styles.badgeTextAmber,
                            option.badge === 'VOICE' && styles.badgeTextSky,
                          ]}
                        >
                          {option.badge}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.soundDesc}>{option.subtitle}</Text>
                </View>

                {/* Preview Audition Button */}
                <TouchableOpacity
                  style={[styles.previewBtn, isPreviewing && styles.previewBtnPlaying]}
                  onPress={() => handleTogglePreview(option.id)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  activeOpacity={0.7}
                >
                  {isPreviewing ? (
                    <Square size={13} color="#FFFFFF" fill="#FFFFFF" />
                  ) : (
                    <Play size={13} color="#0284C7" fill="#0284C7" />
                  )}
                  <Text style={[styles.previewBtnText, isPreviewing && styles.previewBtnTextPlaying]}>
                    {isPreviewing ? 'Stop' : 'Play'}
                  </Text>
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}

          {/* Test 5s Wakeup Alarm Button */}
          <View style={styles.testWakeupBox}>
            <TouchableOpacity
              style={styles.testWakeupBtn}
              onPress={handleTestWakeupAlarm}
              disabled={isTestingAlarm}
              activeOpacity={0.85}
            >
              {isTestingAlarm ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Volume2 size={16} color="#FFFFFF" />
              )}
              <Text style={styles.testWakeupBtnText}>
                {isTestingAlarm ? 'Triggering Alarm in 5s...' : 'Test 5-Second Wakeup Alarm'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.testWakeupHint}>
              Locks your screen &amp; verifies full-screen alarm volume and display takeover
            </Text>
          </View>
        </View>

        {/* =========================================================================
            3. SCHEDULE TIMINGS: DAILY MEAL SCHEDULE
        ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>DAILY MEAL SCHEDULE</Text>
          <Text style={styles.sectionSubtitle}>
            Prescription dose reminders automatically schedule around your daily meals
          </Text>
        </View>

        <View style={styles.cardContainer}>
          {/* Breakfast */}
          <View style={[styles.mealTimingRow, styles.borderDivider]}>
            <View style={styles.mealLeftCol}>
              <View style={styles.mealIconTag}>
                <Clock size={16} color="#0284C7" />
              </View>
              <View>
                <Text style={styles.mealName}>Breakfast</Text>
                <Text style={styles.mealFormattedTime}>{formatTime12h(breakfast)}</Text>
              </View>
            </View>
            <TextInput
              style={styles.mealTimeInput}
              value={breakfast}
              onChangeText={setBreakfast}
              placeholder="08:00"
              placeholderTextColor="#94A3B8"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>

          {/* Lunch */}
          <View style={[styles.mealTimingRow, styles.borderDivider]}>
            <View style={styles.mealLeftCol}>
              <View style={styles.mealIconTag}>
                <Clock size={16} color="#0284C7" />
              </View>
              <View>
                <Text style={styles.mealName}>Lunch</Text>
                <Text style={styles.mealFormattedTime}>{formatTime12h(lunch)}</Text>
              </View>
            </View>
            <TextInput
              style={styles.mealTimeInput}
              value={lunch}
              onChangeText={setLunch}
              placeholder="13:00"
              placeholderTextColor="#94A3B8"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>

          {/* Dinner */}
          <View style={styles.mealTimingRow}>
            <View style={styles.mealLeftCol}>
              <View style={styles.mealIconTag}>
                <Clock size={16} color="#0284C7" />
              </View>
              <View>
                <Text style={styles.mealName}>Dinner</Text>
                <Text style={styles.mealFormattedTime}>{formatTime12h(dinner)}</Text>
              </View>
            </View>
            <TextInput
              style={styles.mealTimeInput}
              value={dinner}
              onChangeText={setDinner}
              placeholder="20:00"
              placeholderTextColor="#94A3B8"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>

          {/* Save Button */}
          <View style={styles.mealSaveFooter}>
            <TouchableOpacity
              style={[styles.saveMealBtn, mealSaveSuccess && styles.saveMealBtnSuccess]}
              onPress={handleSaveMealTimes}
              disabled={isSavingMeals}
              activeOpacity={0.85}
            >
              {isSavingMeals ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : mealSaveSuccess ? (
                <Check size={16} color="#FFFFFF" />
              ) : (
                <Clock size={16} color="#FFFFFF" />
              )}
              <Text style={styles.saveMealBtnText}>
                {isSavingMeals
                  ? 'Saving Timings...'
                  : mealSaveSuccess
                  ? 'Timings Saved & Synced!'
                  : 'Save Schedule Changes'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* =========================================================================
            4. SYSTEM PERMISSIONS & DIAGNOSTICS
        ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>DEVICE PRIVILEGES &amp; HEALTH</Text>
          <Text style={styles.sectionSubtitle}>
            Hardware permissions ensuring alarms wake up screen and fire with exact second precision
          </Text>
        </View>

        <View style={styles.cardContainer}>
          {/* Appear on top */}
          <TouchableOpacity
            style={[styles.privilegeRow, styles.borderDivider]}
            onPress={handleOpenOverlaySettings}
            activeOpacity={0.7}
          >
            <View style={styles.privilegeIconBox}>
              <ShieldCheck size={18} color="#0284C7" />
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={styles.privilegeTitle}>Appear on top (Lockscreen Takeover)</Text>
              <Text style={styles.privilegeSub}>Allows medicine screen to wake phone when locked</Text>
            </View>
            <ExternalLink size={16} color="#94A3B8" />
          </TouchableOpacity>

          {/* Exact Alarms */}
          <TouchableOpacity
            style={[styles.privilegeRow, styles.borderDivider]}
            onPress={handleOpenExactAlarmSettings}
            activeOpacity={0.7}
          >
            <View style={styles.privilegeIconBox}>
              <Clock size={18} color="#059669" />
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={styles.privilegeTitle}>Exact Hardware Alarm Timing</Text>
              <Text style={styles.privilegeSub}>Bypasses Android battery-saver delay</Text>
            </View>
            <ExternalLink size={16} color="#94A3B8" />
          </TouchableOpacity>

          {/* Diagnostic Setup Wizard Link */}
          <TouchableOpacity
            style={styles.privilegeRow}
            onPress={() => router.push('/setup')}
            activeOpacity={0.7}
          >
            <View style={styles.privilegeIconBox}>
              <Settings size={18} color="#7C3AED" />
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={styles.privilegeTitle}>System Verification Wizard</Text>
              <Text style={styles.privilegeSub}>Re-run automated device diagnostics &amp; live ticker</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* =========================================================================
            5. EMERGENCY MEDICAL DIRECTORY
        ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>CAMPUS MEDICAL HELPLINE</Text>
          <Text style={styles.sectionSubtitle}>
            Direct priority contacts for health emergencies &amp; prescription queries
          </Text>
        </View>

        <View style={styles.cardContainer}>
          {contacts.map((c, idx) => {
            const isLast = idx === contacts.length - 1;
            return (
              <TouchableOpacity
                key={c.phone}
                style={[styles.helplineRow, !isLast && styles.borderDivider]}
                onPress={() => handleDial(c.phone)}
                activeOpacity={0.7}
              >
                <View style={styles.helplineIconBox}>
                  <Phone size={17} color="#0284C7" />
                </View>
                <View style={styles.helplineInfoCol}>
                  <Text style={styles.helplineName}>{c.label}</Text>
                  <Text style={styles.helplineRole}>{c.role}</Text>
                  <Text style={styles.helplinePhone}>{c.phone}</Text>
                </View>
                <View style={styles.callBadge}>
                  <Text style={styles.callBadgeText}>Call Now</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* =========================================================================
            6. ACCOUNT ACTIONS & FOOTER
        ========================================================================= */}
        <View style={styles.footerContainer}>
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
            <LogOut size={16} color="#DC2626" />
            <Text style={styles.logoutBtnText}>Sign Out of KIET Smart Care</Text>
          </TouchableOpacity>

          <Text style={styles.buildInfoText}>
            KIET Smart Care &bull; Institutional Medical Adherence Platform &bull; v2.4
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 24 : 16,
    paddingBottom: 48,
  },

  // 1. Identity Card
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  avatarRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#F0F9FF',
    borderWidth: 2,
    borderColor: '#BAE6FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  avatarInner: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  identityDetails: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  studentName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
    marginRight: 8,
    letterSpacing: -0.3,
  },
  verifiedDotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  pulsingGreenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipMono: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipMonoText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  chipSecondary: {
    backgroundColor: '#F8FAFC',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  chipSecondaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },

  // Section Headers
  sectionHeaderRow: {
    marginBottom: 10,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: '#475569',
    textTransform: 'uppercase',
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 17,
  },

  // Base Card Container
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 24,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  borderDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },

  // Sound Rows
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  soundRowActive: {
    backgroundColor: '#F0F9FF',
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioCircleActive: {
    borderColor: '#0284C7',
    backgroundColor: '#FFFFFF',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0284C7',
  },
  soundInfoCol: {
    flex: 1,
  },
  soundTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 3,
  },
  soundTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  soundTitleActive: {
    fontWeight: '700',
    color: '#0369A1',
  },
  badgePill: {
    paddingVertical: 1,
    paddingHorizontal: 6,
    borderRadius: 4,
    backgroundColor: '#F1F5F9',
  },
  badgePillEmerald: {
    backgroundColor: '#D1FAE5',
  },
  badgePillAmber: {
    backgroundColor: '#FEF3C7',
  },
  badgePillSky: {
    backgroundColor: '#E0F2FE',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#475569',
  },
  badgeTextEmerald: {
    color: '#065F46',
  },
  badgeTextAmber: {
    color: '#92400E',
  },
  badgeTextSky: {
    color: '#0369A1',
  },
  soundDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  previewBtnPlaying: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  previewBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
  },
  previewBtnTextPlaying: {
    color: '#FFFFFF',
  },

  // Test Wakeup Box
  testWakeupBox: {
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    alignItems: 'center',
  },
  testWakeupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    height: 46,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  testWakeupBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  testWakeupHint: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 8,
    textAlign: 'center',
  },

  // Meal Timings Rows
  mealTimingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  mealLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mealIconTag: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F0F9FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  mealName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  mealFormattedTime: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  mealTimeInput: {
    fontSize: 15,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    minWidth: 84,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
  },
  mealSaveFooter: {
    padding: 14,
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  saveMealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    height: 44,
    backgroundColor: '#0284C7',
    borderRadius: 10,
  },
  saveMealBtnSuccess: {
    backgroundColor: '#059669',
  },
  saveMealBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Privileges Rows
  privilegeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  privilegeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  privilegeInfoCol: {
    flex: 1,
  },
  privilegeTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  privilegeSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },

  // Helpline Rows
  helplineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  helplineIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  helplineInfoCol: {
    flex: 1,
  },
  helplineName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  helplineRole: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  helplinePhone: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
    color: '#0284C7',
    marginTop: 2,
  },
  callBadge: {
    backgroundColor: '#0284C7',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  callBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Footer & Logout
  footerContainer: {
    marginTop: 8,
    alignItems: 'center',
    gap: 14,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    height: 48,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#DC2626',
  },
  buildInfoText: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
  },
});
