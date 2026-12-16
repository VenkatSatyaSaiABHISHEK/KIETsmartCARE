import React, { useEffect } from 'react';
import { StyleSheet, View, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthService } from '../src/services/auth';

export default function EntryRouterScreen() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    async function routeUser() {
      try {
        const session = await AuthService.getCurrentSession();
        if (cancelled) return;
        if (!session || session.is_first_login) {
          router.replace('/login');
          return;
        }
        if (!session.has_completed_setup) {
          router.replace('/setup');
          return;
        }
        router.replace('/(tabs)');
      } catch {
        if (!cancelled) router.replace('/login');
      }
    }
    routeUser();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#0F172A" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
