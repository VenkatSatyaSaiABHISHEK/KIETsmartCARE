import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  AppState,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Volume2, Clock, LogOut, Pill } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AuthService } from '../../src/services/auth';
import { NextDoseCard } from '../../src/components/NextDoseCard';
import { RecoveryCard } from '../../src/components/RecoveryCard';
import { TodayTimeline } from '../../src/components/TodayTimeline';
import { HomeSkeletonLoader } from '../../src/components/SkeletonLoader';
import { AlarmTakeoverModal } from '../../src/components/AlarmTakeoverModal';
import { StudentApi } from '../../src/services/student-api';
import { ReminderEngine } from '../../src/services/reminder-engine';
import {
  playAlarmChime,
  startContinuousAlarm,
  stopAlarm,
  enableAudioAndNotifications,
} from '../../src/services/sound-player';
import {
  DoseScheduleRecord,
  PrescriptionRecord,
  RecoveryInquiry,
  StudentProfileData,
} from '../../src/types/student';

export default function StudentHomeScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [doses, setDoses] = useState<DoseScheduleRecord[]>([]);
  const [sosMedicines, setSosMedicines] = useState<PrescriptionRecord['medicines']>([]);
  const [recoveryInquiry, setRecoveryInquiry] = useState<RecoveryInquiry | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [soundTested, setSoundTested] = useState(false);
  const [currentClockTime, setCurrentClockTime] = useState(new Date());
  const [activeAlarmDose, setActiveAlarmDose] = useState<DoseScheduleRecord | null>(null);

  // Track already sounded/answered doses to avoid repeat ringing or poll overwrite
  const alarmedDoseIdsRef = useRef<Set<string>>(new Set());
  const answeredStatusRef = useRef<Map<string, 'taken' | 'taken_late' | 'not_taken'>>(new Map());
  const dosesRef = useRef<DoseScheduleRecord[]>([]);

  // Ticking 1-second live clock for precision watch synchronization
  useEffect(() => {
    const clockTimer = setInterval(() => {
      const nowDate = new Date();
      setCurrentClockTime(nowDate);

      // Check if next scheduled dose hit 00:00:00 (due now)
      const curDoses = dosesRef.current;
      for (const d of curDoses) {
        if ((d.status === 'scheduled' || d.status === 'unconfirmed') && !alarmedDoseIdsRef.current.has(d.id)) {
          if (isDoseDueNow(d)) {
            alarmedDoseIdsRef.current.add(d.id);
            setActiveAlarmDose(d);
            startContinuousAlarm().catch(() => {});
            break;
          }
        }
      }
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  // Keep ref up to date on each state change
  useEffect(() => {
    dosesRef.current = doses;
  }, [doses]);

  /**
   * High-Precision Strict Timing Gate:
   * A dose CANNOT trigger if current clock is earlier than scheduled time (diffMs < 0).
   * It only triggers when: 0 <= (now - scheduledTime) <= 90 seconds.
   */
  const isDoseDueNow = (dose: DoseScheduleRecord): boolean => {
    if (dose.status !== 'scheduled' && dose.status !== 'unconfirmed') return false;
    let doseTimeMs = 0;
    if (dose.scheduled_at) {
      doseTimeMs = new Date(dose.scheduled_at).getTime();
    } else if (dose.time || dose.scheduled_time) {
      const raw = (dose.time || dose.scheduled_time || '').replace(/[^0-9:]/g, '');
      const parts = raw.split(':').map(Number);
      if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        const d = new Date();
        d.setHours(parts[0], parts[1], 0, 0);
        doseTimeMs = d.getTime();
      }
    }
    if (!doseTimeMs || isNaN(doseTimeMs)) return false;

    const now = Date.now();
    const diffMs = now - doseTimeMs;
    // Strict second-precision check:
    // If diffMs < 0 (even by 1 ms), IT IS IN THE FUTURE -> NEVER TRIGGER!
    // If diffMs > 90 seconds, it is elapsed and handled in timeline
    return diffMs >= 0 && diffMs <= 90 * 1000;
  };

  const loadStudentData = async (forceFresh = false) => {
    try {
      const [prof, dList, rec, prescriptionsList] = await Promise.all([
        StudentApi.getProfile(forceFresh).catch(() => null),
        StudentApi.getDoses(forceFresh).catch(() => []),
        StudentApi.getRecoveryInquiry().catch(() => null),
        StudentApi.getPrescriptions(forceFresh).catch(() => []),
      ]);
      if (prof) setProfile(prof);
      if (dList) {
        setDoses(dList);
        dosesRef.current = dList;
      }
      setRecoveryInquiry(rec);
      const activeSos = (prescriptionsList || [])
        .filter((p) => p.is_active)
        .flatMap((p) => p.medicines || [])
        .filter((m) => m.is_sos || m.dose?.toUpperCase().includes('SOS'));
      setSosMedicines(activeSos);

      // Auto-schedule local notifications with Android system triggers immediately
      if (dList && dList.length > 0 && prof) {
        ReminderEngine.syncAndScheduleAll(dList, prof.meal_times, prof).catch(() => {});
      }

      return { prof, dList };
    } finally {
      setIsLoading(false);
    }
  };



  useEffect(() => {
    loadStudentData();

    // High-speed 2.5-second background sync: catches live doctor prescriptions immediately
    const pollInterval = setInterval(async () => {
      try {
        const freshDoses = await StudentApi.getDoses();
        const mergedDoses = freshDoses.map((d) => {
          const localAns = answeredStatusRef.current.get(d.id);
          return localAns && (d.status === 'scheduled' || d.status === 'unconfirmed')
            ? { ...d, status: localAns }
            : d;
        });
        const prevKey = dosesRef.current.map((d) => `${d.id}-${d.status}-${d.scheduled_at || d.time}`).join(';');
        const freshKey = mergedDoses.map((d) => `${d.id}-${d.status}-${d.scheduled_at || d.time}`).join(';');

        setDoses(mergedDoses);
        dosesRef.current = mergedDoses;

        if (prevKey !== freshKey) {
          const curProf = await StudentApi.getProfile();
          ReminderEngine.syncAndScheduleAll(mergedDoses, curProf?.meal_times, curProf).catch(() => {});
        }
      } catch (err) {
        console.warn('Dose check error:', err);
      }
    }, 2500);

    const subNotif = Notifications.addNotificationResponseReceivedListener((response) => {
      const data: any = response?.notification?.request?.content?.data;
      if (data?.type === 'NEW_PRESCRIPTION') {
        loadStudentData(true);
        return;
      }
      const target =
        dosesRef.current.find((d) => d.id === data?.doseId) ||
        dosesRef.current.find((d) => d.status === 'scheduled' || d.status === 'unconfirmed') ||
        null;
      if (target) {
        setActiveAlarmDose(target);
        startContinuousAlarm().catch(() => {});
      }
    });

    return () => {
      clearInterval(pollInterval);
      subNotif.remove();
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const res = await loadStudentData(true);
      if (res?.prof && res?.dList) {
        await ReminderEngine.syncAndScheduleAll(res.dList, res.prof.meal_times, res.prof);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleTestSound = async () => {
    await enableAudioAndNotifications();
    const previewDose: DoseScheduleRecord = nextDose || {
      id: 'test_alarm_preview',
      prescription_id: 'test',
      medicine_name: 'Sample Medicine',
      dose: '1 tablet',
      tablets: 1,
      time: liveWatchTimeStr,
      scheduled_time: liveWatchTimeStr,
      scheduled_at: new Date().toISOString(),
      meal_slot: 'morning',
      slot: 'morning',
      meal_relation: 'after',
      status: 'scheduled',
    };
    setActiveAlarmDose(previewDose);
    await startContinuousAlarm();
    setSoundTested(true);
  };

  const handleSignOut = async () => {
    await stopAlarm().catch(() => {});
    await AuthService.logout();
    router.replace('/login');
  };

  // Find next upcoming scheduled/unconfirmed dose
  const nextDose = doses.find((d) => d.status === 'scheduled' || d.status === 'unconfirmed') || null;

  const handleAnswerDose = async (
    doseId: string,
    status: 'taken' | 'taken_late' | 'not_taken'
  ) => {
    stopAlarm();

    // Identify target dose and all sibling doses due at the exact same meal/time slot
    const targetDose = doses.find((d) => d.id === doseId);
    const relatedDoses = targetDose
      ? doses.filter(
          (d) =>
            (d.status === 'scheduled' || d.status === 'unconfirmed') &&
            (d.id === doseId ||
              (d.scheduled_at && d.scheduled_at === targetDose.scheduled_at) ||
              ((d.time || d.scheduled_time) && (d.time || d.scheduled_time) === (targetDose.time || targetDose.scheduled_time)))
        )
      : [];

    const dosesToRecord = relatedDoses.length > 0 ? relatedDoses : targetDose ? [targetDose] : [];

    // Mark as alarmed & answered locally so 1-second loop & 2.5s poll never revert them
    dosesToRecord.forEach((d) => {
      alarmedDoseIdsRef.current.add(d.id);
      answeredStatusRef.current.set(d.id, status);
    });

    // Optimistically update UI for all sibling doses together
    setDoses((prev) =>
      prev.map((d) =>
        dosesToRecord.some((td) => td.id === d.id) ? { ...d, status } : d
      )
    );

    // Submit answers for all sibling doses in parallel
    await Promise.all(
      dosesToRecord.map((d) => StudentApi.submitDoseAnswer(d.id, status))
    );
    await Promise.all(
      dosesToRecord.map((d) => ReminderEngine.recordDoseResponse(d.id, status))
    );

    await loadStudentData(true);
  };

  const handleSnooze = (doseId: string) => {
    stopAlarm();

    // Remove from alarmed IDs so it re-triggers in 5 minutes
    setTimeout(() => {
      alarmedDoseIdsRef.current.delete(doseId);
    }, 5 * 60 * 1000);
  };

  const handleDismiss = () => {
    stopAlarm();
  };

  const handleAnswerRecovery = async (response: 'better' | 'same' | 'worse') => {
    if (recoveryInquiry) {
      await StudentApi.submitRecoveryResponse(recoveryInquiry.id, response);
      await loadStudentData(true);
    }
  };

  const firstName = profile?.full_name ? profile.full_name.split(' ')[0] : 'Student';
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const liveWatchTimeStr = currentClockTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        }
      >
        {isLoading ? (
          <HomeSkeletonLoader />
        ) : (
          <>
            {/* Header Section with Audio Test Pill & Live Device Watch */}
            <View style={styles.header}>
              <View style={styles.headerTop}>
                <Text style={styles.greetingTitle}>Hello, {firstName}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.soundPill, soundTested && styles.soundPillActive]}
                    onPress={handleTestSound}
                    activeOpacity={0.8}
                  >
                    <Volume2 size={14} color={soundTested ? '#059669' : '#0284C7'} />
                    <Text style={[styles.soundPillText, soundTested && styles.soundPillTextActive]}>
                      {soundTested ? 'Alarm Tested \u2713' : 'Test Alarm'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.soundPill, { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}
                    onPress={handleSignOut}
                    activeOpacity={0.8}
                  >
                    <LogOut size={13} color="#475569" />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.headerSubRow}>
                <Text style={styles.dateSubtext}>{todayFormatted}</Text>
                <View style={styles.liveClockBadge}>
                  <Clock size={12} color="#0284C7" />
                  <Text style={styles.liveClockText}>Live: {liveWatchTimeStr}</Text>
                </View>
              </View>
            </View>

            {/* 2. Main Action Cards */}
            <View style={styles.cardSection}>
              {recoveryInquiry && (
                <RecoveryCard
                  inquiry={recoveryInquiry}
                  onAnswer={handleAnswerRecovery}
                />
              )}

              <NextDoseCard
                dose={nextDose}
                allTodayDoses={doses}
                onAnswerDose={handleAnswerDose}
              />
            </View>

            {/* 3. Today's Schedule Timeline (Divided by Meal Sessions) */}
            <View style={styles.scheduleSection}>
              <Text style={styles.sectionHeading}>TODAY&apos;S SCHEDULE</Text>
              <TodayTimeline doses={doses} onAnswerDose={handleAnswerDose} />
            </View>

            {/* 4. As-Needed (SOS) Medicines — calm neutral display, no alarm, no red light */}
            {sosMedicines.length > 0 && (
              <View style={styles.scheduleSection}>
                <Text style={styles.sectionHeading}>AS NEEDED (SOS)</Text>
                <View style={styles.sosListCard}>
                  {sosMedicines.map((med, idx) => (
                    <View
                      key={`${med.name}-${idx}`}
                      style={[styles.sosRow, idx > 0 && styles.sosRowBorder]}
                    >
                      <View style={styles.sosIconBox}>
                        <Pill size={15} color="#475569" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sosMedName}>{med.name}</Text>
                        <Text style={styles.sosMedMeta}>
                          {med.dose} &bull; {med.meal_relation === 'after' ? 'After food' : 'Before food'}
                        </Text>
                      </View>
                      <View style={styles.sosBadge}>
                        <Text style={styles.sosBadgeText}>In need</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>

      <AlarmTakeoverModal
        dose={activeAlarmDose}
        allDueDoses={activeAlarmDose ? [activeAlarmDose] : []}
        allTodayDoses={doses}
        profile={profile}
        visible={Boolean(activeAlarmDose)}
        onTakeDose={(doseId, status) => {
          const id = Array.isArray(doseId) ? doseId[0] : doseId;
          setActiveAlarmDose(null);
          if (id === 'test_alarm_preview') {
            stopAlarm();
            return;
          }
          handleAnswerDose(id, status);
        }}
        onNotTaken={(doseId) => {
          const id = Array.isArray(doseId) ? doseId[0] : doseId;
          setActiveAlarmDose(null);
          if (id === 'test_alarm_preview') {
            stopAlarm();
            return;
          }
          handleAnswerDose(id, 'not_taken');
        }}
        onDismiss={() => {
          setActiveAlarmDose(null);
          handleDismiss();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  scrollContent: {
    paddingBottom: 90,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  brandTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#0284C7',
  },
  soundPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  soundPillActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  soundPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
  },
  soundPillTextActive: {
    color: '#059669',
  },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#121212',
    letterSpacing: -0.3,
  },
  dateSubtext: {
    fontSize: 13,
    color: '#555555',
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  liveClockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E0F2FE',
  },
  liveClockText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#0284C7',
  },
  cardSection: {
    paddingHorizontal: 20,
    marginTop: 12,
  },
  scheduleSection: {
    marginTop: 16,
    paddingHorizontal: 20,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#555555',
    marginBottom: 12,
  },
  emptySchedule: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyScheduleText: {
    fontSize: 13,
    color: '#555555',
  },
  scheduleList: {
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
    minHeight: 52,
  },
  timeCol: {
    width: 72,
  },
  timeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#121212',
  },
  slotSubtext: {
    fontSize: 11,
    color: '#555555',
    textTransform: 'capitalize',
  },
  medCol: {
    flex: 1,
    paddingHorizontal: 8,
  },
  medText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#121212',
  },
  doseSubtext: {
    fontSize: 12,
    color: '#555555',
  },
  statusCol: {
    alignItems: 'flex-end',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sosListCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 14,
  },
  sosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
  },
  sosRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  sosIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosMedName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F1B33',
  },
  sosMedMeta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  sosBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sosBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
});
