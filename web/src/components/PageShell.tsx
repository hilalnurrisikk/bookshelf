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
    <div className="min-h-screen bg-[#DCE1FA] px-3 py-5 sm:px-6 sm:py-8 lg:px-10">
      <div className="relative mx-auto max-w-6xl rounded-[32px] bg-white shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px]"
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
