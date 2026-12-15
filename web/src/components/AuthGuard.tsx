'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { authApi, type PublicUser } from '@/lib/api';

type AuthGuardProps =
  | {
      mode: 'protected';
      children: (user: PublicUser) => ReactNode;
    }
  | {
      mode: 'guest';
      children: ReactNode;
    };

/**
 * Checks session status via /api/auth/me and redirects between protected and guest routes.
 */
export function AuthGuard(props: AuthGuardProps) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'guest'>('loading');
  const [user, setUser] = useState<PublicUser | null>(null);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const res = await authApi.me();
        if (!active) return;
        setUser(res.user);
        setStatus('authenticated');
        if (props.mode === 'guest') {
          routerRef.current.replace('/');
        }
      } catch {
        if (!active) return;
        setUser(null);
        setStatus('guest');
        if (props.mode === 'protected') {
          routerRef.current.replace('/login');
        }
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [props.mode]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-periwinkle-50 via-white to-peach-50">
        <div
          role="status"
          aria-label="Checking session"
          className="h-9 w-9 animate-spin rounded-full border-4 border-periwinkle-200 border-t-periwinkle-500"
        />
      </div>
    );
  }

  if (props.mode === 'protected') {
    if (status !== 'authenticated' || !user) {
      return null;
    }
    return <>{props.children(user)}</>;
  }

  if (status !== 'guest') {
    return null;
  }

  return <>{props.children}</>;
}
