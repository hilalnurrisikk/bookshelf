'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { authApi, type PublicUser } from '@/lib/api';
import { EditProfileModal } from '@/components/EditProfileModal';
import { ThemeToggle } from '@/components/ThemeToggle';

const NAV_ITEMS = [
  { label: 'Shelf', href: '/' },
  { label: 'Collections', href: '/collections' },
  { label: 'Stats', href: '/stats' },
  { label: 'Ask your shelf', href: '/ask' },
] as const;

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/' || pathname.startsWith('/books');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface AppHeaderProps {
  user: PublicUser;
  initialSearch?: string;
}

/**
 * Top navigation header with brand link, title search bar, Add book CTA, and profile dropdown menu.
 */
export function AppHeader({ user, initialSearch = '' }: AppHeaderProps) {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const [currentUser, setCurrentUser] = useState<PublicUser>(user);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCurrentUser(user);
  }, [user]);

  useEffect(() => {
    if (!menuOpen) return;

    function handleMouseDown(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length > 0) {
      router.push(`/books?search=${encodeURIComponent(trimmed)}`);
    } else {
      router.push('/books');
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
    } finally {
      setMenuOpen(false);
      router.replace('/login');
    }
  }

  const displayName = currentUser.full_name?.trim();

  return (
    <>
      <header className="border-b border-periwinkle-100/80 bg-transparent dark:rounded-t-[32px] dark:border-white/[0.08] dark:bg-[#0F1020]/70 dark:backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-10">
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E5E8FA] text-[#4E54C8] shadow-xs dark:border dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-indigo-200">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </span>
            <span className="text-xl font-semibold tracking-tight text-ink-900 dark:text-white">
              Bookshelf
            </span>
          </Link>

          <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-[#4E54C8] text-white shadow-xs dark:border dark:border-white/[0.15] dark:bg-white/[0.10] dark:text-white dark:shadow-none'
                      : 'text-ink-600 hover:bg-[#E5E8FA]/70 hover:text-ink-900 dark:text-white/60 dark:hover:bg-white/[0.06] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          role="search"
          className="order-3 flex w-full items-center md:order-2 md:w-auto md:flex-1 md:max-w-sm"
        >
          <div className="relative w-full">
            <input
              type="search"
              aria-label="Search books by title"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your books..."
              className="w-full rounded-full border border-periwinkle-200 bg-[#E5E8FA]/40 py-2 pr-4 pl-10 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/45 dark:backdrop-blur-md dark:focus:border-white/25 dark:focus:bg-white/[0.08] dark:focus:ring-white/10"
            />
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-600 dark:text-white/50"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </div>
        </form>

        <div className="order-2 flex items-center gap-2.5 md:order-3">
          <Link
            href="/books/new"
            className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
          >
            Add book
          </Link>

          <ThemeToggle />

          <div ref={menuContainerRef} className="relative">
            <button
              type="button"
              aria-label="Profile menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#4E54C8] shadow-sm ring-1 ring-periwinkle-100 transition hover:bg-[#E5E8FA]/60 focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/30 dark:bg-white/[0.06] dark:text-white dark:ring-white/[0.12] dark:backdrop-blur-md dark:hover:bg-white/[0.12]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="User account"
                className="absolute right-0 z-30 mt-2.5 w-64 rounded-2xl border border-periwinkle-100 bg-white p-2 shadow-lg dark:border-white/[0.12] dark:bg-[#171932]/95 dark:backdrop-blur-xl"
              >
                <div className="px-3 py-2.5">
                  {displayName ? (
                    <>
                      <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">
                        {displayName}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-600 dark:text-white/60">
                        {currentUser.email}
                      </p>
                    </>
                  ) : (
                    <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">
                      {currentUser.email}
                    </p>
                  )}
                </div>

                <div className="my-1 border-t border-periwinkle-100 dark:border-white/[0.10]" />

                <Link
                  href="/settings"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-ink-900 transition hover:bg-[#E5E8FA]/60 dark:text-white/85 dark:hover:bg-white/[0.08]"
                >
                  Settings
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setEditModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-ink-900 transition hover:bg-[#E5E8FA]/60 dark:text-white/85 dark:hover:bg-white/[0.08]"
                >
                  Edit profile
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-ink-900 transition hover:bg-[#FDEAE4] disabled:opacity-60 dark:text-rose-300 dark:hover:bg-rose-500/15"
                >
                  {loggingOut ? 'Logging out...' : 'Log out'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>

    {editModalOpen && (
      <EditProfileModal
        user={currentUser}
        onClose={() => setEditModalOpen(false)}
        onUpdated={(updated) => setCurrentUser(updated)}
      />
    )}
    </>
  );
}
