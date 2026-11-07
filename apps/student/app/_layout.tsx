import React, { useEffect, useState, useRef } from 'react';
import { Platform, AppState, AppStateStatus, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { ReminderEngine } from '../src/services/reminder-engine';
import { startContinuousAlarm, stopAlarm } from '../src/services/sound-player';
import { AlarmTakeoverModal } from '../src/components/AlarmTakeoverModal';
import { DoseScheduleRecord, StudentProfileData } from '../src/types/student';
import { StudentApi } from '../src/services/student-api';
import { AuthService } from '../src/services/auth';

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={errorStyles.container}>
      <Text style={errorStyles.title}>KIET Smart Care</Text>
      <Text style={errorStyles.message}>App encountered a temporary display issue.</Text>
      <TouchableOpacity style={errorStyles.button} onPress={retry} activeOpacity={0.8}>
        <Text style={errorStyles.buttonText}>Reload Application</Text>
      </TouchableOpacity>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 20,
  },
  button: {
    backgroundColor: '#0284C7',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});

function extractDoseFromData(data: any): DoseScheduleRecord | null {
  if (!data?.doseId) return null;
  return {
    id: data.doseId,
    prescription_id: data.doseId,
    medicine_name: (data.medicine_name as string) || 'Prescription Medication',
    dose: (data.dose as string) || (data.tablets ? `${data.tablets} tablet` : '1 tablet'),
    tablets: Number(data.tablets) || 1,
    time: (data.time as string) || (data.scheduled_time as string) || 'Now',
    scheduled_time: (data.scheduled_time as string) || (data.time as string) || 'Now',
    scheduled_at: (data.scheduled_at as string) || new Date().toISOString(),
    meal_slot: (data.meal_slot as any) || (data.slot as any) || 'morning',
    slot: (data.slot as any) || (data.meal_slot as any) || 'morning',
    meal_relation: (data.meal_relation as any) || 'after',
    status: 'scheduled',
  };
}

export default function RootLayout() {
  const router = useRouter();
  const [rootAlarmDose, setRootAlarmDose] = useState<DoseScheduleRecord | null>(null);
  const [rootDueDoses, setRootDueDoses] = useState<DoseScheduleRecord[]>([]);
  const [allDoses, setAllDoses] = useState<DoseScheduleRecord[]>([]);
  const [profile, setProfile] = useState<StudentProfileData | null>(null);

  const allDosesRef = useRef<DoseScheduleRecord[]>([]);
  const rootAlarmDoseRef = useRef<DoseScheduleRecord | null>(null);
  const alarmedDoseIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    allDosesRef.current = allDoses;
  }, [allDoses]);

  useEffect(() => {
    rootAlarmDoseRef.current = rootAlarmDose;
  }, [rootAlarmDose]);

  useEffect(() => {
    // 0. Load student profile & doses for personalized alarm greetings
    StudentApi.getProfile()
      .then((p) => {
        if (p) setProfile(p);
      })
      .catch(() => {});

    StudentApi.getDoses()
      .then((d) => {
        if (d && d.length > 0) {
          setAllDoses(d);
          allDosesRef.current = d;
        }
      })
      .catch(() => {});

    // Send immediate welcome notification to confirm notifications work on app start
    AuthService.getCurrentSession()
      .then((session) => {
        if (session?.user_id) {
          ReminderEngine.sendWelcomeNotification(session.full_name || session.roll_number).catch(() => {});
        }
      })
      .catch(() => {});

    // 1. Initialize notification channels & permissions early at root
    ReminderEngine.init().catch(() => {});

    // Helper: Strict time guard - never trigger if dose is scheduled in the future
    const isDue = (dose: DoseScheduleRecord | null): boolean => {
      if (!dose) return false;
      if (!dose.scheduled_at) return true;
      const scheduledMs = new Date(dose.scheduled_at).getTime();
      if (!scheduledMs || isNaN(scheduledMs)) return true;
      const diffMs = Date.now() - scheduledMs;
      // If in future by more than 5 seconds, do not fire
      if (diffMs < -5000) return false;
      // If older than 90 minutes, do not fire
      if (diffMs > 90 * 60 * 1000) return false;
      return true;
    };

    // Helper: Trigger unified alarm for a dose and its sibling medicines
    const triggerUnifiedAlarm = async (primaryDose: DoseScheduleRecord, data?: any) => {
      let siblingDoses: DoseScheduleRecord[] = [primaryDose];

      try {
        const freshDoses = await StudentApi.getDoses();
        if (freshDoses && freshDoses.length > 0) {
          setAllDoses(freshDoses);
          const rawIdsStr = (data?.doseIds as string) || '';
          const explicitIds = new Set(rawIdsStr.split(',').filter(Boolean));

          siblingDoses = freshDoses.filter(
            (d) =>
              d.status === 'scheduled' ||
              d.status === 'unconfirmed' ||
              explicitIds.has(d.id) ||
              d.id === primaryDose.id ||
              (d.meal_slot && primaryDose.meal_slot && d.meal_slot === primaryDose.meal_slot)
          );
        }
      } catch {}

      if (siblingDoses.length === 0) siblingDoses = [primaryDose];

      setRootAlarmDose(primaryDose);
      setRootDueDoses(siblingDoses);
      await startContinuousAlarm().catch(() => {});

      // Start repeating notification buzz every 3.2s
      ReminderEngine.startAlarmNotificationPulse({
        title: primaryDose.medicine_name,
        body: `${primaryDose.meal_relation === 'after' ? 'After' : 'Before'} food: ${siblingDoses.map((d) => d.medicine_name).join(', ')}`,
        doseIds: siblingDoses.map((d) => d.id),
        data: data || {},
      });
    };

    // 2. Android Lockscreen Wakeup: Check if app was launched or interacted via Notifee
    let unsubNotifee: (() => void) | null = null;
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        if (notifee) {
          notifee.getInitialNotification().then((initial: any) => {
            const data = initial?.notification?.data;
            const dose = extractDoseFromData(data);
            if (dose && isDue(dose)) {
              triggerUnifiedAlarm(dose, data);
            }
          });

          unsubNotifee = notifee.onForegroundEvent(async ({ detail }: any) => {
            const pressActionId = detail.pressAction?.id;
            const data = detail.notification?.data;
            const doseIdsStr = (data?.doseIds as string) || (data?.doseId as string) || '';
            const doseIds = doseIdsStr.split(',').filter(Boolean);

            // Handle Action Button: "✓ Mark Taken" from notification shade
            if (pressActionId === 'mark_taken') {
              stopAlarm();
              await ReminderEngine.stopAlarmNotificationPulse();
              setRootAlarmDose(null);
              setRootDueDoses([]);
              for (const id of doseIds) {
                await ReminderEngine.recordDoseResponse(id, 'taken');
                StudentApi.submitDoseAnswer(id, 'taken').catch(() => {});
              }
              return;
            }

            // Handle Action Button: "🕒 Snooze 5m"
            if (pressActionId === 'snooze') {
              stopAlarm();
              await ReminderEngine.stopAlarmNotificationPulse();
              setRootAlarmDose(null);
              setRootDueDoses([]);
              await ReminderEngine.scheduleSnooze(doseIds, 5);
              return;
            }

            // Handle Action Button: "✕ Not Taken"
            if (pressActionId === 'not_taken') {
              stopAlarm();
              await ReminderEngine.stopAlarmNotificationPulse();
              setRootAlarmDose(null);
              setRootDueDoses([]);
              for (const id of doseIds) {
                await ReminderEngine.recordDoseResponse(id, 'not_taken');
                StudentApi.submitDoseAnswer(id, 'not_taken').catch(() => {});
              }
              return;
            }

            // Tapped notification banner to open full screen takeover
            const dose = extractDoseFromData(data);
            if (dose && isDue(dose)) {
              triggerUnifiedAlarm(dose, data);
            }
          });
        }
      } catch (e) {
        console.warn('Root Notifee init note:', e);
      }
    }

    // 3. Listen for notifications received while app is running in foreground or background
    const subReceived = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data;
      if (data?.type === 'PRIMARY_REMINDER' || data?.type === 'TEST_ALARM') {
        const dose = extractDoseFromData(data);
        if (dose && isDue(dose)) {
          triggerUnifiedAlarm(dose, data);
        }
      }
    });

    // 4. Listen for user tapping the notification banner on the lock screen / notification shade
    const subResponse = Notifications.addNotificationResponseReceivedListener(async (response) => {
      const actionIdentifier = response.actionIdentifier;
      const data = response.notification.request.content.data;
      const doseIdsStr = (data?.doseIds as string) || (data?.doseId as string) || '';
      const doseIds = doseIdsStr.split(',').filter(Boolean);

      if (actionIdentifier === 'taken') {
        stopAlarm();
        await ReminderEngine.stopAlarmNotificationPulse();
        setRootAlarmDose(null);
        setRootDueDoses([]);
        for (const id of doseIds) {
          await ReminderEngine.recordDoseResponse(id, 'taken');
          StudentApi.submitDoseAnswer(id, 'taken').catch(() => {});
        }
      } else if (actionIdentifier === 'taken_late') {
        stopAlarm();
        await ReminderEngine.stopAlarmNotificationPulse();
        setRootAlarmDose(null);
        setRootDueDoses([]);
        for (const id of doseIds) {
          await ReminderEngine.recordDoseResponse(id, 'taken_late');
          StudentApi.submitDoseAnswer(id, 'taken_late').catch(() => {});
        }
      } else if (actionIdentifier === 'not_taken') {
        stopAlarm();
        await ReminderEngine.stopAlarmNotificationPulse();
        setRootAlarmDose(null);
        setRootDueDoses([]);
        for (const id of doseIds) {
          await ReminderEngine.recordDoseResponse(id, 'not_taken');
          StudentApi.submitDoseAnswer(id, 'not_taken').catch(() => {});
        }
      } else {
        const dose = extractDoseFromData(data);
        if (dose && isDue(dose)) {
          triggerUnifiedAlarm(dose, data);
        }
      }
    });

    // 5. High-speed 2.5-second background sync: picks up newly scheduled test alarms immediately
    const pollInterval = setInterval(async () => {
      try {
        const fresh = await StudentApi.getDoses();
        if (fresh && fresh.length > 0) {
          setAllDoses(fresh);
          allDosesRef.current = fresh;
        }
      } catch {}
    }, 2500);

    // 6. Global 1-second Precise Alarm Watcher:
    // Compares current clock against all scheduled doses
    // THE INSTANT the countdown timer hits 00:00:00 (diffMs >= 0),
    // it automatically launches the Full-Screen Takeover Modal & sounds the alarm loop!
    const clockWatcher = setInterval(() => {
      if (rootAlarmDoseRef.current) return;

      const currentDoses = allDosesRef.current;
      if (!currentDoses || currentDoses.length === 0) return;

      const now = Date.now();
      for (const dose of currentDoses) {
        if (dose.status !== 'scheduled' && dose.status !== 'unconfirmed') continue;
        if (alarmedDoseIdsRef.current.has(dose.id)) continue;

        let scheduledMs = 0;
        if (dose.scheduled_at) {
          scheduledMs = new Date(dose.scheduled_at).getTime();
        } else if (dose.time || dose.scheduled_time) {
          const raw = (dose.time || dose.scheduled_time || '').replace(/[^0-9:]/g, '');
          const parts = raw.split(':').map(Number);
          if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
            const d = new Date();
            d.setHours(parts[0], parts[1], 0, 0);
            scheduledMs = d.getTime();
          }
        }

        if (!scheduledMs || isNaN(scheduledMs)) continue;
        const diffMs = now - scheduledMs;

        // Due right now: countdown reached 0 (diffMs >= 0) and is within 90 minutes
        if (diffMs >= 0 && diffMs <= 90 * 60 * 1000) {
          alarmedDoseIdsRef.current.add(dose.id);
          triggerUnifiedAlarm(dose);
          break;
        }
      }
    }, 1000);

    // 7. AppState resume listener: revalidate doses immediately upon unlocking phone or reopening app
    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        StudentApi.getDoses(true).then((fresh) => {
          if (fresh && fresh.length > 0) {
            setAllDoses(fresh);
            allDosesRef.current = fresh;
          }
        }).catch(() => {});
      }
    };
    const appStateSub = AppState.addEventListener('change', handleAppState);

    return () => {
      clearInterval(pollInterval);
      clearInterval(clockWatcher);
      appStateSub.remove();
      subReceived.remove();
      subResponse.remove();
      if (unsubNotifee) unsubNotifee();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />

      {/* Root Full-Screen Alarm Takeover: Renders on top of ALL screens & lockscreen */}
      <AlarmTakeoverModal
        visible={Boolean(rootAlarmDose)}
        dose={rootAlarmDose}
        profile={profile}
        allDueDoses={rootDueDoses.length > 0 ? rootDueDoses : (rootAlarmDose ? [rootAlarmDose] : [])}
        allTodayDoses={allDoses}
        onTakeDose={async (doseIds, status, lateMinutes) => {
          stopAlarm();
          await ReminderEngine.stopAlarmNotificationPulse();
          setRootAlarmDose(null);
          setRootDueDoses([]);
          const ids = Array.isArray(doseIds) ? doseIds : [doseIds];
          for (const id of ids) {
            await ReminderEngine.recordDoseResponse(id, status, lateMinutes);
            StudentApi.submitDoseAnswer(id, status).catch(() => {});
          }
        }}
        onNotTaken={async (doseIds) => {
          stopAlarm();
          await ReminderEngine.stopAlarmNotificationPulse();
          setRootAlarmDose(null);
          setRootDueDoses([]);
          const ids = Array.isArray(doseIds) ? doseIds : [doseIds];
          for (const id of ids) {
            await ReminderEngine.recordDoseResponse(id, 'not_taken');
            StudentApi.submitDoseAnswer(id, 'not_taken').catch(() => {});
          }
        }}
        onDismiss={async () => {
          stopAlarm();
          await ReminderEngine.stopAlarmNotificationPulse();
          setRootAlarmDose(null);
          setRootDueDoses([]);
        }}
      />

      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#ffffff' },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="consent" />
        <Stack.Screen name="setup" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="report-problem" />
      </Stack>
    </SafeAreaProvider>
  );
}
