import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { DoseScheduleRecord, MealTimesConfig, StudentProfileData } from '../types/student';
import { OfflineQueue } from './offline-queue';
import {
  BEFORE_MEAL_OFFSET_MINUTES,
  AFTER_MEAL_OFFSET_MINUTES,
  DEFAULT_MEAL_TIMES,
  formatTime12h,
} from '../constants/shared';

// Foreground notification presentation options
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

// Android channel configuration for Version 1 medicine reminders
export const ANDROID_CHANNEL_ID = 'kiet_medicine_reminders_v5';
export const NOTIFEE_FULLSCREEN_CHANNEL_ID = 'kiet_medicine_reminders_v5';
export const DOSE_NOTIFICATION_CATEGORY = 'DOSE_REMINDER_ACTIONS';

export class ReminderEngine {
  private static isInitialized = false;
  private static lastScheduleSignature = '';

  /**
   * Initialize notification channels with 5s chime sound, distinct double-pulse vibration, and Taken/Not Taken actions
   */
  static async init(): Promise<boolean> {
    if (this.isInitialized) return true;

    if (Platform.OS === 'web') {
      this.isInitialized = true;
      return true;
    }

    try {
      if (Platform.OS === 'android') {
        // Initialize Notifee reminder channel FIRST so sound & importance are never locked by expo-notifications
        try {
          const notifee = require('@notifee/react-native').default;
          const { AndroidImportance } = require('@notifee/react-native');
          if (notifee) {
            await notifee.createChannel({
              id: NOTIFEE_FULLSCREEN_CHANNEL_ID,
              name: 'KIET Medicine Reminders',
              importance: AndroidImportance.HIGH,
              sound: 'chime_reminder',
              vibration: true,
              vibrationPattern: [0, 400, 200, 400, 200, 400],
            });
          }
        } catch {}

        // Mirror channel in expo-notifications for fallback
        await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
          name: 'KIET Medicine Reminders',
          description: 'Scheduled medicine reminder notifications with chime and Taken / Not Taken actions',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 400, 200, 400, 200, 400],
          lightColor: '#0284C7',
          sound: 'chime_reminder',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          enableVibrate: true,
          showBadge: true,
        });
      }

      // Configure interactive notification action buttons: Taken, Not Taken
      await Notifications.setNotificationCategoryAsync(DOSE_NOTIFICATION_CATEGORY, [
        {
          identifier: 'taken',
          buttonTitle: '✓ Taken',
          options: { opensAppToForeground: false },
        },
        {
          identifier: 'not_taken',
          buttonTitle: '✕ Not Taken',
          options: { opensAppToForeground: false },
        },
      ]);

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      this.isInitialized = finalStatus === 'granted';
      return this.isInitialized;
    } catch (e) {
      console.warn('Notification initialization warning:', e);
      return false;
    }
  }

  /**
   * Request device push token (for background triggers)
   */
  static async getPushToken(): Promise<string | null> {
    if (Platform.OS === 'web') return null;
    try {
      const deviceToken = await Notifications.getDevicePushTokenAsync();
      if (typeof deviceToken?.data === 'string' && deviceToken.data.length > 10) {
        return deviceToken.data;
      }
    } catch {}
    try {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId;
      const tokenData = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      );
      return tokenData.data;
    } catch {
      return null;
    }
  }

  /**
   * Send an immediate Welcome Notification to verify notification delivery on app start / login
   */
  static async sendWelcomeNotification(studentName?: string): Promise<void> {
    try {
      await this.init();
      const displayName = studentName || 'Student';
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'KIET Healthcare',
          body: `Welcome ${displayName}! Your medicine reminders are synced.`,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: { type: 'WELCOME_NOTIFICATION' },
        },
        trigger: null, // deliver immediately
      });
    } catch (e) {
      console.warn('Welcome notification error:', e);
    }
  }

  static async sendNewPrescriptionNotification(
    medNames: string,
    daysCount: number
  ): Promise<void> {
    try {
      await this.init();
      const dayLabel = daysCount === 1 ? '1 day' : `${daysCount} days`;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'New Medicine Prescribed',
          body: `${medNames} set for ${dayLabel}. Your dose reminders are scheduled.`,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: { type: 'NEW_PRESCRIPTION_INFO' },
        },
        trigger: null,
      });
    } catch (e) {
      console.warn('New prescription notification error:', e);
    }
  }

  /**
   * Sync schedule and rebuild ALL local scheduled notifications with exact millisecond timing.
   */
  static async syncAndScheduleAll(
    doses: DoseScheduleRecord[],
    mealTimes: MealTimesConfig = DEFAULT_MEAL_TIMES,
    profile?: StudentProfileData | null
  ): Promise<number> {
    await this.init();

    if (Platform.OS === 'web') {
      return doses.length;
    }

    const signature = doses
      .filter((d) => d.status === 'scheduled' || d.status === 'unconfirmed')
      .map((d) => `${d.id}:${d.scheduled_at || d.time}:${d.status}`)
      .join('|');

    if (signature === this.lastScheduleSignature) {
      return 0;
    }
    this.lastScheduleSignature = signature;

    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
      // Also cancel Notifee scheduled triggers
      try {
        const notifee = require('@notifee/react-native').default;
        if (notifee) {
          await notifee.cancelAllNotifications();
        }
      } catch {}
      console.log('[REMINDER ENGINE] Previous local notifications cancelled. Rebuilding clean schedule...');
    } catch (err) {
      console.warn('Error cancelling scheduled notifications:', err);
    }

    let scheduledCount = 0;
    const now = new Date();

    const firstName = profile?.full_name ? profile.full_name.trim().split(' ')[0] : 'Student';

    const groupedDoses: Record<string, { triggerDate: Date; relationStr: string; mealStr: string; doses: DoseScheduleRecord[] }> = {};

    for (const dose of doses) {
      if (dose.status !== 'scheduled' && dose.status !== 'unconfirmed') continue;

      let triggerDate: Date;

      if (dose.scheduled_at) {
        triggerDate = new Date(dose.scheduled_at);
      } else {
        triggerDate = this.calculateDoseDateTime(
          dose.meal_slot || dose.slot || 'morning',
          dose.meal_relation || 'after',
          mealTimes,
          dose.time || (dose.scheduled_time && dose.scheduled_time.length === 5 ? dose.scheduled_time : undefined)
        );
      }

      // Normalize to exact :00.000 milliseconds so 06:52 fires at 06:52:00.000 sharp
      triggerDate.setSeconds(0, 0);

      const diffMs = triggerDate.getTime() - now.getTime();
      // Only schedule notifications for genuine future dose times
      if (diffMs <= 0) {
        continue;
      }

      const key = triggerDate.toISOString();
      const relationStr = dose.meal_relation === 'after' ? 'After' : 'Before';
      const rawSlot = (dose.meal_slot || dose.slot || 'food').toLowerCase();
      const mealStr = rawSlot.charAt(0).toUpperCase() + rawSlot.slice(1);

      if (!groupedDoses[key]) {
        groupedDoses[key] = { triggerDate, relationStr, mealStr, doses: [] };
      }
      groupedDoses[key].doses.push(dose);
    }

    for (const key of Object.keys(groupedDoses)) {
      const group = groupedDoses[key];
      const medListStr = group.doses
        .map((d) => `${d.medicine_name || 'Tablet'} (${d.tablets ? `${d.tablets} tablets` : d.dose || '1 tablet'})`)
        .join(', ');

      const notificationTitle = `Medicine Time • ${group.relationStr} ${group.mealStr}`;
      const notificationBody = `${medListStr} — Tap Taken or Not Taken`;

      const primaryDoseId = group.doses[0].id;
      const allDoseIds = group.doses.map((d) => d.id);
      const uniqueNotifId = `kiet_dose_${group.triggerDate.getTime()}`;
      const followupNotifId = `kiet_followup_${group.triggerDate.getTime()}`;
      const followupDate = new Date(group.triggerDate.getTime() + 15 * 60 * 1000);

      // 1. Android Native Notification via Notifee (single 5s chime, heads-up banner, double-pulse vibration)
      let scheduledViaNotifee = false;
      if (Platform.OS === 'android') {
        try {
          const notifee = require('@notifee/react-native').default;
          const { AndroidImportance, AndroidCategory, AndroidVisibility, AndroidStyle, TriggerType, AlarmType } = require('@notifee/react-native');
          if (notifee) {
            const notifPayload = {
              id: uniqueNotifId,
              title: notificationTitle,
              body: notificationBody,
              data: {
                doseId: primaryDoseId,
                doseIds: allDoseIds.join(','),
                followupId: followupNotifId,
                medicine_name: medListStr,
                dose: group.doses[0].dose || '1 tablet',
                tablets: String(group.doses[0].tablets || 1),
                time: formatTime12h(group.triggerDate.toISOString()),
                scheduled_time: formatTime12h(group.triggerDate.toISOString()),
                scheduled_at: group.triggerDate.toISOString(),
                meal_slot: group.mealStr.toLowerCase(),
                slot: group.mealStr.toLowerCase(),
                meal_relation: group.relationStr.toLowerCase(),
                status: 'scheduled',
                type: 'PRIMARY_REMINDER',
              },
              android: {
                channelId: NOTIFEE_FULLSCREEN_CHANNEL_ID,
                smallIcon: 'notification_icon',
                importance: AndroidImportance.HIGH,
                category: AndroidCategory.REMINDER,
                style: {
                  type: AndroidStyle.BIGTEXT,
                  text: notificationBody,
                },
                sound: 'chime_reminder',
                vibrationPattern: [0, 400, 200, 400, 200, 400],
                pressAction: {
                  id: 'mark_taken',
                  launchActivity: 'default',
                },
                actions: [
                  {
                    title: '✓ Taken',
                    pressAction: { id: 'mark_taken' },
                  },
                  {
                    title: '✕ Not Taken',
                    pressAction: { id: 'not_taken' },
                  },
                ],
                visibility: AndroidVisibility.PUBLIC,
                autoCancel: true,
              },
            };

            try {
              await notifee.createTriggerNotification(
                notifPayload,
                {
                  type: TriggerType.TIMESTAMP,
                  timestamp: group.triggerDate.getTime(),
                  alarmManager: {
                    type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE,
                    allowWhileIdle: true,
                  },
                }
              );
            } catch {
              await notifee.createTriggerNotification(
                notifPayload,
                {
                  type: TriggerType.TIMESTAMP,
                  timestamp: group.triggerDate.getTime(),
                  alarmManager: {
                    type: AlarmType.SET_AND_ALLOW_WHILE_IDLE,
                    allowWhileIdle: true,
                  },
                }
              );
            }

            // Schedule one gentle follow-up reminder 15 minutes later (cancelled automatically if answered/dismissed)
            try {
              await notifee.createTriggerNotification(
                {
                  id: followupNotifId,
                  title: `Gentle Reminder • ${group.relationStr} ${group.mealStr}`,
                  body: `Still pending: ${medListStr} — Tap to mark Taken`,
                  data: {
                    ...notifPayload.data,
                    type: 'FOLLOWUP_REMINDER',
                  },
                  android: {
                    ...notifPayload.android,
                  },
                },
                {
                  type: TriggerType.TIMESTAMP,
                  timestamp: followupDate.getTime(),
                  alarmManager: {
                    type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE,
                    allowWhileIdle: true,
                  },
                }
              );
            } catch {
              await notifee.createTriggerNotification(
                {
                  id: followupNotifId,
                  title: `Gentle Reminder • ${group.relationStr} ${group.mealStr}`,
                  body: `Still pending: ${medListStr} — Tap to mark Taken`,
                  data: {
                    ...notifPayload.data,
                    type: 'FOLLOWUP_REMINDER',
                  },
                  android: {
                    ...notifPayload.android,
                  },
                },
                {
                  type: TriggerType.TIMESTAMP,
                  timestamp: followupDate.getTime(),
                  alarmManager: {
                    type: AlarmType.SET_AND_ALLOW_WHILE_IDLE,
                    allowWhileIdle: true,
                  },
                }
              );
            }

            scheduledViaNotifee = true;
            scheduledCount += group.doses.length;
          }
        } catch (notifErr) {
          console.warn('[REMINDER ENGINE] Reminder scheduling note:', notifErr);
        }
      }

      // 2. Expo Scheduled Notification (fallback for iOS, Web, or Expo Go)
      if (!scheduledViaNotifee) {
      try {
        await Notifications.scheduleNotificationAsync({
          identifier: uniqueNotifId,
          content: {
            title: notificationTitle,
            body: notificationBody,
            sound: 'chime_reminder',
            categoryIdentifier: DOSE_NOTIFICATION_CATEGORY,
            data: {
              doseId: primaryDoseId,
              doseIds: allDoseIds,
              followupId: followupNotifId,
              type: 'PRIMARY_REMINDER',
            },
            priority: Notifications.AndroidNotificationPriority.HIGH,
            vibrate: [0, 400, 200, 400, 200, 400],
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: group.triggerDate,
            channelId: ANDROID_CHANNEL_ID,
          },
        });

        await Notifications.scheduleNotificationAsync({
          identifier: followupNotifId,
          content: {
            title: `Gentle Reminder • ${group.relationStr} ${group.mealStr}`,
            body: `Still pending: ${medListStr} — Tap Taken or Not Taken`,
            sound: 'chime_reminder',
            categoryIdentifier: DOSE_NOTIFICATION_CATEGORY,
            data: {
              doseId: primaryDoseId,
              doseIds: allDoseIds,
              type: 'FOLLOWUP_REMINDER',
            },
            priority: Notifications.AndroidNotificationPriority.HIGH,
            vibrate: [0, 400, 200, 400, 200, 400],
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: followupDate,
            channelId: ANDROID_CHANNEL_ID,
          },
        });

        scheduledCount += group.doses.length;
      } catch (err) {
        console.warn('Failed scheduling grouped notification:', err);
      }
      }
    }

    console.log(`[REMINDER ENGINE] Successfully scheduled ${scheduledCount} offline notification triggers.`);
    return scheduledCount;
  }

  /**
   * Helper: Calculate trigger Date based on meal time and relation (+30m or -30m)
   */
  private static calculateDoseDateTime(
    mealSlot: string,
    mealRelation: 'before' | 'after',
    mealTimes: MealTimesConfig,
    explicitTime?: string
  ): Date {
    let hours = 8;
    let minutes = 0;

    if (explicitTime && explicitTime.includes(':')) {
      const parts = explicitTime.split(':').map(Number);
      if (!isNaN(parts[0]) && !isNaN(parts[1])) {
        hours = parts[0];
        minutes = parts[1];
      }
    } else {
      const slot = mealSlot.toLowerCase();
      let mappedKey: 'breakfast' | 'lunch' | 'dinner' = 'breakfast';
      if (slot === 'lunch' || slot === 'afternoon') {
        mappedKey = 'lunch';
      } else if (slot === 'dinner' || slot === 'night' || slot === 'evening') {
        mappedKey = 'dinner';
      }
      const timeStr = mealTimes[mappedKey] || DEFAULT_MEAL_TIMES[mappedKey];
      const parts = timeStr.split(':').map(Number);
      hours = parts[0];
      minutes = parts[1];
    }

    const offsetMinutes = mealRelation === 'before' ? BEFORE_MEAL_OFFSET_MINUTES : AFTER_MEAL_OFFSET_MINUTES;

    const targetDate = new Date();
    targetDate.setHours(hours, minutes + offsetMinutes, 0, 0);

    if (targetDate.getTime() <= Date.now()) {
      targetDate.setDate(targetDate.getDate() + 1);
    }

    return targetDate;
  }

  /**
   * Handle dose answer: 'taken' | 'taken_late' | 'not_taken'
   */
  static async recordDoseResponse(
    doseId: string,
    response: 'taken' | 'taken_late' | 'not_taken',
    lateMinutes = 0
  ): Promise<void> {
    console.log(`[REMINDER ENGINE] Recording dose response: ${doseId} -> ${response} (lateMinutes: ${lateMinutes})`);

    await OfflineQueue.enqueue('DOSE_RESPONSE', {
      dose_id: doseId,
      status: response,
      late_minutes: lateMinutes,
      answered_at: new Date().toISOString(),
    });

    OfflineQueue.flush().catch(() => {});
  }

  private static notificationPulseTimer: any = null;
  private static isPulsing = false;

  /**
   * Start repeated notification alerts every 3 seconds until student acts
   */
  static startAlarmNotificationPulse(payload: {
    title: string;
    body: string;
    doseIds: string[];
    data: any;
  }): void {
    if (this.isPulsing) return;
    this.isPulsing = true;

    let pulseCount = 0;
    const maxPulses = 15; // Loop for ~45-50 seconds

    const sendPulse = async () => {
      if (!this.isPulsing || pulseCount >= maxPulses) {
        this.stopAlarmNotificationPulse();
        return;
      }
      pulseCount++;

      try {
        let scheduledViaNotifee = false;
      if (Platform.OS === 'android') {
          const notifee = require('@notifee/react-native').default;
          const { AndroidImportance, AndroidCategory, AndroidVisibility } = require('@notifee/react-native');
          if (notifee) {
            await notifee.displayNotification({
              id: 'kiet_active_alarm_urgent',
              title: `🔔 MEDICINE TIME: ${payload.title}`,
              body: payload.body,
              data: payload.data,
              android: {
                channelId: NOTIFEE_FULLSCREEN_CHANNEL_ID,
                importance: AndroidImportance.HIGH,
                category: AndroidCategory.ALARM,
                sound: 'chime_reminder',
                loopSound: true,
                lightUpScreen: true,
                asForegroundService: true,
                ongoing: true,
                pressAction: { id: 'open_alarm' },
                actions: [
                  {
                    title: '✓ Mark Taken',
                    pressAction: { id: 'mark_taken' },
                  },
                  {
                    title: '🕒 Snooze 5m',
                    pressAction: { id: 'snooze' },
                  },
                ],
                visibility: AndroidVisibility.PUBLIC,
              },
            });
          }
        }
      } catch (e) {
        console.warn('Alarm notification pulse error:', e);
      }
    };

    sendPulse();
    this.notificationPulseTimer = setInterval(sendPulse, 3200);
  }

  /**
   * Stop repeating notification alerts
   */
  static async stopAlarmNotificationPulse(): Promise<void> {
    this.isPulsing = false;
    if (this.notificationPulseTimer) {
      clearInterval(this.notificationPulseTimer);
      this.notificationPulseTimer = null;
    }
    try {
      let scheduledViaNotifee = false;
      if (Platform.OS === 'android') {
        const notifee = require('@notifee/react-native').default;
        if (notifee) {
          await notifee.cancelNotification('kiet_active_alarm_urgent');
        }
      }
    } catch {}
  }

  /**
   * Schedule a quick snooze for specified dose IDs
   */
  static async scheduleSnooze(doseIds: string[], minutes = 5): Promise<void> {
    await this.stopAlarmNotificationPulse();
    const snoozeDate = new Date(Date.now() + minutes * 60 * 1000);
    const snoozeId = `kiet_snooze_${snoozeDate.getTime()}`;

    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        const { AndroidImportance, AndroidCategory, AndroidVisibility, TriggerType, AlarmType } = require('@notifee/react-native');
        if (notifee) {
          await notifee.createTriggerNotification(
            {
              id: snoozeId,
              title: 'Snoozed Medicine Alert',
              body: '5 minutes elapsed: Time to take your scheduled dose now',
              data: {
                doseId: doseIds[0],
                doseIds: doseIds.join(','),
                type: 'PRIMARY_REMINDER',
              },
              android: {
                channelId: NOTIFEE_FULLSCREEN_CHANNEL_ID,
                importance: AndroidImportance.HIGH,
                category: AndroidCategory.ALARM,
                sound: 'chime_reminder',
                lightUpScreen: true,
                pressAction: { id: 'open_alarm' },
                actions: [
                  {
                    title: '✓ Mark Taken',
                    pressAction: { id: 'mark_taken' },
                  },
                ],
                visibility: AndroidVisibility.PUBLIC,
              },
            },
            {
              type: TriggerType.TIMESTAMP,
              timestamp: snoozeDate.getTime(),
              alarmManager: {
                type: AlarmType.SET_ALARM_CLOCK,
              },
            }
          );
        }
      } catch (e) {
        console.warn('Snooze schedule error:', e);
      }
    }
  }

  /**
   * Diagnostic / Tester Trigger
   */
  static async triggerImmediateAlarmTest(secondsDelay = 3, firstName = 'Student'): Promise<void> {
    await this.init();

    if (Platform.OS === 'web') {
      alert('Alarm test scheduled in 3 seconds. Sound will play automatically!');
      return;
    }

    try {
      const triggerDate = new Date(Date.now() + secondsDelay * 1000);
      const testId = `kiet_test_${triggerDate.getTime()}`;

      // 1. Full-Screen Intent trigger via Notifee
      let scheduledViaNotifee = false;
      if (Platform.OS === 'android') {
        try {
          const notifee = require('@notifee/react-native').default;
          const { AndroidImportance, AndroidCategory, AndroidVisibility, AndroidStyle, TriggerType, AlarmType } = require('@notifee/react-native');
          if (notifee) {
            await notifee.createTriggerNotification(
              {
                id: testId,
                title: `${firstName}, time for your medicine`,
                body: 'After food: Tablet 1 (1 tablet)',
                data: {
                  doseId: 'test_dose_now',
                  medicine_name: 'Tablet 1',
                  dose: '1 tablet',
                  tablets: '1',
                  time: formatTime12h(triggerDate.toISOString()),
                  scheduled_time: formatTime12h(triggerDate.toISOString()),
                  scheduled_at: triggerDate.toISOString(),
                  meal_slot: 'morning',
                  slot: 'morning',
                  meal_relation: 'after',
                  status: 'scheduled',
                  type: 'TEST_ALARM',
                },
                android: {
                  channelId: NOTIFEE_FULLSCREEN_CHANNEL_ID,
                  importance: AndroidImportance.HIGH,
                  category: AndroidCategory.CALL, // Highest wakeup privilege on Samsung One UI
                  sound: 'chime_reminder',
                  lightUpScreen: true,
                  fullScreenAction: {
                    id: 'default',
                  },
                  pressAction: {
                    id: 'default',
                  },
                  visibility: AndroidVisibility.PUBLIC,
                  autoCancel: false,
                  ongoing: true,
                },
              },
              {
                type: TriggerType.TIMESTAMP,
                timestamp: triggerDate.getTime(),
                alarmManager: {
                  type: AlarmType.SET_ALARM_CLOCK, // True hardware system alarm clock
                },
              }
            );
            // Return early on Android so Expo notifications does not compete or override the full-screen intent
            return;
          }
        } catch (notifErr) {
          console.warn('Test alarm Notifee error:', notifErr);
        }
      }

      // 2. Standard Expo Notification Trigger (acting as fallback on iOS/Web or non-Notifee devices)
      await Notifications.scheduleNotificationAsync({
        identifier: testId,
        content: {
          title: `${firstName}, time for your medicine`,
          body: 'After food: Tablet 1 (1 tablet)',
          sound: 'chime_reminder',
          categoryIdentifier: DOSE_NOTIFICATION_CATEGORY,
          data: {
            doseId: 'test_dose_now',
            type: 'TEST_ALARM',
          },
          priority: Notifications.AndroidNotificationPriority.MAX,
          vibrate: [0, 600, 300, 600, 300, 1000],
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          channelId: ANDROID_CHANNEL_ID,
        },
      });
    } catch (err) {
      console.warn('Immediate alarm test error:', err);
    }
  }
}
