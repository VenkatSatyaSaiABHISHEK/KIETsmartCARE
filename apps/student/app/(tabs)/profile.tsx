import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Platform,
  Linking,
  Alert,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import {
  User,
  Phone,
  LogOut,
  Clock,
  Check,
  Bell,
  ExternalLink,
  FileText,
  ShieldCheck,
  Trash2,
  X,
  ChevronRight,
} from 'lucide-react-native';
import { StudentApi, getApiBaseUrl } from '../../src/services/student-api';
import { AuthService } from '../../src/services/auth';
import { StudentProfileData } from '../../src/types/student';
import { ReminderEngine } from '../../src/services/reminder-engine';
import { formatTime12h } from '../../src/constants/shared';

export default function ProfileScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [breakfast, setBreakfast] = useState('08:00');
  const [lunch, setLunch] = useState('13:00');
  const [dinner, setDinner] = useState('20:00');
  const [isSavingMeals, setIsSavingMeals] = useState(false);
  const [mealSaveSuccess, setMealSaveSuccess] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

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
    }
    load();
  }, []);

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

  const handleOpenAppInfo = async () => {
    try {
      await Linking.openSettings();
    } catch {
      Alert.alert('Settings', 'Please open Android Settings > Apps > KIET Smart Care.');
    }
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

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your student app account, meal preferences, and scheduled reminders. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: async () => {
            setIsDeletingAccount(true);
            try {
              const res = await fetch(`${getApiBaseUrl()}/api/student/delete-account`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  student_id: profile?.id,
                  roll_number: profile?.roll_number,
                }),
              });
              if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err?.error || 'Could not delete account.');
              }
              if (Platform.OS !== 'web') {
                await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
              }
              await AuthService.logout();
              router.replace('/login');
            } catch (e: any) {
              Alert.alert('Error', e?.message || 'Failed to delete account. Please try again.');
            } finally {
              setIsDeletingAccount(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.pageHeader}>
          <Text style={styles.pageEyebrow}>STUDENT ACCOUNT</Text>
          <Text style={styles.pageTitle}>Profile &amp; Preferences</Text>
        </View>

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
            2. SCHEDULE TIMINGS: DAILY MEAL SCHEDULE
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
            3. NOTIFICATIONS
        ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>NOTIFICATIONS</Text>
          <Text style={styles.sectionSubtitle}>
            Scheduled medicine reminders with Taken and Not Taken actions
          </Text>
        </View>

        <View style={styles.cardContainer}>
          <TouchableOpacity
            style={styles.privilegeRow}
            onPress={handleOpenAppInfo}
            activeOpacity={0.7}
          >
            <View style={styles.privilegeIconBox}>
              <Bell size={18} color="#0284C7" />
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={styles.privilegeTitle}>Notification Settings</Text>
              <Text style={styles.privilegeSub}>Manage system notification permissions for reminders</Text>
            </View>
            <ExternalLink size={16} color="#94A3B8" />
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
            6. LEGAL & ACCOUNT
        ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionEyebrow}>LEGAL &amp; ACCOUNT</Text>
          <Text style={styles.sectionSubtitle}>
            Privacy disclosures, terms of use, and account management
          </Text>
        </View>

        <View style={styles.cardContainer}>
          <TouchableOpacity
            style={[styles.privilegeRow, styles.borderDivider]}
            onPress={() => setLegalModal('privacy')}
            activeOpacity={0.7}
          >
            <View style={styles.privilegeIconBox}>
              <ShieldCheck size={18} color="#0284C7" />
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={styles.privilegeTitle}>Privacy Policy</Text>
              <Text style={styles.privilegeSub}>How your health and reminder data is protected</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.privilegeRow, styles.borderDivider]}
            onPress={() => setLegalModal('terms')}
            activeOpacity={0.7}
          >
            <View style={styles.privilegeIconBox}>
              <FileText size={18} color="#0F172A" />
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={styles.privilegeTitle}>Terms &amp; Conditions</Text>
              <Text style={styles.privilegeSub}>Institutional clinic usage &amp; medical disclaimer</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.privilegeRow}
            onPress={handleDeleteAccount}
            disabled={isDeletingAccount}
            activeOpacity={0.7}
          >
            <View style={[styles.privilegeIconBox, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
              {isDeletingAccount ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <Trash2 size={18} color="#DC2626" />
              )}
            </View>
            <View style={styles.privilegeInfoCol}>
              <Text style={[styles.privilegeTitle, { color: '#DC2626' }]}>Delete Account</Text>
              <Text style={styles.privilegeSub}>Permanently remove your account &amp; personal data</Text>
            </View>
            <ChevronRight size={18} color="#FCA5A5" />
          </TouchableOpacity>
        </View>

        {/* =========================================================================
            7. ACCOUNT ACTIONS & FOOTER
        ========================================================================= */}
        <View style={styles.footerContainer}>
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
            <LogOut size={16} color="#DC2626" />
            <Text style={styles.logoutBtnText}>Sign Out of KIET Smart Care</Text>
          </TouchableOpacity>

          <Text style={styles.buildInfoText}>
            KIET Smart Care &bull; Institutional Medical Adherence Platform &bull; v1.0
          </Text>
        </View>
      </ScrollView>

      {/* In-App Legal Document Modal */}
      <Modal
        visible={legalModal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLegalModal(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {legalModal === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
            </Text>
            <TouchableOpacity onPress={() => setLegalModal(null)} style={styles.modalCloseBtn}>
              <X size={20} color="#0F172A" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            {legalModal === 'privacy' ? (
              <>
                <Text style={styles.modalHeading}>1. Data Collected</Text>
                <Text style={styles.modalText}>
                  KIET Health Care collects your student name, roll number, branch, year, meal schedule, prescribed medicines from the Campus OPD Doctor, and dose confirmation responses (Taken, Taken Late, Not Taken).
                </Text>
                <Text style={styles.modalHeading}>2. How Data Is Used</Text>
                <Text style={styles.modalText}>
                  Your data is used exclusively to schedule medicine reminder notifications and support follow-up care by the Campus Health Clinic. Data is never sold or shared with advertisers or third parties.
                </Text>
                <Text style={styles.modalHeading}>3. Security &amp; Deletion</Text>
                <Text style={styles.modalText}>
                  All records are encrypted in transit and protected by Row Level Security. You can delete your account anytime from Profile &rarr; Delete Account.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.modalHeading}>1. Medical Disclaimer</Text>
                <Text style={styles.modalText}>
                  KIET Health Care is a medication reminder and clinic follow-up tool. It does not diagnose medical conditions or recommend medicines. Always follow your Campus OPD Doctor&apos;s instructions.
                </Text>
                <Text style={styles.modalHeading}>2. Missed Dose Safety</Text>
                <Text style={styles.modalText}>
                  Never double up on a missed dose. If you feel worse or experience side effects, contact the Campus OPD Doctor or Campus Medical Helpline immediately.
                </Text>
                <Text style={styles.modalHeading}>3. Notifications</Text>
                <Text style={styles.modalText}>
                  Dose reminders depend on device notification permissions. For emergencies, call the Campus Medical Helpline directly.
                </Text>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
    paddingTop: 16,
    paddingBottom: 32,
  },
  pageHeader: {
    marginBottom: 16,
  },
  pageEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
    letterSpacing: 1,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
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
  modalSafe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: 20,
    gap: 10,
  },
  modalHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 10,
  },
  modalText: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
});
