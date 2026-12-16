import { Platform } from 'react-native';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type SoundTheme = 'chime';

export interface SoundOption {
  id: SoundTheme;
  title: string;
  subtitle: string;
  badge: string;
  nativeAsset: any;
}

export const SOUND_OPTIONS: SoundOption[] = [
  {
    id: 'chime',
    title: 'Crystal Medical Chime',
    subtitle: 'Smooth, clear rising chime for medicine reminders',
    badge: 'SMOOTH',
    nativeAsset: require('../../assets/sounds/chime_reminder.wav'),
  },
];

const SOUND_PREF_KEY = '@kiet_selected_sound_theme';

let currentTheme: SoundTheme = 'chime';
let activeSound: Audio.Sound | null = null;
let alarmLoopTimer: ReturnType<typeof setInterval> | null = null;
let isRinging = false;

// Load saved sound preference
AsyncStorage.getItem(SOUND_PREF_KEY)
  .then((saved) => {
    if (saved && SOUND_OPTIONS.some((o) => o.id === saved)) {
      currentTheme = saved as SoundTheme;
    }
  })
  .catch(() => {});

export async function setSelectedSoundTheme(theme: SoundTheme): Promise<void> {
  currentTheme = theme;
  try {
    await AsyncStorage.setItem(SOUND_PREF_KEY, theme);
  } catch {}
}

export function getSelectedSoundTheme(): SoundTheme {
  return currentTheme;
}

async function configureAudioMode(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
    });
  } catch {}
}

export async function enableAudioAndNotifications(): Promise<boolean> {
  await configureAudioMode();
  return true;
}

async function unloadActiveSound(): Promise<void> {
  if (activeSound) {
    try {
      await activeSound.stopAsync();
    } catch {}
    try {
      await activeSound.unloadAsync();
    } catch {}
    activeSound = null;
  }
}

export async function previewSound(theme: SoundTheme): Promise<void> {
  await stopAlarm();
  await configureAudioMode();
  const option = SOUND_OPTIONS.find((o) => o.id === theme) || SOUND_OPTIONS[0];
  try {
    const { sound } = await Audio.Sound.createAsync(option.nativeAsset, {
      shouldPlay: true,
      volume: 1.0,
    });
    activeSound = sound;
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        sound.unloadAsync().catch(() => {});
        if (activeSound === sound) activeSound = null;
      }
    });
  } catch (err) {
    console.warn('Preview sound error:', err);
  }
}

export async function playAlarmChime(): Promise<void> {
  await previewSound(currentTheme);
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }
}

export async function startContinuousAlarm(): Promise<void> {
  if (isRinging) return;
  isRinging = true;
  await stopAlarmSoundOnly();
  await configureAudioMode();

  const option = SOUND_OPTIONS.find((o) => o.id === currentTheme) || SOUND_OPTIONS[0];
  try {
    const { sound } = await Audio.Sound.createAsync(option.nativeAsset, {
      shouldPlay: true,
      isLooping: true,
      volume: 1.0,
    });
    activeSound = sound;
  } catch (err) {
    console.warn('Continuous alarm error:', err);
  }

  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    alarmLoopTimer = setInterval(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    }, 2000);
  }
}

async function stopAlarmSoundOnly(): Promise<void> {
  if (alarmLoopTimer) {
    clearInterval(alarmLoopTimer);
    alarmLoopTimer = null;
  }
  await unloadActiveSound();
}

export async function stopAlarm(): Promise<void> {
  isRinging = false;
  await stopAlarmSoundOnly();
}

export const stopPreviewSound = stopAlarm;

export function isAlarmRinging(): boolean {
  return isRinging;
}
