import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { mobileApi, type AiSettingsStatus } from '../../lib/api';
import { WEB_BASE_URL, type ThemePalette } from '../../lib/theme';

interface AiChatSectionProps {
  theme: ThemePalette;
  accessToken: string | null;
}

export function AiChatSection({ theme, accessToken }: AiChatSectionProps) {
  const [aiStatus, setAiStatus] = useState<AiSettingsStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await mobileApi.getAiSettings(accessToken);
      setAiStatus(res);
    } catch {
      // Keep default state if web API is unreachable
    }
  }, [accessToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleSaveKey() {
    if (!accessToken) return;
    setStatusMessage(null);
    setErrorMessage(null);

    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 10) {
      setErrorMessage('Please enter a valid API key (at least 10 characters).');
      return;
    }

    setSaving(true);
    try {
      const updated = await mobileApi.saveAiKey(accessToken, trimmed);
      setAiStatus(updated);
      setApiKeyInput('');
      setStatusMessage('API key saved and encrypted.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save API key.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveKey() {
    if (!accessToken) return;
    setStatusMessage(null);
    setErrorMessage(null);
    setSaving(true);
    try {
      const updated = await mobileApi.removeAiKey(accessToken);
      setAiStatus(updated);
      setStatusMessage('API key removed.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not remove API key.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.bgSecondary, borderColor: theme.border },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
        AI for the chat
      </Text>
      <Text style={[styles.helperText, { color: theme.textSecondary }]}>
        Keys are encrypted on the server and only the last four characters are
        shown. Supports OpenAI (`sk-...`) or Gemini (`AIza...`) keys.
      </Text>

      {aiStatus?.has_api_key && aiStatus.api_key_last4 ? (
        <View
          style={[
            styles.keyRow,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.maskedKey, { color: theme.textPrimary }]}>
            ••••{aiStatus.api_key_last4}
          </Text>
          <Pressable
            onPress={handleRemoveKey}
            disabled={saving}
            style={({ pressed }) => [
              styles.removeBtn,
              {
                backgroundColor: theme.dangerBg,
                borderColor: theme.border,
                opacity: saving ? 0.65 : pressed ? 0.8 : 1,
              },
            ]}
          >
            <Text style={[styles.removeBtnText, { color: theme.dangerText }]}>
              Remove key
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.inputRow}>
          <TextInput
            value={apiKeyInput}
            onChangeText={setApiKeyInput}
            placeholder="sk-... or AIza..."
            placeholderTextColor={theme.textMuted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: theme.bgCard,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
          <Pressable
            onPress={handleSaveKey}
            disabled={saving}
            style={({ pressed }) => [
              styles.saveBtn,
              {
                backgroundColor: theme.buttonPrimaryBg,
                opacity: saving ? 0.65 : pressed ? 0.85 : 1,
              },
            ]}
          >
            {saving ? (
              <ActivityIndicator size="small" color={theme.buttonPrimaryText} />
            ) : (
              <Text
                style={[styles.saveBtnText, { color: theme.buttonPrimaryText }]}
              >
                Add key
              </Text>
            )}
          </Pressable>
        </View>
      )}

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

      <Pressable
        onPress={() => Linking.openURL(`${WEB_BASE_URL}/settings`)}
        style={styles.oauthNoteWrap}
      >
        <Text style={[styles.oauthNote, { color: theme.textMuted }]}>
          Want to connect a ChatGPT plan via OAuth?{' '}
          <Text style={[styles.oauthLink, { color: theme.accentPrimary }]}>
            Manage on Web Settings
          </Text>
        </Text>
      </Pressable>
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
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  maskedKey: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1,
  },
  removeBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  removeBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  saveBtn: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  oauthNoteWrap: {
    marginTop: 2,
  },
  oauthNote: {
    fontSize: 12,
    lineHeight: 17,
  },
  oauthLink: {
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
