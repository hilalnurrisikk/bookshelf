import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { mobileApi } from '../../lib/api';
import { WEB_BASE_URL, type ThemePalette } from '../../lib/theme';

interface PublicShelfSectionProps {
  theme: ThemePalette;
  accessToken: string | null;
}

export function PublicShelfSection({
  theme,
  accessToken,
}: PublicShelfSectionProps) {
  const [enabled, setEnabled] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadShare = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await mobileApi.getPublicShelf(accessToken);
      setEnabled(res.enabled);
      setToken(res.token);
    } catch {
      // Keep defaults if unreachable
    }
  }, [accessToken]);

  useEffect(() => {
    void loadShare();
  }, [loadShare]);

  const publicUrl = token ? `${WEB_BASE_URL}/s/${token}` : null;

  async function handleToggle(nextValue: boolean) {
    if (!accessToken || updating) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setCopied(false);
    setUpdating(true);
    try {
      const res = await mobileApi.setPublicShelfEnabled(accessToken, nextValue);
      setEnabled(res.enabled);
      setToken(res.token);
      setStatusMessage(
        res.enabled
          ? 'Public shelf link is now active.'
          : 'Public shelf link turned off.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not update public shelf setting.'
      );
    } finally {
      setUpdating(false);
    }
  }

  async function handleCopy() {
    if (!publicUrl) return;
    await Clipboard.setStringAsync(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleConfirmRegenerate() {
    Alert.alert(
      'Generate new link?',
      'A new link will immediately stop the old public shelf link from working.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate new link',
          style: 'destructive',
          onPress: async () => {
            if (!accessToken) return;
            setErrorMessage(null);
            setStatusMessage(null);
            setCopied(false);
            setUpdating(true);
            try {
              const res = await mobileApi.regeneratePublicShelf(accessToken);
              setEnabled(res.enabled);
              setToken(res.token);
              setStatusMessage(
                'New link generated. The previous link no longer works.'
              );
            } catch (err) {
              setErrorMessage(
                err instanceof Error
                  ? err.message
                  : 'Could not generate a new link.'
              );
            } finally {
              setUpdating(false);
            }
          },
        },
      ]
    );
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.bgSecondary, borderColor: theme.border },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Public shelf link
          </Text>
          <Text style={[styles.helperText, { color: theme.textSecondary }]}>
            Share a read-only view of your shelf using a private link.
          </Text>
        </View>
        <Switch
          value={enabled}
          disabled={updating}
          onValueChange={handleToggle}
          trackColor={{ false: theme.border, true: theme.accentPrimary }}
          thumbColor="#FFFFFF"
        />
      </View>

      {enabled && publicUrl && (
        <View style={styles.shareBody}>
          <View
            style={[
              styles.urlBox,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text
              numberOfLines={1}
              selectable
              style={[styles.urlText, { color: theme.textPrimary }]}
            >
              {publicUrl}
            </Text>
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={handleCopy}
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: theme.buttonPrimaryBg,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons
                name={copied ? 'checkmark' : 'copy-outline'}
                size={15}
                color={theme.buttonPrimaryText}
              />
              <Text
                style={[
                  styles.primaryBtnText,
                  { color: theme.buttonPrimaryText },
                ]}
              >
                {copied ? 'Copied!' : 'Copy link'}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleConfirmRegenerate}
              disabled={updating}
              style={({ pressed }) => [
                styles.secondaryBtn,
                {
                  backgroundColor: theme.bgCardHover,
                  borderColor: theme.border,
                  opacity: updating ? 0.6 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.secondaryBtnText,
                  { color: theme.textPrimary },
                ]}
              >
                New link
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => Linking.openURL(publicUrl)}
            style={styles.previewLinkRow}
          >
            <Text style={[styles.previewLink, { color: theme.accentPrimary }]}>
              Preview public page
            </Text>
            <Ionicons
              name="open-outline"
              size={14}
              color={theme.accentPrimary}
            />
          </Pressable>
        </View>
      )}

      <View
        style={[
          styles.privacyBox,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.privacyText, { color: theme.textSecondary }]}>
          <Text style={{ fontWeight: '700', color: theme.textPrimary }}>
            Shown:
          </Text>{' '}
          covers, titles, authors and status.{' '}
          <Text style={{ fontWeight: '700', color: theme.textPrimary }}>
            Never shown:
          </Text>{' '}
          your notes, your email, your account.
        </Text>
      </View>

      {statusMessage && (
        <Text style={[styles.statusText, { color: theme.accentPrimary }]}>
          {statusMessage}
        </Text>
      )}
      {errorMessage && (
        <Text style={[styles.statusText, { color: theme.dangerText }]}>
          {errorMessage}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
  },
  shareBody: {
    gap: 10,
  },
  urlBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  urlText: {
    fontSize: 13,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  previewLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
  },
  previewLink: {
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  privacyBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  privacyText: {
    fontSize: 12,
    lineHeight: 18,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
