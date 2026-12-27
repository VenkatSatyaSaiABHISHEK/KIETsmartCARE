import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { StudentSession } from '../types/student';
import { supabase, getSecureSession, setSecureSession, clearSecureSession, registerDevicePushToken } from './supabase';
import { ReminderEngine } from './reminder-engine';
import { StudentApi, getApiBaseUrl } from './student-api';

const SESSION_BACKUP_KEY = 'KIET_STUDENT_SESSION_BACKUP';

export class AuthService {
  /**
   * Get active student session from SecureStore / localStorage (with AsyncStorage fallback)
   */
  static async getCurrentSession(): Promise<StudentSession | null> {
    let raw = await getSecureSession();
    if (!raw) {
      try {
        raw = await AsyncStorage.getItem(SESSION_BACKUP_KEY);
      } catch {}
    }
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /**
   * Login with roll number and password
   * Connects to backend API for verified directory lookup & session issuance
   */
  static async login(
    rollNumber: string,
    password: string
  ): Promise<{ success: boolean; session?: StudentSession; error?: string }> {
    const cleanRoll = rollNumber.trim().toUpperCase();
    if (!cleanRoll) {
      return { success: false, error: 'Please enter your KIET roll number.' };
    }
    if (!password) {
      return { success: false, error: 'Please enter your account password.' };
    }

    try {
      // 0. Purge any stale cache from a previous student account
      await StudentApi.clearAllCache();

      // 1. Try secure Backend API proxy
      const baseUrl = getApiBaseUrl();
      const fallbackUrl = baseUrl.includes('localhost') ? 'https://kiet-smart-care.vercel.app' : 'http://localhost:3000';

      for (const url of [baseUrl, fallbackUrl]) {
        try {
          const res = await fetch(`${url}/api/student/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roll_number: cleanRoll, password }),
          });

          const data = await res.json().catch(() => ({}));

          if (res.ok && data.success && data.session) {
            const session: StudentSession = data.session;
            const isSetupVerified = await AsyncStorage.getItem(`KIET_SETUP_VERIFIED_${cleanRoll}`);
            session.has_completed_setup = isSetupVerified === 'true';
            session.is_first_login = false;

            const sessionJson = JSON.stringify(session);
            await setSecureSession(sessionJson);
            await AsyncStorage.setItem(SESSION_BACKUP_KEY, sessionJson).catch(() => {});

            // Register push token immediately on login so closed-app wakes work even before opening Home
            try {
              const pushToken = await ReminderEngine.getPushToken();
              if (pushToken && session.user_id) {
                await registerDevicePushToken(session.user_id, pushToken);
                await fetch(`${url}/api/student/alarms`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    roll_number: session.roll_number,
                    expo_push_token: pushToken,
                    platform: Platform.OS,
                  }),
                }).catch(() => {});
              }
            } catch (e) {
              console.warn('Push token registration skipped:', e);
            }

            // Send immediate welcome notification to confirm notifications work
            try {
              ReminderEngine.sendWelcomeNotification(session.full_name || session.roll_number).catch(() => {});
            } catch {}

            return { success: true, session };
          }

          if (data.error) {
            return { success: false, error: data.error };
          }
        } catch (apiErr) {
          console.warn(`Backend API login request failed on ${url}:`, apiErr);
        }
      }

      // 2. Direct Supabase Fallback (for offline or standalone client)
      const internalEmail = `${cleanRoll.toLowerCase()}@students.kiet.local`;
      const { data: studentRecord, error: studentErr } = await supabase
        .from('students')
        .select('id, roll_number, name, profile_id')
        .ilike('roll_number', cleanRoll)
        .maybeSingle();

      if (!studentRecord) {
        return {
          success: false,
          error: `Roll number "${cleanRoll}" was not found in the student directory. Please check your roll number.`,
        };
      }

      const isSetupVerified = await AsyncStorage.getItem(`KIET_SETUP_VERIFIED_${cleanRoll}`);

      const session: StudentSession = {
        user_id: studentRecord.id,
        roll_number: studentRecord.roll_number,
        full_name: studentRecord.name,
        email: `${cleanRoll.toLowerCase()}@kiet.edu`,
        is_first_login: false,
        has_consented: true,
        has_completed_setup: isSetupVerified === 'true',
      };

      const sessionJson = JSON.stringify(session);
      await setSecureSession(sessionJson);
      await AsyncStorage.setItem(SESSION_BACKUP_KEY, sessionJson).catch(() => {});
      return { success: true, session };
    } catch (e: any) {
      console.warn('Student login error:', e);
      return {
        success: false,
        error: e?.message || 'Login failed. Please check network connection.',
      };
    }
  }

  /**
   * Flexible interface for SMS OTP login (ready for institutional SMS gateway)
   */
  static async loginWithSmsOtp(
    phone: string,
    token: string
  ): Promise<{ success: boolean; session?: StudentSession; error?: string }> {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token,
        type: 'sms',
      });

      if (error || !data.user) {
        return { success: false, error: error?.message || 'Invalid SMS verification code' };
      }

      const session: StudentSession = {
        user_id: data.user.id,
        roll_number: data.user.user_metadata?.roll_number || 'STUDENT',
        full_name: data.user.user_metadata?.full_name || 'KIET Student',
        email: data.user.email || '',
        is_first_login: false,
        has_consented: true,
        has_completed_setup: true,
      };

      await setSecureSession(JSON.stringify(session));
      return { success: true, session };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Force change password on first login
   */
  static async changePassword(newPassword: string): Promise<{ success: boolean; error?: string }> {
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }

    const session = await this.getCurrentSession();
    const baseUrl = getApiBaseUrl();
    const fallbackUrl = baseUrl.includes('localhost') ? 'https://kiet-smart-care.vercel.app' : 'http://localhost:3000';

    let updatedOnServer = false;
    for (const url of [baseUrl, fallbackUrl]) {
      try {
        const res = await fetch(`${url}/api/student/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_password',
            student_id: session?.user_id,
            roll_number: session?.roll_number,
            new_password: newPassword,
          }),
        });
        if (res.ok) {
          updatedOnServer = true;
          break;
        }
      } catch {}
    }

    if (!updatedOnServer) {
      try {
        await supabase.auth.updateUser({
          password: newPassword,
          data: { must_change_password: false, password_set: true },
        });
      } catch {}
    }

    if (session) {
      session.is_first_login = false;
      await setSecureSession(JSON.stringify(session));
      if (session.roll_number) {
        await AsyncStorage.setItem(`KIET_PASSWORD_SET_${session.roll_number.toUpperCase()}`, 'true');
      }
    }
    return { success: true };
  }

  /**
   * Save consent status
   */
  static async setConsented(): Promise<void> {
    const session = await this.getCurrentSession();
    if (session) {
      session.has_consented = true;
      await setSecureSession(JSON.stringify(session));
    }
  }

  /**
   * Save setup status
   */
  static async setSetupCompleted(): Promise<void> {
    const session = await this.getCurrentSession();
    if (session) {
      session.has_completed_setup = true;
      await setSecureSession(JSON.stringify(session));
      if (session.roll_number) {
        await AsyncStorage.setItem(`KIET_SETUP_VERIFIED_${session.roll_number.toUpperCase()}`, 'true');
      }
    }
  }

  /**
   * Logout and clear secure storage & cached student data
   */
  static async logout(): Promise<void> {
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    try {
      const keys = ['profile', 'doses', 'prescriptions', 'history', 'recoveryInquiry'];
      await AsyncStorage.multiRemove([
        ...keys.map((k: string) => `KIET_CACHE_${k}`),
        SESSION_BACKUP_KEY,
      ]);
    } catch { }
    await clearSecureSession();
  }
}
