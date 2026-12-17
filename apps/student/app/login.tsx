import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { KeyRound, ShieldCheck, ArrowRight } from 'lucide-react-native';
import { AuthService } from '../src/services/auth';
import { PeekingDoctorBanner } from '../src/components/PeekingDoctorBanner';
import { enableAudioAndNotifications } from '../src/services/sound-player';

export default function LoginScreen() {
  const router = useRouter();
  const [rollNumber, setRollNumber] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // First-time login password reset
  const [isFirstLoginChange, setIsFirstLoginChange] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const subHide = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const handleLogin = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanRoll = rollNumber.trim().toUpperCase();
    if (!cleanRoll) {
      setErrorMessage('Please enter your Roll Number.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password (use your Roll Number on first login).');
      return;
    }

    setIsLoading(true);
    try {
      const result = await AuthService.login(cleanRoll, password);
      if (!result.success) {
        setErrorMessage(result.error || 'Invalid Roll Number or password.');
        return;
      }

      if (result.session?.is_first_login) {
        setIsFirstLoginChange(true);
        return;
      }

      enableAudioAndNotifications().catch(() => {});
      router.replace('/setup');
    } catch {
      setErrorMessage('Could not connect to server. Please check your network.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateFirstPassword = async () => {
    setErrorMessage(null);
    if (newPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await AuthService.changePassword(newPassword);
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to save new password.');
        return;
      }
      setSuccessMessage('Password updated!');
      enableAudioAndNotifications().catch(() => {});
      setTimeout(() => {
        router.replace('/setup');
      }, 400);
    } catch {
      setErrorMessage('Error updating password. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {!isKeyboardVisible && <PeekingDoctorBanner height={132} />}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[
            styles.container,
            isKeyboardVisible && { paddingTop: 20 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.brandTag}>KIET HEALTH CARE</Text>
            <Text style={styles.title}>
              {isFirstLoginChange ? 'Set Your Password' : 'Student Sign In'}
            </Text>
            <Text style={styles.subtitle}>
              {isFirstLoginChange
                ? 'First-time login detected. Create a personal password for your account.'
                : 'Enter your Roll Number. On your first login, use your Roll Number as your password.'}
            </Text>
          </View>

          {errorMessage && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {successMessage && (
            <View style={styles.successBox}>
              <Text style={styles.successText}>{successMessage}</Text>
            </View>
          )}

          {!isFirstLoginChange ? (
            <View style={styles.card}>
              <Text style={styles.label}>ROLL NUMBER</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 23B21A4565"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                value={rollNumber}
                onChangeText={setRollNumber}
              />

              <Text style={[styles.label, { marginTop: 16 }]}>PASSWORD</Text>
              <TextInput
                style={styles.input}
                placeholder="Roll number (first time) or password"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={handleLogin}
              />

              <TouchableOpacity
                style={[styles.primaryBtn, isLoading && styles.disabledBtn]}
                onPress={handleLogin}
                disabled={isLoading}
                activeOpacity={0.85}
              >
                {isLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.btnContent}>
                    <Text style={styles.primaryBtnText}>Sign In</Text>
                    <ArrowRight size={18} color="#FFFFFF" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.card}>
              <View style={styles.badgeRow}>
                <KeyRound size={16} color="#0F172A" />
                <Text style={styles.badgeText}>Roll Number: {rollNumber.trim().toUpperCase()}</Text>
              </View>

              <Text style={styles.label}>NEW PASSWORD</Text>
              <TextInput
                style={styles.input}
                placeholder="Minimum 6 characters"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />

              <Text style={[styles.label, { marginTop: 16 }]}>CONFIRM PASSWORD</Text>
              <TextInput
                style={styles.input}
                placeholder="Re-enter new password"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                onSubmitEditing={handleUpdateFirstPassword}
              />

              <TouchableOpacity
                style={[styles.primaryBtn, isLoading && styles.disabledBtn]}
                onPress={handleUpdateFirstPassword}
                disabled={isLoading}
                activeOpacity={0.85}
              >
                {isLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.btnContent}>
                    <ShieldCheck size={18} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Save Password & Continue</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF9F5',
  },
  flex: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: 24,
    paddingTop: 0,
    paddingBottom: 32,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    marginBottom: 24,
  },
  brandTag: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: '#64748B',
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#64748B',
    marginBottom: 6,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  primaryBtn: {
    marginTop: 22,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 13,
    fontWeight: '500',
  },
  successBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  successText: {
    color: '#065F46',
    fontSize: 13,
    fontWeight: '500',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 16,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
});
