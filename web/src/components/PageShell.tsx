'use client';

import type { ReactNode } from 'react';
import { AppHeader } from '@/components/AppHeader';
import type { PublicUser } from '@/lib/api';

interface PageShellProps {
  user: PublicUser;
  initialSearch?: string;
  children: ReactNode;
}

/**
 * Shared outer periwinkle canvas and rounded white main container with decorative peach accent.
 */
export function PageShell({ user, initialSearch, children }: PageShellProps) {
  return (
    <div className="relative min-h-screen bg-[#DCE1FA] px-3 py-5 transition-colors sm:px-6 sm:py-8 lg:px-10 dark:bg-[#0F1020]">
      {/* Subtle fixed ambient glows for dark mode */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 hidden dark:block"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.14),transparent_52%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(99,102,241,0.12),transparent_55%)]" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl rounded-[32px] bg-white shadow-sm dark:border dark:border-white/[0.08] dark:bg-white/[0.03] dark:shadow-2xl dark:shadow-black/40 dark:backdrop-blur-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px] dark:hidden"
        >
          <div className="absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#F8B8A8]/80" />
        </div>
        <div className="relative z-10">
          <AppHeader user={user} initialSearch={initialSearch} />
          <main className="px-6 py-8 sm:px-10 sm:py-10">{children}</main>
        </div>
      </div>
    </div>
  );
}
