import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockRouter = {
  replace: mockReplace,
  push: mockPush,
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/ask',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import AskPage from '@/app/ask/page';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sseResponse(events: Array<Record<string, unknown>>): Response {
  const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(payload, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
  });
}

describe('Ask your shelf Page (/ask)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    mockReplace.mockReset();
    mockPush.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('shows Not connected state with ChatGPT and API key links plus privacy card', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'ada@example.com' },
          })
        );
      }
      if (url === '/api/settings/ai') {
        return Promise.resolve(
          jsonResponse({
            chatgpt_connected: false,
            chatgpt_email: null,
            has_api_key: false,
            api_key_last4: null,
            active_mode: 'none',
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<AskPage />);

    expect(
      await screen.findByRole('heading', {
        name: 'Connect an AI account to ask your shelf',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Continue with ChatGPT' })
    ).toHaveAttribute('href', '/api/auth/chatgpt/start?purpose=plan_usage');
    expect(
      screen.getByRole('link', { name: 'Use an API key' })
    ).toHaveAttribute('href', '/settings');
    expect(
      screen.getByText(/Nothing is changed on your shelf by the chat/i)
    ).toBeInTheDocument();
  });

  it('streams answer with Looked up badge, supports Clear chat, and handles limit_reached', async () => {
    let chatCall = 0;
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'ada@example.com' },
          })
        );
      }
      if (url === '/api/settings/ai') {
        return Promise.resolve(
          jsonResponse({
            chatgpt_connected: false,
            chatgpt_email: null,
            has_api_key: true,
            api_key_last4: '9876',
            active_mode: 'api_key',
          })
        );
      }
      if (url === '/api/chat') {
        chatCall += 1;
        if (chatCall === 1) {
          return Promise.resolve(
            sseResponse([
              { type: 'tool', summary: 'reading stats for 2026' },
              { type: 'delta', text: 'You finished 4 books ' },
              { type: 'delta', text: 'so far in 2026.' },
              { type: 'done', looked_up: ['reading stats for 2026'] },
            ])
          );
        }
        return Promise.resolve(
          sseResponse([
            {
              type: 'error',
              code: 'limit_reached',
              message: 'Limit reached',
            },
          ])
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AskPage />);

    expect(
      await screen.findByText('Using your OpenAI API key')
    ).toBeInTheDocument();

    // Click suggested question
    await user.click(
      screen.getByRole('button', {
        name: 'How many books have I finished this year?',
      })
    );

    expect(
      await screen.findByText('You finished 4 books so far in 2026.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Looked up: reading stats for 2026')
    ).toBeInTheDocument();

    // Clear chat removes messages
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    expect(
      screen.queryByText('You finished 4 books so far in 2026.')
    ).not.toBeInTheDocument();

    // Second request triggers limit_reached banner
    const input = screen.getByLabelText('Ask a question about your shelf');
    await user.type(input, 'Another question');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Usage limit reached')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Use an API key' })
    ).toHaveAttribute('href', '/settings');
  });

  it('switches Send to Stop while streaming and aborts the request on Stop click', async () => {
    const abortSpy = vi.fn();

    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'ada@example.com' },
          })
        );
      }
      if (url === '/api/settings/ai') {
        return Promise.resolve(
          jsonResponse({
            chatgpt_connected: true,
            chatgpt_email: 'ada@chatgpt.com',
            has_api_key: false,
            api_key_last4: null,
            active_mode: 'chatgpt',
          })
        );
      }
      if (url === '/api/chat') {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            abortSpy();
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AskPage />);

    expect(
      await screen.findByText('Using your ChatGPT plan')
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Ask a question about your shelf'),
      'Stream a long answer'
    );
    await user.click(screen.getByRole('button', { name: 'Send' }));

    const stopBtn = await screen.findByRole('button', { name: 'Stop' });
    await user.click(stopBtn);

    await waitFor(() => {
      expect(abortSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });
});
