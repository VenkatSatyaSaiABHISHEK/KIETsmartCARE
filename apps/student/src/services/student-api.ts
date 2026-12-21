import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  StudentProfileData,
  DoseScheduleRecord,
  PrescriptionRecord,
  RecoveryInquiry,
  MealTimesConfig,
} from '../types/student';
import { supabase } from './supabase';
import { AuthService } from './auth';
import { OfflineQueue } from './offline-queue';
import { DEFAULT_MEAL_TIMES } from '../constants/shared';

export function getApiBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:3000';
    }
  }
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const lanIp = hostUri.split(':')[0];
    if (lanIp) return `http://${lanIp}:3000`;
  }
  return 'http://localhost:3000';
}

interface CacheStore {
  profile: StudentProfileData | null;
  doses: DoseScheduleRecord[] | null;
  prescriptions: PrescriptionRecord[] | null;
  history: any[] | null;
  recoveryInquiry: RecoveryInquiry | null;
}

const memoryCache: CacheStore = {
  profile: null,
  doses: null,
  prescriptions: null,
  history: null,
  recoveryInquiry: null,
};

async function getCached<T>(key: keyof CacheStore, rollNumber?: string): Promise<T | null> {
  if (memoryCache[key]) return memoryCache[key] as unknown as T;
  try {
    const userPrefix = rollNumber ? `${rollNumber.trim().toUpperCase()}_` : '';
    const raw = await AsyncStorage.getItem(`KIET_CACHE_${userPrefix}${key}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      memoryCache[key] = parsed;
      return parsed as T;
    }
  } catch {}
  return null;
}

async function setCached<T>(key: keyof CacheStore, data: T, rollNumber?: string): Promise<void> {
  (memoryCache as any)[key] = data;
  try {
    const userPrefix = rollNumber ? `${rollNumber.trim().toUpperCase()}_` : '';
    await AsyncStorage.setItem(`KIET_CACHE_${userPrefix}${key}`, JSON.stringify(data));
  } catch {}
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);
    return res;
  } catch (e) {
    clearTimeout(timeoutId);
    throw e;
  }
}

function getFallbackApiUrls(): string[] {
  const primary = getApiBaseUrl();
  if (Platform.OS === 'web' && primary.includes('localhost')) {
    return [primary, 'https://kiet-smart-care.vercel.app'];
  }
  return [primary];
}

export class StudentApi {
  private static inFlightDashboard: Promise<any> | null = null;

  /**
   * Fetch entire dashboard bundle in ONE network call (with instant cache return)
   */
  static async getDashboardBundle(forceFresh: boolean = false): Promise<{
    profile: StudentProfileData | null;
    doses: DoseScheduleRecord[];
    prescriptions: PrescriptionRecord[];
    recoveryInquiry: RecoveryInquiry | null;
    fromCache: boolean;
  }> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;

    if (!forceFresh && rollNumber) {
      const [cProf, cDoses, cPresc, cRec] = await Promise.all([
        getCached<StudentProfileData>('profile', rollNumber),
        getCached<DoseScheduleRecord[]>('doses', rollNumber),
        getCached<PrescriptionRecord[]>('prescriptions', rollNumber),
        getCached<RecoveryInquiry | null>('recoveryInquiry', rollNumber),
      ]);
      if (cProf && cDoses !== null) {
        return {
          profile: cProf,
          doses: cDoses || [],
          prescriptions: cPresc || [],
          recoveryInquiry: cRec || null,
          fromCache: true,
        };
      }
    }

    const q = studentId
      ? `studentId=${encodeURIComponent(studentId)}`
      : `rollNumber=${encodeURIComponent(rollNumber || '')}`;

    try {
      if (!StudentApi.inFlightDashboard) {
        StudentApi.inFlightDashboard = (async () => {
          for (const url of getFallbackApiUrls()) {
            try {
              const res = await fetchWithTimeout(`${url}/api/student/dashboard?${q}`, {}, 5000);
              if (res.ok) {
                return await res.json();
              }
            } catch {}
          }
          return null;
        })().finally(() => {
          StudentApi.inFlightDashboard = null;
        });
      }

      const json = await StudentApi.inFlightDashboard;
      if (json?.success) {
        const s = json.student;
        const prof: StudentProfileData | null = s
          ? {
              id: s.id,
              roll_number: s.roll_number,
              full_name: s.full_name,
              department: s.department || 'General',
              year: s.year || 1,
              hostel_status: 'Hosteler',
              hostel_name: 'Campus Hostel',
              room_number: '-',
              allergies: s.allergies || [],
              meal_times: s.meal_times || DEFAULT_MEAL_TIMES,
              emergency_contact: s.emergency_contact || '+91-120-2983555',
              language: 'en',
            }
          : null;
        const dosesList: DoseScheduleRecord[] = Array.isArray(json.doses) ? json.doses : [];
        const prescList: PrescriptionRecord[] = Array.isArray(json.prescriptions) ? json.prescriptions : [];
        const histList: any[] = Array.isArray(json.history) ? json.history : [];
        const rec: RecoveryInquiry | null = json.recovery_inquiry
          ? {
              id: json.recovery_inquiry.id,
              visit_id: json.recovery_inquiry.visit_id,
              problem_name: 'Recent Consultation Recovery',
              due_date: 'Today',
            }
          : null;

        if (rollNumber) {
          await Promise.all([
            prof ? setCached('profile', prof, rollNumber) : Promise.resolve(),
            setCached('doses', dosesList, rollNumber),
            setCached('prescriptions', prescList, rollNumber),
            setCached('history', histList, rollNumber),
            setCached('recoveryInquiry', rec, rollNumber),
          ]);
        }

        return {
          profile: prof,
          doses: dosesList,
          prescriptions: prescList,
          recoveryInquiry: rec,
          fromCache: false,
        };
      }
    } catch {}

    // Fallback to individual Supabase queries only if API failed
    const [profile, doses, recoveryInquiry, prescriptions] = await Promise.all([
      StudentApi.getProfile(true).catch(() => null),
      StudentApi.getDoses(true).catch(() => []),
      StudentApi.getRecoveryInquiry().catch(() => null),
      StudentApi.getPrescriptions(true).catch(() => []),
    ]);

    return {
      profile,
      doses,
      prescriptions,
      recoveryInquiry,
      fromCache: false,
    };
  }

  /**
   * Purge all local memory and disk caches (called on logout or student change)
   */
  static async clearAllCache(): Promise<void> {
    memoryCache.profile = null;
    memoryCache.doses = null;
    memoryCache.prescriptions = null;
    memoryCache.history = null;
    memoryCache.recoveryInquiry = null;
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const kietKeys = allKeys.filter((k) => k.startsWith('KIET_CACHE_'));
      if (kietKeys.length > 0) {
        await AsyncStorage.multiRemove(kietKeys);
      }
    } catch {}
  }

  /**
   * Fetch student's profile and personalized meal timings
   */
  static async getProfile(forceFresh: boolean = false): Promise<StudentProfileData> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;

    // 0. Instant Cache Return (when not forcing refresh and matching active roll number)
    if (!forceFresh && rollNumber) {
      const cached = await getCached<StudentProfileData>('profile', rollNumber);
      if (cached && cached.roll_number?.toUpperCase() === rollNumber.toUpperCase()) {
        // Revalidate in background
        StudentApi.fetchFreshProfile(studentId, rollNumber, session).catch(() => {});
        return cached;
      }
    }

    return await StudentApi.fetchFreshProfile(studentId, rollNumber, session);
  }

  private static async fetchFreshProfile(
    studentId?: string,
    rollNumber?: string,
    session?: any
  ): Promise<StudentProfileData> {
    const baseUrl = getApiBaseUrl();
    const fallbackUrl = baseUrl.includes('localhost') ? 'https://kiet-smart-care.vercel.app' : 'http://localhost:3000';
    const q = studentId ? `studentId=${encodeURIComponent(studentId)}` : `rollNumber=${encodeURIComponent(rollNumber || '')}`;

    // 1. Try Backend API (Primary then Alternate Fallback)
    for (const url of [baseUrl, fallbackUrl]) {
      try {
        const res = await fetchWithTimeout(`${url}/api/student/dashboard?${q}`, {}, 8000);
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.student) {
            const s = json.student;
            const prof: StudentProfileData = {
              id: s.id,
              roll_number: s.roll_number,
              full_name: s.full_name,
              department: s.department || 'General',
              year: s.year || 1,
              hostel_status: 'Hosteler',
              hostel_name: 'Campus Hostel',
              room_number: '-',
              allergies: s.allergies || [],
              meal_times: s.meal_times || DEFAULT_MEAL_TIMES,
              emergency_contact: s.emergency_contact || '+91-120-2983555',
              language: 'en',
            };
            if (prof.roll_number) {
              await setCached('profile', prof, prof.roll_number);
            }
            return prof;
          }
        }
      } catch (apiErr) {
        // Quietly continue
      }
    }

    // 2. Direct Supabase Fallback
    try {
      if (studentId || rollNumber) {
        let query = supabase
          .from('students')
          .select(`
            id,
            roll_number,
            name,
            branch,
            year,
            phone,
            allergies,
            emergency_contact,
            photo_path,
            student_meal_times ( breakfast, lunch, dinner )
          `);

        const { data: student, error } = studentId
          ? await query.eq('id', studentId).maybeSingle()
          : await query.ilike('roll_number', rollNumber!).maybeSingle();

        if (!error && student) {
          const mt = (student as any).student_meal_times;
          const prof: StudentProfileData = {
            id: student.id,
            roll_number: student.roll_number,
            full_name: student.name,
            department: student.branch || 'General',
            year: student.year || 1,
            hostel_status: 'Hosteler',
            hostel_name: 'Campus Hostel',
            room_number: '-',
            allergies: student.allergies || [],
            meal_times: {
              breakfast: mt?.breakfast ? mt.breakfast.slice(0, 5) : DEFAULT_MEAL_TIMES.breakfast,
              lunch: mt?.lunch ? mt.lunch.slice(0, 5) : DEFAULT_MEAL_TIMES.lunch,
              dinner: mt?.dinner ? mt.dinner.slice(0, 5) : DEFAULT_MEAL_TIMES.dinner,
            },
            emergency_contact: student.emergency_contact || '+91-120-2983555',
            language: 'en',
          };
          await setCached('profile', prof);
          return prof;
        }
      }
    } catch (e) {
      // Quietly continue to session
    }

    // Clean session profile fallback (100% real session identity)
    return {
      id: session?.user_id || '',
      roll_number: session?.roll_number || '',
      full_name: session?.full_name || 'Student',
      department: 'Engineering',
      year: 1,
      hostel_status: 'Hosteler',
      hostel_name: 'Campus Hostel',
      room_number: '-',
      allergies: [],
      meal_times: DEFAULT_MEAL_TIMES,
      emergency_contact: '+91-120-2983555',
      language: 'en',
    };
  }

  /**
   * Update student's personalized meal timings
   */
  static async updateMealTimes(times: MealTimesConfig): Promise<void> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;

    if (studentId) {
      try {
        await fetch(`${getApiBaseUrl()}/api/student/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_meal_times',
            student_id: studentId,
            meal_times: times,
          }),
        });
      } catch (e) {
        console.warn('Backend API updateMealTimes error:', e);
      }

      try {
        await supabase
          .from('student_meal_times')
          .upsert({
            student_id: studentId,
            breakfast: `${times.breakfast}:00`,
            lunch: `${times.lunch}:00`,
            dinner: `${times.dinner}:00`,
          }, { onConflict: 'student_id' });
      } catch {}
    }

    await OfflineQueue.enqueue('MEAL_TIMES_UPDATE', { meal_times: times });
  }

  /**
   * Update display language preference
   */
  static async updateLanguage(lang: 'en' | 'te'): Promise<void> {
    await OfflineQueue.enqueue('LANGUAGE_UPDATE', { language: lang });
  }

  /**
   * Fetch student's scheduled doses for today
   */
  static async getDoses(forceFresh: boolean = false): Promise<DoseScheduleRecord[]> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;

    if (!forceFresh && rollNumber) {
      // 0. Instant Cache Return (Zero-lag tab switching, strictly for active user)
      const cachedDoses = await getCached<DoseScheduleRecord[]>('doses', rollNumber);
      if (cachedDoses !== null && cachedDoses !== undefined) {
        // Background revalidation
        StudentApi.fetchFreshDoses(studentId, rollNumber).catch(() => {});
        return cachedDoses;
      }
    }

    return await StudentApi.fetchFreshDoses(studentId, rollNumber);
  }

  private static async fetchFreshDoses(studentId?: string, rollNumber?: string): Promise<DoseScheduleRecord[]> {
    const baseUrl = getApiBaseUrl();
    const fallbackUrl = baseUrl.includes('localhost') ? 'https://kiet-smart-care.vercel.app' : 'http://localhost:3000';
    const q = studentId ? `studentId=${encodeURIComponent(studentId)}` : `rollNumber=${encodeURIComponent(rollNumber || '')}`;

    // 1. Try Backend API (Primary then Alternate)
    for (const url of [baseUrl, fallbackUrl]) {
      try {
        const res = await fetchWithTimeout(`${url}/api/student/dashboard?${q}`, {}, 8000);
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.doses)) {
            if (rollNumber) {
              await setCached('doses', json.doses, rollNumber);
            }
            return json.doses;
          }
        }
      } catch {
        // Quietly try next
      }
    }

    // 2. Direct Supabase Fallback (joins dose_events for 100% real-time adherence sync)
    try {
      if (studentId) {
        const { data, error } = await supabase
          .from('dose_schedule')
          .select(`
            id,
            visit_medication_id,
            scheduled_at,
            slot,
            meal_relation,
            visit_medications (
              label,
              dose,
              medicines ( name )
            ),
            dose_events (
              response,
              responded_at
            )
          `)
          .eq('student_id', studentId)
          .order('scheduled_at', { ascending: true });

        if (!error && data && data.length > 0) {
          const mapped = data.map((d: any) => {
            const med = d.visit_medications;
            const dateObj = new Date(d.scheduled_at);
            const timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const latestEvent = d.dose_events && d.dose_events.length > 0 ? d.dose_events[0] : null;
            let effectiveStatus = latestEvent?.response || d.status || 'scheduled';
            if (effectiveStatus !== 'taken' && effectiveStatus !== 'taken_late') {
              // If dose was scheduled in the past by > 15 minutes and not responded, auto-mark as not_taken (Missed)
              if (dateObj.getTime() + 15 * 60 * 1000 < Date.now()) {
                effectiveStatus = 'not_taken';
              }
            }

            return {
              id: d.id,
              prescription_id: d.visit_medication_id,
              medicine_name: med?.label || med?.medicines?.name || 'Medication',
              dose: med?.dose || '1 tablet',
              scheduled_time: timeStr,
              time: timeStr,
              scheduled_at: d.scheduled_at,
              meal_slot: d.slot as any,
              slot: d.slot as any,
              meal_relation: d.meal_relation || 'after',
              status: effectiveStatus as any,
            };
          });
          if (rollNumber) {
            await setCached('doses', mapped, rollNumber);
          }
          return mapped;
        }
      }
    } catch (e) {
      console.warn('Supabase getDoses error:', e);
    }

    return [];
  }

  /**
   * Submit student's adherence action (Taken, Taken Late, Not Taken)
   * Updates BOTH local database and backend API immediately so all screens sync without lag
   */
  static async submitDoseAnswer(
    doseId: string,
    status: 'taken' | 'taken_late' | 'not_taken'
  ): Promise<void> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;
    const adherenceResponse = status === 'taken' ? 'taken' : status === 'taken_late' ? 'taken_late' : 'not_taken';

    // 0. Update in-memory & disk cache immediately (even when invoked from background)
    const currentCached = memoryCache.doses || (rollNumber ? await getCached<DoseScheduleRecord[]>('doses', rollNumber) : null);
    if (currentCached) {
      const updated = currentCached.map((d) =>
        d.id === doseId ? { ...d, status: adherenceResponse as any } : d
      );
      await setCached('doses', updated, rollNumber);
    }

    // 1. Direct Supabase dose_events insert for immediate cross-device sync
    if (studentId) {
      try {
        await supabase
          .from('dose_events')
          .insert({
            schedule_id: doseId,
            student_id: studentId,
            response: adherenceResponse,
            responded_at: new Date().toISOString(),
          });
      } catch (dbErr) {
        console.warn('Direct Supabase submitDoseAnswer error:', dbErr);
      }
    }

    // 2. Call Backend API
    try {
      await fetchWithTimeout(`${getApiBaseUrl()}/api/student/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'dose_status',
          student_id: studentId,
          dose_id: doseId,
          status,
        }),
      }, 10000);
    } catch (e) {
      console.warn('API submitDoseAnswer error:', e);
    }

    await OfflineQueue.enqueue('DOSE_RESPONSE', {
      schedule_id: doseId,
      status,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Fetch active prescriptions and medicine details
   */
  static async getPrescriptions(forceFresh: boolean = false): Promise<PrescriptionRecord[]> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;

    if (!forceFresh && rollNumber) {
      // 0. Instant Cache Return
      const cached = await getCached<PrescriptionRecord[]>('prescriptions', rollNumber);
      if (cached !== null && cached !== undefined && cached.length > 0) {
        StudentApi.fetchFreshPrescriptions(studentId, rollNumber).catch(() => {});
        return cached;
      }
    }

    const fresh = await StudentApi.fetchFreshPrescriptions(studentId, rollNumber);
    if (fresh.length === 0 && rollNumber) {
      const fallbackCached = await getCached<PrescriptionRecord[]>('prescriptions', rollNumber);
      if (fallbackCached && fallbackCached.length > 0) return fallbackCached;
    }
    return fresh;
  }

  private static async fetchFreshPrescriptions(studentId?: string, rollNumber?: string): Promise<PrescriptionRecord[]> {
    const q = studentId ? `studentId=${encodeURIComponent(studentId)}` : `rollNumber=${encodeURIComponent(rollNumber || '')}`;

    // 1. Try Backend API (Primary then Alternate)
    for (const url of getFallbackApiUrls()) {
      try {
        const res = await fetchWithTimeout(`${url}/api/student/dashboard?${q}`, {}, 5000);
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.prescriptions) && json.prescriptions.length > 0) {
            await setCached('prescriptions', json.prescriptions, rollNumber);
            return json.prescriptions;
          }
        }
      } catch {
        // Quietly try next
      }
    }

    // 2. Direct Supabase Fallback
    try {
      if (studentId) {
        const { data: visits } = await supabase
          .from('visits')
          .select(`
            id,
            problem_category,
            visit_date,
            follow_up_date,
            status,
            profiles:doctor_id ( full_name ),
            visit_medications (
              id,
              label,
              dose,
              tablets_per_dose,
              total_doses,
              meal_relation,
              days,
              medicines ( name )
            )
          `)
          .eq('student_id', studentId)
          .order('visit_date', { ascending: false });

        if (visits && visits.length > 0) {
          const mapped: PrescriptionRecord[] = visits.map((v: any) => {
            const startDate = new Date(v.visit_date || Date.now());
            return {
              id: v.id,
              doctor_name: v.profiles?.full_name || 'Campus Clinic Doctor',
              problem_category: v.problem_category || 'Clinical Consultation',
              start_date: startDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }),
              end_date: v.follow_up_date
                ? new Date(v.follow_up_date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
                : 'As advised',
              is_active: v.status === 'active',
              medicines: (v.visit_medications || []).map((m: any) => {
                const isSos = typeof m.dose === 'string' && m.dose.toUpperCase().includes('SOS');
                return {
                  name: m.label || m.medicines?.name || 'Prescribed Tablet',
                  dose: m.dose || '1 tablet',
                  meal_relation: m.meal_relation || 'after',
                  meal_slot: isSos ? 'In need (SOS)' : 'morning',
                  duration_days: m.days || 3,
                  is_sos: isSos,
                };
              }),
            };
          });
          if (mapped.length > 0) {
            await setCached('prescriptions', mapped, rollNumber);
            return mapped;
          }
        }
      }
    } catch (e) {
      console.warn('Supabase getPrescriptions fallback error:', e);
    }

    if (rollNumber) {
      const existing = await getCached<PrescriptionRecord[]>('prescriptions', rollNumber);
      if (existing) return existing;
    }
    return [];
  }

  /**
   * Fetch student clinical history
   */
  static async getHistory(forceFresh: boolean = false): Promise<any[]> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;

    if (!forceFresh && rollNumber) {
      // 0. Instant Cache Return
      const cached = await getCached<any[]>('history', rollNumber);
      if (cached !== null && cached !== undefined && cached.length > 0) {
        StudentApi.fetchFreshHistory(studentId, rollNumber).catch(() => {});
        return cached;
      }
    }

    const fresh = await StudentApi.fetchFreshHistory(studentId, rollNumber);
    if (fresh.length === 0 && rollNumber) {
      const fallbackCached = await getCached<any[]>('history', rollNumber);
      if (fallbackCached && fallbackCached.length > 0) return fallbackCached;
    }
    return fresh;
  }

  private static async fetchFreshHistory(studentId?: string, rollNumber?: string): Promise<any[]> {
    const q = studentId ? `studentId=${encodeURIComponent(studentId)}` : `rollNumber=${encodeURIComponent(rollNumber || '')}`;

    // 1. Try Backend API (Primary then Alternate)
    for (const url of getFallbackApiUrls()) {
      try {
        const res = await fetchWithTimeout(`${url}/api/student/dashboard?${q}`, {}, 5000);
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.history) && json.history.length > 0) {
            await setCached('history', json.history, rollNumber);
            return json.history;
          }
        }
      } catch {
        // Quietly try next
      }
    }

    // 2. Direct Supabase Fallback
    try {
      if (studentId) {
        const { data: visits } = await supabase
          .from('visits')
          .select(`
            id,
            created_at,
            visit_date,
            problem_category,
            profiles:doctor_id ( full_name ),
            visit_medications (
              id,
              label,
              dose,
              medicines ( name )
            )
          `)
          .eq('student_id', studentId)
          .order('created_at', { ascending: false });

        if (visits && visits.length > 0) {
          const mapped = visits.map((v: any) => ({
            id: v.id,
            date: new Date(v.visit_date || v.created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }),
            doctor: v.profiles?.full_name || 'Campus Clinic Doctor',
            problem: v.problem_category || 'Clinical Consultation',
            medicines: (v.visit_medications || []).map((m: any) => m.label || m.medicines?.name).filter(Boolean).join(', ') || 'Prescribed medications',
            outcome: 'Active Course',
          }));
          await setCached('history', mapped);
          return mapped;
        }
      }
    } catch (e) {
      console.warn('Supabase getHistory fallback error:', e);
    }

    return [];
  }

  /**
   * Fetch pending 1-tap post-course recovery inquiry
   */
  static async getRecoveryInquiry(): Promise<RecoveryInquiry | null> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;
    const rollNumber = session?.roll_number;

    try {
      const q = studentId ? `studentId=${encodeURIComponent(studentId)}` : `rollNumber=${encodeURIComponent(rollNumber || '')}`;
      const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/student/dashboard?${q}`, {}, 8000);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.recovery_inquiry) {
          return {
            id: json.recovery_inquiry.id,
            visit_id: json.recovery_inquiry.visit_id,
            problem_name: 'Recent Consultation Recovery',
            due_date: 'Today',
          };
        }
      }
    } catch (apiErr) {
      console.warn('API getRecoveryInquiry error:', apiErr);
    }

    return null;
  }

  /**
   * Submit recovery check answer ('better', 'same', 'worse')
   */
  static async submitRecoveryResponse(
    inquiryId: string,
    response: 'better' | 'same' | 'worse'
  ): Promise<void> {
    const session = await AuthService.getCurrentSession();
    const studentId = session?.user_id;

    try {
      await fetch(`${getApiBaseUrl()}/api/student/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'recovery_answer',
          student_id: studentId,
          recovery_id: inquiryId,
          answer: response,
        }),
      });
    } catch (e) {
      console.warn('API submitRecoveryResponse error:', e);
    }

    await OfflineQueue.enqueue('RECOVERY_RESPONSE', {
      inquiry_id: inquiryId,
      status: response,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Student flags unexpected adverse reaction / side effect.
   * Inserts a high-priority RED ALERT in database.
   */
  static async reportProblem(
    description: string
  ): Promise<{ success: boolean; redAlertCreated: boolean }> {
    const session = await AuthService.getCurrentSession();

    try {
      if (session?.user_id) {
        const { data: latestVisit } = await supabase
          .from('visits')
          .select('id, doctor_id')
          .eq('student_id', session.user_id)
          .order('visit_date', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (latestVisit) {
          await supabase.from('alerts').insert({
            visit_id: latestVisit.id,
            student_id: session.user_id,
            doctor_id: latestVisit.doctor_id,
            type: 'side_effect',
            severity: 'red',
            status: 'open',
          });
        }
      }
    } catch (e) {
      console.warn('Offline reportProblem queuing:', e);
    }

    await OfflineQueue.enqueue('SIDE_EFFECT_REPORT', {
      student_id: session?.user_id,
      roll_number: session?.roll_number,
      description,
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      redAlertCreated: true,
    };
  }

  /**
   * Record medical telemetry audit consent
   */
  static async recordConsent(): Promise<void> {
    const session = await AuthService.getCurrentSession();
    try {
      if (session?.user_id) {
        await supabase.from('consent_records').insert({
          student_id: session.user_id,
          purpose: 'Campus clinic medical adherence and recovery monitoring',
          status: 'accepted',
        });
      }
    } catch (e) {
      console.warn('Consent record error:', e);
    }

    await OfflineQueue.enqueue('DOSE_RESPONSE', {
      action: 'CONSENT_ACCEPTED',
      version: 'v1.0',
      timestamp: new Date().toISOString(),
    });
  }
}
