import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { ReminderEngine } from './reminder-engine';
import { StudentApi } from './student-api';

const BACKGROUND_NOTIFICATION_TASK = 'KIET_BACKGROUND_NOTIFICATION_SYNC';

if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
  TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ error }) => {
    if (error) return;
    try {
      const bundle = await StudentApi.getDashboardBundle(true);
      if (bundle?.doses && bundle.doses.length > 0 && bundle.profile) {
        await ReminderEngine.init();
        await ReminderEngine.syncAndScheduleAll(
          bundle.doses,
          bundle.profile.meal_times,
          bundle.profile
        );
      }
    } catch {}
  });
}

/**
 * Android Background Event Handler & Foreground Service
 * Must be registered at top-level before React tree mounts
 */
export function registerBackgroundServices() {
  if (Platform.OS !== 'android') return;

  try {
    Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => {});
  } catch {}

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
      const followupId = typeof data.followupId === 'string' ? data.followupId : '';
      const isDoseReminder =
        data.type === 'PRIMARY_REMINDER' || data.type === 'FOLLOWUP_REMINDER';

      const cancelFollowup = async () => {
        if (followupId) {
          try {
            await notifee.cancelNotification(followupId);
          } catch {}
        }
      };

      // Tapping OR swiping/removing the notification marks it as Taken automatically
      if ((type === EventType.DISMISSED || type === EventType.PRESS) && isDoseReminder && doseIds.length > 0) {
        try {
          if (notification?.id) await notifee.cancelNotification(notification.id);
          await cancelFollowup();
        } catch {}
        await Promise.all(
          doseIds.map(async (id) => {
            await ReminderEngine.recordDoseResponse(id, 'taken');
            await StudentApi.submitDoseAnswer(id, 'taken').catch(() => {});
          })
        );
        return;
      }

      if (type === EventType.ACTION_PRESS) {
        if (pressActionId === 'mark_taken' || pressActionId === 'taken') {
          try {
            if (notification?.id) await notifee.cancelNotification(notification.id);
            await cancelFollowup();
          } catch {}

          await Promise.all(
            doseIds.map(async (id) => {
              await ReminderEngine.recordDoseResponse(id, 'taken');
              await StudentApi.submitDoseAnswer(id, 'taken').catch(() => {});
            })
          );
        } else if (pressActionId === 'not_taken') {
          try {
            if (notification?.id) await notifee.cancelNotification(notification.id);
            await cancelFollowup();
          } catch {}

          await Promise.all(
            doseIds.map(async (id) => {
              await ReminderEngine.recordDoseResponse(id, 'not_taken');
              await StudentApi.submitDoseAnswer(id, 'not_taken').catch(() => {});
            })
          );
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

