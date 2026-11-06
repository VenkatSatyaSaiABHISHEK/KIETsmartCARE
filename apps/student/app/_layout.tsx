import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { ReminderEngine } from '../src/services/reminder-engine';
import { startContinuousAlarm, stopAlarm } from '../src/services/sound-player';
import { AlarmTakeoverModal } from '../src/components/AlarmTakeoverModal';
import { DoseScheduleRecord, StudentProfileData } from '../src/types/student';
import { StudentApi } from '../src/services/student-api';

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
  const [profile, setProfile] = useState<StudentProfileData | null>(null);

  useEffect(() => {
    // 0. Load student profile for personalized alarm greetings
    StudentApi.getProfile().then((p) => {
      if (p) setProfile(p);
    }).catch(() => {});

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
      // If older than 30 minutes, do not fire
      if (diffMs > 30 * 60 * 1000) return false;
      return true;
    };

    // 2. Android Lockscreen Wakeup: Check if app was cold-launched by fullScreenAction
    let unsubNotifee: (() => void) | null = null;
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        if (notifee) {
          notifee.getInitialNotification().then((initial: any) => {
            const data = initial?.notification?.data;
            const dose = extractDoseFromData(data);
            if (dose && isDue(dose)) {
              setRootAlarmDose(dose);
              startContinuousAlarm().catch(() => {});
            }
          });

          unsubNotifee = notifee.onForegroundEvent(({ detail }: any) => {
            const data = detail.notification?.data;
            const dose = extractDoseFromData(data);
            if (dose && isDue(dose)) {
              setRootAlarmDose(dose);
              startContinuousAlarm().catch(() => {});
            }
          });
        }
      } catch (e) {
        console.warn('Root Notifee init note:', e);
      }
    }

    // 3. Listen for notifications received while app is running in foreground or background
    const subReceived = Notifications.addNotificationReceivedListener((notification) => {
      console.log('[ROOT NOTIFICATION RECEIVED]', notification);
      const data = notification.request.content.data;
      if (data?.type === 'PRIMARY_REMINDER' || data?.type === 'TEST_ALARM') {
        const dose = extractDoseFromData(data);
        if (dose && isDue(dose)) {
          startContinuousAlarm().catch(() => {});
          setRootAlarmDose(dose);
        }
      }
    });

    // 4. Listen for user tapping the notification banner on the lock screen / notification shade
    const subResponse = Notifications.addNotificationResponseReceivedListener((response) => {
      console.log('[ROOT NOTIFICATION RESPONSE]', response);
      const actionIdentifier = response.actionIdentifier;
      const data = response.notification.request.content.data;
      const doseId = data?.doseId;

      if (actionIdentifier === 'taken' && doseId) {
        stopAlarm();
        setRootAlarmDose(null);
        ReminderEngine.recordDoseResponse(doseId, 'taken');
        StudentApi.submitDoseAnswer(doseId, 'taken').catch(() => {});
      } else if (actionIdentifier === 'taken_late' && doseId) {
        stopAlarm();
        setRootAlarmDose(null);
        ReminderEngine.recordDoseResponse(doseId, 'taken_late');
        StudentApi.submitDoseAnswer(doseId, 'taken_late').catch(() => {});
      } else if (actionIdentifier === 'not_taken' && doseId) {
        stopAlarm();
        setRootAlarmDose(null);
        ReminderEngine.recordDoseResponse(doseId, 'not_taken');
        StudentApi.submitDoseAnswer(doseId, 'not_taken').catch(() => {});
      } else {
        const dose = extractDoseFromData(data);
        if (dose && isDue(dose)) {
          setRootAlarmDose(dose);
          startContinuousAlarm().catch(() => {});
        }
      }
    });

    return () => {
      subReceived.remove();
      subResponse.remove();
      if (unsubNotifee) unsubNotifee();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />

      {/* Root Full-Screen Alarm Takeover: Renders instantly on top of ALL screens & lockscreen */}
      <AlarmTakeoverModal
        visible={Boolean(rootAlarmDose)}
        dose={rootAlarmDose}
        profile={profile}
        allDueDoses={rootAlarmDose ? [rootAlarmDose] : []}
        allTodayDoses={rootAlarmDose ? [rootAlarmDose] : []}
        onTakeDose={async (doseId, status, lateMinutes) => {
          stopAlarm();
          setRootAlarmDose(null);
          await ReminderEngine.recordDoseResponse(doseId, status, lateMinutes);
          await StudentApi.submitDoseAnswer(doseId, status).catch(() => {});
        }}
        onNotTaken={async (doseId) => {
          stopAlarm();
          setRootAlarmDose(null);
          await ReminderEngine.recordDoseResponse(doseId, 'not_taken');
          await StudentApi.submitDoseAnswer(doseId, 'not_taken').catch(() => {});
        }}
        onDismiss={() => {
          stopAlarm();
          setRootAlarmDose(null);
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
