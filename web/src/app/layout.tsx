import type { Metadata } from 'next';
import Link from 'next/link';
import { Poppins } from 'next/font/google';
import { PostHogProvider } from '@/components/PostHogProvider';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
});

export const metadata: Metadata = {
  title: 'Bookshelf',
  description: 'Keep every book you read in one place.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={poppins.variable} suppressHydrationWarning>
      <body className="flex min-h-screen flex-col antialiased">
        <PostHogProvider>
          <ThemeProvider>
            <div className="flex-1">{children}</div>
            <footer className="bg-[#DCE1FA] px-4 py-4 text-center text-xs text-ink-600/80 transition-colors dark:bg-[#0F1020] dark:text-white/45">
              <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1">
                <span>© {new Date().getFullYear()} Bookshelf</span>
                <span aria-hidden="true">·</span>
                <Link
                  href="/privacy"
                  className="transition hover:text-[#4E54C8] hover:underline dark:hover:text-indigo-300"
                >
                  Privacy Policy
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  href="/terms"
                  className="transition hover:text-[#4E54C8] hover:underline dark:hover:text-indigo-300"
                >
                  Terms of Service
                </Link>
              </div>
            </footer>
          </ThemeProvider>
        </PostHogProvider>
      </body>
    </html>
  );
}
