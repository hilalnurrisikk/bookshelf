import { Router, type Response } from 'express';
import type Database from 'better-sqlite3';
import { decryptSecret } from '../lib/encryption';
import type { FetchLike } from '../services/googleBooks';
import {
  CHAT_SYSTEM_PROMPT,
  OPENAI_TOOL_DEFINITIONS,
  executeChatTool,
} from '../services/chatTools';
import { hasPlanUsageScope } from './aiSettings';

export interface ChatRouterOptions {
  fetchFn?: FetchLike;
  chatCompletionsUrl?: string;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
}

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

interface OpenAiChoiceMessage {
  content?: string | null;
  tool_calls?: OpenAiToolCall[];
}

interface OpenAiCompletionResponse {
  choices?: Array<{
    message?: OpenAiChoiceMessage;
    finish_reason?: string | null;
  }>;
  error?: {
    message?: string;
    code?: string;
    type?: string;
  };
}

const DEFAULT_CHAT_MODEL = 'gpt-4o-mini';
const DEFAULT_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const MAX_TOOL_CALLS_PER_TURN = 5;
const MAX_HISTORY_MESSAGES = 10;
const MAX_MESSAGE_CHARS = 2000;
const MAX_RESPONSE_TOKENS = 600;

function resolveChatModel(): string {
  return process.env.OPENAI_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL;
}

function resolveChatCompletionsUrl(override?: string): string {
  if (override && override.trim().length > 0) {
    return override.trim();
  }
  const explicitUrl = process.env.OPENAI_CHAT_COMPLETIONS_URL?.trim();
  if (explicitUrl) {
    return explicitUrl;
  }
  const baseUrl = process.env.OPENAI_BASE_URL?.trim();
  if (baseUrl) {
    return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }
  return DEFAULT_CHAT_URL;
}

function resolveUserAiCredential(
  db: Database.Database,
  userId: number
): { mode: 'chatgpt' | 'api_key'; secret: string } | null {
  const identity = db
    .prepare(
      `SELECT access_token_encrypted, granted_scopes
       FROM user_identities
       WHERE user_id = ? AND provider = 'chatgpt'`
    )
    .get(userId) as
    | { access_token_encrypted: string | null; granted_scopes: string | null }
    | undefined;

  if (
    identity?.access_token_encrypted &&
    hasPlanUsageScope(identity.granted_scopes)
  ) {
    try {
      return {
        mode: 'chatgpt',
        secret: decryptSecret(identity.access_token_encrypted),
      };
    } catch {
      // Fall through to API key
    }
  }

  const user = db
    .prepare('SELECT openai_api_key_encrypted FROM users WHERE id = ?')
    .get(userId) as { openai_api_key_encrypted: string | null } | undefined;

  if (user?.openai_api_key_encrypted) {
    try {
      return {
        mode: 'api_key',
        secret: decryptSecret(user.openai_api_key_encrypted),
      };
    } catch {
      return null;
    }
  }

  return null;
}

function sendSse(res: Response, payload: Record<string, unknown>): void {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function sanitizeMessages(raw: unknown): IncomingMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }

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
      valid.push({
        role,
        content: content.trim().slice(0, MAX_MESSAGE_CHARS),
      });
    }
  }

  if (valid.length === 0 || valid[valid.length - 1].role !== 'user') {
    return null;
  }

  return valid.slice(-MAX_HISTORY_MESSAGES);
}

/**
 * Streaming SSE chat endpoint ("Ask your shelf").
 * Chat history is intentionally stored client-side (browser localStorage / React state)
 * to respect user privacy and avoid storing conversation transcripts on the server.
 */
export function createChatRouter(
  db: Database.Database,
  options: ChatRouterOptions = {}
): Router {
  const router = Router();
  const fetchFn: FetchLike =
    options.fetchFn ?? ((url, init) => fetch(url, init));
  const rateLimitMax = options.rateLimitMax ?? 20;
  const rateLimitWindowMs = options.rateLimitWindowMs ?? 60_000;

  const userRequestTimestamps = new Map<number, number[]>();

  function checkRateLimit(userId: number): boolean {
    const now = Date.now();
    const recent = (userRequestTimestamps.get(userId) ?? []).filter(
      (ts) => now - ts < rateLimitWindowMs
    );
    if (recent.length >= rateLimitMax) {
      userRequestTimestamps.set(userId, recent);
      return false;
    }
    recent.push(now);
    userRequestTimestamps.set(userId, recent);
    return true;
  }

  router.post('/', async (req, res) => {
    const userId = req.userId!;

    if (!checkRateLimit(userId)) {
      res.status(429).json({
        code: 'rate_limited',
        error: 'Too many chat requests. Please wait a moment and try again.',
      });
      return;
    }

    const credential = resolveUserAiCredential(db, userId);
    if (!credential) {
      res.status(400).json({
        code: 'not_connected',
        error:
          'Connect your ChatGPT plan or add an OpenAI API key in Settings to use Ask your shelf.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const history = sanitizeMessages(body.messages);
    if (!history) {
      res.status(400).json({
        error: 'messages must be a non-empty array ending with a user message.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const controller = new AbortController();
    const onClientClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on('close', onClientClose);

    const model = resolveChatModel();
    const chatUrl = resolveChatCompletionsUrl(options.chatCompletionsUrl);
    const conversation: OpenAiMessage[] = [
      { role: 'system', content: CHAT_SYSTEM_PROMPT },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ];

    const lookedUp: string[] = [];
    let toolCallsUsed = 0;

    try {
      for (let step = 0; step <= MAX_TOOL_CALLS_PER_TURN; step += 1) {
        if (controller.signal.aborted) {
          break;
        }

        const allowTools = toolCallsUsed < MAX_TOOL_CALLS_PER_TURN;
        const upstreamRes = await fetchFn(chatUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${credential.secret}`,
          },
          body: JSON.stringify({
            model,
            messages: conversation,
            ...(allowTools ? { tools: OPENAI_TOOL_DEFINITIONS, tool_choice: 'auto' } : {}),
            max_tokens: MAX_RESPONSE_TOKENS,
            stream: false,
          }),
          signal: controller.signal,
        });

        let rawBody = '';
        let parsedJson: unknown = {};
        try {
          const maybeText = (upstreamRes as { text?: () => Promise<string> }).text;
          if (typeof maybeText === 'function') {
            rawBody = await maybeText.call(upstreamRes);
            parsedJson = rawBody ? JSON.parse(rawBody) : {};
          } else {
            parsedJson = await upstreamRes.json();
            rawBody = JSON.stringify(parsedJson);
          }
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
            sendSse(res, {
              type: 'error',
              code: 'limit_reached',
              message:
                'Your AI plan or quota limit has been reached. You can switch to an OpenAI API key in Settings.',
            });
            break;
          }

          sendSse(res, {
            type: 'error',
            code: 'upstream_error',
            message:
              errMessage ||
              'Could not get a response from OpenAI. Please try again.',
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

            // userId ALWAYS comes from verified requireAuth cookie, never from model args
            const result = executeChatTool(
              db,
              userId,
              call.function.name,
              parsedArgs
            );

            if (result.ok) {
              lookedUp.push(result.summary);
              sendSse(res, { type: 'tool', summary: result.summary });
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
          // Stream text in clean chunks over SSE
          const chunks = finalText.match(/.{1,48}(\s|$)|\S+/g) ?? [finalText];
          for (const chunk of chunks) {
            if (controller.signal.aborted) break;
            sendSse(res, { type: 'delta', text: chunk });
          }
        }

        sendSse(res, { type: 'done', looked_up: lookedUp });
        break;
      }
    } catch (err) {
      if (controller.signal.aborted) {
        // Client stopped the stream cleanly
      } else {
        console.error('[chat] Upstream AI request failed', {
          url: chatUrl,
          model,
          error: err instanceof Error ? err.message : err,
        });
        sendSse(res, {
          type: 'error',
          code: 'upstream_error',
          message:
            err instanceof Error
              ? err.message
              : 'Something went wrong while contacting OpenAI.',
        });
      }
    } finally {
      res.off('close', onClientClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  return router;
}
