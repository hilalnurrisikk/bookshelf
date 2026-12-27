'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, authApi, type PublicUser } from '@/lib/api';

interface EditProfileModalProps {
  user: PublicUser;
  onClose: () => void;
  onUpdated: (user: PublicUser) => void;
}

const MIN_PASSWORD_LENGTH = 8;

/**
 * Modal for editing the authenticated user's full name and optionally changing their password.
 */
export function EditProfileModal({
  user,
  onClose,
  onUpdated,
}: EditProfileModalProps) {
  const [fullName, setFullName] = useState(user.full_name ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length === 0) {
      setError('Full name is required.');
      return;
    }

    const wantsPasswordChange = newPassword.length > 0;
    if (wantsPasswordChange) {
      if (currentPassword.length === 0) {
        setError('Current password is required to change your password.');
        return;
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        setError(
          `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const res = await authApi.updateProfile({
        full_name: trimmedName,
        ...(wantsPasswordChange
          ? {
              current_password: currentPassword,
              new_password: newPassword,
            }
          : {}),
      });
      onUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setSuccess('Profile updated.');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not update your profile. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/35 px-4 py-6 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
        className="w-full max-w-md rounded-3xl border border-periwinkle-100 bg-white p-7 shadow-xl sm:p-8 dark:border-[#41405C] dark:bg-[#201F37]"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="edit-profile-title"
              className="text-xl font-semibold text-ink-900 dark:text-[#F5F3FF]"
            >
              Edit profile
            </h2>
            <p className="mt-1 text-xs text-ink-600 dark:text-[#A5A1BE]">{user.email}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E5E8FA]/60 text-ink-600 transition hover:bg-[#E5E8FA] hover:text-ink-900 dark:bg-[#292840] dark:text-[#C6C2D9] dark:hover:bg-[#34324E] dark:hover:text-[#F5F3FF]"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="profile-full-name"
              className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
            >
              Full name
            </label>
            <input
              id="profile-full-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-[#41405C] dark:bg-[#292840] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
            />
          </div>

          <div className="space-y-3.5 rounded-2xl bg-[#FDEAE4]/80 p-4 dark:bg-[#292840]">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/75 dark:text-[#C6C2D9]">
              Change password (optional)
            </p>

            <div>
              <label
                htmlFor="profile-current-password"
                className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
              >
                Current password
              </label>
              <input
                id="profile-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="mt-1.5 w-full rounded-2xl border border-white/80 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-new-password"
                className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
              >
                New password
              </label>
              <input
                id="profile-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="mt-1.5 w-full rounded-2xl border border-white/80 bg-white px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
              />
            </div>
          </div>

          {success && (
            <p
              role="status"
              className="rounded-2xl bg-[#E5E8FA]/70 px-4 py-2.5 text-sm font-medium text-[#4E54C8] dark:bg-[#34324E] dark:text-[#9995F5]"
            >
              {success}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-2xl bg-[#FDEAE4] px-4 py-2.5 text-sm font-medium text-rose-700 dark:bg-[#302B43] dark:text-[#F3B2A6]"
            >
              {error}
            </p>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#4E54C8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-[#E5E8FA]/70 px-5 py-2.5 text-sm font-medium text-ink-900 transition hover:bg-[#E5E8FA] dark:bg-[#292840] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
