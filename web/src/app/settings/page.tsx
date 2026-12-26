'use client';

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  aiSettingsApi,
  authApi,
  booksApi,
  goalsApi,
  shareApi,
  type AiSettingsStatus,
  type CsvImportSummary,
  type PublicUser,
  type ReadingGoalResponse,
} from '@/lib/api';

function SettingsContent({ user }: { user: PublicUser }) {
  const router = useRouter();
  const currentYear = new Date().getFullYear();

  const [currentUser, setCurrentUser] = useState<PublicUser>(user);

  // Change email form
  const [newEmail, setNewEmail] = useState(user.email);
  const [emailPassword, setEmailPassword] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Yearly reading goal
  const [goal, setGoal] = useState<ReadingGoalResponse | null>(null);
  const [goalTarget, setGoalTarget] = useState('12');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalStatus, setGoalStatus] = useState<string | null>(null);
  const [goalError, setGoalError] = useState<string | null>(null);

  // Public shelf share state
  const [shareEnabled, setShareEnabled] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [updatingShare, setUpdatingShare] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  // Ways to sign in & AI for the chat state
  const [aiSettings, setAiSettings] = useState<AiSettingsStatus>({
    chatgpt_connected: false,
    chatgpt_email: null,
    has_api_key: false,
    api_key_last4: null,
    active_mode: 'none',
  });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingApiKey, setSavingApiKey] = useState(false);
  const [disconnectingChatGpt, setDisconnectingChatGpt] = useState(false);
  const [aiStatusMessage, setAiStatusMessage] = useState<string | null>(null);
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null);
  const [signInStatusMessage, setSignInStatusMessage] = useState<string | null>(null);
  const [signInErrorMessage, setSignInErrorMessage] = useState<string | null>(null);

  // CSV import state
  const [importingCsv, setImportingCsv] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [importSummary, setImportSummary] = useState<CsvImportSummary | null>(
    null
  );
  const [importError, setImportError] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  // Leave Bookshelf / Delete modal
  const [loggingOut, setLoggingOut] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    goalsApi
      .get(currentYear)
      .then((res) => {
        if (!active) return;
        setGoal(res);
        setGoalTarget(String(res.target_books));
      })
      .catch(() => {
        // Keep default 12 if goal fails to load
      });
    shareApi
      .get()
      .then((res) => {
        if (!active) return;
        setShareEnabled(res.enabled);
        setShareToken(res.token);
      })
      .catch(() => {
        // Keep default disabled state if share settings fail to load
      });
    aiSettingsApi
      .get()
      .then((res) => {
        if (!active) return;
        setAiSettings(res);
      })
      .catch(() => {
        // Keep default AI status if not loaded
      });

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const cg = params.get('chatgpt');
      const cgErr = params.get('chatgpt_error');
      if (cg === 'connected') {
        setAiStatusMessage('ChatGPT account connected.');
      } else if (cg === 'not_configured') {
        setAiErrorMessage(
          'Sign in with ChatGPT is not configured on this server yet.'
        );
      } else if (cgErr === 'subscription_sharing_user_not_eligible') {
        setAiErrorMessage(
          'Your ChatGPT account is not eligible for plan sharing. You can use an OpenAI API key below instead.'
        );
      } else if (cgErr === 'subscription_sharing_usage_limit_exceeded') {
        setAiErrorMessage(
          'Your ChatGPT plan sharing usage limit has been reached.'
        );
      } else if (cgErr === 'missing_scope') {
        setAiErrorMessage(
          'ChatGPT did not grant the required plan usage permission.'
        );
      } else if (cgErr === 'already_linked_elsewhere') {
        setSignInErrorMessage(
          'This ChatGPT account is already linked to another Bookshelf account.'
        );
      } else if (cgErr) {
        setAiErrorMessage('Could not connect your ChatGPT account.');
      }
    }

    return () => {
      active = false;
    };
  }, [currentYear]);

  async function handleChangeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailStatus(null);
    setEmailError(null);

    if (!newEmail.trim() || !emailPassword) {
      setEmailError('Please enter your new email and current password.');
      return;
    }

    setSavingEmail(true);
    try {
      const res = await authApi.changeEmail(newEmail.trim(), emailPassword);
      setCurrentUser(res.user);
      setNewEmail(res.user.email);
      setEmailPassword('');
      setEmailStatus('Email address updated.');
    } catch (err) {
      setEmailError(
        err instanceof ApiError ? err.message : 'Could not update email.'
      );
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordStatus(
        'Password updated. Other sessions have been signed out.'
      );
    } catch (err) {
      setPasswordError(
        err instanceof ApiError ? err.message : 'Could not update password.'
      );
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSaveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGoalStatus(null);
    setGoalError(null);

    const parsed = Number(goalTarget.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
      setGoalError('Please enter a number between 1 and 1000.');
      return;
    }

    setSavingGoal(true);
    try {
      const updated = await goalsApi.update(currentYear, parsed);
      setGoal(updated);
      setGoalTarget(String(updated.target_books));
      setGoalStatus('Reading goal updated.');
    } catch (err) {
      setGoalError(
        err instanceof ApiError ? err.message : 'Could not update reading goal.'
      );
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleSaveApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAiStatusMessage(null);
    setAiErrorMessage(null);

    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 10) {
      setAiErrorMessage('Please enter a valid OpenAI API key.');
      return;
    }

    setSavingApiKey(true);
    try {
      const updated = await aiSettingsApi.saveKey(trimmed);
      setAiSettings(updated);
      setApiKeyInput('');
      setAiStatusMessage('OpenAI API key saved.');
    } catch (err) {
      setAiErrorMessage(
        err instanceof ApiError ? err.message : 'Could not save API key.'
      );
    } finally {
      setSavingApiKey(false);
    }
  }

  async function handleRemoveApiKey() {
    setAiStatusMessage(null);
    setAiErrorMessage(null);
    setSavingApiKey(true);
    try {
      const updated = await aiSettingsApi.removeKey();
      setAiSettings(updated);
      setAiStatusMessage('OpenAI API key removed.');
    } catch (err) {
      setAiErrorMessage(
        err instanceof ApiError ? err.message : 'Could not remove API key.'
      );
    } finally {
      setSavingApiKey(false);
    }
  }

  async function handleDisconnectChatGpt(mode?: 'plan_only') {
    setAiStatusMessage(null);
    setAiErrorMessage(null);
    setSignInStatusMessage(null);
    setSignInErrorMessage(null);
    setDisconnectingChatGpt(true);
    try {
      await authApi.disconnectChatGpt(mode);
      const updatedAi = await aiSettingsApi.get();
      setAiSettings(updatedAi);
      if (mode === 'plan_only') {
        setAiStatusMessage('Disconnected ChatGPT plan from chat.');
      } else {
        setCurrentUser((prev) => ({
          ...prev,
          chatgpt_linked: false,
          chatgpt_email: null,
        }));
        setSignInStatusMessage('ChatGPT unlinked from your account.');
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Could not disconnect ChatGPT.';
      if (mode === 'plan_only') {
        setAiErrorMessage(msg);
      } else {
        setSignInErrorMessage(msg);
      }
    } finally {
      setDisconnectingChatGpt(false);
    }
  }

  async function handleToggleShare() {
    setShareError(null);
    setShareStatus(null);
    setShareCopied(false);
    setUpdatingShare(true);
    try {
      const updated = await shareApi.setEnabled(!shareEnabled);
      setShareEnabled(updated.enabled);
      setShareToken(updated.token);
      setShareStatus(
        updated.enabled
          ? 'Public shelf link is now active.'
          : 'Public shelf link turned off.'
      );
    } catch (err) {
      setShareError(
        err instanceof ApiError
          ? err.message
          : 'Could not update public share settings.'
      );
    } finally {
      setUpdatingShare(false);
    }
  }

  async function handleRegenerateShare() {
    setShareError(null);
    setShareStatus(null);
    setShareCopied(false);
    setUpdatingShare(true);
    try {
      const updated = await shareApi.regenerate();
      setShareEnabled(updated.enabled);
      setShareToken(updated.token);
      setShareStatus('New link generated. The previous link no longer works.');
    } catch (err) {
      setShareError(
        err instanceof ApiError
          ? err.message
          : 'Could not generate a new share link.'
      );
    } finally {
      setUpdatingShare(false);
    }
  }

  async function handleCopyShareLink() {
    if (!shareToken) return;
    const sharePath = `/s/${shareToken}`;
    const fullUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}${sharePath}`
        : sharePath;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
      setShareCopied(true);
    } catch {
      setShareCopied(false);
      setShareError('Could not copy link automatically. You can copy it from the box.');
    }
  }

  async function processCsvFile(file: File) {
    setImportError(null);
    setImportSummary(null);

    if (file.size > 2 * 1024 * 1024) {
      setImportError('CSV file must be 2 MB or smaller.');
      return;
    }

    setImportingCsv(true);
    try {
      const summary = await booksApi.importCsv(file);
      setImportSummary(summary);
    } catch (err) {
      setImportError(
        err instanceof ApiError ? err.message : 'Could not import CSV file.'
      );
    } finally {
      setImportingCsv(false);
    }
  }

  function handleCsvInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void processCsvFile(file);
    }
  }

  function handleCsvDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processCsvFile(file);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
    } finally {
      router.replace('/login');
    }
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteError(null);

    if (deleteConfirmation !== 'DELETE') {
      setDeleteError('Please type DELETE to confirm.');
      return;
    }
    if (!deletePassword) {
      setDeleteError('Please enter your current password.');
      return;
    }

    setDeletingAccount(true);
    try {
      await authApi.deleteAccount('DELETE', deletePassword);
      router.replace('/login');
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'Could not delete account.'
      );
      setDeletingAccount(false);
    }
  }

  return (
    <PageShell user={currentUser}>
      <div className="mx-auto max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-slate-100">
            Settings
          </h1>
          <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-indigo-400" />
        </div>

        {/* Account Section */}
        <section
          aria-labelledby="account-settings-heading"
          className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <h2
            id="account-settings-heading"
            className="text-lg font-semibold text-ink-900 dark:text-slate-100"
          >
            Account
          </h2>

          {/* Change Email */}
          <form
            onSubmit={handleChangeEmail}
            noValidate
            className="mt-6 space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-email"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  Email
                </label>
                <input
                  id="settings-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:focus:border-indigo-300/60 dark:focus:bg-white/[0.08]"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-email-password"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  Current password (for email)
                </label>
                <input
                  id="settings-email-password"
                  type="password"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60 dark:focus:bg-white/[0.08]"
                />
              </div>
            </div>

            {emailStatus && (
              <p
                role="status"
                className="rounded-2xl bg-[#E5E8FA]/70 px-4 py-2 text-sm font-medium text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300"
              >
                {emailStatus}
              </p>
            )}
            {emailError && (
              <p
                role="alert"
                className="rounded-2xl bg-[#FDEAE4] px-4 py-2 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
              >
                {emailError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingEmail}
              className="rounded-full bg-[#4E54C8] px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
            >
              {savingEmail ? 'Saving...' : 'Change email'}
            </button>
          </form>

          <div className="my-7 border-t border-periwinkle-100 dark:border-white/[0.08]" />

          {/* Change Password */}
          <form
            onSubmit={handleChangePassword}
            noValidate
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-current-password"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  Current password
                </label>
                <input
                  id="settings-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60 dark:focus:bg-white/[0.08]"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-new-password"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  New password
                </label>
                <input
                  id="settings-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60 dark:focus:bg-white/[0.08]"
                />
              </div>
            </div>

            {passwordStatus && (
              <p
                role="status"
                className="rounded-2xl bg-[#E5E8FA]/70 px-4 py-2 text-sm font-medium text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300"
              >
                {passwordStatus}
              </p>
            )}
            {passwordError && (
              <p
                role="alert"
                className="rounded-2xl bg-[#FDEAE4] px-4 py-2 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
              >
                {passwordError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-full bg-[#4E54C8] px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
            >
              {savingPassword ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </section>

        {/* Ways to sign in */}
        <section
          aria-labelledby="ways-to-sign-in-heading"
          className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <h2
            id="ways-to-sign-in-heading"
            className="text-lg font-semibold text-ink-900 dark:text-slate-100"
          >
            Ways to sign in
          </h2>
          <p className="mt-1 text-sm text-ink-600 dark:text-slate-400">
            Manage how you access your Bookshelf account.
          </p>

          <div className="mt-5 divide-y divide-periwinkle-100 dark:divide-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div>
                <p className="text-sm font-medium text-ink-900 dark:text-slate-100">
                  Email and password
                </p>
                <p className="text-xs text-ink-600 dark:text-slate-400">{currentUser.email}</p>
              </div>
              <span className="rounded-full bg-[#DDF3EC] px-3 py-1 text-xs font-medium text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300">
                {currentUser.has_password === false ? 'Not set' : 'Set up'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div>
                <p className="text-sm font-medium text-ink-900 dark:text-slate-100">ChatGPT</p>
                <p className="text-xs text-ink-600 dark:text-slate-400">
                  {currentUser.chatgpt_linked
                    ? currentUser.chatgpt_email
                      ? `Linked (${currentUser.chatgpt_email})`
                      : 'Linked to your account'
                    : 'Not linked'}
                </p>
                {currentUser.chatgpt_linked &&
                  currentUser.has_password === false && (
                    <p className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                      You cannot remove your only way to sign in.
                    </p>
                  )}
              </div>

              {currentUser.chatgpt_linked ? (
                <button
                  type="button"
                  disabled={
                    disconnectingChatGpt || currentUser.has_password === false
                  }
                  onClick={() => void handleDisconnectChatGpt()}
                  className="rounded-full bg-[#FDEAE4] px-4 py-2 text-xs font-medium text-ink-900 transition hover:bg-[#F7B5A5]/60 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/60"
                >
                  Unlink
                </button>
              ) : (
                <a
                  href="/api/auth/chatgpt/start?purpose=link"
                  className="rounded-full bg-[#E5E8FA] px-4 py-2 text-xs font-medium text-[#4E54C8] transition hover:bg-[#DCE1FA] dark:bg-slate-800 dark:text-indigo-300 dark:hover:bg-slate-700"
                >
                  Link
                </a>
              )}
            </div>
          </div>

          {signInStatusMessage && (
            <p
              role="status"
              className="mt-3 rounded-2xl bg-[#E5E8FA]/70 px-4 py-2 text-sm font-medium text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300"
            >
              {signInStatusMessage}
            </p>
          )}
          {signInErrorMessage && (
            <p
              role="alert"
              className="mt-3 rounded-2xl bg-[#FDEAE4] px-4 py-2 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
            >
              {signInErrorMessage}
            </p>
          )}
        </section>

        {/* AI for the chat */}
        <section
          aria-labelledby="ai-for-chat-heading"
          className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <h2
            id="ai-for-chat-heading"
            className="text-lg font-semibold text-ink-900 dark:text-slate-100"
          >
            AI for the chat
          </h2>
          <p className="mt-1 text-sm text-ink-600 dark:text-slate-400">
            Choose how Ask your shelf connects to OpenAI.
          </p>

          {/* Option 1: ChatGPT plan */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#E5E8FA]/40 p-4 dark:border dark:border-white/[0.10] dark:bg-white/[0.04]">
            <div>
              <p className="text-sm font-semibold text-ink-900 dark:text-slate-100">
                Use my ChatGPT plan
              </p>
              <p className="mt-0.5 text-xs text-ink-600 dark:text-slate-400">
                {aiSettings.chatgpt_connected
                  ? `Connected${aiSettings.chatgpt_email ? ` (${aiSettings.chatgpt_email})` : ''}`
                  : 'Connect your eligible ChatGPT subscription for chat.'}
              </p>
            </div>
            {aiSettings.chatgpt_connected ? (
              <button
                type="button"
                disabled={disconnectingChatGpt}
                onClick={() => void handleDisconnectChatGpt('plan_only')}
                className="rounded-full bg-white px-4 py-2 text-xs font-medium text-ink-900 shadow-xs transition hover:bg-white/80 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Disconnect
              </button>
            ) : (
              <a
                href="/api/auth/chatgpt/start?purpose=plan_usage"
                className="rounded-full bg-[#4E54C8] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                Connect
              </a>
            )}
          </div>

          {/* Option 2: OpenAI API key */}
          <div className="mt-5 rounded-2xl border border-periwinkle-100 p-4 dark:border-white/[0.10]">
            <p className="text-sm font-semibold text-ink-900 dark:text-slate-100">
              Or use my OpenAI API key
            </p>
            <p className="mt-1 text-xs text-ink-600 dark:text-slate-400">
              Keys are stored encrypted and only the last four characters are
              shown.
            </p>

            {aiSettings.has_api_key && aiSettings.api_key_last4 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#E5E8FA]/35 px-4 py-3 dark:border dark:border-white/[0.10] dark:bg-white/[0.04]">
                <span className="font-mono text-sm font-medium text-ink-900 dark:text-slate-100">
                  ••••{aiSettings.api_key_last4}
                </span>
                <button
                  type="button"
                  disabled={savingApiKey}
                  onClick={() => void handleRemoveApiKey()}
                  className="rounded-full bg-[#FDEAE4] px-4 py-1.5 text-xs font-medium text-ink-900 transition hover:bg-[#F7B5A5]/60 disabled:opacity-60 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/60"
                >
                  Remove key
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSaveApiKey}
                className="mt-4 flex flex-wrap items-center gap-2.5"
              >
                <input
                  type="password"
                  aria-label="OpenAI API key"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="sk-... or AIza..."
                  className="min-w-0 flex-1 rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60"
                />
                <button
                  type="submit"
                  disabled={savingApiKey}
                  className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  {savingApiKey ? 'Saving...' : 'Add key'}
                </button>
              </form>
            )}
          </div>

          {aiStatusMessage && (
            <p
              role="status"
              className="mt-3 rounded-2xl bg-[#E5E8FA]/70 px-4 py-2 text-sm font-medium text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300"
            >
              {aiStatusMessage}
            </p>
          )}
          {aiErrorMessage && (
            <p
              role="alert"
              className="mt-3 rounded-2xl bg-[#FDEAE4] px-4 py-2 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
            >
              {aiErrorMessage}
            </p>
          )}
        </section>

        {/* Yearly Reading Goal */}
        <section
          aria-labelledby="goal-settings-heading"
          className="rounded-3xl bg-[#E5E8FA]/55 p-6 sm:p-8 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <h2
            id="goal-settings-heading"
            className="text-lg font-semibold text-ink-900 dark:text-slate-100"
          >
            {currentYear} Reading Goal
          </h2>
          {goal && (
            <p className="mt-1 text-sm text-ink-600 dark:text-slate-400">
              {goal.finished_count} of {goal.target_books} books finished.{' '}
              {goal.status_message}
            </p>
          )}

          <form
            onSubmit={handleSaveGoal}
            className="mt-4 flex flex-wrap items-end gap-3"
          >
            <div>
              <label
                htmlFor="settings-reading-goal"
                className="block text-xs font-medium text-ink-900 dark:text-slate-200"
              >
                Books to finish in {currentYear}
              </label>
              <input
                id="settings-reading-goal"
                type="number"
                min={1}
                max={1000}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                className="mt-1.5 w-28 rounded-full border border-periwinkle-200 bg-white px-4 py-2 text-sm font-semibold text-ink-900 focus:border-[#4E54C8] focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingGoal}
              className="rounded-full bg-[#4E54C8] px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
            >
              {savingGoal ? 'Saving...' : 'Save goal'}
            </button>
          </form>

          {goalStatus && (
            <p
              role="status"
              className="mt-3 text-sm font-medium text-[#4E54C8] dark:text-indigo-300"
            >
              {goalStatus}
            </p>
          )}
          {goalError && (
            <p role="alert" className="mt-3 text-sm font-medium text-rose-700 dark:text-rose-300">
              {goalError}
            </p>
          )}
        </section>

        {/* Public shelf link */}
        <section
          aria-labelledby="public-share-heading"
          className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2
                id="public-share-heading"
                className="text-lg font-semibold text-ink-900 dark:text-slate-100"
              >
                Public shelf link
              </h2>
              <p className="mt-1 text-sm text-ink-600 dark:text-slate-400">
                Share a read-only view of your shelf with friends using a private link.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={shareEnabled}
              aria-label="Enable public shelf link"
              disabled={updatingShare}
              onClick={() => void handleToggleShare()}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/30 disabled:opacity-60 ${
                shareEnabled ? 'bg-[#4E54C8] dark:bg-indigo-500' : 'bg-periwinkle-200 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                  shareEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {shareEnabled && shareToken && (
            <div className="mt-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  readOnly
                  aria-label="Public shelf link URL"
                  value={
                    typeof window !== 'undefined' && window.location?.origin
                      ? `${window.location.origin}/s/${shareToken}`
                      : `/s/${shareToken}`
                  }
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/25 px-4 py-2.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  {shareCopied ? 'Copied!' : 'Copy link'}
                </button>
                <button
                  type="button"
                  disabled={updatingShare}
                  onClick={() => void handleRegenerateShare()}
                  className="rounded-full bg-[#FDEAE4] px-4 py-2.5 text-sm font-medium text-ink-900 transition hover:bg-[#F7B5A5]/60 disabled:opacity-60 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
                >
                  New link
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600 dark:text-slate-400">
                <Link
                  href={`/s/${shareToken}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#4E54C8] hover:underline dark:text-indigo-300"
                >
                  Preview the public page
                </Link>
                <span>A new link stops the old one from working.</span>
              </div>
            </div>
          )}

          <p className="mt-5 rounded-2xl bg-[#E5E8FA]/45 px-4 py-3 text-xs leading-relaxed text-ink-700 dark:border dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/70">
            <span className="font-semibold text-ink-900 dark:text-slate-100">Shown:</span> covers,
            titles, authors and status.{' '}
            <span className="font-semibold text-ink-900 dark:text-slate-100">Never shown:</span>{' '}
            your notes, your email, your account.
          </p>

          {shareStatus && (
            <p
              role="status"
              className="mt-3 rounded-2xl bg-[#E5E8FA]/70 px-4 py-2 text-sm font-medium text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300"
            >
              {shareStatus}
            </p>
          )}
          {shareError && (
            <p
              role="alert"
              className="mt-3 rounded-2xl bg-[#FDEAE4] px-4 py-2 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
            >
              {shareError}
            </p>
          )}
        </section>

        {/* Import and export */}
        <section
          aria-labelledby="import-export-heading"
          className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <h2
            id="import-export-heading"
            className="text-lg font-semibold text-ink-900 dark:text-slate-100"
          >
            Import and export
          </h2>
          <p className="mt-1 text-sm text-ink-600 dark:text-slate-400">
            Download a backup of your shelf or import books from a CSV file.
            Duplicate books are skipped by matching{' '}
            <span className="font-medium text-ink-900 dark:text-slate-200">title and author</span>.
          </p>

          <div className="mt-6 grid gap-6 md:grid-cols-[200px_1fr] md:items-start">
            <div>
              <a
                href={booksApi.exportCsvUrl}
                download="bookshelf-export.csv"
                className="inline-flex w-full items-center justify-center rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                Download CSV
              </a>
              <p className="mt-2 text-xs text-ink-600 dark:text-slate-400">
                Exports all your books, dates, ratings, and notes.
              </p>
            </div>

            <div>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                aria-label="Choose a CSV file"
                onChange={handleCsvInputChange}
                className="hidden"
              />
              <div
                onClick={() => csvInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleCsvDrop}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    csvInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer rounded-3xl border-2 border-dashed p-6 text-center transition ${
                  dragActive
                    ? 'border-[#4E54C8] bg-[#E5E8FA]/60 dark:border-indigo-300/60 dark:bg-white/[0.10]'
                    : 'border-[#98A2EA] bg-[#E5E8FA]/25 hover:bg-[#E5E8FA]/45 dark:border-white/15 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]'
                }`}
              >
                <p className="text-sm font-medium text-ink-900 dark:text-slate-200">
                  {importingCsv
                    ? 'Importing CSV...'
                    : 'Choose a CSV file, or drop it here — Goodreads exports work. Up to 2 MB'}
                </p>
              </div>

              {importError && (
                <p
                  role="alert"
                  className="mt-3 rounded-2xl bg-[#FDEAE4] px-4 py-2.5 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  {importError}
                </p>
              )}

              {importSummary && (
                <div
                  role="status"
                  className="mt-4 rounded-2xl bg-[#E5E8FA]/50 p-4 text-sm text-ink-900 dark:bg-slate-900/80 dark:text-slate-100"
                >
                  <p className="font-semibold text-[#4E54C8] dark:text-indigo-300">
                    Import complete: {importSummary.added} added,{' '}
                    {importSummary.duplicates} duplicates skipped
                    {importSummary.failed.length > 0
                      ? `, ${importSummary.failed.length} failed`
                      : ''}
                    .
                  </p>
                  {importSummary.failed.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-rose-700 dark:text-rose-300">
                      {importSummary.failed.map((item) => (
                        <li key={`${item.row}-${item.reason}`}>
                          Row {item.row}: {item.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Leave Bookshelf */}
        <section
          aria-labelledby="leave-heading"
          className="rounded-3xl bg-[#FDEAE4] p-6 sm:p-8 dark:border dark:border-rose-400/20 dark:bg-white/[0.05] dark:backdrop-blur-md"
        >
          <h2 id="leave-heading" className="text-lg font-semibold text-ink-900 dark:text-slate-100">
            Leave Bookshelf
          </h2>
          <p className="mt-1 text-sm text-ink-600 dark:text-slate-300">
            Sign out of your account or permanently delete your profile and all saved books.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-white/90 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {loggingOut ? 'Logging out...' : 'Log out'}
            </button>

            <button
              type="button"
              onClick={() => {
                setDeleteConfirmation('');
                setDeletePassword('');
                setDeleteError(null);
                setDeleteModalOpen(true);
              }}
              className="rounded-full bg-rose-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-rose-700"
            >
              Delete my account
            </button>
          </div>
        </section>
      </div>

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/40 px-4 py-6 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingAccount) {
              setDeleteModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl sm:p-8 dark:border dark:border-white/[0.14] dark:bg-[#171932]/95 dark:backdrop-blur-xl"
          >
            <h2
              id="delete-account-title"
              className="text-xl font-semibold text-ink-900 dark:text-slate-100"
            >
              Delete your account
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600 dark:text-slate-400">
              This will permanently remove your account, books, collections, tags, quotes, and reading goals. This action cannot be undone.
            </p>

            <form
              onSubmit={handleDeleteAccount}
              noValidate
              className="mt-5 space-y-4"
            >
              <div>
                <label
                  htmlFor="delete-confirm-text"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  Type <span className="font-semibold">DELETE</span> to confirm
                </label>
                <input
                  id="delete-confirm-text"
                  type="text"
                  value={deleteConfirmation}
                  onChange={(e) => setDeleteConfirmation(e.target.value)}
                  placeholder="DELETE"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-rose-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="delete-confirm-password"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  Current password
                </label>
                <input
                  id="delete-confirm-password"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 focus:border-rose-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {deleteError && (
                <p
                  role="alert"
                  className="rounded-2xl bg-[#FDEAE4] px-4 py-2.5 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  {deleteError}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={deletingAccount}
                  className="rounded-full bg-rose-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-rose-700 disabled:opacity-60"
                >
                  {deletingAccount ? 'Deleting...' : 'Confirm delete account'}
                </button>
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setDeleteModalOpen(false)}
                  className="rounded-full bg-[#E5E8FA]/70 px-5 py-2.5 text-sm font-medium text-ink-900 hover:bg-[#E5E8FA] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PageShell>
  );
}

export default function SettingsPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <SettingsContent user={user} />}
    </AuthGuard>
  );
}
