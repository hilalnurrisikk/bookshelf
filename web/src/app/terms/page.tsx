import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';

export const metadata: Metadata = {
  title: 'Terms of Service | Bookshelf',
  description: 'Terms and conditions for using Bookshelf.',
};

export default function TermsOfServicePage() {
  return (
    <div className="relative min-h-screen bg-[#DCE1FA] px-3 py-5 transition-colors sm:px-6 sm:py-8 lg:px-10 dark:bg-[#17172A]">
      <div className="relative z-10 mx-auto max-w-4xl rounded-[32px] bg-white shadow-sm dark:border dark:border-[#41405C] dark:bg-[#201F37]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px] dark:hidden"
        >
          <div className="absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#F8B8A8]/80" />
        </div>

        <div className="relative z-10">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-periwinkle-100 px-6 py-5 sm:px-10 dark:rounded-t-[32px] dark:border-[#41405C] dark:bg-[#201F37]">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full bg-[#E5E8FA]/80 px-4 py-2 text-sm font-medium text-[#4E54C8] transition hover:bg-[#E5E8FA] dark:border dark:border-[#41405C] dark:bg-[#34324E] dark:text-[#F5F3FF] dark:hover:bg-[#41405C]"
            >
              ← Back to Bookshelf
            </Link>
            <ThemeToggle />
          </header>

          <main className="px-6 py-8 sm:px-10 sm:py-10">
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-[#4E54C8] dark:text-[#9995F5]">
                Legal
              </p>
              <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-[#F5F3FF]">
                Terms of Service
              </h1>
              <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-[#9995F5]" />
              <p className="pt-2 text-sm text-ink-600 dark:text-[#918DAA]">
                Last updated: December 26, 2026
              </p>
            </div>

            <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink-700 dark:text-[#C6C2D9]">
              <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/25 p-6 dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  1. Acceptance of Terms
                </h2>
                <p className="mt-2">
                  By accessing or using Bookshelf (
                  <a
                    href="https://bookshelf-theta-ten.vercel.app"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#4E54C8] underline hover:text-[#3F44B0] dark:text-[#9995F5] dark:hover:text-indigo-200"
                  >
                    https://bookshelf-theta-ten.vercel.app
                  </a>
                  ), you agree to be bound by these Terms of Service and our{' '}
                  <Link
                    href="/privacy"
                    className="font-medium text-[#4E54C8] underline dark:text-[#9995F5]"
                  >
                    Privacy Policy
                  </Link>
                  . If you do not agree with these terms, please do not use the
                  service.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  2. User Account Responsibility
                </h2>
                <p className="mt-2">
                  You are responsible for maintaining the confidentiality of
                  your account credentials and any API keys you choose to
                  connect, as well as for all activity that occurs under your
                  account. Please notify us promptly if you suspect unauthorized
                  access to your account.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  3. Acceptable Use &amp; User Content Ownership
                </h2>
                <p className="mt-2">
                  You retain full ownership of the notes, quotes, collections,
                  tags, and custom cover images you add to Bookshelf. By using
                  the service, you grant Bookshelf permission to store and
                  display your content solely as needed to provide the app
                  (including any public read-only shelf link you explicitly
                  enable).
                </p>
                <p className="mt-2">
                  You agree not to misuse the platform, attempt to bypass
                  security controls, upload unlawful or infringing material, or
                  disrupt the availability of the service for other users.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-[#FDEAE4]/55 p-6 dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  4. AI Assistant Disclaimer (<code>/ask</code>)
                </h2>
                <p className="mt-2">
                  The &ldquo;Ask your shelf&rdquo; feature uses third-party
                  large language models (OpenAI or Gemini-compatible APIs) to
                  answer questions about your reading library. AI-generated
                  responses may occasionally be inaccurate or incomplete and are
                  provided for informational convenience only. The AI assistant
                  operates strictly in read-only mode and cannot alter your
                  books or account settings.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  5. Service Availability (&ldquo;As Is&rdquo;)
                </h2>
                <p className="mt-2">
                  Bookshelf is provided on an &ldquo;as is&rdquo; and &ldquo;as
                  available&rdquo; basis without warranties of any kind, whether
                  express or implied. While we aim to keep the service reliable
                  and secure, we cannot guarantee uninterrupted uptime or that
                  the service will always be error-free. We recommend using the
                  CSV export tool in Settings periodically if you want a local
                  backup of your library.
                </p>
              </section>

              <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/25 p-6 dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  6. Contact
                </h2>
                <p className="mt-2">
                  If you have any questions regarding these Terms of Service,
                  please contact us at{' '}
                  <a
                    href="mailto:hilalnurrisik@gmail.com"
                    className="font-medium text-[#4E54C8] underline hover:text-[#3F44B0] dark:text-[#9995F5] dark:hover:text-indigo-200"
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
