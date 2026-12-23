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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Clock, LogOut, Pill, Download } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import { Linking } from 'react-native';
import { AuthService } from '../../src/services/auth';
import { NextDoseCard } from '../../src/components/NextDoseCard';
import { RecoveryCard } from '../../src/components/RecoveryCard';
import { TodayTimeline } from '../../src/components/TodayTimeline';
import { HomeSkeletonLoader } from '../../src/components/SkeletonLoader';
import { StudentApi, getApiBaseUrl } from '../../src/services/student-api';
import { ReminderEngine } from '../../src/services/reminder-engine';
import {
  DoseScheduleRecord,
  PrescriptionRecord,
  RecoveryInquiry,
  StudentProfileData,
} from '../../src/types/student';

function LiveClockBadge() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const str = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return (
    <View style={styles.liveClockBadge}>
      <Clock size={12} color="#0284C7" />
      <Text style={styles.liveClockText}>Live: {str}</Text>
    </View>
  );
}

export default function StudentHomeScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [doses, setDoses] = useState<DoseScheduleRecord[]>([]);
  const [activeRxCount, setActiveRxCount] = useState<number>(0);
  const [sosMedicines, setSosMedicines] = useState<PrescriptionRecord['medicines']>([]);
  const [recoveryInquiry, setRecoveryInquiry] = useState<RecoveryInquiry | null>(null);
  const [updateInfo, setUpdateInfo] = useState<{
    latest_version: string;
    apk_url: string;
    release_notes?: string;
  } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Track answered doses to avoid poll overwrite
  const answeredStatusRef = useRef<Map<string, 'taken' | 'taken_late' | 'not_taken'>>(new Map());
  const dosesRef = useRef<DoseScheduleRecord[]>([]);
  const pushRegisteredRef = useRef(false);

  // Check once per launch if a newer APK update is published via /api/student/app-version
  useEffect(() => {
    if (Platform.OS === 'web') return;
    fetch(`${getApiBaseUrl()}/api/student/app-version`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.latest_version_code || !data?.apk_url) return;
        const currentCode =
          Number(Application.nativeBuildVersion) ||
          Number(Constants.expoConfig?.android?.versionCode) ||
          2;
        if (Number(data.latest_version_code) > currentCode) {
          setUpdateInfo({
            latest_version: data.latest_version || 'New',
            apk_url: data.apk_url,
            release_notes: data.release_notes,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Register FCM/Expo Push Token automatically on Home mount so closed-app wakes work
  useEffect(() => {
    if (Platform.OS === 'web' || pushRegisteredRef.current || !profile?.roll_number) return;
    pushRegisteredRef.current = true;
    (async () => {
      try {
        await ReminderEngine.init();
        const projectId = Constants.expoConfig?.extra?.eas?.projectId;
        const tokenData = await Notifications.getExpoPushTokenAsync(
          projectId ? { projectId } : undefined
        );
        if (tokenData?.data) {
          await fetch(`${getApiBaseUrl()}/api/student/alarms`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              roll_number: profile.roll_number,
              expo_push_token: tokenData.data,
              platform: Platform.OS,
            }),
          }).catch(() => {});
        }
      } catch {}
    })();
  }, [profile?.roll_number]);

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
    let keepSkeletonUntilFresh = false;
    try {
      const bundle = await StudentApi.getDashboardBundle(forceFresh);
      if (bundle.profile) setProfile(bundle.profile);
      if (bundle.doses) {
        setDoses(bundle.doses);
        dosesRef.current = bundle.doses;
      }
      setRecoveryInquiry(bundle.recoveryInquiry);
      const activePrescriptions = (bundle.prescriptions || []).filter((p) => p.is_active);
      setActiveRxCount(activePrescriptions.length);
      const activeSos = activePrescriptions
        .flatMap((p) => p.medicines || [])
        .filter((m) => m.is_sos || m.dose?.toUpperCase().includes('SOS'));
      setSosMedicines(activeSos);

      if (bundle.doses && bundle.doses.length > 0 && bundle.profile) {
        ReminderEngine.syncAndScheduleAll(bundle.doses, bundle.profile.meal_times, bundle.profile).catch(() => {});
      }

      const hasCachedContent = Boolean(
        bundle.fromCache &&
          bundle.profile &&
          ((bundle.doses && bundle.doses.length > 0) ||
            (bundle.prescriptions && bundle.prescriptions.some((p) => p.is_active)))
      );

      // If served from cache on initial open, quietly refresh in background; keep skeleton if cache had no active schedule
      if (bundle.fromCache && !forceFresh) {
        if (hasCachedContent) {
          setIsLoading(false);
        } else {
          keepSkeletonUntilFresh = true;
        }
        StudentApi.getDashboardBundle(true)
          .then((fresh) => {
            if (fresh.profile) setProfile(fresh.profile);
            if (fresh.doses) {
              setDoses(fresh.doses);
              dosesRef.current = fresh.doses;
            }
            setRecoveryInquiry(fresh.recoveryInquiry);
            const freshActiveRx = (fresh.prescriptions || []).filter((p) => p.is_active);
            setActiveRxCount(freshActiveRx.length);
            const freshSos = freshActiveRx
              .flatMap((p) => p.medicines || [])
              .filter((m) => m.is_sos || m.dose?.toUpperCase().includes('SOS'));
            setSosMedicines(freshSos);
            if (fresh.doses && fresh.doses.length > 0 && fresh.profile) {
              ReminderEngine.syncAndScheduleAll(fresh.doses, fresh.profile.meal_times, fresh.profile).catch(() => {});
            }
            const activeRx = (fresh.prescriptions || []).find((p) => p.is_active);
            if (activeRx && fresh.profile?.roll_number) {
              const rxKey = `KIET_LAST_NOTIFIED_RX_${fresh.profile.roll_number.toUpperCase()}`;
              AsyncStorage.getItem(rxKey).then((prevId) => {
                if (prevId !== activeRx.id) {
                  AsyncStorage.setItem(rxKey, activeRx.id).catch(() => {});
                  const medNames = (activeRx.medicines || []).map((m) => m.name).filter(Boolean).join(', ') || 'Prescribed tablets';
                  const maxDays = Math.max(...(activeRx.medicines || []).map((m) => m.duration_days || 1), 1);
                  ReminderEngine.sendNewPrescriptionNotification(medNames, maxDays).catch(() => {});
                }
              }).catch(() => {});
            }
          })
          .catch(() => {})
          .finally(() => setIsLoading(false));
      } else if (!bundle.fromCache) {
        const activeRx = (bundle.prescriptions || []).find((p) => p.is_active);
        if (activeRx && bundle.profile?.roll_number) {
          const rxKey = `KIET_LAST_NOTIFIED_RX_${bundle.profile.roll_number.toUpperCase()}`;
          AsyncStorage.getItem(rxKey).then((prevId) => {
            if (prevId !== activeRx.id) {
              AsyncStorage.setItem(rxKey, activeRx.id).catch(() => {});
              const medNames = (activeRx.medicines || []).map((m) => m.name).filter(Boolean).join(', ') || 'Prescribed tablets';
              const maxDays = Math.max(...(activeRx.medicines || []).map((m) => m.duration_days || 1), 1);
              ReminderEngine.sendNewPrescriptionNotification(medNames, maxDays).catch(() => {});
            }
          }).catch(() => {});
        }
      }

      return { prof: bundle.profile, dList: bundle.doses };
    } finally {
      if (!keepSkeletonUntilFresh) {
        setIsLoading(false);
      }
    }
  };



  useEffect(() => {
    loadStudentData();

    // Calm 15-second background sync: catches live doctor prescriptions without UI stutter
    const pollInterval = setInterval(async () => {
      try {
        const freshBundle = await StudentApi.getDashboardBundle(true);
        const freshDoses = freshBundle.doses || [];
        const mergedDoses = freshDoses.map((d) => {
          const localAns = answeredStatusRef.current.get(d.id);
          return localAns && (d.status === 'scheduled' || d.status === 'unconfirmed')
            ? { ...d, status: localAns }
            : d;
        });
        const prevKey = dosesRef.current.map((d) => `${d.id}-${d.status}-${d.scheduled_at || d.time}`).join(';');
        const freshKey = mergedDoses.map((d) => `${d.id}-${d.status}-${d.scheduled_at || d.time}`).join(';');

        if (prevKey !== freshKey) {
          setDoses(mergedDoses);
          dosesRef.current = mergedDoses;
          if (freshBundle.profile) {
            ReminderEngine.syncAndScheduleAll(mergedDoses, freshBundle.profile.meal_times, freshBundle.profile).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('Dose check error:', err);
      }
    }, 15000);

    const subNotif = Notifications.addNotificationResponseReceivedListener((response) => {
      const data: any = response?.notification?.request?.content?.data;
      if (data?.type === 'NEW_PRESCRIPTION') {
        loadStudentData(true);
        return;
      }
      const actionId = response?.actionIdentifier;
      const target =
        dosesRef.current.find((d) => d.id === data?.doseId) ||
        dosesRef.current.find((d) => d.status === 'scheduled' || d.status === 'unconfirmed') ||
        null;
      if (
        target &&
        (actionId === Notifications.DEFAULT_ACTION_IDENTIFIER ||
          actionId === 'taken' ||
          actionId === 'mark_taken' ||
          actionId === 'not_taken')
      ) {
        handleAnswerDose(target.id, actionId === 'not_taken' ? 'not_taken' : 'taken');
      }
    });

    let unsubNotifee: (() => void) | null = null;
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        const { EventType } = require('@notifee/react-native');
        if (notifee) {
          // Handle cold-launch tap when app was closed and opened by tapping a notification
          notifee.getInitialNotification().then((initial: any) => {
            const data = initial?.notification?.data || {};
            const actionId = initial?.pressAction?.id;
            const isDoseReminder =
              data.type === 'PRIMARY_REMINDER' || data.type === 'FOLLOWUP_REMINDER';
            const doseId =
              (typeof data.doseId === 'string' && data.doseId) ||
              (typeof data.doseIds === 'string' ? data.doseIds.split(',')[0] : '');
            if (isDoseReminder && doseId) {
              handleAnswerDose(doseId, actionId === 'not_taken' ? 'not_taken' : 'taken');
            }
          }).catch(() => {});

          unsubNotifee = notifee.onForegroundEvent(({ type, detail }: any) => {
            const { notification, pressAction } = detail || {};
            const data = notification?.data || {};
            const isDoseReminder =
              data.type === 'PRIMARY_REMINDER' || data.type === 'FOLLOWUP_REMINDER';
            if (!isDoseReminder) return;

            const doseId =
              (typeof data.doseId === 'string' && data.doseId) ||
              (typeof data.doseIds === 'string' ? data.doseIds.split(',')[0] : '');
            if (!doseId) return;

            if (type === EventType.DISMISSED || type === EventType.PRESS) {
              if (notification?.id) notifee.cancelNotification(notification.id).catch(() => {});
              if (data.followupId) {
                notifee.cancelNotification(data.followupId).catch(() => {});
              }
              handleAnswerDose(doseId, 'taken');
            } else if (type === EventType.ACTION_PRESS) {
              const actionId = pressAction?.id;
              if (actionId === 'mark_taken' || actionId === 'taken') {
                if (notification?.id) notifee.cancelNotification(notification.id).catch(() => {});
                if (data.followupId) notifee.cancelNotification(data.followupId).catch(() => {});
                handleAnswerDose(doseId, 'taken');
              } else if (actionId === 'not_taken') {
                if (notification?.id) notifee.cancelNotification(notification.id).catch(() => {});
                if (data.followupId) notifee.cancelNotification(data.followupId).catch(() => {});
                handleAnswerDose(doseId, 'not_taken');
              }
            }
          });
        }
      } catch {}
    }

    return () => {
      clearInterval(pollInterval);
      subNotif.remove();
      if (unsubNotifee) unsubNotifee();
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

  const handleSignOut = async () => {
    await AuthService.logout();
    router.replace('/login');
  };

  // Find next upcoming scheduled/unconfirmed dose (never show past doses > 15m old)
  const nowCheckMs = Date.now();
  const nextDose =
    doses.find((d) => {
      if (d.status !== 'scheduled' && d.status !== 'unconfirmed') return false;
      if (d.scheduled_at) {
        const schedMs = new Date(d.scheduled_at).getTime();
        if (!isNaN(schedMs) && schedMs + 15 * 60 * 1000 < nowCheckMs) return false;
      }
      return true;
    }) || null;

  const handleAnswerDose = async (
    doseId: string,
    status: 'taken' | 'taken_late' | 'not_taken'
  ) => {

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

    // Mark as answered locally so 2.5s poll never reverts them
    dosesToRecord.forEach((d) => {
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

    // Cancel any scheduled 15-min follow-up notification for this dose slot
    if (Platform.OS === 'android' && targetDose?.scheduled_at) {
      try {
        const notifee = require('@notifee/react-native').default;
        const ts = new Date(targetDose.scheduled_at).getTime();
        if (notifee && !isNaN(ts)) {
          await notifee.cancelNotification(`kiet_followup_${ts}`).catch(() => {});
        }
      } catch {}
    }

    await loadStudentData(true);
  };

  const handleAnswerRecovery = async (response: 'better' | 'same' | 'worse') => {
    if (recoveryInquiry) {
      await StudentApi.submitRecoveryResponse(recoveryInquiry.id, response);
      // Show confirmation briefly, then hide the card so it doesn't stay pinned
      setTimeout(() => {
        setRecoveryInquiry(null);
      }, 2000);
    }
  };

  const firstName = profile?.full_name ? profile.full_name.split(' ')[0] : 'Student';
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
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
            {/* Header Section with Live Device Watch */}
            <View style={styles.header}>
              <View style={styles.headerTop}>
                <Text style={styles.greetingTitle}>Hello, {firstName}</Text>
                <TouchableOpacity
                  style={[styles.soundPill, { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }]}
                  onPress={handleSignOut}
                  activeOpacity={0.8}
                >
                  <LogOut size={13} color="#475569" />
                </TouchableOpacity>
              </View>
              <View style={styles.headerSubRow}>
                <Text style={styles.dateSubtext}>{todayFormatted}</Text>
              </View>
            </View>

            {/* Two Active Summary Boxes: Active Treatments & Next Reminder Time */}
            <View style={styles.summaryBoxesRow}>
              <TouchableOpacity
                style={styles.summaryBox}
                onPress={() => router.push('/(tabs)/medicines')}
                activeOpacity={0.85}
              >
                <Text style={styles.summaryBoxLabel}>ACTIVE TREATMENTS</Text>
                <Text style={styles.summaryBoxValue}>
                  {activeRxCount > 0 ? `${activeRxCount} Active` : 'None'}
                </Text>
                <Text style={styles.summaryBoxSub}>
                  {activeRxCount > 0 ? 'Tap to view courses' : 'No active course'}
                </Text>
              </TouchableOpacity>

              <View style={styles.summaryBox}>
                <Text style={styles.summaryBoxLabel}>NEXT REMINDER</Text>
                <Text style={styles.summaryBoxValue}>
                  {nextDose
                    ? new Date(nextDose.scheduled_at || Date.now()).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })
                    : 'All Done'}
                </Text>
                <Text style={styles.summaryBoxSub}>
                  {nextDose
                    ? (() => {
                        const d = new Date(nextDose.scheduled_at || Date.now());
                        const nowD = new Date();
                        const same =
                          d.getFullYear() === nowD.getFullYear() &&
                          d.getMonth() === nowD.getMonth() &&
                          d.getDate() === nowD.getDate();
                        return same ? 'Today' : 'Tomorrow';
                      })()
                    : 'No pending doses'}
                </Text>
              </View>
            </View>

            {/* 2. Main Action Cards */}
            <View style={styles.cardSection}>
              {updateInfo && (
                <TouchableOpacity
                  style={styles.updateBanner}
                  onPress={() => Linking.openURL(updateInfo.apk_url).catch(() => {})}
                  activeOpacity={0.85}
                >
                  <View style={styles.updateIconBox}>
                    <Download size={16} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.updateTitle}>
                      Update Available (v{updateInfo.latest_version})
                    </Text>
                    <Text style={styles.updateSub} numberOfLines={2}>
                      {updateInfo.release_notes || 'Tap to download the latest KIET Healthcare APK.'}
                    </Text>
                  </View>
                  <View style={styles.updateBtnPill}>
                    <Text style={styles.updateBtnText}>Update</Text>
                  </View>
                </TouchableOpacity>
              )}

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
  summaryBoxesRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  summaryBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  summaryBoxLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#64748B',
    marginBottom: 4,
  },
  summaryBoxValue: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F1B33',
  },
  summaryBoxSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0F172A',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  updateIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  updateSub: {
    fontSize: 11,
    color: '#CBD5E1',
    marginTop: 2,
  },
  updateBtnPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  updateBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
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
