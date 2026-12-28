import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import type { ThemePalette } from '../../lib/theme';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AccountSectionProps {
  theme: ThemePalette;
  currentEmail: string;
}

export function AccountSection({ theme, currentEmail }: AccountSectionProps) {
  // Change email state
  const [newEmail, setNewEmail] = useState(currentEmail);
  const [emailPassword, setEmailPassword] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  async function handleChangeEmail() {
    setEmailStatus(null);
    setEmailError(null);

    const trimmed = newEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    if (!emailPassword) {
      setEmailError('Please enter your current password.');
      return;
    }

    setSavingEmail(true);
    try {
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: currentEmail,
        password: emailPassword,
      });
      if (verifyErr) {
        setEmailError('Current password is incorrect.');
        return;
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        email: trimmed,
      });
      if (updateErr) {
        setEmailError('Could not update email with that address.');
        return;
      }

      setEmailPassword('');
      setEmailStatus(
        'Email update requested. Check your inbox if confirmation is required.'
      );
    } catch {
      setEmailError('Could not update email. Please try again.');
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleChangePassword() {
    setPasswordStatus(null);
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }

    setSavingPassword(true);
    try {
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: currentEmail,
        password: currentPassword,
      });
      if (verifyErr) {
        setPasswordError('Current password is incorrect.');
        return;
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        setPasswordError(updateErr.message || 'Could not update password.');
        return;
      }

      await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
      setCurrentPassword('');
      setNewPassword('');
      setPasswordStatus(
        'Password updated. Other sessions have been signed out.'
      );
    } catch {
      setPasswordError('Could not update password. Please try again.');
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <>
      {/* Account Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgSecondary, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          Account
        </Text>

        {/* Change Email */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textPrimary }]}>
            Email
          </Text>
          <TextInput
            value={newEmail}
            onChangeText={setNewEmail}
            placeholder="you@example.com"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={[
              styles.input,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textPrimary }]}>
            Current password (for email)
          </Text>
          <TextInput
            value={emailPassword}
            onChangeText={setEmailPassword}
            placeholder="Enter current password"
            placeholderTextColor={theme.textMuted}
            secureTextEntry
            style={[
              styles.input,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>

        {emailStatus && (
          <Text style={[styles.statusText, { color: theme.accentPrimary }]}>
            {emailStatus}
          </Text>
        )}
        {emailError && (
          <Text style={[styles.statusText, { color: theme.dangerText }]}>
            {emailError}
          </Text>
        )}

        <Pressable
          onPress={handleChangeEmail}
          disabled={savingEmail}
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: theme.buttonPrimaryBg,
              opacity: savingEmail ? 0.65 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {savingEmail ? (
            <ActivityIndicator size="small" color={theme.buttonPrimaryText} />
          ) : (
            <Text
              style={[
                styles.primaryBtnText,
                { color: theme.buttonPrimaryText },
              ]}
            >
              Change email
            </Text>
          )}
        </Pressable>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        {/* Update Password */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textPrimary }]}>
            Current password
          </Text>
          <TextInput
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Enter current password"
            placeholderTextColor={theme.textMuted}
            secureTextEntry
            style={[
              styles.input,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textPrimary }]}>
            New password
          </Text>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="At least 8 characters"
            placeholderTextColor={theme.textMuted}
            secureTextEntry
            style={[
              styles.input,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>

        {passwordStatus && (
          <Text style={[styles.statusText, { color: theme.accentPrimary }]}>
            {passwordStatus}
          </Text>
        )}
        {passwordError && (
          <Text style={[styles.statusText, { color: theme.dangerText }]}>
            {passwordError}
          </Text>
        )}

        <Pressable
          onPress={handleChangePassword}
          disabled={savingPassword}
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: theme.buttonPrimaryBg,
              opacity: savingPassword ? 0.65 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {savingPassword ? (
            <ActivityIndicator size="small" color={theme.buttonPrimaryText} />
          ) : (
            <Text
              style={[
                styles.primaryBtnText,
                { color: theme.buttonPrimaryText },
              ]}
            >
              Update password
            </Text>
          )}
        </Pressable>
      </View>

      {/* Ways to sign in */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgSecondary, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
          Ways to sign in
        </Text>

        <View style={[styles.signInRow, { borderBottomColor: theme.border }]}>
          <View style={styles.signInInfo}>
            <Text style={[styles.signInTitle, { color: theme.textPrimary }]}>
              Email and password
            </Text>
            <Text style={[styles.signInSub, { color: theme.textSecondary }]}>
              {currentEmail}
            </Text>
          </View>
          <View
            style={[
              styles.badge,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.accentPrimary }]}>
              Set up
            </Text>
          </View>
        </View>

        <View style={[styles.signInRow, styles.signInRowLast]}>
          <View style={styles.signInInfo}>
            <Text style={[styles.signInTitle, { color: theme.textPrimary }]}>
              ChatGPT
            </Text>
            <Text style={[styles.signInSub, { color: theme.textSecondary }]}>
              Not linked
            </Text>
          </View>
          <View
            style={[
              styles.badge,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.textMuted }]}>
              Web only
            </Text>
          </View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  primaryBtn: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  divider: {
    height: 1,
    marginVertical: 4,
  },
  signInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  signInRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  signInInfo: {
    flex: 1,
    gap: 2,
  },
  signInTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  signInSub: {
    fontSize: 12,
  },
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
