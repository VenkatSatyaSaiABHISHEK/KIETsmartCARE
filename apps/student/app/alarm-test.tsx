import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  Platform,
  ActivityIndicator,
  Linking,
  Modal,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Clock,
  Volume2,
  Square,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  Check,
  X,
} from 'lucide-react-native';
import { getApiBaseUrl } from '../src/services/student-api';
import {
  enableAudioAndNotifications,
  startContinuousAlarm,
  stopAlarm,
} from '../src/services/sound-player';

const ROLL_STORAGE_KEY = 'KIET_ALARM_TEST_ROLL';
const CHANNEL_ID = 'kiet_alarm_foundation_v2';

interface ApiAlarm {
  id: string;
  medicine_name: string;
  dose: string;
  meal_relation: string;
  scheduled_at: string;
  slot: string;
}

interface DeviceCheckItem {
  key: string;
  label: string;
  ok: boolean;
  detail: string;
  actionLabel?: string;
  onFix?: () => void;
}

interface RingingAlarmInfo {
  id: string;
  title: string;
  subtitle: string;
  timeStr: string;
}

export default function AlarmFoundationScreen() {
  const [rollNumber, setRollNumber] = useState('23B21A4565');
  const [studentName, setStudentName] = useState<string | null>(null);
  const [alarms, setAlarms] = useState<ApiAlarm[]>([]);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [statusLog, setStatusLog] = useState<string>('Analyzing mobile device capabilities...');
  const [isLoading, setIsLoading] = useState(false);
  const [isRinging, setIsRinging] = useState(false);
  const [ringingAlarm, setRingingAlarm] = useState<RingingAlarmInfo | null>(null);
  const [deviceChecks, setDeviceChecks] = useState<DeviceCheckItem[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(true);
  const [nowClock, setNowClock] = useState('');

  // Track scheduled local timers so foreground exact alarms also open the Morning Alarm screen
  const pendingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    AsyncStorage.getItem(ROLL_STORAGE_KEY)
      .then((saved) => {
        if (saved) setRollNumber(saved);
      })
      .catch(() => {});

    initAlarmChannel();
    runDeviceAnalyzer();

    // Check if app was opened by a Notifee alarm notification
    let unsubNotifee: (() => void) | undefined;
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        const { EventType } = require('@notifee/react-native');
        if (notifee) {
          notifee.getInitialNotification().then((initial: any) => {
            if (initial?.notification) {
              const n = initial.notification;
              triggerAlarmScreen({
                id: n.id || 'alarm',
                title: n.title || 'Medicine Alarm',
                subtitle: n.body || 'Time to take your medicine',
                timeStr: new Date().toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                }),
              });
            }
          }).catch(() => {});

          unsubNotifee = notifee.onForegroundEvent(async ({ type, detail }: any) => {
            const actionId = detail?.pressAction?.id;
            const n = detail?.notification;
            if (type === EventType.ACTION_PRESS) {
              if (actionId === 'taken' || actionId === 'not_taken') {
                await dismissRingingAlarm(actionId === 'taken' ? 'Taken' : 'Not Taken');
                return;
              }
              if (actionId === 'snooze') {
                await dismissRingingAlarm('Snoozed 5m');
                handleQuickTestAlarm(300);
                return;
              }
            }
            if (type === EventType.PRESS || type === EventType.DELIVERED) {
              if (n?.data?.type === 'ALARM_FOUNDATION') {
                triggerAlarmScreen({
                  id: n.id || 'alarm',
                  title: n.title || 'Medicine Alarm',
                  subtitle: n.body || 'Time to take your medicine',
                  timeStr: new Date().toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  }),
                });
              }
            }
          });
        }
      } catch {}
    }

    const clockInterval = setInterval(() => {
      setNowClock(
        new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
    }, 1000);

    return () => {
      clearInterval(clockInterval);
      if (unsubNotifee) unsubNotifee();
      pendingTimersRef.current.forEach((t) => clearTimeout(t));
      pendingTimersRef.current.clear();
    };
  }, []);

  const triggerAlarmScreen = async (info: RingingAlarmInfo) => {
    setRingingAlarm(info);
    setIsRinging(true);
    await startContinuousAlarm().catch(() => {});
  };

  const dismissRingingAlarm = async (actionLabel: string) => {
    await stopAlarm().catch(() => {});
    setIsRinging(false);
    setRingingAlarm(null);
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        await notifee?.cancelDisplayedNotifications?.();
      } catch {}
    }
    setStatusLog(`Alarm marked: ${actionLabel}`);
  };

  const initAlarmChannel = async () => {
    await enableAudioAndNotifications();
    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        const { AndroidImportance } = require('@notifee/react-native');
        if (notifee) {
          await notifee.createChannel({
            id: CHANNEL_ID,
            name: 'KIET Medicine Alarm',
            importance: AndroidImportance.HIGH,
            sound: 'chime_reminder',
            vibration: true,
            vibrationPattern: [0, 600, 300, 600, 300, 1000],
            bypassDnd: true,
          });
        }
      } catch {}
    }
  };

  const runDeviceAnalyzer = async () => {
    setIsAnalyzing(true);
    const checks: DeviceCheckItem[] = [];

    const isExpoGo = Constants.appOwnership === 'expo';
    checks.push({
      key: 'runtime',
      label: 'Native Alarm Engine',
      ok: !isExpoGo,
      detail: isExpoGo ? 'Expo Go (Limited)' : `Standalone Build (${Platform.OS.toUpperCase()})`,
    });

    let notifOk = Platform.OS === 'web';
    if (Platform.OS !== 'web') {
      try {
        const perm = await Notifications.getPermissionsAsync();
        notifOk = perm.granted;
      } catch {}
    }
    checks.push({
      key: 'notifications',
      label: 'Notifications',
      ok: notifOk,
      detail: notifOk ? 'Allowed' : 'Blocked',
      actionLabel: notifOk ? undefined : 'Allow',
      onFix: async () => {
        await Notifications.requestPermissionsAsync();
        runDeviceAnalyzer();
      },
    });

    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        const { AndroidNotificationSetting } = require('@notifee/react-native');
        if (notifee) {
          const settings = await notifee.getNotificationSettings();
          const alarmEnabled = settings?.android?.alarm === AndroidNotificationSetting.ENABLED;
          checks.push({
            key: 'exact_alarm',
            label: 'Exact Alarms (AlarmManager)',
            ok: alarmEnabled,
            detail: alarmEnabled ? 'Allowed' : 'Disabled (Delays alarms)',
            actionLabel: alarmEnabled ? undefined : 'Enable',
            onFix: () => notifee.openAlarmPermissionSettings().catch(() => {}),
          });

          const batteryRestricted = await notifee.isBatteryOptimizationEnabled();
          checks.push({
            key: 'battery',
            label: 'Background Battery',
            ok: !batteryRestricted,
            detail: batteryRestricted ? 'Optimized (Tap Fix → Battery → Unrestricted)' : 'Unrestricted',
            actionLabel: batteryRestricted ? 'Fix' : undefined,
            onFix: () => Linking.openSettings().catch(() => {}),
          });
        }
      } catch {
        checks.push({
          key: 'notifee',
          label: 'Notifee Native Module',
          ok: false,
          detail: 'Unavailable in Expo Go',
        });
      }
    }

    let apiOk = false;
    const baseUrl = getApiBaseUrl();
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      apiOk = r.ok;
    } catch {}
    checks.push({
      key: 'api',
      label: 'Server API',
      ok: apiOk,
      detail: apiOk ? `Connected (${baseUrl})` : `Unreachable (${baseUrl})`,
    });

    setDeviceChecks(checks);
    const passed = checks.filter((c) => c.ok).length;
    setStatusLog(`Device Analyzer: ${passed}/${checks.length} checks passed.`);
    setIsAnalyzing(false);
  };

  const scheduleSingleAlarm = async (id: string, title: string, body: string, triggerDate: Date) => {
    await initAlarmChannel();

    // Schedule foreground timer too so if the app is open, Morning Alarm screen pops up at exact ms
    const delayMs = triggerDate.getTime() - Date.now();
    if (delayMs > 0 && delayMs <= 24 * 60 * 60 * 1000) {
      const existing = pendingTimersRef.current.get(id);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        triggerAlarmScreen({
          id,
          title,
          subtitle: body,
          timeStr: triggerDate.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }),
        });
      }, delayMs);
      pendingTimersRef.current.set(id, timer);
    }

    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        const { AndroidImportance, AndroidCategory, AndroidVisibility, TriggerType, AlarmType } =
          require('@notifee/react-native');
        if (notifee) {
          await notifee.createTriggerNotification(
            {
              id,
              title,
              body,
              data: { doseId: id, medicine_name: title, type: 'ALARM_FOUNDATION' },
              android: {
                channelId: CHANNEL_ID,
                importance: AndroidImportance.HIGH,
                category: AndroidCategory.ALARM,
                sound: 'chime_reminder',
                loopSound: true,
                lightUpScreen: true,
                fullScreenAction: { id: 'default' },
                pressAction: { id: 'default' },
                actions: [
                  { title: '✓ Taken', pressAction: { id: 'taken' } },
                  { title: 'Snooze 5m', pressAction: { id: 'snooze' } },
                  { title: '✕ Not Taken', pressAction: { id: 'not_taken' } },
                ],
                visibility: AndroidVisibility.PUBLIC,
                autoCancel: false,
                ongoing: true,
              },
            },
            {
              type: TriggerType.TIMESTAMP,
              timestamp: triggerDate.getTime(),
              alarmManager: {
                type: AlarmType.SET_ALARM_CLOCK,
                allowWhileIdle: true,
              },
            }
          );
          return 'Notifee SET_ALARM_CLOCK';
        }
      } catch (err: any) {
        setStatusLog(`Exact alarm fallback (${err?.message || 'error'})`);
      }
    }

    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        title,
        body,
        sound: 'chime_reminder',
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });
    return 'Expo Notification';
  };

  const handleFetchAndArm = async () => {
    const cleanRoll = rollNumber.trim().toUpperCase();
    if (!cleanRoll) {
      setStatusLog('Enter a Roll Number first.');
      return;
    }

    setIsLoading(true);
    setStatusLog(`Fetching alarms for ${cleanRoll}...`);
    try {
      await AsyncStorage.setItem(ROLL_STORAGE_KEY, cleanRoll);
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/student/alarms?roll_number=${encodeURIComponent(cleanRoll)}`);
      const data = await res.json();

      if (!res.ok || !data.success) {
        setStatusLog(data.error || `Could not fetch alarms for ${cleanRoll}`);
        setAlarms([]);
        return;
      }

      setStudentName(data.student?.name || cleanRoll);
      const list: ApiAlarm[] = data.alarms || [];
      setAlarms(list);

      await handleCancelAll(false);

      let armed = 0;
      for (const a of list) {
        const dt = new Date(a.scheduled_at);
        if (dt.getTime() > Date.now() + 2000) {
          await scheduleSingleAlarm(
            `dose_${a.id}`,
            `Medicine: ${a.medicine_name}`,
            `${a.dose} (${a.meal_relation} food)`,
            dt
          );
          armed++;
        }
      }
      setScheduledCount(armed);
      setStatusLog(
        armed > 0
          ? `Armed ${armed} alarm(s) for ${data.student?.name || cleanRoll}.`
          : `Loaded ${list.length} dose(s), none in future.`
      );
    } catch (err: any) {
      setStatusLog(`Network error: ${err?.message || 'Check server connection'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickTestAlarm = async (seconds: number) => {
    const target = new Date(Date.now() + seconds * 1000);
    const timeStr = target.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    try {
      const modeUsed = await scheduleSingleAlarm(
        `test_alarm_${Date.now()}`,
        'Medicine Time',
        `Scheduled test alarm for ${timeStr}`,
        target
      );
      setScheduledCount((c) => c + 1);
      setStatusLog(`Alarm set for ${timeStr} (${seconds}s) via ${modeUsed}.`);
    } catch (err: any) {
      setStatusLog(`Failed to set test alarm: ${err?.message}`);
    }
  };

  const handleCancelAll = async (updateMsg = true) => {
    pendingTimersRef.current.forEach((t) => clearTimeout(t));
    pendingTimersRef.current.clear();

    if (Platform.OS === 'android') {
      try {
        const notifee = require('@notifee/react-native').default;
        await notifee?.cancelAllNotifications?.();
      } catch {}
    }
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {}
    setScheduledCount(0);
    if (updateMsg) setStatusLog('All scheduled alarms cancelled.');
  };

  const handleToggleSoundTest = async () => {
    if (isRinging) {
      await stopAlarm();
      setIsRinging(false);
    } else {
      setIsRinging(true);
      await startContinuousAlarm();
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTag}>KIET ALARM FOUNDATION</Text>
            <Text style={styles.title}>Alarm Test & Sync</Text>
          </View>
          <Text style={styles.clockText}>{nowClock}</Text>
        </View>

        <View style={styles.statusBox}>
          <Text style={styles.statusText}>{statusLog}</Text>
        </View>

        {/* 1. Live Mobile Device & Permission Analyzer */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowLeft}>
              <ShieldCheck size={18} color="#0F172A" />
              <Text style={styles.cardTitle}>Mobile Device Analyzer</Text>
            </View>
            <TouchableOpacity style={styles.grayBtn} onPress={runDeviceAnalyzer} disabled={isAnalyzing}>
              <Text style={styles.grayBtnText}>{isAnalyzing ? 'Checking...' : 'Re-check'}</Text>
            </TouchableOpacity>
          </View>

          <View style={{ marginTop: 10, gap: 8 }}>
            {deviceChecks.map((chk) => (
              <View
                key={chk.key}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: chk.ok ? '#F0FDF4' : '#FEF2F2',
                  borderWidth: 1,
                  borderColor: chk.ok ? '#BBF7D0' : '#FECACA',
                }}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={styles.rowLeft}>
                    {chk.ok ? (
                      <CheckCircle2 size={14} color="#059669" />
                    ) : (
                      <AlertTriangle size={14} color="#DC2626" />
                    )}
                    <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                      {chk.label}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, color: chk.ok ? '#166534' : '#991B1B', marginTop: 2 }}>
                    {chk.detail}
                  </Text>
                </View>

                {chk.actionLabel && chk.onFix && (
                  <TouchableOpacity style={styles.smallDarkBtn} onPress={chk.onFix}>
                    <Text style={styles.smallDarkBtnText}>{chk.actionLabel}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        </View>

        {/* 2. Quick Local Alarm Tests */}
        <View style={styles.card}>
          <View style={styles.rowLeft}>
            <Clock size={18} color="#0F172A" />
            <Text style={styles.cardTitle}>Test Background Alarm</Text>
          </View>
          <Text style={styles.cardSub}>
            Tap a timer to test. The Morning Alarm screen &amp; chime sound will trigger at the exact second.
          </Text>

          <View style={styles.testRow}>
            <TouchableOpacity style={styles.testBtn} onPress={() => handleQuickTestAlarm(10)}>
              <Text style={styles.testBtnText}>Ring in 10s</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.testBtn} onPress={() => handleQuickTestAlarm(30)}>
              <Text style={styles.testBtnText}>Ring in 30s</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.testBtn} onPress={() => handleQuickTestAlarm(60)}>
              <Text style={styles.testBtnText}>Ring in 1m</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.rowBetween, { marginTop: 12 }]}>
            <TouchableOpacity
              style={[styles.grayBtn, isRinging && { backgroundColor: '#DC2626' }]}
              onPress={handleToggleSoundTest}
            >
              <View style={styles.rowLeft}>
                {isRinging ? <Square size={14} color="#FFF" /> : <Volume2 size={14} color="#0F172A" />}
                <Text style={[styles.grayBtnText, isRinging && { color: '#FFF' }]}>
                  {isRinging ? 'Stop Sound' : 'Test Chime Sound'}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.grayBtn} onPress={() => handleCancelAll(true)}>
              <View style={styles.rowLeft}>
                <Trash2 size={14} color="#B91C1C" />
                <Text style={[styles.grayBtnText, { color: '#B91C1C' }]}>
                  Clear ({scheduledCount})
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. Roll Number API Sync (No Login) */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>SYNC FROM DOCTOR PRESCRIPTION (NO LOGIN)</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={rollNumber}
              onChangeText={setRollNumber}
              placeholder="Roll Number (e.g. 23B21A4565)"
              autoCapitalize="characters"
            />
            <TouchableOpacity
              style={styles.fetchBtn}
              onPress={handleFetchAndArm}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <RefreshCw size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>

          {studentName && <Text style={styles.studentBanner}>Student: {studentName}</Text>}

          {alarms.length > 0 && (
            <View style={styles.alarmList}>
              {alarms.map((a) => (
                <View key={a.id} style={styles.alarmItem}>
                  <View>
                    <Text style={styles.alarmMed}>{a.medicine_name}</Text>
                    <Text style={styles.alarmSub}>
                      {a.dose} · {a.meal_relation} food
                    </Text>
                  </View>
                  <Text style={styles.alarmTime}>
                    {new Date(a.scheduled_at).toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Morning-Alarm-Style Full-Screen Ringing View */}
      <Modal visible={Boolean(ringingAlarm)} animationType="slide" presentationStyle="fullScreen">
        <SafeAreaView style={styles.alarmScreen}>
          <View style={styles.alarmCenter}>
            <Text style={styles.alarmTag}>MEDICINE REMINDER</Text>
            <Text style={styles.alarmBigTime}>{ringingAlarm?.timeStr || nowClock}</Text>
            <Text style={styles.alarmBigTitle}>{ringingAlarm?.title || 'Medicine Time'}</Text>
            <Text style={styles.alarmBigSub}>
              {ringingAlarm?.subtitle || 'Please take your scheduled medicine now.'}
            </Text>
          </View>

          <View style={styles.alarmActions}>
            <TouchableOpacity
              style={styles.takenBtn}
              onPress={() => dismissRingingAlarm('Taken')}
              activeOpacity={0.85}
            >
              <Check size={20} color="#FFFFFF" />
              <Text style={styles.takenBtnText}>Taken</Text>
            </TouchableOpacity>

            <View style={styles.secondaryActions}>
              <TouchableOpacity
                style={styles.snoozeBtn}
                onPress={() => {
                  dismissRingingAlarm('Snoozed 5 min');
                  handleQuickTestAlarm(300);
                }}
              >
                <Clock size={16} color="#0F172A" />
                <Text style={styles.snoozeBtnText}>Snooze 5m</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.notTakenBtn}
                onPress={() => dismissRingingAlarm('Not Taken')}
              >
                <X size={16} color="#B91C1C" />
                <Text style={styles.notTakenBtnText}>Not Taken</Text>
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FAF9F5' },
  container: { padding: 20, maxWidth: 520, width: '100%', alignSelf: 'center', gap: 14 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  brandTag: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, color: '#64748B' },
  title: { fontSize: 24, fontWeight: '700', color: '#0F172A', marginTop: 2 },
  clockText: { fontSize: 13, fontWeight: '700', color: '#1D4ED8', fontVariant: ['tabular-nums'] },
  statusBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusText: { fontSize: 13, color: '#0F172A', fontWeight: '500' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  cardSub: { fontSize: 12, color: '#64748B', marginTop: 4, lineHeight: 18 },
  smallDarkBtn: { backgroundColor: '#0F172A', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  smallDarkBtnText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  grayBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  grayBtnText: { fontSize: 12, fontWeight: '600', color: '#0F172A' },
  testRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  testBtn: {
    flex: 1,
    height: 42,
    backgroundColor: '#0F172A',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: '#64748B', marginBottom: 10 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  fetchBtn: {
    width: 48,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentBanner: { marginTop: 10, fontSize: 13, fontWeight: '600', color: '#059669' },
  alarmList: { marginTop: 10, gap: 8 },
  alarmItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  alarmMed: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  alarmSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  alarmTime: { fontSize: 13, fontWeight: '700', color: '#1D4ED8' },
  alarmScreen: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'space-between',
    padding: 28,
  },
  alarmCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  alarmTag: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
    color: '#93C5FD',
    marginBottom: 12,
  },
  alarmBigTime: {
    fontSize: 48,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    marginBottom: 16,
  },
  alarmBigTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 8,
  },
  alarmBigSub: {
    fontSize: 15,
    color: '#CBD5E1',
    textAlign: 'center',
  },
  alarmActions: {
    gap: 12,
    paddingBottom: 16,
  },
  takenBtn: {
    height: 56,
    borderRadius: 14,
    backgroundColor: '#16A34A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  takenBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  secondaryActions: {
    flexDirection: 'row',
    gap: 12,
  },
  snoozeBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  snoozeBtnText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '600',
  },
  notTakenBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  notTakenBtnText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '600',
  },
});
