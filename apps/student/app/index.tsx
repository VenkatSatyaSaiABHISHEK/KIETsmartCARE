import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthService } from '../src/services/auth';
import { ReminderEngine } from '../src/services/reminder-engine';
import { StudentApi } from '../src/services/student-api';

export default function EntryRouterScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let resolved = false;

    // Safety timeout: Never stay on splash longer than 2.5 seconds
    const safetyTimer = setTimeout(async () => {
      if (!resolved) {
        resolved = true;
        try {
          const s = await AuthService.getCurrentSession();
          if (s?.roll_number) {
            router.replace('/(tabs)');
          } else {
            router.replace('/login');
          }
        } catch {
          router.replace('/login');
        }
      }
    }, 2500);

    async function determineRoute() {
      try {
        const session = await AuthService.getCurrentSession();
        if (resolved) return;
        resolved = true;
        clearTimeout(safetyTimer);

        if (!session) {
          router.replace('/login');
          return;
        }

        if (session.is_first_login) {
          router.replace('/login');
          return;
        }

        if (!session.has_consented) {
          router.replace('/consent');
          return;
        }

        if (!session.has_completed_setup) {
          router.replace('/setup');
          return;
        }

        // Navigate immediately to tabs so user never sees a blank screen on refresh
        router.replace('/(tabs)');

        // Background synchronization
        Promise.all([
          StudentApi.getProfile(),
          StudentApi.getDoses(),
        ]).then(([profile, doses]) => {
          if (profile) {
            ReminderEngine.syncAndScheduleAll(doses, profile.meal_times).catch(() => {});
          }
        }).catch(() => {});
      } catch (e) {
        console.warn('Routing determination error:', e);
        if (!resolved) {
          resolved = true;
          clearTimeout(safetyTimer);
          router.replace('/login');
        }
      } finally {
        setLoading(false);
      }
    }

    determineRoute();
    return () => clearTimeout(safetyTimer);
  }, [router]);

  return (
    <View style={styles.splashContainer}>
      <Text style={styles.brandTitle}>KIET SMART CARE</Text>
      <Text style={styles.subtext}>Campus Healthcare Network</Text>
      <ActivityIndicator size="small" color="#0284C7" style={{ marginTop: 24 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#121212',
    letterSpacing: -0.3,
  },
  subtext: {
    fontSize: 13,
    color: '#555555',
    marginTop: 6,
  },
});
