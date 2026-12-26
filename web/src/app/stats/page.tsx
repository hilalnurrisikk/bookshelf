'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AuthGuard } from '@/components/AuthGuard';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  statsApi,
  type PublicUser,
  type StatsPageResponse,
} from '@/lib/api';

type ChartSeries = 'finished' | 'added';

function StatsContent({ user }: { user: PublicUser }) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [chartSeries, setChartSeries] = useState<ChartSeries>('finished');
  const [stats, setStats] = useState<StatsPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadStats() {
      setLoading(true);
      setError(null);
      try {
        const res = await statsApi.get(selectedYear);
        if (!active) return;
        setStats(res);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load reading statistics right now.'
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadStats();

    return () => {
      active = false;
    };
  }, [selectedYear]);

  const availableYears = stats?.available_years ?? [currentYear, currentYear - 1];
  const maxMonthValue = stats
    ? Math.max(
        1,
        ...stats.monthly.map((m) =>
          chartSeries === 'finished' ? m.finished : m.added
        )
      )
    : 1;

  const statusTotal = stats
    ? stats.by_status.finished +
      stats.by_status.reading +
      stats.by_status.want_to_read
    : 0;

  const maxAuthorCount = stats
    ? Math.max(1, ...stats.top_authors.map((a) => a.count))
    : 1;

  return (
    <PageShell user={user}>
      <div className="space-y-9">
        {/* Heading + Year Switcher */}
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-[#F5F3FF]">
            Reading stats
          </h1>
          <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-[#9995F5]" />

          <div
            role="group"
            aria-label="Select statistics year"
            className="mt-5 flex flex-wrap gap-2"
          >
            {availableYears.map((yr) => {
              const active = yr === selectedYear;
              return (
                <button
                  key={yr}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedYear(yr)}
                  className={`rounded-full px-5 py-1.5 text-sm font-medium transition ${
                    active
                      ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                      : 'bg-[#E5E8FA]/70 text-ink-900 hover:bg-[#E5E8FA] dark:border dark:border-[#41405C] dark:bg-[#292840] dark:text-[#C6C2D9] dark:hover:bg-[#34324E] dark:hover:text-[#F5F3FF]'
                  }`}
                >
                  {yr}
                </button>
              );
            })}
          </div>
        </div>

        {loading && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-3xl bg-[#E5E8FA]/50 dark:bg-white/[0.05]"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-3xl bg-[#FDEAE4] p-6 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {!loading && !error && stats && stats.total_books === 0 && (
          <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/40 p-10 text-center sm:p-14 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
            <h2 className="text-2xl font-semibold text-ink-900 dark:text-white">
              No reading stats yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600 dark:text-white/60">
              Add books to your shelf and track your reading progress to see your monthly charts, pages read, and favourite authors here.
            </p>
            <div className="mt-6">
              <Link
                href="/books/new"
                className="inline-flex items-center rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
              >
                + Add your first book
              </Link>
            </div>
          </section>
        )}

        {!loading && !error && stats && stats.total_books > 0 && (
          <>
            {/* 4 Summary Cards */}
            <section
              aria-label="Yearly summary"
              className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-3xl bg-[#E5E8FA] p-6 dark:border dark:border-[#41405C] dark:bg-[#292840]">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70 dark:text-[#C6C2D9]">
                  Books finished
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  {stats.books_finished}
                </p>
              </div>

              <div className="rounded-3xl bg-[#FDEAE4] p-6 dark:border dark:border-[#41405C] dark:bg-[#302B43]">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70 dark:text-[#C6C2D9]">
                  Books added
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900 dark:text-[#F3B2A6]">
                  {stats.books_added}
                </p>
              </div>

              <div className="rounded-3xl bg-[#F7B5A5] p-6 dark:border dark:border-[#41405C] dark:bg-[#382D46]">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/75 dark:text-[#C6C2D9]">
                  Pages read
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900 dark:text-[#D6B8F4]">
                  {stats.pages_read.toLocaleString('en-US')}
                </p>
              </div>

              <div className="rounded-3xl bg-[#DDF3EC] p-6 dark:border dark:border-[#41405C] dark:bg-[#292840]">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70 dark:text-[#C6C2D9]">
                  Average rating
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900 dark:text-[#9995F5]">
                  {stats.average_rating !== null ? `${stats.average_rating} ★` : '—'}
                </p>
              </div>
            </section>

            {/* Monthly Bar Chart */}
            <section
              aria-labelledby="monthly-chart-heading"
              className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/25 p-6 sm:p-8 dark:border-[#41405C] dark:bg-[#292840]"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2
                  id="monthly-chart-heading"
                  className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]"
                >
                  {chartSeries === 'finished'
                    ? `Books finished per month, ${stats.year}`
                    : `Books added per month, ${stats.year}`}
                </h2>

                <div
                  role="group"
                  aria-label="Chart series"
                  className="inline-flex gap-1.5 rounded-full bg-white p-1 shadow-xs dark:border dark:border-[#41405C] dark:bg-[#201F37]"
                >
                  <button
                    type="button"
                    aria-pressed={chartSeries === 'finished'}
                    onClick={() => setChartSeries('finished')}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                      chartSeries === 'finished'
                        ? 'bg-[#4E54C8] text-white dark:bg-[#9995F5] dark:text-[#17172A]'
                        : 'text-ink-600 hover:text-ink-900 dark:text-[#C6C2D9] dark:hover:text-[#F5F3FF]'
                    }`}
                  >
                    Finished
                  </button>
                  <button
                    type="button"
                    aria-pressed={chartSeries === 'added'}
                    onClick={() => setChartSeries('added')}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                      chartSeries === 'added'
                        ? 'bg-[#4E54C8] text-white dark:bg-[#9995F5] dark:text-[#17172A]'
                        : 'text-ink-600 hover:text-ink-900 dark:text-[#C6C2D9] dark:hover:text-[#F5F3FF]'
                    }`}
                  >
                    Added
                  </button>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-12 items-end gap-2 sm:gap-3">
                {stats.monthly.map((item) => {
                  const value =
                    chartSeries === 'finished' ? item.finished : item.added;
                  const heightPct =
                    value > 0
                      ? Math.max(12, Math.round((value / maxMonthValue) * 100))
                      : 4;

                  return (
                    <div
                      key={item.month}
                      className="flex flex-col items-center gap-2"
                    >
                      <span className="text-xs font-semibold text-ink-900 dark:text-[#C6C2D9]">
                        {value}
                      </span>
                      <div className="flex h-36 w-full items-end justify-center">
                        <div
                          title={`${item.label}: ${value}`}
                          className={`w-full max-w-[34px] rounded-t-xl transition-all ${
                            value > 0
                              ? 'bg-[#4E54C8] dark:bg-[#9995F5]'
                              : 'bg-[#C7CEFF]/50 dark:bg-[#41405C]'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium text-ink-600 dark:text-[#918DAA]">
                        {item.short}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Bottom 2 Cards: Status Breakdown + Top Authors */}
            <section className="grid gap-6 md:grid-cols-2">
              {/* Left: Your shelf by status */}
              <div className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-7 dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  Your shelf by status
                </h2>

                <div className="mt-5 flex h-4 w-full overflow-hidden rounded-full bg-[#E5E8FA]/50 dark:bg-[#41405C]">
                  {statusTotal > 0 && (
                    <>
                      {stats.by_status.finished > 0 && (
                        <div
                          className="h-full bg-[#4E54C8] dark:bg-[#9995F5]"
                          style={{
                            width: `${(stats.by_status.finished / statusTotal) * 100}%`,
                          }}
                        />
                      )}
                      {stats.by_status.reading > 0 && (
                        <div
                          className="h-full bg-[#F7B5A5] dark:bg-[#F3B2A6]"
                          style={{
                            width: `${(stats.by_status.reading / statusTotal) * 100}%`,
                          }}
                        />
                      )}
                      {stats.by_status.want_to_read > 0 && (
                        <div
                          className="h-full bg-[#C7CEFF] dark:bg-[#D6B8F4]"
                          style={{
                            width: `${(stats.by_status.want_to_read / statusTotal) * 100}%`,
                          }}
                        />
                      )}
                    </>
                  )}
                </div>

                <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl bg-[#E5E8FA]/60 p-3 dark:border dark:border-[#41405C] dark:bg-[#201F37]">
                    <dt className="text-xs font-medium text-ink-600 dark:text-[#C6C2D9]">Finished</dt>
                    <dd className="mt-1 text-xl font-semibold text-ink-900 dark:text-[#F5F3FF]">
                      {stats.by_status.finished}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#FDEAE4] p-3 dark:border dark:border-[#41405C] dark:bg-[#302B43]">
                    <dt className="text-xs font-medium text-ink-600 dark:text-[#C6C2D9]">Reading</dt>
                    <dd className="mt-1 text-xl font-semibold text-ink-900 dark:text-[#F3B2A6]">
                      {stats.by_status.reading}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#E5E8FA]/35 p-3 dark:border dark:border-[#41405C] dark:bg-[#382D46]">
                    <dt className="text-xs font-medium text-ink-600 dark:text-[#C6C2D9]">
                      Want to read
                    </dt>
                    <dd className="mt-1 text-xl font-semibold text-ink-900 dark:text-[#D6B8F4]">
                      {stats.by_status.want_to_read}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Right: Top authors */}
              <div className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-7 dark:border-[#41405C] dark:bg-[#292840]">
                <h2 className="text-lg font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  Top authors
                </h2>

                {stats.top_authors.length === 0 ? (
                  <p className="mt-4 text-sm text-ink-600 dark:text-[#918DAA]">
                    No author data yet.
                  </p>
                ) : (
                  <ul className="mt-5 space-y-4">
                    {stats.top_authors.map((entry) => {
                      const widthPct = Math.max(
                        12,
                        Math.round((entry.count / maxAuthorCount) * 100)
                      );
                      return (
                        <li key={entry.author} className="space-y-1.5">
                          <div className="flex items-center justify-between text-sm">
                            <span className="truncate font-medium text-ink-900 dark:text-[#F5F3FF]">
                              {entry.author}
                            </span>
                            <span className="ml-3 shrink-0 font-semibold text-[#4E54C8] dark:text-[#9995F5]">
                              {entry.count}
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E8FA]/60 dark:bg-[#41405C]">
                            <div
                              className="h-full rounded-full bg-[#4E54C8] dark:bg-[#9995F5]"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </PageShell>
  );
}

export default function StatsPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <StatsContent user={user} />}
    </AuthGuard>
  );
}
