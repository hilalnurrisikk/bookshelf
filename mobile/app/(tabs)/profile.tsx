import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountSection } from '../../components/settings/AccountSection';
import { AiChatSection } from '../../components/settings/AiChatSection';
import { ImportExportSection } from '../../components/settings/ImportExportSection';
import { PublicShelfSection } from '../../components/settings/PublicShelfSection';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import {
  useTheme,
  useThemeController,
  WEB_BASE_URL,
  type ThemePalette,
} from '../../lib/theme';

export default function ProfileScreen() {
  const { session, user, profile, signOut } = useAuth();
  const theme = useTheme();
  const { mode, setMode } = useThemeController();
  const currentYear = new Date().getFullYear();

  const [goalInput, setGoalInput] = useState('12');
  const [goalTarget, setGoalTarget] = useState(12);
  const [finishedThisYear, setFinishedThisYear] = useState(0);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalFeedback, setGoalFeedback] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  // Avatar state
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    (user?.user_metadata?.avatar_url as string | null | undefined) ?? null
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    const metaAvatar =
      (user?.user_metadata?.avatar_url as string | null | undefined) ?? null;
    setAvatarUrl(metaAvatar);
  }, [user?.user_metadata?.avatar_url]);

  async function handlePickAvatar() {
    if (!user || uploadingAvatar) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permission needed',
        'Please allow photo library access in Settings to choose a profile photo.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    const asset = result.assets[0];
    setUploadingAvatar(true);

    try {
      const storagePath = `${user.id}/avatar.jpg`;
      const response = await fetch(asset.uri);
      const arrayBuffer = await response.arrayBuffer();

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(storagePath, arrayBuffer, {
          contentType: asset.mimeType || 'image/jpeg',
          upsert: true,
        });

      if (uploadError) {
        Alert.alert(
          'Upload failed',
          uploadError.message || 'Could not upload profile photo.'
        );
        return;
      }

      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(storagePath);

      const cacheBustedUrl = `${urlData.publicUrl}?t=${Date.now()}`;

      const { error: updateError } = await supabase.auth.updateUser({
        data: { avatar_url: cacheBustedUrl },
      });

      if (updateError) {
        Alert.alert(
          'Could not save photo',
          updateError.message || 'Please try again.'
        );
        return;
      }

      setAvatarUrl(cacheBustedUrl);
    } catch (err) {
      Alert.alert(
        'Upload failed',
        err instanceof Error ? err.message : 'Something went wrong. Try again.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleConfirmRemoveAvatar() {
    if (!user || !avatarUrl || uploadingAvatar) return;

    Alert.alert(
      'Remove photo',
      'Reset your profile photo back to your initial?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setUploadingAvatar(true);
            try {
              const { error: updateError } = await supabase.auth.updateUser({
                data: { avatar_url: null },
              });
              if (updateError) {
                Alert.alert(
                  'Could not remove photo',
                  updateError.message || 'Please try again.'
                );
                return;
              }
              await supabase.storage
                .from('avatars')
                .remove([`${user.id}/avatar.jpg`])
                .catch(() => {});
              setAvatarUrl(null);
            } catch {
              Alert.alert('Error', 'Could not remove profile photo.');
            } finally {
              setUploadingAvatar(false);
            }
          },
        },
      ]
    );
  }

  const loadGoalAndProgress = useCallback(async () => {
    if (!user) return;
    const [{ data: goalData }, { data: finishedRows }] = await Promise.all([
      supabase
        .from('reading_goals')
        .select('target_books')
        .eq('user_id', user.id)
        .eq('year', currentYear)
        .maybeSingle(),
      supabase
        .from('books')
        .select('finished_at, updated_at')
        .eq('user_id', user.id)
        .eq('status', 'Finished'),
    ]);

    const target = goalData ? Number(goalData.target_books) : 12;
    setGoalTarget(target);
    setGoalInput(String(target));

    const yearStr = String(currentYear);
    const finishedCount = (finishedRows ?? []).filter((b) => {
      const effective = b.finished_at || b.updated_at || '';
      return String(effective).slice(0, 4) === yearStr;
    }).length;
    setFinishedThisYear(finishedCount);
  }, [user, currentYear]);

  useFocusEffect(
    useCallback(() => {
      void loadGoalAndProgress();
    }, [loadGoalAndProgress])
  );

  async function handleSaveGoal() {
    if (!user) return;
    setGoalFeedback(null);

    const parsed = Number(goalInput.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
      setGoalFeedback('Please enter a whole number between 1 and 1000.');
      return;
    }

    setSavingGoal(true);
    try {
      const { error } = await supabase.from('reading_goals').upsert(
        {
          user_id: user.id,
          year: currentYear,
          target_books: parsed,
        },
        { onConflict: 'user_id,year' }
      );

      if (error) {
        setGoalFeedback(error.message || 'Could not update reading goal.');
      } else {
        setGoalTarget(parsed);
        setGoalFeedback('Reading goal updated!');
      }
    } finally {
      setSavingGoal(false);
    }
  }

  function confirmSignOut() {
    Alert.alert('Sign out', 'Are you sure you want to sign out of Lumia?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          setSigningOut(true);
          try {
            await signOut();
          } finally {
            setSigningOut(false);
          }
        },
      },
    ]);
  }

  const displayName =
    profile?.full_name?.trim() ||
    (user?.user_metadata?.full_name as string | undefined) ||
    'Reader';

  const avatarInitial = (displayName.trim().charAt(0) || 'L').toUpperCase();

  const accessToken = session?.access_token ?? null;

  const pTheme: ThemePalette = theme.isDark
    ? theme
    : {
        ...theme,
        bgPrimary: '#F6F1E7',
        bgSecondary: '#FBF8F2',
        bgCard: '#FFFFFF',
        bgCardHover: '#ECEFF9',
        accentPrimary: '#204336',
        accentSecondary: '#C25E41',
        accentTertiary: '#FDF0EB',
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#8A948D',
        border: '#E6DDD0',
        inputBorder: '#E2D9CC',
        progressTrack: '#FFFFFF',
        progressFill: '#C25E41',
        buttonPrimaryBg: '#204336',
        buttonPrimaryText: '#FAF8F5',
        dangerBg: '#FDF0EB',
        dangerText: '#7A3338',
      };

  const pastelBlue = theme.isDark ? '#292840' : '#ECEFF9';
  const pastelPeach = theme.isDark ? '#302B43' : '#FDF0EB';
  const headerBg = theme.isDark ? theme.bgSecondary : '#2F5244';
  const headerTitleColor = theme.isDark ? theme.textPrimary : '#FBF9F4';
  const headerSubColor = theme.isDark ? theme.textSecondary : '#ECE7DD';
  const goalPct = Math.min(
    100,
    Math.round((finishedThisYear / Math.max(1, goalTarget)) * 100)
  );

  return (
    <View style={[styles.safe, { backgroundColor: pTheme.bgPrimary }]}>
      <StatusBar style="light" />

      {/* Sage & Forest Top Header */}
      <SafeAreaView
        edges={['top']}
        style={[
          styles.headerShell,
          {
            backgroundColor: headerBg,
            borderBottomColor: theme.isDark ? pTheme.border : 'transparent',
            borderBottomWidth: theme.isDark ? 1 : 0,
          },
        ]}
      >
        <Text style={[styles.title, { color: headerTitleColor }]}>
          Profile &amp; Settings
        </Text>
        <Text style={[styles.headerSubtitle, { color: headerSubColor }]}>
          Manage your account, reading goal, and shelf preferences.
        </Text>
      </SafeAreaView>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >

          {/* User Info Header Card */}
          <View
            style={[
              styles.card,
              styles.userCard,
              {
                backgroundColor: pastelBlue,
                borderColor: theme.isDark ? pTheme.border : 'transparent',
              },
            ]}
          >
            <Pressable
              onPress={handlePickAvatar}
              disabled={uploadingAvatar}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              style={({ pressed }) => [
                styles.avatarWrap,
                { opacity: pressed ? 0.86 : 1 },
              ]}
            >
              <View
                style={[
                  styles.avatarCircle,
                  {
                    backgroundColor: theme.isDark ? '#34324E' : '#2F5244',
                    borderColor: theme.isDark ? pTheme.border : '#FBF8F2',
                  },
                ]}
              >
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={styles.avatarImage}
                    resizeMode="cover"
                  />
                ) : (
                  <Text style={styles.avatarInitialText}>{avatarInitial}</Text>
                )}

                {uploadingAvatar && (
                  <View style={styles.avatarLoadingOverlay}>
                    <ActivityIndicator size="small" color="#FBF9F4" />
                  </View>
                )}
              </View>

              <View
                style={[
                  styles.avatarBadge,
                  {
                    backgroundColor: '#C25E41',
                    borderColor: theme.isDark ? pTheme.bgSecondary : '#FBF8F2',
                  },
                ]}
              >
                <Ionicons name="camera-outline" size={14} color="#FFFFFF" />
              </View>
            </Pressable>

            <View style={styles.userInfo}>
              <Text style={[styles.userName, { color: pTheme.textPrimary }]}>
                {displayName}
              </Text>
              <Text style={[styles.userEmail, { color: pTheme.textSecondary }]}>
                {user?.email ?? ''}
              </Text>
              {avatarUrl && !uploadingAvatar && (
                <Pressable
                  onPress={handleConfirmRemoveAvatar}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Remove profile photo"
                  style={styles.removePhotoBtn}
                >
                  <Text
                    style={[
                      styles.removePhotoText,
                      { color: theme.isDark ? pTheme.dangerText : '#7A3338' },
                    ]}
                  >
                    Remove photo
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* Appearance (Light / Dark Mode toggle — Light by default) */}
          <View
            style={[
              styles.card,
              styles.appearanceRow,
              {
                backgroundColor: pTheme.bgSecondary,
                borderColor: pTheme.border,
              },
            ]}
          >
            <View style={styles.appearanceInfo}>
              <Text style={[styles.sectionTitle, { color: pTheme.textPrimary }]}>
                Appearance
              </Text>
              <Text style={[styles.helperText, { color: pTheme.textSecondary }]}>
                {mode === 'dark' ? 'Dark mode enabled' : 'Light mode (default)'}
              </Text>
            </View>
            <Switch
              value={mode === 'dark'}
              onValueChange={(isDark) => setMode(isDark ? 'dark' : 'light')}
              trackColor={{
                false: pTheme.border,
                true: pTheme.accentPrimary,
              }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Account + Ways to Sign In */}
          {user?.email ? (
            <AccountSection theme={pTheme} currentEmail={user.email} />
          ) : null}

          {/* AI for the Chat */}
          <AiChatSection theme={pTheme} accessToken={accessToken} />

          {/* Yearly Reading Goal */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: pastelPeach,
                borderColor: theme.isDark ? pTheme.border : 'transparent',
              },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: pTheme.textPrimary }]}>
              {currentYear} Reading Goal
            </Text>
            <Text style={[styles.goalSummary, { color: pTheme.accentSecondary }]}>
              {finishedThisYear} of {goalTarget} books finished ({goalPct}%)
            </Text>
            <View
              style={[
                styles.goalProgressTrack,
                { backgroundColor: pTheme.progressTrack },
              ]}
            >
              <View
                style={[
                  styles.goalProgressFill,
                  {
                    backgroundColor: pTheme.progressFill,
                    width: `${goalPct}%`,
                  },
                ]}
              />
            </View>
            <Text style={[styles.helperText, { color: pTheme.textSecondary }]}>
              Set how many books you aim to finish this year. Synced with your
              web dashboard.
            </Text>

            <View style={styles.goalRow}>
              <TextInput
                value={goalInput}
                onChangeText={(t) => setGoalInput(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                placeholder="12"
                placeholderTextColor={pTheme.textMuted}
                style={[
                  styles.goalInput,
                  {
                    backgroundColor: theme.isDark ? pTheme.bgCard : '#FFFFFF',
                    borderColor: pTheme.inputBorder,
                    color: pTheme.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={handleSaveGoal}
                disabled={savingGoal}
                style={({ pressed }) => [
                  styles.saveGoalBtn,
                  {
                    backgroundColor: pTheme.buttonPrimaryBg,
                    opacity: savingGoal ? 0.65 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                {savingGoal ? (
                  <ActivityIndicator
                    size="small"
                    color={pTheme.buttonPrimaryText}
                  />
                ) : (
                  <Text
                    style={[
                      styles.saveGoalBtnText,
                      { color: pTheme.buttonPrimaryText },
                    ]}
                  >
                    Save goal
                  </Text>
                )}
              </Pressable>
            </View>

            {goalFeedback && (
              <Text style={[styles.feedback, { color: pTheme.accentPrimary }]}>
                {goalFeedback}
              </Text>
            )}
          </View>

          {/* Public Shelf Link */}
          <PublicShelfSection theme={pTheme} accessToken={accessToken} />

          {/* Import & Export CSV */}
          <ImportExportSection theme={pTheme} accessToken={accessToken} />

          {/* Legal Links */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: pTheme.bgSecondary,
                borderColor: pTheme.border,
              },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: pTheme.textPrimary }]}>
              Legal
            </Text>

            <Pressable
              onPress={() => Linking.openURL(`${WEB_BASE_URL}/privacy`)}
              style={({ pressed }) => [
                styles.linkRow,
                {
                  borderColor: pTheme.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text style={[styles.linkRowText, { color: pTheme.textPrimary }]}>
                Privacy Policy
              </Text>
              <Ionicons
                name="open-outline"
                size={18}
                color={pTheme.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={() => Linking.openURL(`${WEB_BASE_URL}/terms`)}
              style={({ pressed }) => [
                styles.linkRow,
                styles.linkRowLast,
                {
                  borderColor: pTheme.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text style={[styles.linkRowText, { color: pTheme.textPrimary }]}>
                Terms of Service
              </Text>
              <Ionicons
                name="open-outline"
                size={18}
                color={pTheme.textSecondary}
              />
            </Pressable>
          </View>

          {/* Sign Out */}
          <Pressable
            onPress={confirmSignOut}
            disabled={signingOut}
            style={({ pressed }) => [
              styles.signOutBtn,
              {
                backgroundColor: theme.isDark ? pTheme.dangerBg : '#7A3338',
                borderColor: theme.isDark ? pTheme.border : '#7A3338',
                opacity: signingOut ? 0.65 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons
              name="log-out-outline"
              size={19}
              color={theme.isDark ? pTheme.dangerText : '#FAF8F5'}
            />
            <Text
              style={[
                styles.signOutText,
                { color: theme.isDark ? pTheme.dangerText : '#FAF8F5' },
              ]}
            >
              {signingOut ? 'Signing out...' : 'Log out'}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  headerShell: {
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 22,
    gap: 4,
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  headerSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    letterSpacing: -0.2,
  },
  titleAccent: {
    width: 44,
    height: 4,
    borderRadius: 999,
    marginTop: 6,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 10,
    shadowColor: '#2C3A33',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatarWrap: {
    width: 88,
    height: 88,
    position: 'relative',
  },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2.5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitialText: {
    fontSize: 34,
    fontWeight: '700',
    color: '#FBF9F4',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  avatarLoadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(28, 38, 33, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePhotoBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  removePhotoText: {
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  userInfo: {
    flex: 1,
    gap: 2,
  },
  appearanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  appearanceInfo: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontSize: 18,
    fontWeight: '700',
  },
  userEmail: {
    fontSize: 13,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  goalSummary: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  goalProgressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  goalProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
  },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  goalInput: {
    width: 100,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  saveGoalBtn: {
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  saveGoalBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  feedback: {
    fontSize: 13,
    fontWeight: '600',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  linkRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  linkRowText: {
    fontSize: 15,
    fontWeight: '500',
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 14,
    marginTop: 4,
  },
  signOutText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
