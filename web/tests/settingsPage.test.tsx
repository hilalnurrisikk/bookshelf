import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockRouter = {
  replace: mockReplace,
  push: mockPush,
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/settings',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import SettingsPage from '@/app/settings/page';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Settings Page (/settings)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('updates email, password, yearly reading goal, and deletes account with confirmation modal', async () => {
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'ada@example.com' },
          })
        );
      }
      if (url.startsWith('/api/goals/') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          jsonResponse({
            year: 2026,
            target_books: 12,
            finished_count: 3,
            remaining: 9,
            expected_by_now: 2,
            on_track: true,
            status_message: 'You are on track for this year.',
          })
        );
      }
      if (url.startsWith('/api/goals/') && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonResponse({
            year: 2026,
            target_books: body.target_books,
            finished_count: 3,
            remaining: Math.max(0, body.target_books - 3),
            expected_by_now: 2,
            on_track: true,
            status_message: 'You are on track for this year.',
          })
        );
      }
      if (url === '/api/auth/email' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: body.email },
          })
        );
      }
      if (url === '/api/auth/password' && init?.method === 'PATCH') {
        return Promise.resolve(jsonResponse({ ok: true }));
      }
      if (url === '/api/auth/account' && init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse({ deleted: true }));
      }
      if (url === '/api/books/import' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            added: 2,
            duplicates: 1,
            failed: [{ row: 4, reason: 'Title is required' }],
          })
        );
      }
      if (
        url === '/api/settings/public-shelf' &&
        (!init?.method || init.method === 'GET')
      ) {
        return Promise.resolve(jsonResponse({ enabled: false, token: null }));
      }
      if (url === '/api/settings/public-shelf' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonResponse({
            enabled: body.enabled,
            token: 'tok_initial_12345678',
          })
        );
      }
      if (
        url === '/api/settings/public-shelf/regenerate' &&
        init?.method === 'POST'
      ) {
        return Promise.resolve(
          jsonResponse({
            enabled: true,
            token: 'tok_regenerated_98765',
          })
        );
      }
      if (url === '/api/settings/ai' && (!init?.method || init.method === 'GET')) {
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
      if (url === '/api/settings/ai/key' && init?.method === 'PUT') {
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
      if (url === '/api/settings/ai/key' && init?.method === 'DELETE') {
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

    const user = userEvent.setup();
    render(<SettingsPage />);

    expect(
      await screen.findByRole('heading', { name: 'Settings' })
    ).toBeInTheDocument();

    // Change email
    const emailInput = screen.getByLabelText('Email');
    await user.clear(emailInput);
    await user.type(emailInput, 'ada-new@example.com');
    await user.type(screen.getByLabelText('Current password (for email)'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Change email' }));
    expect(await screen.findByText('Email address updated.')).toBeInTheDocument();

    // Change password
    await user.type(screen.getByLabelText('Current password'), 'password123');
    await user.type(screen.getByLabelText('New password'), 'newpassword123');
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(
      await screen.findByText(
        'Password updated. Other sessions have been signed out.'
      )
    ).toBeInTheDocument();

    // Ways to sign in & AI for the chat (API key add/remove)
    expect(
      screen.getByRole('heading', { name: 'Ways to sign in' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Link' })).toHaveAttribute(
      'href',
      '/api/auth/chatgpt/start?purpose=link'
    );
    expect(screen.getByRole('link', { name: 'Connect' })).toHaveAttribute(
      'href',
      '/api/auth/chatgpt/start?purpose=plan_usage'
    );

    const apiKeyField = screen.getByLabelText('OpenAI API key');
    await user.type(apiKeyField, 'sk-test-secret-9876');
    await user.click(screen.getByRole('button', { name: 'Add key' }));
    expect(await screen.findByText('••••9876')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove key' }));
    expect(
      await screen.findByText('OpenAI API key removed.')
    ).toBeInTheDocument();

    // Update yearly reading goal
    const goalInput = screen.getByLabelText(/Books to finish in/i);
    await user.clear(goalInput);
    await user.type(goalInput, '24');
    await user.click(screen.getByRole('button', { name: 'Save goal' }));
    expect(await screen.findByText('Reading goal updated.')).toBeInTheDocument();

    // Public shelf link toggle + regenerate
    const shareToggle = screen.getByRole('switch', {
      name: 'Enable public shelf link',
    });
    expect(shareToggle).toHaveAttribute('aria-checked', 'false');
    await user.click(shareToggle);

    expect(
      await screen.findByText('Public shelf link is now active.')
    ).toBeInTheDocument();
    const shareUrlInput = screen.getByLabelText(
      'Public shelf link URL'
    ) as HTMLInputElement;
    expect(shareUrlInput.value).toContain('/s/tok_initial_12345678');
    expect(
      screen.getByRole('link', { name: /Preview the public page/i })
    ).toHaveAttribute('href', '/s/tok_initial_12345678');

    await user.click(screen.getByRole('button', { name: 'New link' }));
    expect(
      await screen.findByText(
        'New link generated. The previous link no longer works.'
      )
    ).toBeInTheDocument();
    expect(
      (screen.getByLabelText('Public shelf link URL') as HTMLInputElement).value
    ).toContain('/s/tok_regenerated_98765');

    // CSV Download link + Import upload summary
    expect(screen.getByRole('link', { name: 'Download CSV' })).toHaveAttribute(
      'href',
      '/api/books/export'
    );
    const csvFile = new File(['Title,Author\nDune,Frank Herbert\n'], 'books.csv', {
      type: 'text/csv',
    });
    const csvInput = screen.getByLabelText('Choose a CSV file');
    await user.upload(csvInput, csvFile);
    expect(
      await screen.findByText(
        /Import complete: 2 added, 1 duplicates skipped, 1 failed/i
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Row 4: Title is required')).toBeInTheDocument();

    // Delete account via confirmation modal
    await user.click(screen.getByRole('button', { name: 'Delete my account' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Type DELETE to confirm/i), 'DELETE');
    await user.type(within(dialog).getByLabelText('Current password'), 'newpassword123');
    await user.click(
      within(dialog).getByRole('button', { name: 'Confirm delete account' })
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/login');
    });
  });
});
