import { Platform } from 'react-native';
import { ReminderEngine } from './reminder-engine';
import { StudentApi } from './student-api';

/**
 * Android Background Event Handler & Foreground Service
 * Must be registered at top-level before React tree mounts
 */
export function registerBackgroundServices() {
  if (Platform.OS !== 'android') return;

  try {
    const notifee = require('@notifee/react-native').default;
    const { EventType } = require('@notifee/react-native');

    if (!notifee) return;

    // 1. Top-Level Background Event Listener
    notifee.onBackgroundEvent(async ({ type, detail }: any) => {
      console.log('[NOTIFEE BG EVENT]', type, detail?.pressAction?.id);
      const { notification, pressAction } = detail;
      const pressActionId = pressAction?.id;
      const data = notification?.data || {};
      const doseIdsStr = (data.doseIds as string) || (data.doseId as string) || '';
      const doseIds = doseIdsStr.split(',').filter(Boolean);

      if (type === EventType.ACTION_PRESS) {
        if (pressActionId === 'mark_taken' || pressActionId === 'taken') {
          try {
            await notifee.stopForegroundService();
            if (notification?.id) await notifee.cancelNotification(notification.id);
            await notifee.cancelNotification('kiet_active_alarm_urgent');
          } catch {}

          for (const id of doseIds) {
            await ReminderEngine.recordDoseResponse(id, 'taken');
            StudentApi.submitDoseAnswer(id, 'taken').catch(() => {});
          }
        } else if (pressActionId === 'snooze') {
          try {
            await notifee.stopForegroundService();
            if (notification?.id) await notifee.cancelNotification(notification.id);
            await notifee.cancelNotification('kiet_active_alarm_urgent');
          } catch {}

          await ReminderEngine.scheduleSnooze(doseIds, 5);
        } else if (pressActionId === 'not_taken') {
          try {
            await notifee.stopForegroundService();
            if (notification?.id) await notifee.cancelNotification(notification.id);
            await notifee.cancelNotification('kiet_active_alarm_urgent');
          } catch {}

          for (const id of doseIds) {
            await ReminderEngine.recordDoseResponse(id, 'not_taken');
            StudentApi.submitDoseAnswer(id, 'not_taken').catch(() => {});
          }
        }
      }
    });

    // 2. Foreground Service Registration: Keeps audio/vibration ringing in Doze mode
    notifee.registerForegroundService((notification: any) => {
      return new Promise<void>((resolve) => {
        console.log('[NOTIFEE FOREGROUND SERVICE] Started for alarm:', notification?.id);

        // Safety timeout: auto-stop after 90 seconds if student doesn't respond
        const timeout = setTimeout(async () => {
          try {
            await notifee.stopForegroundService();
          } catch {}
          resolve();
        }, 90000);

        // Poll for stop trigger
        const interval = setInterval(async () => {
          const notifications = await notifee.getDisplayedNotifications();
          const hasActive = notifications.some(
            (n: any) => n.notification.id === notification?.id || n.notification.id === 'kiet_active_alarm_urgent'
          );
          if (!hasActive) {
            clearInterval(interval);
            clearTimeout(timeout);
            resolve();
          }
        }, 1000);
      });
    });

    console.log('[NOTIFEE] Background handlers and Foreground Service successfully armed.');
  } catch (err) {
    console.warn('[NOTIFEE INIT NOTE]', err);
  }
}

