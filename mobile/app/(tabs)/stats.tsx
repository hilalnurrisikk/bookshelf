import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../lib/theme';
import type { Book, BookTagRow, Tag } from '../../lib/types';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export default function StatsTabScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const currentYear = new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [books, setBooks] = useState<Book[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [bookTags, setBookTags] = useState<BookTagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadStatsData = useCallback(async () => {
    if (!user) return;

    const [{ data: booksData }, { data: tagsData }, { data: bookTagsData }] =
      await Promise.all([
        supabase
          .from('books')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('tags')
          .select('*')
          .eq('user_id', user.id)
          .order('name', { ascending: true }),
        supabase.from('book_tags').select('book_id, tag_id'),
      ]);

    setBooks((booksData as Book[] | null) ?? []);
    setTags((tagsData as Tag[] | null) ?? []);
    setBookTags((bookTagsData as BookTagRow[] | null) ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void loadStatsData();
    }, [loadStatsData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadStatsData();
  }, [loadStatsData]);

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([currentYear, currentYear - 1]);
    for (const book of books) {
      const effective = book.finished_at || book.created_at;
      if (effective) {
        const y = Number(String(effective).slice(0, 4));
        if (Number.isInteger(y) && y >= 2000 && y <= 2100) {
          yearSet.add(y);
        }
      }
    }
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [books, currentYear]);

  const stats = useMemo(() => {
    const yearStr = String(selectedYear);

    const finishedAll = books.filter((b) => b.status === 'Finished');
    const finishedInYear = finishedAll.filter((b) => {
      const eff = b.finished_at || b.updated_at || '';
      return String(eff).slice(0, 4) === yearStr;
    });

    const pagesReadTotal = finishedAll.reduce(
      (sum, b) => sum + (b.page_count ?? 0),
      0
    );
    const pagesReadInYear = finishedInYear.reduce(
      (sum, b) => sum + (b.page_count ?? 0),
      0
    );

    const ratedBooks = books.filter(
      (b) => typeof b.rating === 'number' && b.rating >= 1 && b.rating <= 5
    );
    const avgRating =
      ratedBooks.length > 0
        ? (
            ratedBooks.reduce((sum, b) => sum + (b.rating ?? 0), 0) /
            ratedBooks.length
          ).toFixed(1)
        : null;

    const wantCount = books.filter((b) => b.status === 'Want to read').length;
    const readingCount = books.filter((b) => b.status === 'Reading').length;
    const finishedCount = finishedAll.length;

    const monthlyCounts = Array<number>(12).fill(0);
    for (const book of finishedInYear) {
      const eff = String(book.finished_at || book.updated_at || '');
      const monthIdx = Number(eff.slice(5, 7)) - 1;
      if (monthIdx >= 0 && monthIdx < 12) {
        monthlyCounts[monthIdx] += 1;
      }
    }
    const maxMonthly = Math.max(1, ...monthlyCounts);

    const authorCounts = new Map<string, number>();
    for (const book of books) {
      const author = book.author?.trim();
      if (!author) continue;
      authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1);
    }
    const topAuthors = Array.from(authorCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);

    const bookIdSet = new Set(books.map((b) => b.id));
    const tagMap = new Map(tags.map((t) => [t.id, t.name]));
    const tagCounts = new Map<string, number>();
    for (const row of bookTags) {
      if (!bookIdSet.has(row.book_id)) continue;
      const tagName = tagMap.get(row.tag_id);
      if (!tagName) continue;
      tagCounts.set(tagName, (tagCounts.get(tagName) ?? 0) + 1);
    }
    const topTags = Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);

    return {
      totalBooks: books.length,
      finishedAllCount: finishedCount,
      finishedInYearCount: finishedInYear.length,
      pagesReadTotal,
      pagesReadInYear,
      avgRating,
      ratedCount: ratedBooks.length,
      wantCount,
      readingCount,
      finishedCount,
      monthlyCounts,
      maxMonthly,
      topAuthors,
      topTags,
    };
  }, [books, tags, bookTags, selectedYear]);

  const ui = theme.isDark
    ? {
        bg: theme.bgPrimary,
        headerBg: theme.bgSecondary,
        headerTitle: theme.textPrimary,
        headerSub: theme.textSecondary,
        cardBg: theme.bgSecondary,
        cardBorder: theme.border,
        textPrimary: theme.textPrimary,
        textSecondary: theme.textSecondary,
        textMuted: theme.textMuted,
        forest: theme.accentPrimary,
        terracotta: theme.accentSecondary,
        stat1Bg: theme.statTotalBg,
        stat2Bg: theme.statReadingBg,
        stat3Bg: theme.statGoalBg,
        barTrack: theme.progressTrack,
        wantBg: '#292840',
        wantText: '#9995F5',
        readingBg: '#302B43',
        readingText: '#F3B2A6',
        finishedBg: '#382D46',
        finishedText: '#D6B8F4',
      }
    : {
        bg: '#F6F1E7',
        headerBg: '#2F5244',
        headerTitle: '#FBF9F4',
        headerSub: '#ECE7DD',
        cardBg: '#FBF8F2',
        cardBorder: '#E6DDD0',
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#8A948D',
        forest: '#204336',
        terracotta: '#C25E41',
        stat1Bg: '#ECEFF9',
        stat2Bg: '#F7B9A8',
        stat3Bg: '#FDF0EB',
        barTrack: '#E8DFD3',
        wantBg: '#E3DFEE',
        wantText: '#3A3550',
        readingBg: '#F4DDD0',
        readingText: '#6E3524',
        finishedBg: '#DDE8DE',
        finishedText: '#2F5244',
      };

  const statusRows = [
    {
      label: 'Want to read',
      count: stats.wantCount,
      bg: ui.wantBg,
      text: ui.wantText,
      barColor: theme.isDark ? '#9995F5' : '#7B74A8',
    },
    {
      label: 'Reading',
      count: stats.readingCount,
      bg: ui.readingBg,
      text: ui.readingText,
      barColor: ui.terracotta,
    },
    {
      label: 'Finished',
      count: stats.finishedCount,
      bg: ui.finishedBg,
      text: ui.finishedText,
      barColor: theme.isDark ? '#D6B8F4' : '#2F5244',
    },
  ];

  return (
    <View style={[styles.safe, { backgroundColor: ui.bg }]}>
      <StatusBar style="light" />

      {/* Curved Deep Forest Header */}
      <SafeAreaView
        edges={['top']}
        style={[
          styles.headerShell,
          {
            backgroundColor: ui.headerBg,
            borderBottomColor: theme.isDark ? ui.cardBorder : 'transparent',
            borderBottomWidth: theme.isDark ? 1 : 0,
          },
        ]}
      >
        <Text style={[styles.title, { color: ui.headerTitle }]}>Stats</Text>
        <Text style={[styles.headerSubtitle, { color: ui.headerSub }]}>
          Your reading pace, habits, and highlights.
        </Text>
      </SafeAreaView>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={ui.terracotta} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={ui.terracotta}
            />
          }
        >
          {/* Year Switcher */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.yearRow}
          >
            {availableYears.map((yr) => {
              const active = yr === selectedYear;
              return (
                <Pressable
                  key={yr}
                  onPress={() => setSelectedYear(yr)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.yearPill,
                    {
                      backgroundColor: active ? ui.terracotta : ui.cardBg,
                      borderColor: active ? ui.terracotta : ui.cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.yearPillText,
                      { color: active ? '#FBF9F4' : ui.textPrimary },
                    ]}
                  >
                    {yr}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Summary Pastel Cards */}
          <View style={styles.summaryRow}>
            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: ui.stat1Bg,
                  borderWidth: theme.isDark ? 1 : 0,
                  borderColor: ui.cardBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.summaryLabel,
                  { color: theme.isDark ? ui.textSecondary : '#5E6460' },
                ]}
              >
                FINISHED
              </Text>
              <Text
                style={[
                  styles.summaryValue,
                  { color: theme.isDark ? ui.textPrimary : '#222624' },
                ]}
              >
                {stats.finishedAllCount}
              </Text>
              <Text
                style={[
                  styles.summarySub,
                  { color: theme.isDark ? ui.textMuted : '#5E6460' },
                ]}
              >
                {stats.finishedInYearCount} in {selectedYear}
              </Text>
            </View>

            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: ui.stat2Bg,
                  borderWidth: theme.isDark ? 1 : 0,
                  borderColor: ui.cardBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.summaryLabel,
                  { color: theme.isDark ? ui.textSecondary : '#5E6460' },
                ]}
              >
                PAGES READ
              </Text>
              <Text
                style={[
                  styles.summaryValue,
                  { color: theme.isDark ? ui.terracotta : '#222624' },
                ]}
              >
                {stats.pagesReadTotal.toLocaleString()}
              </Text>
              <Text
                style={[
                  styles.summarySub,
                  { color: theme.isDark ? ui.textMuted : '#5E6460' },
                ]}
              >
                {stats.pagesReadInYear.toLocaleString()} in {selectedYear}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.ratingSummaryCard,
              {
                backgroundColor: ui.stat3Bg,
                borderWidth: theme.isDark ? 1 : 0,
                borderColor: ui.cardBorder,
              },
            ]}
          >
            <View>
              <Text
                style={[
                  styles.summaryLabel,
                  { color: theme.isDark ? ui.textSecondary : '#5E6460' },
                ]}
              >
                AVERAGE RATING
              </Text>
              <Text
                style={[
                  styles.summarySub,
                  {
                    color: theme.isDark ? ui.textMuted : '#5E6460',
                    marginTop: 4,
                  },
                ]}
              >
                {stats.ratedCount > 0
                  ? `Across ${stats.ratedCount} rated ${stats.ratedCount === 1 ? 'book' : 'books'}`
                  : 'Rate books to see your average'}
              </Text>
            </View>
            <View style={styles.ratingValueWrap}>
              <Ionicons name="star" size={22} color={ui.terracotta} />
              <Text
                style={[
                  styles.ratingBigValue,
                  { color: theme.isDark ? ui.textPrimary : '#222624' },
                ]}
              >
                {stats.avgRating ?? '—'}
              </Text>
            </View>
          </View>

          {/* Monthly Finished Books Bar Chart */}
          <View
            style={[
              styles.card,
              { backgroundColor: ui.cardBg, borderColor: ui.cardBorder },
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                Monthly Reading ({selectedYear})
              </Text>
              <Text style={[styles.sectionMeta, { color: ui.terracotta }]}>
                {stats.finishedInYearCount} finished
              </Text>
            </View>

            <View style={styles.chartWrap}>
              {MONTH_LABELS.map((month, idx) => {
                const count = stats.monthlyCounts[idx];
                const barHeight =
                  count > 0
                    ? Math.max(14, Math.round((count / stats.maxMonthly) * 108))
                    : 6;
                return (
                  <View key={month} style={styles.barCol}>
                    <Text
                      style={[
                        styles.barCount,
                        {
                          color: count > 0 ? ui.terracotta : 'transparent',
                        },
                      ]}
                    >
                      {count}
                    </Text>
                    <View
                      style={[
                        styles.barTrackCol,
                        { backgroundColor: ui.barTrack },
                      ]}
                    >
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: barHeight,
                            backgroundColor:
                              count > 0 ? ui.terracotta : 'transparent',
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barLabel, { color: ui.textMuted }]}>
                      {month}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Status Breakdown */}
          <View
            style={[
              styles.card,
              { backgroundColor: ui.cardBg, borderColor: ui.cardBorder },
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                Shelf Breakdown
              </Text>
              <Text style={[styles.sectionMeta, { color: ui.textSecondary }]}>
                {stats.totalBooks} total
              </Text>
            </View>

            <View style={styles.breakdownList}>
              {statusRows.map((row) => {
                const pct =
                  stats.totalBooks > 0
                    ? Math.round((row.count / stats.totalBooks) * 100)
                    : 0;
                return (
                  <View key={row.label} style={styles.breakdownItem}>
                    <View style={styles.breakdownTop}>
                      <View
                        style={[
                          styles.breakdownPill,
                          { backgroundColor: row.bg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.breakdownPillText,
                            { color: row.text },
                          ]}
                        >
                          {row.label}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.breakdownCount,
                          { color: ui.textPrimary },
                        ]}
                      >
                        {row.count} ({pct}%)
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.progressTrack,
                        { backgroundColor: ui.barTrack },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${pct}%`,
                            backgroundColor: row.barColor,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Top Authors */}
          <View
            style={[
              styles.card,
              { backgroundColor: ui.cardBg, borderColor: ui.cardBorder },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
              Top Authors
            </Text>
            {stats.topAuthors.length === 0 ? (
              <Text style={[styles.emptyHint, { color: ui.textMuted }]}>
                Add books with author names to see your favorites here.
              </Text>
            ) : (
              <View style={styles.rankList}>
                {stats.topAuthors.map((author, idx) => (
                  <View
                    key={author.name}
                    style={[
                      styles.rankRow,
                      idx < stats.topAuthors.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: ui.cardBorder,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.rankIndex,
                        { backgroundColor: ui.stat1Bg },
                      ]}
                    >
                      <Text
                        style={[styles.rankIndexText, { color: ui.forest }]}
                      >
                        {idx + 1}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[styles.rankName, { color: ui.textPrimary }]}
                    >
                      {author.name}
                    </Text>
                    <Text
                      style={[styles.rankCount, { color: ui.textSecondary }]}
                    >
                      {author.count} {author.count === 1 ? 'book' : 'books'}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Top Tags */}
          <View
            style={[
              styles.card,
              { backgroundColor: ui.cardBg, borderColor: ui.cardBorder },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
              Top Tags
            </Text>
            {stats.topTags.length === 0 ? (
              <Text style={[styles.emptyHint, { color: ui.textMuted }]}>
                Add tags inside any book&apos;s detail page to see your top
                topics.
              </Text>
            ) : (
              <View style={styles.tagWrap}>
                {stats.topTags.map((tag, idx) => {
                  const pillColors = [
                    { bg: ui.wantBg, text: ui.wantText },
                    { bg: ui.readingBg, text: ui.readingText },
                    { bg: ui.finishedBg, text: ui.finishedText },
                  ][idx % 3];
                  return (
                    <View
                      key={tag.name}
                      style={[
                        styles.topTagPill,
                        { backgroundColor: pillColors.bg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.topTagText,
                          { color: pillColors.text },
                        ]}
                      >
                        #{tag.name} · {tag.count}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  headerShell: {
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 22,
    gap: 4,
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 36,
    gap: 16,
  },
  yearRow: {
    gap: 8,
  },
  yearPill: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  yearPillText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 20,
    padding: 18,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  summaryValue: {
    fontSize: 28,
    fontWeight: '700',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  summarySub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
  ratingSummaryCard: {
    borderRadius: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  ratingValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ratingBigValue: {
    fontSize: 28,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 14,
    shadowColor: '#2C3A33',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  sectionMeta: {
    fontSize: 12,
    fontWeight: '700',
  },
  chartWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 4,
    paddingTop: 6,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  barCount: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  barTrackCol: {
    width: '72%',
    height: 112,
    borderRadius: 999,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 999,
  },
  barLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  breakdownList: {
    gap: 12,
  },
  breakdownItem: {
    gap: 6,
  },
  breakdownTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  breakdownPill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
  },
  breakdownPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  breakdownCount: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  rankList: {
    gap: 2,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  rankIndex: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankIndexText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rankName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  rankCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  topTagPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  topTagText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyHint: {
    fontSize: 13,
    lineHeight: 19,
  },
});
