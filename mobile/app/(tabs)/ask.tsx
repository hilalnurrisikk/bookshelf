import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth-context';
import { useTheme, WEB_BASE_URL } from '../../lib/theme';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  lookedUp?: string[];
}

type SseEvent =
  | { type: 'tool'; summary?: string }
  | { type: 'delta'; text?: string }
  | { type: 'done'; looked_up?: string[] }
  | { type: 'error'; code?: string; message?: string };

const STARTER_PROMPTS = [
  'What should I read next?',
  'Summarize my reading progress',
  'How many books did I finish this year?',
  'Find a quote from my books',
] as const;

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getApiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (raw) return raw.replace(/\/+$/, '');
  return WEB_BASE_URL;
}

function parseSseResponse(raw: string): {
  text: string;
  lookedUp: string[];
  errorMessage: string | null;
  errorCode: string | null;
} {
  let text = '';
  let lookedUp: string[] = [];
  let errorMessage: string | null = null;
  let errorCode: string | null = null;

  const blocks = raw.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed.startsWith('data:')) continue;
    try {
      const event = JSON.parse(trimmed.slice(5).trim()) as SseEvent;
      if (event.type === 'tool' && event.summary) {
        lookedUp.push(event.summary);
      } else if (event.type === 'delta' && event.text) {
        text += event.text;
      } else if (event.type === 'done' && Array.isArray(event.looked_up)) {
        lookedUp = event.looked_up;
      } else if (event.type === 'error') {
        errorCode = event.code ?? null;
        errorMessage =
          event.message || 'Could not complete your request. Please try again.';
      }
    } catch {
      // Ignore malformed SSE chunks
    }
  }

  return { text: text.trim(), lookedUp, errorMessage, errorCode };
}

export default function AskScreen() {
  const { session } = useAuth();
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [notConnected, setNotConnected] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(
    null
  );
  const [composerFocused, setComposerFocused] = useState(false);

  const ui = theme.isDark
    ? {
        bg: theme.bgPrimary,
        headerBg: theme.bgSecondary,
        headerTitle: theme.textPrimary,
        headerSub: theme.textSecondary,
        surface: theme.bgSecondary,
        border: theme.border,
        pastelBlue: '#292840',
        pastelPeach: '#302B43',
        textPrimary: theme.textPrimary,
        textSecondary: theme.textSecondary,
        textMuted: theme.textMuted,
        userBubbleBg: theme.buttonPrimaryBg,
        userBubbleText: theme.buttonPrimaryText,
        primaryBg: theme.buttonPrimaryBg,
        primaryText: theme.buttonPrimaryText,
        sendBg: theme.buttonPrimaryBg,
        accent: theme.accentPrimary,
        aiBubbleBg: theme.bgSecondary,
        aiBubbleBorder: theme.border,
        inputBg: theme.bgCard,
        inputBorder: theme.border,
        inputFocus: theme.accentPrimary,
        dangerBg: theme.dangerBg,
        dangerText: theme.dangerText,
      }
    : {
        bg: '#F6F1E7',
        headerBg: '#2F5244',
        headerTitle: '#FBF9F4',
        headerSub: '#ECE7DD',
        surface: '#FBF8F2',
        border: '#E6DDD0',
        pastelBlue: '#ECEFF9',
        pastelPeach: '#FDF0EB',
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#8A948D',
        userBubbleBg: '#2F5244',
        userBubbleText: '#FBF9F4',
        primaryBg: '#204336',
        primaryText: '#FAF8F5',
        sendBg: '#C25E41',
        accent: '#2F5244',
        aiBubbleBg: '#FBF8F2',
        aiBubbleBorder: '#E6DDD0',
        inputBg: '#FFFFFF',
        inputBorder: '#E2D9CC',
        inputFocus: '#204336',
        dangerBg: '#FDF0EB',
        dangerText: '#7A3338',
      };

  function scrollToBottom() {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  }

  useEffect(() => {
    scrollToBottom();
  }, [messages, sending]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', scrollToBottom);
    return () => sub.remove();
  }, []);

  function handleClearChat() {
    setMessages([]);
    setErrorBanner(null);
    setNotConnected(false);
    setLastFailedQuestion(null);
  }

  async function sendQuestion(rawQuestion: string, isRetry = false) {
    const trimmed = rawQuestion.trim();
    if (!trimmed || sending) return;

    if (!session?.access_token) {
      setErrorBanner('Please log in again to use Ask your shelf.');
      return;
    }

    setErrorBanner(null);
    setNotConnected(false);
    setLastFailedQuestion(null);

    const nextHistory: ChatMessage[] = isRetry
      ? messages
      : [
          ...messages,
          { id: makeId(), role: 'user', content: trimmed },
        ];

    if (!isRetry) {
      setMessages(nextHistory);
      setInput('');
    }

    setSending(true);
    const apiBase = getApiBaseUrl();

    try {
      const response = await fetch(`${apiBase}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      const contentType = response.headers.get('content-type') ?? '';

      if (!response.ok) {
        let payload: { code?: string; error?: string } = {};
        try {
          payload = (await response.json()) as { code?: string; error?: string };
        } catch {
          payload = {};
        }

        if (payload.code === 'not_connected') {
          setNotConnected(true);
          setErrorBanner(
            payload.error ||
              'Add an OpenAI or Gemini API key in Web Settings to use Ask your shelf.'
          );
        } else if (response.status === 401) {
          setErrorBanner(
            'Your session could not be verified by the server. Try signing out and back in.'
          );
        } else if (response.status === 429) {
          setErrorBanner(
            payload.error ||
              'Too many requests right now. Please wait a moment and try again.'
          );
        } else {
          setErrorBanner(
            payload.error || 'Could not reach Ask your shelf. Please try again.'
          );
        }
        setLastFailedQuestion(trimmed);
        return;
      }

      const rawText = await response.text();
      if (contentType.includes('text/event-stream') || rawText.includes('data:')) {
        const parsed = parseSseResponse(rawText);
        if (parsed.errorMessage) {
          setErrorBanner(parsed.errorMessage);
          setLastFailedQuestion(trimmed);
          return;
        }
        const assistantReply =
          parsed.text || 'I checked your shelf, but did not receive a response.';
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: 'assistant',
            content: assistantReply,
            lookedUp: parsed.lookedUp,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: 'assistant',
            content: rawText.trim() || 'No response received.',
          },
        ]);
      }
    } catch {
      setErrorBanner(
        `Could not connect to ${apiBase}. Check your internet connection or EXPO_PUBLIC_API_URL.`
      );
      setLastFailedQuestion(trimmed);
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={[styles.safe, { backgroundColor: ui.bg }]}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
      >
        {/* Sage & Forest Top Header */}
        <SafeAreaView
          edges={['top']}
          style={[
            styles.headerShell,
            {
              backgroundColor: ui.headerBg,
              borderBottomColor: theme.isDark ? ui.border : 'transparent',
              borderBottomWidth: theme.isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: ui.headerTitle }]}>
                Ask your shelf
              </Text>
              <Text style={[styles.subtitle, { color: ui.headerSub }]}>
                Read-only AI assistant for your books
              </Text>
            </View>

            {messages.length > 0 && (
              <Pressable
                onPress={handleClearChat}
                disabled={sending}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Clear chat"
                style={({ pressed }) => [
                  styles.clearBtn,
                  {
                    backgroundColor: theme.isDark
                      ? ui.dangerBg
                      : 'rgba(251, 249, 244, 0.16)',
                    borderColor: theme.isDark
                      ? ui.border
                      : 'rgba(251, 249, 244, 0.28)',
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="trash-outline"
                  size={14}
                  color={theme.isDark ? ui.dangerText : '#FBF9F4'}
                />
                <Text
                  style={[
                    styles.clearBtnText,
                    { color: theme.isDark ? ui.dangerText : '#FBF9F4' },
                  ]}
                >
                  Clear chat
                </Text>
              </Pressable>
            )}
          </View>
        </SafeAreaView>

        {/* Messages / Empty State */}
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <View
                style={[
                  styles.heroIcon,
                  {
                    backgroundColor: ui.pastelBlue,
                    borderColor: theme.isDark ? ui.border : 'transparent',
                  },
                ]}
              >
                <Ionicons
                  name="sparkles"
                  size={28}
                  color={ui.accent}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: ui.textPrimary }]}>
                Ask anything about your reading life
              </Text>
              <Text
                style={[styles.emptySubtitle, { color: ui.textSecondary }]}
              >
                Questions use read-only tools on your shelf—nothing is ever
                changed by the chat.
              </Text>

              <View style={styles.starterGrid}>
                {STARTER_PROMPTS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    disabled={sending}
                    onPress={() => void sendQuestion(prompt)}
                    style={({ pressed }) => [
                      styles.starterChip,
                      {
                        backgroundColor: ui.surface,
                        borderColor: ui.border,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={16}
                      color={ui.accent}
                    />
                    <Text
                      style={[
                        styles.starterChipText,
                        { color: ui.textPrimary },
                      ]}
                    >
                      {prompt}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.bubbleList}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.bubbleWrap,
                      isUser ? styles.bubbleWrapUser : styles.bubbleWrapAi,
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        isUser
                          ? {
                              backgroundColor: ui.userBubbleBg,
                              borderBottomRightRadius: 6,
                            }
                          : {
                              backgroundColor: ui.aiBubbleBg,
                              borderColor: ui.aiBubbleBorder,
                              borderWidth: 1,
                              borderBottomLeftRadius: 6,
                            },
                      ]}
                    >
                      <Text
                        style={[
                          styles.bubbleText,
                          {
                            color: isUser
                              ? ui.userBubbleText
                              : ui.textPrimary,
                          },
                        ]}
                      >
                        {msg.content}
                      </Text>
                    </View>

                    {!isUser && msg.lookedUp && msg.lookedUp.length > 0 && (
                      <View
                        style={[
                          styles.lookedUpPill,
                          {
                            backgroundColor: ui.surface,
                            borderColor: ui.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="search-outline"
                          size={12}
                          color={ui.accent}
                        />
                        <Text
                          style={[
                            styles.lookedUpText,
                            { color: ui.textSecondary },
                          ]}
                        >
                          Looked up: {msg.lookedUp.join(', ')}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}

              {sending && (
                <View style={[styles.bubbleWrap, styles.bubbleWrapAi]}>
                  <View
                    style={[
                      styles.bubble,
                      styles.typingBubble,
                      {
                        backgroundColor: ui.aiBubbleBg,
                        borderColor: ui.aiBubbleBorder,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <ActivityIndicator
                      size="small"
                      color={ui.accent}
                    />
                    <Text
                      style={[styles.typingText, { color: ui.textSecondary }]}
                    >
                      Checking your shelf...
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}

          {errorBanner && (
            <View
              style={[
                styles.errorCard,
                {
                  backgroundColor: ui.dangerBg,
                  borderColor: ui.border,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: ui.dangerText }]}>
                {errorBanner}
              </Text>
              <View style={styles.errorActions}>
                {lastFailedQuestion && !notConnected && (
                  <Pressable
                    onPress={() => void sendQuestion(lastFailedQuestion, true)}
                    style={[
                      styles.retryBtn,
                      { backgroundColor: ui.primaryBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.retryBtnText,
                        { color: ui.primaryText },
                      ]}
                    >
                      Retry
                    </Text>
                  </Pressable>
                )}
                {notConnected && (
                  <Pressable
                    onPress={() => Linking.openURL(`${WEB_BASE_URL}/settings`)}
                    style={[
                      styles.retryBtn,
                      { backgroundColor: ui.primaryBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.retryBtnText,
                        { color: ui.primaryText },
                      ]}
                    >
                      Open Web Settings
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
        </ScrollView>

        {/* Composer */}
        <View
          style={[
            styles.composerBar,
            {
              backgroundColor: ui.surface,
              borderTopColor: ui.border,
            },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            onFocus={() => setComposerFocused(true)}
            onBlur={() => setComposerFocused(false)}
            placeholder="Ask a question about your books..."
            placeholderTextColor={ui.textMuted}
            editable={!sending}
            multiline
            maxLength={1000}
            style={[
              styles.composerInput,
              {
                backgroundColor: ui.inputBg,
                borderColor: composerFocused ? ui.inputFocus : ui.inputBorder,
                color: ui.textPrimary,
              },
            ]}
          />
          <Pressable
            onPress={() => void sendQuestion(input)}
            disabled={sending || input.trim().length === 0}
            accessibilityLabel="Send question"
            style={({ pressed }) => [
              styles.sendBtn,
              {
                backgroundColor: ui.sendBg,
                opacity:
                  sending || input.trim().length === 0
                    ? 0.45
                    : pressed
                      ? 0.85
                      : 1,
              },
            ]}
          >
            {sending ? (
              <ActivityIndicator
                size="small"
                color={ui.primaryText}
              />
            ) : (
              <Ionicons
                name="arrow-up"
                size={20}
                color={ui.primaryText}
              />
            )}
          </Pressable>
        </View>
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
    paddingBottom: 20,
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  messagesContent: {
    flexGrow: 1,
    padding: 18,
    paddingBottom: 24,
    gap: 14,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  heroIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  starterGrid: {
    width: '100%',
    gap: 10,
    marginTop: 12,
  },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  starterChipText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
  },
  bubbleList: {
    gap: 12,
  },
  bubbleWrap: {
    maxWidth: '86%',
    gap: 6,
  },
  bubbleWrapUser: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  bubbleWrapAi: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 21,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  typingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  lookedUpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  lookedUpText: {
    fontSize: 11,
    fontWeight: '500',
  },
  errorCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    marginTop: 6,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  errorActions: {
    flexDirection: 'row',
    gap: 8,
  },
  retryBtn: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  composerInput: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 110,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
