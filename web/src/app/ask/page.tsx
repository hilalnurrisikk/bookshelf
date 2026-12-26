'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AuthGuard } from '@/components/AuthGuard';
import { PageShell } from '@/components/PageShell';
import {
  aiSettingsApi,
  type AiSettingsStatus,
  type ChatMessageItem,
  type PublicUser,
} from '@/lib/api';

const SUGGESTED_QUESTIONS = [
  'How many books have I finished this year?',
  'What is my average rating for Jane Austen?',
  'Which books are on my Gothic shelf?',
] as const;

type SseEvent =
  | { type: 'tool'; summary: string }
  | { type: 'delta'; text: string }
  | { type: 'error'; code?: string; message?: string }
  | { type: 'done'; looked_up?: string[] };

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Ask your shelf page.
 * Chat history is stored client-side in localStorage (per user) rather than on the server
 * to respect user privacy and keep the database lightweight.
 */
function AskContent({ user }: { user: PublicUser }) {
  const storageKey = `bookshelf_ask_history_${user.id}`;

  const [aiStatus, setAiStatus] = useState<AiSettingsStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    aiSettingsApi
      .get()
      .then((res) => {
        if (active) setAiStatus(res);
      })
      .catch(() => {
        if (active) {
          setAiStatus({
            chatgpt_connected: false,
            chatgpt_email: null,
            has_api_key: false,
            api_key_last4: null,
            active_mode: 'none',
          });
        }
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessageItem[];
        if (Array.isArray(parsed)) {
          setMessages(parsed);
        }
      }
    } catch {
      // Ignore storage read errors
    }

    return () => {
      active = false;
      abortControllerRef.current?.abort();
    };
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      // Ignore storage write errors
    }
  }, [messages, storageKey]);

  function handleClearChat() {
    abortControllerRef.current?.abort();
    setStreaming(false);
    setMessages([]);
    setErrorBanner(null);
    setLimitReached(false);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  }

  function handleStop() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setStreaming(false);
  }

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || streaming) return;

    setErrorBanner(null);
    setLimitReached(false);

    const userMsg: ChatMessageItem = {
      id: makeId(),
      role: 'user',
      content: trimmed,
    };
    const assistantId = makeId();
    const assistantPlaceholder: ChatMessageItem = {
      id: assistantId,
      role: 'assistant',
      content: '',
      lookedUp: [],
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, assistantPlaceholder]);
    setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let payload: { code?: string; error?: string } = {};
        try {
          payload = (await response.json()) as { code?: string; error?: string };
        } catch {
          payload = {};
        }

        if (payload.code === 'not_connected') {
          setAiStatus((prev) =>
            prev ? { ...prev, active_mode: 'none' } : prev
          );
        } else if (response.status === 429) {
          setLimitReached(true);
        } else {
          setErrorBanner(
            payload.error || 'Could not send your question. Please try again.'
          );
        }

        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        // Fallback for non-streaming response body
        const rawText = await response.text();
        processSseChunk(rawText, assistantId);
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const block of parts) {
          processSseBlock(block, assistantId);
        }
      }

      if (buffer.trim()) {
        processSseBlock(buffer, assistantId);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // Stopped cleanly by user
      } else {
        setErrorBanner('Connection interrupted. Please try again.');
      }
    } finally {
      abortControllerRef.current = null;
      setStreaming(false);
    }
  }

  function processSseChunk(raw: string, assistantId: string) {
    for (const block of raw.split('\n\n')) {
      processSseBlock(block, assistantId);
    }
  }

  function processSseBlock(block: string, assistantId: string) {
    const trimmed = block.trim();
    if (!trimmed.startsWith('data:')) return;
    let event: SseEvent;
    try {
      event = JSON.parse(trimmed.slice(5).trim()) as SseEvent;
    } catch {
      return;
    }

    if (event.type === 'tool' && event.summary) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                lookedUp: [...(m.lookedUp ?? []), event.summary],
              }
            : m
        )
      );
    } else if (event.type === 'delta' && event.text) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: m.content + event.text } : m
        )
      );
    } else if (event.type === 'done' && Array.isArray(event.looked_up)) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, lookedUp: event.looked_up } : m
        )
      );
    } else if (event.type === 'error') {
      if (event.code === 'limit_reached') {
        setLimitReached(true);
      } else {
        setErrorBanner(
          event.message || 'Could not complete your request. Please try again.'
        );
      }
      setMessages((prev) =>
        prev.filter((m) => !(m.id === assistantId && m.content.trim() === ''))
      );
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendQuestion(input);
  }

  const isConnected = aiStatus && aiStatus.active_mode !== 'none';

  return (
    <PageShell user={user}>
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-slate-100">
            Ask your shelf
          </h1>
          <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-indigo-400" />
        </div>

        {/* Limit Reached Banner */}
        {limitReached && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#FDEAE4] px-6 py-4 text-sm text-ink-900 dark:border dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-slate-100"
          >
            <div>
              <p className="font-semibold text-rose-800 dark:text-rose-300">
                Usage limit reached
              </p>
              <p className="mt-0.5 text-xs text-ink-700 dark:text-slate-300">
                Your current AI plan or quota limit has been reached. You can
                switch to your own OpenAI API key to keep chatting.
              </p>
            </div>
            <Link
              href="/settings"
              className="rounded-full bg-[#4E54C8] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              Use an API key
            </Link>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
          {/* Left Column: Chat or Not-Connected Card */}
          <div className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-7 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
            {loadingStatus ? (
              <div className="py-12 text-center text-sm text-ink-600 dark:text-white/60">
                Checking AI connection...
              </div>
            ) : !isConnected ? (
              <div className="py-8 text-center">
                <h2 className="text-xl font-semibold text-ink-900 dark:text-white">
                  Connect an AI account to ask your shelf
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-ink-600 dark:text-white/60">
                  Ask questions about your reading history, ratings, notes, and
                  collections. Connect your ChatGPT plan or add an OpenAI API
                  key in Settings.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <a
                    href="/api/auth/chatgpt/start?purpose=plan_usage"
                    className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
                  >
                    Continue with ChatGPT
                  </a>
                  <Link
                    href="/settings"
                    className="rounded-full bg-[#E5E8FA] px-5 py-2.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#DCE1FA] dark:border dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/[0.12]"
                  >
                    Use an API key
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-col space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-ink-600 dark:text-white/60">
                    Try a question or ask anything about your books
                  </p>
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="rounded-full bg-[#E5E8FA]/65 px-3.5 py-1.5 text-xs font-medium text-ink-900 transition hover:bg-[#E5E8FA] dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/[0.12]"
                    >
                      Clear chat
                    </button>
                  )}
                </div>

                {/* Suggested Questions */}
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={streaming}
                      onClick={() => void sendQuestion(q)}
                      className="rounded-full bg-[#E5E8FA]/60 px-3.5 py-1.5 text-xs font-medium text-[#4E54C8] transition hover:bg-[#E5E8FA] disabled:opacity-50 dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-indigo-200 dark:hover:bg-white/[0.12]"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {/* Messages */}
                <div
                  aria-live="polite"
                  className="min-h-[260px] max-h-[460px] space-y-4 overflow-y-auto rounded-2xl bg-[#E5E8FA]/20 p-4 dark:border dark:border-white/[0.08] dark:bg-[#0F1020]/50"
                >
                  {messages.length === 0 ? (
                    <div className="flex h-full min-h-[220px] items-center justify-center text-center text-sm text-ink-600 dark:text-white/50">
                      Ask about books you&apos;ve finished, ratings, authors, or
                      collections.
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'bg-[#4E54C8] text-white dark:border dark:border-white/[0.18] dark:bg-white/[0.14] dark:text-white'
                              : 'bg-white text-ink-900 shadow-xs dark:border dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-white/90'
                          }`}
                        >
                          {msg.content ||
                            (msg.role === 'assistant' && streaming
                              ? 'Thinking...'
                              : '')}
                        </div>
                        {msg.role === 'assistant' &&
                          msg.lookedUp &&
                          msg.lookedUp.length > 0 && (
                            <span className="mt-1.5 inline-block rounded-full bg-[#E5E8FA] px-3 py-0.5 text-[11px] font-medium text-[#4E54C8] dark:border dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-indigo-200">
                              Looked up: {msg.lookedUp.join(', ')}
                            </span>
                          )}
                      </div>
                    ))
                  )}
                </div>

                {errorBanner && (
                  <p
                    role="alert"
                    className="rounded-2xl bg-[#FDEAE4] px-4 py-2.5 text-sm font-medium text-rose-700 dark:border dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200"
                  >
                    {errorBanner}
                  </p>
                )}

                {/* Input Bar */}
                <form
                  onSubmit={handleSubmit}
                  className="flex items-center gap-2.5"
                >
                  <input
                    type="text"
                    aria-label="Ask a question about your shelf"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a question about your books..."
                    disabled={streaming}
                    className="min-w-0 flex-1 rounded-full border border-periwinkle-200 bg-[#E5E8FA]/30 px-5 py-3 text-sm text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none disabled:opacity-60 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60 dark:focus:bg-white/[0.08]"
                  />
                  {streaming ? (
                    <button
                      type="button"
                      onClick={handleStop}
                      className="rounded-full bg-[#F7B5A5] px-5 py-3 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-[#F7B5A5]/85 dark:border dark:border-rose-400/30 dark:bg-rose-500/20 dark:text-rose-100 dark:hover:bg-rose-500/30"
                    >
                      Stop
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      className="rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-50 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
                    >
                      Send
                    </button>
                  )}
                </form>
              </div>
            )}
          </div>

          {/* Right Sidebar: Connection + Privacy */}
          <aside className="space-y-5">
            <section className="rounded-3xl bg-[#E5E8FA]/55 p-6 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
              <h2 className="text-sm font-semibold text-ink-900 dark:text-white">Connection</h2>
              <p className="mt-1.5 text-sm text-ink-700 dark:text-white/70">
                {aiStatus?.active_mode === 'chatgpt'
                  ? 'Using your ChatGPT plan'
                  : aiStatus?.active_mode === 'api_key'
                    ? 'Using your OpenAI API key'
                    : 'Not connected'}
              </p>
              <Link
                href="/settings"
                className="mt-4 inline-flex rounded-full bg-white px-4 py-2 text-xs font-medium text-[#4E54C8] shadow-xs transition hover:bg-white/90 dark:border dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.14]"
              >
                Connection settings
              </Link>
            </section>

            <section className="rounded-3xl bg-[#FDEAE4] p-6 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
              <h2 className="text-sm font-semibold text-ink-900 dark:text-white">
                What leaves this app
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-700 dark:text-white/60">
                Your questions and the book details needed to answer them are
                sent to OpenAI. Nothing is changed on your shelf by the chat. It
                can only read.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </PageShell>
  );
}

export default function AskPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <AskContent user={user} />}
    </AuthGuard>
  );
}
