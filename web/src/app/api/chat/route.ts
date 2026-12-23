import { NextResponse, type NextRequest } from 'next/server';
import { fetchUserProfile, requireSupabaseUser } from '@/lib/server/auth';
import { decryptSecret } from '@/lib/server/encryption';
import {
  CHAT_SYSTEM_PROMPT,
  OPENAI_TOOL_DEFINITIONS,
  executeChatTool,
} from '@/lib/server/chatTools';

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

interface OpenAiCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: OpenAiToolCall[];
    };
  }>;
  error?: {
    message?: string;
    code?: string | number;
  };
}

const DEFAULT_CHAT_MODEL = 'gpt-4o-mini';
const DEFAULT_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const MAX_TOOL_CALLS_PER_TURN = 5;
const MAX_HISTORY_MESSAGES = 10;
const MAX_MESSAGE_CHARS = 2000;
const MAX_RESPONSE_TOKENS = 600;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;

const userRequestTimestamps = new Map<string, number[]>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const recent = (userRequestTimestamps.get(userId) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_MAX) {
    userRequestTimestamps.set(userId, recent);
    return false;
  }
  recent.push(now);
  userRequestTimestamps.set(userId, recent);
  return true;
}

function resolveChatModel(): string {
  return process.env.OPENAI_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL;
}

function resolveChatCompletionsUrl(): string {
  const explicitUrl = process.env.OPENAI_CHAT_COMPLETIONS_URL?.trim();
  if (explicitUrl) return explicitUrl;
  const baseUrl = process.env.OPENAI_BASE_URL?.trim();
  if (baseUrl) {
    return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }
  return DEFAULT_CHAT_URL;
}

function sanitizeMessages(raw: unknown): IncomingMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const valid: IncomingMessage[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if (
      (role === 'user' || role === 'assistant') &&
      typeof content === 'string' &&
      content.trim().length > 0
    ) {
      valid.push({ role, content: content.trim().slice(0, MAX_MESSAGE_CHARS) });
    }
  }
  if (valid.length === 0 || valid[valid.length - 1].role !== 'user') return null;
  return valid.slice(-MAX_HISTORY_MESSAGES);
}

/**
 * Streaming SSE chat Route Handler ("Ask your shelf") backed by Supabase RLS + OpenAI/Gemini.
 * Chat history is stored client-side (localStorage) to respect user privacy.
 */
export async function POST(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  if (!checkRateLimit(user.id)) {
    return NextResponse.json(
      {
        code: 'rate_limited',
        error: 'Too many chat requests. Please wait a moment and try again.',
      },
      { status: 429 }
    );
  }

  const profile = await fetchUserProfile(supabase, user);
  let apiKey: string | null = null;
  if (profile.openai_api_key_encrypted) {
    try {
      apiKey = decryptSecret(profile.openai_api_key_encrypted);
    } catch {
      apiKey = null;
    }
  }

  if (!apiKey) {
    return NextResponse.json(
      {
        code: 'not_connected',
        error:
          'Add an OpenAI or Gemini API key in Settings to use Ask your shelf.',
      },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const history = sanitizeMessages(body.messages);
  if (!history) {
    return NextResponse.json(
      { error: 'messages must be a non-empty array ending with a user message.' },
      { status: 400 }
    );
  }

  const model = resolveChatModel();
  const chatUrl = resolveChatCompletionsUrl();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendSse = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // Stream already closed
        }
      };

      const abortController = new AbortController();
      const onRequestAbort = () => abortController.abort();
      request.signal.addEventListener('abort', onRequestAbort);

      const conversation: OpenAiMessage[] = [
        { role: 'system', content: CHAT_SYSTEM_PROMPT },
        ...history.map((m) => ({ role: m.role, content: m.content })),
      ];

      const lookedUp: string[] = [];
      let toolCallsUsed = 0;

      try {
        for (let step = 0; step <= MAX_TOOL_CALLS_PER_TURN; step += 1) {
          if (abortController.signal.aborted) break;

          const allowTools = toolCallsUsed < MAX_TOOL_CALLS_PER_TURN;
          const upstreamRes = await fetch(chatUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              messages: conversation,
              ...(allowTools
                ? { tools: OPENAI_TOOL_DEFINITIONS, tool_choice: 'auto' }
                : {}),
              max_tokens: MAX_RESPONSE_TOKENS,
              stream: false,
            }),
            signal: abortController.signal,
          });

          const rawBody = await upstreamRes.text();
          let parsedJson: unknown = {};
          try {
            parsedJson = rawBody ? JSON.parse(rawBody) : {};
          } catch {
            parsedJson = {};
          }

          const data: OpenAiCompletionResponse =
            typeof parsedJson === 'object' &&
            parsedJson !== null &&
            !Array.isArray(parsedJson)
              ? (parsedJson as OpenAiCompletionResponse)
              : {};

          if (!upstreamRes.ok) {
            const errorObj = Array.isArray(parsedJson)
              ? ((parsedJson[0] as { error?: OpenAiCompletionResponse['error'] })
                  ?.error ?? undefined)
              : data.error;

            const errCode =
              typeof errorObj?.code === 'string' ? errorObj.code : '';
            const errMessage =
              typeof errorObj?.message === 'string' ? errorObj.message : '';

            console.error('[chat] Upstream AI error', {
              status: upstreamRes.status,
              url: chatUrl,
              model,
              body: rawBody || parsedJson,
            });

            if (
              upstreamRes.status === 429 ||
              errCode === 'subscription_sharing_usage_limit_exceeded' ||
              errCode === 'insufficient_quota' ||
              errCode === 'rate_limit_exceeded'
            ) {
              sendSse({
                type: 'error',
                code: 'limit_reached',
                message:
                  'Your AI plan or quota limit has been reached. You can update your API key in Settings.',
              });
              break;
            }

            sendSse({
              type: 'error',
              code: 'upstream_error',
              message:
                errMessage ||
                'Could not get a response from AI provider. Please try again.',
            });
            break;
          }

          const assistantMsg = data.choices?.[0]?.message;
          const toolCalls = assistantMsg?.tool_calls;

          if (Array.isArray(toolCalls) && toolCalls.length > 0 && allowTools) {
            conversation.push({
              role: 'assistant',
              content: assistantMsg?.content ?? null,
              tool_calls: toolCalls,
            });

            for (const call of toolCalls) {
              if (toolCallsUsed >= MAX_TOOL_CALLS_PER_TURN) {
                conversation.push({
                  role: 'tool',
                  tool_call_id: call.id,
                  content: JSON.stringify({
                    error: 'Tool call limit reached for this question.',
                  }),
                });
                continue;
              }

              toolCallsUsed += 1;
              let parsedArgs: unknown = {};
              try {
                parsedArgs = call.function.arguments
                  ? JSON.parse(call.function.arguments)
                  : {};
              } catch {
                parsedArgs = {};
              }

              const result = await executeChatTool(
                supabase,
                user.id,
                call.function.name,
                parsedArgs
              );

              if (result.ok) {
                lookedUp.push(result.summary);
                sendSse({ type: 'tool', summary: result.summary });
              }

              conversation.push({
                role: 'tool',
                tool_call_id: call.id,
                content: JSON.stringify(result.data),
              });
            }

            continue;
          }

          const finalText = assistantMsg?.content?.trim() ?? '';
          if (finalText.length > 0) {
            const chunks = finalText.match(/.{1,48}(\s|$)|\S+/g) ?? [finalText];
            for (const chunk of chunks) {
              if (abortController.signal.aborted) break;
              sendSse({ type: 'delta', text: chunk });
            }
          }

          sendSse({ type: 'done', looked_up: lookedUp });
          break;
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[chat] Upstream AI request failed', {
            url: chatUrl,
            model,
            error: err instanceof Error ? err.message : err,
          });
          sendSse({
            type: 'error',
            code: 'upstream_error',
            message:
              err instanceof Error
                ? err.message
                : 'Something went wrong while contacting AI provider.',
          });
        }
      } finally {
        request.signal.removeEventListener('abort', onRequestAbort);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
