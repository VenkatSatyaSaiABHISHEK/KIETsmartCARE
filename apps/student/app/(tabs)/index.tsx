import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  RefreshControl,
  SafeAreaView,
  TouchableOpacity,
  AppState,
  Platform,
} from 'react-native';
import { Volume2, Clock } from 'lucide-react-native';
import { NextDoseCard } from '../../src/components/NextDoseCard';
import { RecoveryCard } from '../../src/components/RecoveryCard';
import { TodayTimeline } from '../../src/components/TodayTimeline';
import { HomeSkeletonLoader } from '../../src/components/SkeletonLoader';
import { AlarmTakeoverModal } from '../../src/components/AlarmTakeoverModal';
import * as Notifications from 'expo-notifications';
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
  RecoveryInquiry,
  StudentProfileData,
} from '../../src/types/student';

export default function StudentHomeScreen() {
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [doses, setDoses] = useState<DoseScheduleRecord[]>([]);
  const [recoveryInquiry, setRecoveryInquiry] = useState<RecoveryInquiry | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [activeAlarmDose, setActiveAlarmDose] = useState<DoseScheduleRecord | null>(null);
  const [soundTested, setSoundTested] = useState(false);
  const [currentClockTime, setCurrentClockTime] = useState(new Date());

  // Track already sounded doses to avoid repeat ringing
  const alarmedDoseIdsRef = useRef<Set<string>>(new Set());
  const dosesRef = useRef<DoseScheduleRecord[]>([]);

  // Ticking 1-second live clock for precision watch synchronization
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setCurrentClockTime(new Date());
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
      const [prof, dList, rec] = await Promise.all([
        StudentApi.getProfile(forceFresh),
        StudentApi.getDoses(forceFresh),
        StudentApi.getRecoveryInquiry(),
      ]);
      setProfile(prof);
      setDoses(dList);
      dosesRef.current = dList;
      setRecoveryInquiry(rec);

      // Auto-schedule local notifications with Android system triggers immediately
      if (dList && dList.length > 0 && prof) {
        ReminderEngine.syncAndScheduleAll(dList, prof.meal_times, prof).catch(() => {});
      }

      return { prof, dList };
    } finally {
      setIsLoading(false);
    }
  };

  // Check upcoming doses against current time and trigger continuous alarm
  const checkDueAlarms = (doseList: DoseScheduleRecord[]) => {
    for (const dose of doseList) {
      if (isDoseDueNow(dose) && !alarmedDoseIdsRef.current.has(dose.id)) {
        alarmedDoseIdsRef.current.add(dose.id);
        setActiveAlarmDose(dose);
        startContinuousAlarm();
        break;
      }
    }
  };

  // Stop continuous audio loop if user leaves the app (presses Home / app switch)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        stopAlarm();
        setActiveAlarmDose(null);
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    loadStudentData().then((res) => {
      if (res?.dList) checkDueAlarms(res.dList);
    });

    // Handle user tapping notifications or interactive action buttons from lock screen / notification drawer
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      const targetDoseId = data?.doseId as string | undefined;
      const actionId = response.actionIdentifier;

      if (actionId === 'taken' && targetDoseId) {
        handleAnswerDose(targetDoseId, 'taken');
      } else if (actionId === 'taken_late' && targetDoseId) {
        handleAnswerDose(targetDoseId, 'taken_late');
      } else if (actionId === 'not_taken' && targetDoseId) {
        handleAnswerDose(targetDoseId, 'not_taken');
      } else if (targetDoseId) {
        // Tapped directly on notification banner -> only show full takeover if currently due
        const targetDose = dosesRef.current.find((d) => d.id === targetDoseId);
        if (targetDose && isDoseDueNow(targetDose)) {
          setActiveAlarmDose(targetDose);
          startContinuousAlarm();
        }
      }
    });

    // Handle foreground arrival of scheduled alarm notification
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const targetDoseId = notification.request.content.data?.doseId as string | undefined;
      if (!targetDoseId) return;
      const targetDose = dosesRef.current.find((d) => d.id === targetDoseId);
      if (targetDose && isDoseDueNow(targetDose)) {
        setActiveAlarmDose(targetDose);
        startContinuousAlarm();
      }
    });

    // Handle Notifee Full-Screen lockscreen alarm wakeup
    let unsubscribeNotifee: (() => void) | null = null;
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        if (notifee) {
          notifee.getInitialNotification().then((initial: any) => {
            const doseId = initial?.notification?.data?.doseId;
            if (doseId) {
              const target = dosesRef.current.find((d) => d.id === doseId);
              if (target && isDoseDueNow(target)) {
                setActiveAlarmDose(target);
                startContinuousAlarm();
              }
            }
          });
          unsubscribeNotifee = notifee.onForegroundEvent(({ detail }: any) => {
            const doseId = detail.notification?.data?.doseId;
            if (doseId) {
              const target = dosesRef.current.find((d) => d.id === doseId);
              if (target && isDoseDueNow(target)) {
                setActiveAlarmDose(target);
                startContinuousAlarm();
              }
            }
          });
        }
      } catch {}
    }

    // 1. High-precision 1-second clock: checks current second against target alarm time with ZERO lag
    const clockInterval = setInterval(() => {
      checkDueAlarms(dosesRef.current);
    }, 1000);

    // 2. High-speed 2.5-second background sync: catches live doctor prescriptions immediately
    const pollInterval = setInterval(async () => {
      try {
        const freshDoses = await StudentApi.getDoses();
        const prevKey = dosesRef.current.map((d) => `${d.id}-${d.status}-${d.scheduled_at || d.time}`).join(';');
        const freshKey = freshDoses.map((d) => `${d.id}-${d.status}-${d.scheduled_at || d.time}`).join(';');

        setDoses(freshDoses);
        dosesRef.current = freshDoses;
        checkDueAlarms(freshDoses);

        if (prevKey !== freshKey) {
          const curProf = await StudentApi.getProfile();
          ReminderEngine.syncAndScheduleAll(freshDoses, curProf.meal_times, curProf).catch(() => {});
        }
      } catch (err) {
        console.warn('Dose check error:', err);
      }
    }, 2500);

    return () => {
      responseSub.remove();
      receivedSub.remove();
      if (unsubscribeNotifee) unsubscribeNotifee();
      clearInterval(clockInterval);
      clearInterval(pollInterval);
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const res = await loadStudentData(true);
      if (res?.dList) checkDueAlarms(res.dList);
      if (res?.prof && res?.dList) {
        await ReminderEngine.syncAndScheduleAll(res.dList, res.prof.meal_times, res.prof);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleTestSound = async () => {
    await enableAudioAndNotifications();
    await playAlarmChime();
    setSoundTested(true);
  };

  // Find next upcoming scheduled/unconfirmed dose
  const nextDose = doses.find((d) => d.status === 'scheduled' || d.status === 'unconfirmed') || null;

  const handleAnswerDose = async (
    doseId: string,
    status: 'taken' | 'taken_late' | 'not_taken'
  ) => {
    stopAlarm();
    setActiveAlarmDose(null);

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

    // Mark as alarmed locally so 1-second loop never re-triggers them
    dosesToRecord.forEach((d) => alarmedDoseIdsRef.current.add(d.id));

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

    await loadStudentData();
  };

  const handleSnooze = (doseId: string) => {
    stopAlarm();
    setActiveAlarmDose(null);

    // Remove from alarmed IDs so it re-triggers in 5 minutes
    setTimeout(() => {
      alarmedDoseIdsRef.current.delete(doseId);
    }, 5 * 60 * 1000);
  };

  const handleDismiss = () => {
    stopAlarm();
    setActiveAlarmDose(null);
  };

  const handleAnswerRecovery = async (response: 'better' | 'same' | 'worse') => {
    if (recoveryInquiry) {
      await StudentApi.submitRecoveryResponse(recoveryInquiry.id, response);
      await loadStudentData();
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
      {/* 1. Full-Screen Alarm Takeover (Exact Match to Reference Image) */}
      <AlarmTakeoverModal
        visible={Boolean(activeAlarmDose)}
        dose={activeAlarmDose}
        allDueDoses={doses.filter(
          (d) =>
            (d.status === 'scheduled' || d.status === 'unconfirmed') &&
            (d.scheduled_at === activeAlarmDose?.scheduled_at ||
              d.time === activeAlarmDose?.time ||
              d.scheduled_time === activeAlarmDose?.scheduled_time)
        )}
        allTodayDoses={doses}
        profile={profile}
        onTakeDose={handleAnswerDose}
        onNotTaken={(doseId) => handleAnswerDose(doseId, 'not_taken')}
        onDismiss={handleDismiss}
      />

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
                <TouchableOpacity
                  style={[styles.soundPill, soundTested && styles.soundPillActive]}
                  onPress={handleTestSound}
                  activeOpacity={0.8}
                >
                  <Volume2 size={14} color={soundTested ? '#059669' : '#0284C7'} />
                  <Text style={[styles.soundPillText, soundTested && styles.soundPillTextActive]}>
                    {soundTested ? 'Sound Verified \u2713' : 'Test Sound \uD83D\uDD0A'}
                  </Text>
                </TouchableOpacity>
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
          </>
        )}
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
});
