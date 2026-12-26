import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';

export const metadata: Metadata = {
  title: 'Privacy Policy | Bookshelf',
  description:
    'Learn how Bookshelf collects, uses, and protects your personal reading data.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="relative min-h-screen bg-[#DCE1FA] px-3 py-5 transition-colors sm:px-6 sm:py-8 lg:px-10 dark:bg-[#0F1020]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 hidden dark:block"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.13),transparent_52%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(99,102,241,0.10),transparent_55%)]" />
      </div>

      <div className="relative z-10 mx-auto max-w-4xl rounded-[32px] bg-white shadow-sm dark:border dark:border-white/[0.08] dark:bg-white/[0.03] dark:backdrop-blur-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px] dark:hidden"
        >
          <div className="absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#F8B8A8]/80" />
        </div>

        <div className="relative z-10">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-periwinkle-100 px-6 py-5 sm:px-10 dark:rounded-t-[32px] dark:border-white/[0.08] dark:bg-[#0F1020]/70 dark:backdrop-blur-md">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full bg-[#E5E8FA]/80 px-4 py-2 text-sm font-medium text-[#4E54C8] transition hover:bg-[#E5E8FA] dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white/[0.12]"
            >
              ← Back to Bookshelf
            </Link>
            <ThemeToggle />
          </header>

          <main className="px-6 py-8 sm:px-10 sm:py-10">
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-[#4E54C8] dark:text-indigo-300">
                Legal
              </p>
              <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-white">
                Privacy Policy
              </h1>
              <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-indigo-400" />
              <p className="pt-2 text-sm text-ink-600 dark:text-white/60">
                Last updated: December 26, 2026
              </p>
            </div>

            <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink-700 dark:text-white/75">
              <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/25 p-6 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-white">
                  1. Introduction
                </h2>
                <p className="mt-2">
                  Welcome to Bookshelf (
                  <a
                    href="https://bookshelf-theta-ten.vercel.app"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#4E54C8] underline hover:text-[#3F44B0] dark:text-indigo-300 dark:hover:text-indigo-200"
                  >
                    https://bookshelf-theta-ten.vercel.app
                  </a>
                  ). Your privacy matters to us. This Privacy Policy explains what
                  information we collect, how we use it, which third-party
                  services support the application, and how you can manage or
                  delete your data.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-white">
                  2. Information We Collect
                </h2>
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Account &amp; authentication data:
                    </strong>{' '}
                    Your name, email address, and authentication credentials
                    managed securely through Supabase Auth.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Your reading shelf content:
                    </strong>{' '}
                    Books you add, reading statuses, page progress, start and
                    finish dates, ratings, personal notes, favorite quotes,
                    yearly reading goals, collections, tags, and custom book
                    covers you upload.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      AI assistant prompts (<code>/ask</code>):
                    </strong>{' '}
                    Questions you submit to &ldquo;Ask your shelf&rdquo; along
                    with the read-only book context needed to answer them. If you
                    save your own API key in Settings, it is encrypted at rest
                    using AES-256-GCM and never returned in plaintext.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Anonymous usage &amp; diagnostic data:
                    </strong>{' '}
                    Basic pageview analytics, performance traces, and crash or
                    error reports used to keep Bookshelf reliable and improve the
                    product.
                  </li>
                </ul>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-white">
                  3. Third-Party Services
                </h2>
                <p className="mt-2">
                  Bookshelf relies on trusted third-party infrastructure and
                  service providers to operate:
                </p>
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Supabase:
                    </strong>{' '}
                    PostgreSQL database with Row Level Security (RLS) so each
                    user can only access their own records, plus Authentication
                    and Storage for uploaded book covers.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Vercel:
                    </strong>{' '}
                    Web application hosting and serverless execution.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      PostHog:
                    </strong>{' '}
                    Product analytics and anonymous pageview metrics to
                    understand how features are used.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Sentry:
                    </strong>{' '}
                    Error tracking, performance monitoring, and session
                    diagnostics to detect and fix bugs quickly.
                  </li>
                  <li>
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      OpenAI / Gemini-compatible APIs:
                    </strong>{' '}
                    Used exclusively when you initiate a question in the{' '}
                    <code>/ask</code> AI assistant. The assistant has read-only
                    access to your shelf and cannot modify your books.
                  </li>
                </ul>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-[#FDEAE4]/55 p-6 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-white">
                  4. Public Shelf Sharing (<code>/s/[token]</code>)
                </h2>
                <p className="mt-2">
                  Your bookshelf is{' '}
                  <strong className="font-semibold text-ink-900 dark:text-white">
                    private by default
                  </strong>
                  . If you choose to enable a public share link in Settings,
                  anyone with that unique URL can view a{' '}
                  <strong className="font-semibold text-ink-900 dark:text-white">
                    read-only
                  </strong>{' '}
                  snapshot containing only book covers, titles, authors, and
                  reading statuses. Your personal notes, ratings, quotes, email
                  address, and account details are never exposed on public share
                  pages. You can disable sharing or regenerate the link at any
                  time, which immediately invalidates the old URL.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-white">
                  5. Your Rights &amp; Data Deletion
                </h2>
                <p className="mt-2">
                  You own the reading data you store in Bookshelf. At any time,
                  you can:
                </p>
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  <li>
                    Export your entire library as a CSV file from{' '}
                    <Link
                      href="/settings"
                      className="font-medium text-[#4E54C8] underline dark:text-indigo-300"
                    >
                      Settings
                    </Link>
                    .
                  </li>
                  <li>
                    Edit or delete individual books, notes, quotes, collections,
                    tags, or uploaded covers.
                  </li>
                  <li>
                    Permanently delete your account and all associated data from{' '}
                    <strong className="font-semibold text-ink-900 dark:text-white">
                      Settings → Leave Bookshelf → Delete my account
                    </strong>
                    , or by contacting us directly.
                  </li>
                </ul>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/25 p-6 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-white">
                  6. Contact
                </h2>
                <p className="mt-2">
                  If you have questions about this Privacy Policy or would like
                  to request assistance with your data, please email{' '}
                  <a
                    href="mailto:hilalnurrisik@gmail.com"
                    className="font-medium text-[#4E54C8] underline hover:text-[#3F44B0] dark:text-indigo-300 dark:hover:text-indigo-200"
                  >
                    hilalnurrisik@gmail.com
                  </a>
                  .
                </p>
              </section>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
