import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { WEB_BASE_URL } from '../lib/theme';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

const COLORS = {
  bg: '#507264',
  bgDeep: '#436154',
  tagline: '#ECE7DD',
  card: '#FBF9F4',
  cardBorder: '#E7E1D5',
  heading: '#1D2A24',
  description: '#5C6B61',
  inputBg: '#F2EFE8',
  inputBorder: '#D6CEBF',
  focusBorder: '#204336',
  placeholder: '#8A948D',
  buttonBg: '#204336',
  buttonText: '#FAF8F5',
  accentLink: '#7A3338',
  iconMuted: '#738278',
  errorBg: '#F9ECEB',
  errorBorder: '#E8CBC9',
  errorText: '#7A3338',
  infoBg: '#E7EFEA',
  infoBorder: '#C7DBD0',
  infoText: '#204336',
} as const;

export type AuthMode = 'login' | 'signup';

interface AuthScreenProps {
  initialMode?: AuthMode;
}

export function AuthScreen({ initialMode = 'login' }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Shared & mode-specific form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [focusedField, setFocusedField] = useState<
    'name' | 'email' | 'password' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode: AuthMode) {
    if (nextMode === mode || submitting) return;

    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

    setError(null);
    setInfoMessage(null);
    setFocusedField(null);
    setMode(nextMode);
  }

  function handleOpenInfo() {
    Alert.alert('Lumia', 'Your personal reading shelf.', [
      {
        text: 'Privacy Policy',
        onPress: () => Linking.openURL(`${WEB_BASE_URL}/privacy`),
      },
      {
        text: 'Terms of Service',
        onPress: () => Linking.openURL(`${WEB_BASE_URL}/terms`),
      },
      { text: 'Close', style: 'cancel' },
    ]);
  }

  async function handleLogin() {
    setError(null);
    setInfoMessage(null);
    const trimmedEmail = email.trim().toLowerCase();

    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (authError) {
        setError(authError.message || 'Invalid email or password.');
      }
    } catch {
      setError('Unable to connect. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignup() {
    setError(null);
    setInfoMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      setError('Please enter your full name.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (!agreedToTerms) {
      setError('Please agree to the Privacy Policy and Terms of Service.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: { full_name: trimmedName },
        },
      });

      if (authError) {
        setError(authError.message || 'Could not create account.');
      } else if (!data.session) {
        setInfoMessage(
          'Account created! Please check your email to confirm your address before logging in.'
        );
      }
    } catch {
      setError('Unable to connect. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const isLogin = mode === 'login';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />

      {/* Fixed Sage & Forest Atmospheric Layer + Botanical/Book Line Motifs */}
      <View style={styles.bgLayer} pointerEvents="none">
        <View style={styles.forestOrbTop} />
        <View style={styles.forestOrbBottom} />
        <Ionicons
          name="leaf-outline"
          size={112}
          color="#FAF8F5"
          style={[styles.motif, styles.motifTopLeft]}
        />
        <Ionicons
          name="book-outline"
          size={96}
          color="#FAF8F5"
          style={[styles.motif, styles.motifMidRight]}
        />
        <Ionicons
          name="leaf-outline"
          size={128}
          color="#FAF8F5"
          style={[styles.motif, styles.motifBottomLeft]}
        />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Fixed Top-Right Settings Icon */}
          <View style={styles.topRow}>
            <Pressable
              onPress={handleOpenInfo}
              hitSlop={8}
              accessibilityLabel="App information and legal links"
              style={({ pressed }) => [
                styles.settingsBtn,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Ionicons name="settings-outline" size={20} color="#FAF8F5" />
            </Pressable>
          </View>

          {/* Fixed Centered Logo & Tagline */}
          <View style={styles.heroHeader}>
            <View style={styles.logoFrame}>
              <Image
                source={require('../assets/icon.png')}
                style={styles.logo}
                resizeMode="cover"
                accessibilityLabel="Lumia"
              />
            </View>
            <Text style={styles.tagline}>Your personal reading shelf.</Text>
          </View>

          {/* Warm Ivory Editorial Card — Smooth LayoutAnimation Resize */}
          <View style={styles.card}>
            <View style={styles.cardInner}>
              <View style={styles.cardHeader}>
                <Text style={styles.heading}>
                  {isLogin ? 'Welcome back' : 'Create account'}
                </Text>
                <Text style={styles.description}>
                  {isLogin
                    ? 'Log in to continue tracking your reading shelf.'
                    : 'Start building your reading shelf.'}
                </Text>
              </View>

              {/* Full Name Field (Sign up mode only) */}
              {!isLogin && (
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Full name</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      focusedField === 'name' && styles.inputContainerFocused,
                    ]}
                  >
                    <Ionicons
                      name="person-outline"
                      size={18}
                      color={
                        focusedField === 'name'
                          ? COLORS.focusBorder
                          : COLORS.iconMuted
                      }
                      style={styles.leftIcon}
                    />
                    <TextInput
                      value={fullName}
                      onChangeText={setFullName}
                      onFocus={() => setFocusedField('name')}
                      onBlur={() => setFocusedField(null)}
                      placeholder="Your full name"
                      placeholderTextColor={COLORS.placeholder}
                      autoCapitalize="words"
                      textContentType="name"
                      style={styles.input}
                    />
                  </View>
                </View>
              )}

              {/* Email Field */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Email</Text>
                <View
                  style={[
                    styles.inputContainer,
                    focusedField === 'email' && styles.inputContainerFocused,
                  ]}
                >
                  <Ionicons
                    name="mail-outline"
                    size={18}
                    color={
                      focusedField === 'email'
                        ? COLORS.focusBorder
                        : COLORS.iconMuted
                    }
                    style={styles.leftIcon}
                  />
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocusedField('email')}
                    onBlur={() => setFocusedField(null)}
                    placeholder="you@example.com"
                    placeholderTextColor={COLORS.placeholder}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    style={styles.input}
                  />
                </View>
              </View>

              {/* Password Field */}
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Password</Text>
                <View
                  style={[
                    styles.inputContainer,
                    focusedField === 'password' && styles.inputContainerFocused,
                  ]}
                >
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    onFocus={() => setFocusedField('password')}
                    onBlur={() => setFocusedField(null)}
                    placeholder={
                      isLogin ? 'Your password' : 'At least 8 characters'
                    }
                    placeholderTextColor={COLORS.placeholder}
                    secureTextEntry={!showPassword}
                    textContentType={isLogin ? 'password' : 'newPassword'}
                    style={styles.input}
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={8}
                    accessibilityLabel={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    style={styles.eyeButton}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={19}
                      color={
                        focusedField === 'password'
                          ? COLORS.focusBorder
                          : COLORS.iconMuted
                      }
                    />
                  </Pressable>
                </View>
              </View>

              {/* Legal Consent Checkbox (Sign up mode only) */}
              {!isLogin && (
                <View style={styles.consentRow}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: agreedToTerms }}
                    accessibilityLabel="I agree to the Privacy Policy and Terms of Service"
                    onPress={() => setAgreedToTerms((prev) => !prev)}
                    style={[
                      styles.checkbox,
                      {
                        borderColor: agreedToTerms
                          ? COLORS.focusBorder
                          : COLORS.inputBorder,
                        backgroundColor: agreedToTerms
                          ? COLORS.buttonBg
                          : COLORS.inputBg,
                      },
                    ]}
                  >
                    {agreedToTerms && (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={COLORS.buttonText}
                      />
                    )}
                  </Pressable>

                  <Text style={styles.consentText}>
                    I agree to the{' '}
                    <Text
                      style={styles.consentLink}
                      onPress={() => Linking.openURL(`${WEB_BASE_URL}/privacy`)}
                    >
                      Privacy Policy
                    </Text>{' '}
                    and{' '}
                    <Text
                      style={styles.consentLink}
                      onPress={() => Linking.openURL(`${WEB_BASE_URL}/terms`)}
                    >
                      Terms of Service
                    </Text>
                  </Text>
                </View>
              )}

              {error && (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}

              {infoMessage && (
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>{infoMessage}</Text>
                </View>
              )}

              <Pressable
                onPress={isLogin ? handleLogin : handleSignup}
                disabled={submitting}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.primaryButton,
                  { opacity: submitting ? 0.65 : pressed ? 0.88 : 1 },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.buttonText} />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    {isLogin ? 'Log in' : 'Sign up'}
                  </Text>
                )}
              </Pressable>

              <View style={styles.footerRow}>
                <Text style={styles.footerText}>
                  {isLogin
                    ? "Don't have an account? "
                    : 'Already have an account? '}
                </Text>
                <Pressable
                  onPress={() => switchMode(isLogin ? 'signup' : 'login')}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={styles.footerLink}>
                    {isLogin ? 'Sign up' : 'Log in'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  flex: {
    flex: 1,
  },
  bgLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  forestOrbTop: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: COLORS.bgDeep,
    opacity: 0.55,
  },
  forestOrbBottom: {
    position: 'absolute',
    bottom: -140,
    left: -90,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: COLORS.bgDeep,
    opacity: 0.65,
  },
  motif: {
    position: 'absolute',
    opacity: 0.1,
  },
  motifTopLeft: {
    top: 48,
    left: -18,
    transform: [{ rotate: '-22deg' }],
  },
  motifMidRight: {
    top: 230,
    right: -20,
    transform: [{ rotate: '16deg' }],
  },
  motifBottomLeft: {
    bottom: 24,
    left: -16,
    transform: [{ rotate: '28deg' }],
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 32,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 4,
  },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(250, 248, 245, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(250, 248, 245, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroHeader: {
    alignItems: 'center',
    marginBottom: 22,
  },
  logoFrame: {
    width: 128,
    height: 128,
    borderRadius: 34,
    overflow: 'hidden',
    backgroundColor: '#FAF8F5',
    borderWidth: 3,
    borderColor: 'rgba(250, 248, 245, 0.32)',
    shadowColor: '#102019',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 5,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  tagline: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.tagline,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 24,
    shadowColor: '#102019',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 5,
  },
  cardInner: {
    gap: 15,
  },
  cardHeader: {
    gap: 5,
    marginBottom: 2,
  },
  heading: {
    fontSize: 25,
    fontWeight: '700',
    color: COLORS.heading,
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    letterSpacing: -0.2,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.description,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.heading,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    paddingHorizontal: 14,
  },
  inputContainerFocused: {
    borderColor: COLORS.focusBorder,
    borderWidth: 1.5,
  },
  leftIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    paddingVertical: 13,
    fontSize: 15,
    color: COLORS.heading,
  },
  eyeButton: {
    paddingLeft: 10,
    paddingVertical: 6,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.description,
  },
  consentLink: {
    fontWeight: '600',
    color: COLORS.focusBorder,
    textDecorationLine: 'underline',
  },
  errorBox: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.errorText,
  },
  infoBox: {
    backgroundColor: COLORS.infoBg,
    borderColor: COLORS.infoBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  infoText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.infoText,
  },
  primaryButton: {
    backgroundColor: COLORS.buttonBg,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.buttonText,
    letterSpacing: 0.2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  footerText: {
    fontSize: 14,
    color: COLORS.description,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.accentLink,
    textDecorationLine: 'underline',
  },
});
