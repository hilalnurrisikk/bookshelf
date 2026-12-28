import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { getStatusColors, useTheme } from '../../lib/theme';
import { BOOK_STATUSES, type Book, type BookStatus } from '../../lib/types';

type StatusFilter = 'All' | BookStatus;

function getCozyFilterTone(
  status: BookStatus,
  isDark: boolean
): { bg: string; text: string; border: string } {
  if (isDark) {
    return getStatusColors(status, true);
  }
  switch (status) {
    case 'Want to read':
      return { bg: '#E3DFEE', text: '#3A3550', border: '#D4CEE6' };
    case 'Reading':
      return { bg: '#F4DDD0', text: '#6E3524', border: '#EACBB9' };
    case 'Finished':
      return { bg: '#DDE8DE', text: '#2F5244', border: '#CBDCCB' };
  }
}

export default function ShelfScreen() {
  const { user, profile } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const currentYear = new Date().getFullYear();

  const [books, setBooks] = useState<Book[]>([]);
  const [goalTarget, setGoalTarget] = useState<number>(12);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');

  const fetchShelfData = useCallback(async () => {
    if (!user) return;

    const [{ data: booksData }, { data: goalData }] = await Promise.all([
      supabase
        .from('books')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('reading_goals')
        .select('target_books')
        .eq('user_id', user.id)
        .eq('year', currentYear)
        .maybeSingle(),
    ]);

    setBooks((booksData as Book[] | null) ?? []);
    setGoalTarget(goalData ? Number(goalData.target_books) : 12);
    setLoading(false);
    setRefreshing(false);
  }, [user, currentYear]);

  useFocusEffect(
    useCallback(() => {
      void fetchShelfData();
    }, [fetchShelfData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchShelfData();
  }, [fetchShelfData]);

  const readingBooks = useMemo(
    () => books.filter((b) => b.status === 'Reading'),
    [books]
  );

  const finishedThisYear = useMemo(() => {
    const yearStr = String(currentYear);
    return books.filter((b) => {
      if (b.status !== 'Finished') return false;
      const effectiveDate = b.finished_at || b.updated_at || '';
      return effectiveDate.slice(0, 4) === yearStr;
    }).length;
  }, [books, currentYear]);

  const goalPct = Math.min(
    100,
    Math.round((finishedThisYear / Math.max(1, goalTarget)) * 100)
  );

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      if (statusFilter !== 'All' && book.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        book.title.toLowerCase().includes(q) ||
        (book.author ?? '').toLowerCase().includes(q)
      );
    });
  }, [books, searchQuery, statusFilter]);

  const greetingName = profile?.full_name?.trim().split(' ')[0];

  const ui = theme.isDark
    ? {
        bg: theme.bgPrimary,
        headerBg: theme.bgSecondary,
        headerTitle: theme.textPrimary,
        headerSub: theme.textSecondary,
        cardBg: theme.bgSecondary,
        cardBorder: theme.border,
        divider: theme.border,
        searchBg: theme.bgCard,
        searchBorder: theme.inputBorder,
        textPrimary: theme.textPrimary,
        textSecondary: theme.textSecondary,
        textMuted: theme.textMuted,
        forest: theme.accentPrimary,
        terracotta: theme.accentSecondary,
        amber: '#D99B52',
        progressTrack: theme.progressTrack,
        progressFill: theme.accentSecondary,
        activePillBg: theme.accentPrimary,
        activePillText: theme.buttonPrimaryText,
        cardEvenBg: '#292840',
        cardOddBg: '#302B43',
      }
    : {
        bg: '#F6F1E7',
        headerBg: '#2F5244',
        headerTitle: '#FBF9F4',
        headerSub: '#ECE7DD',
        cardBg: '#FBF8F2',
        cardBorder: '#E6DDD0',
        divider: '#E6DDD0',
        searchBg: '#FBF8F2',
        searchBorder: '#E2D9CC',
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#7D786E',
        forest: '#2F5244',
        terracotta: '#C25E41',
        amber: '#D99B52',
        progressTrack: '#E8DFD3',
        progressFill: '#C25E41',
        activePillBg: '#C25E41',
        activePillText: '#FBF9F4',
        cardEvenBg: '#E6EAF8',
        cardOddBg: '#FCEBE6',
      };

  return (
    <View style={[styles.safe, { backgroundColor: ui.bg }]}>
      <StatusBar style="light" />

      {/* Curved Deep Forest Top Header */}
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
        <View style={styles.header}>
          <View style={styles.headerBrand}>
            <View style={styles.headerLogoFrame}>
              <Image
                source={require('../../assets/icon.png')}
                style={styles.headerLogo}
                resizeMode="cover"
                accessibilityLabel="Lumia logo"
              />
            </View>
            <View style={styles.headerTextWrap}>
              <Text
                numberOfLines={1}
                style={[styles.greeting, { color: ui.headerSub }]}
              >
                {greetingName ? `Hi, ${greetingName} 👋` : 'Welcome back 👋'}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: ui.headerTitle }]}
              >
                Lumia
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => router.push('/(tabs)/add')}
              accessibilityRole="button"
              accessibilityLabel="Add book"
              hitSlop={4}
              style={({ pressed }) => [
                styles.addPill,
                {
                  backgroundColor: theme.isDark
                    ? theme.buttonPrimaryBg
                    : 'rgba(251, 249, 244, 0.16)',
                  borderColor: theme.isDark
                    ? 'transparent'
                    : 'rgba(251, 249, 244, 0.28)',
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Ionicons
                name="add"
                size={16}
                color={theme.isDark ? theme.buttonPrimaryText : '#FBF9F4'}
              />
              <Text
                style={[
                  styles.addPillText,
                  { color: theme.isDark ? theme.buttonPrimaryText : '#FBF9F4' },
                ]}
              >
                Add
              </Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              hitSlop={6}
              style={({ pressed }) => [
                styles.iconCircleBtn,
                {
                  backgroundColor: theme.isDark
                    ? theme.bgCard
                    : 'rgba(251, 249, 244, 0.14)',
                  borderColor: theme.isDark
                    ? theme.border
                    : 'rgba(251, 249, 244, 0.24)',
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons
                name="settings-outline"
                size={19}
                color={theme.isDark ? theme.textPrimary : '#FBF9F4'}
              />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={ui.terracotta}
          />
        }
      >
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={ui.terracotta} />
          </View>
        ) : (
          <>
            {/* 3 Separate Pastel Stat & Goal Cards */}
            <View style={styles.statsGroup}>
              <View style={styles.statsRow}>
                <View
                  style={[
                    styles.statCard,
                    {
                      backgroundColor: theme.isDark
                        ? theme.statTotalBg
                        : '#ECEFF9',
                      borderWidth: theme.isDark ? 1 : 0,
                      borderColor: theme.isDark ? ui.cardBorder : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statLabel,
                      {
                        color: theme.isDark ? ui.textSecondary : '#5E6460',
                      },
                    ]}
                  >
                    TOTAL
                  </Text>
                  <Text
                    style={[
                      styles.statValue,
                      { color: theme.isDark ? ui.textPrimary : '#222624' },
                    ]}
                  >
                    {books.length}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statCard,
                    {
                      backgroundColor: theme.isDark
                        ? theme.statReadingBg
                        : '#F7B9A8',
                      borderWidth: theme.isDark ? 1 : 0,
                      borderColor: theme.isDark ? ui.cardBorder : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statLabel,
                      {
                        color: theme.isDark ? ui.textSecondary : '#5E6460',
                      },
                    ]}
                  >
                    READING
                  </Text>
                  <Text
                    style={[
                      styles.statValue,
                      {
                        color: theme.isDark
                          ? theme.accentSecondary
                          : '#222624',
                      },
                    ]}
                  >
                    {readingBooks.length}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => router.push('/(tabs)/stats')}
                accessibilityRole="button"
                accessibilityLabel="Open reading stats"
                style={({ pressed }) => [
                  styles.goalCard,
                  {
                    backgroundColor: theme.isDark
                      ? theme.statGoalBg
                      : '#FDF0EB',
                    borderWidth: theme.isDark ? 1 : 0,
                    borderColor: theme.isDark ? ui.cardBorder : 'transparent',
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <View style={styles.goalHeader}>
                  <Text
                    style={[
                      styles.statLabel,
                      styles.goalLabelShrink,
                      { color: theme.isDark ? ui.textSecondary : '#5E6460' },
                    ]}
                  >
                    {currentYear} READING GOAL
                  </Text>
                  <Text
                    style={[
                      styles.goalCount,
                      {
                        color: theme.isDark
                          ? theme.accentTertiary
                          : '#222624',
                      },
                    ]}
                  >
                    {finishedThisYear} of {goalTarget} books
                  </Text>
                </View>

                <View
                  style={[
                    styles.progressTrack,
                    {
                      backgroundColor: theme.isDark
                        ? theme.progressTrack
                        : '#FFFFFF',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: theme.isDark
                          ? theme.progressFill
                          : '#204336',
                        width: `${goalPct}%`,
                      },
                    ]}
                  />
                </View>

                <View style={styles.goalFooterRow}>
                  <Text
                    style={[
                      styles.goalCaption,
                      { color: theme.isDark ? ui.textSecondary : '#5E6460' },
                    ]}
                  >
                    {finishedThisYear >= goalTarget
                      ? 'Goal reached! Great reading year.'
                      : `${goalTarget - finishedThisYear} to go (${goalPct}% complete)`}
                  </Text>
                  <Text
                    style={[
                      styles.goalStatsLink,
                      { color: theme.isDark ? ui.terracotta : '#204336' },
                    ]}
                  >
                    View stats →
                  </Text>
                </View>
              </Pressable>
            </View>

            {/* Currently Reading Horizontal Cards with Bookmark Ribbons */}
            {readingBooks.length > 0 && (
              <View style={styles.section}>
                <Text
                  style={[styles.sectionTitle, { color: ui.textPrimary }]}
                >
                  Currently reading
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}
                >
                  {readingBooks.map((book, idx) => {
                    const pct =
                      book.page_count && book.page_count > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (book.current_page / book.page_count) * 100
                            )
                          )
                        : 0;
                    const ribbonColor =
                      idx % 2 === 0 ? ui.terracotta : ui.amber;

                    return (
                      <Pressable
                        key={book.id}
                        onPress={() => router.push(`/book/${book.id}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`${book.title}, currently reading`}
                        style={({ pressed }) => [
                          styles.readingCard,
                          {
                            backgroundColor: ui.cardBg,
                            borderColor: ui.cardBorder,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        {/* Signature Bookmark Ribbon */}
                        <View
                          style={styles.bookmarkRibbon}
                          pointerEvents="none"
                        >
                          <Ionicons
                            name="bookmark"
                            size={18}
                            color={ribbonColor}
                          />
                        </View>

                        {book.cover_url ? (
                          <Image
                            source={{ uri: book.cover_url }}
                            style={[
                              styles.readingCover,
                              {
                                backgroundColor: ui.progressTrack,
                                borderColor: ui.cardBorder,
                              },
                            ]}
                          />
                        ) : (
                          <View
                            style={[
                              styles.readingCover,
                              styles.coverPlaceholder,
                              {
                                backgroundColor: ui.progressTrack,
                                borderColor: ui.cardBorder,
                              },
                            ]}
                          >
                            <Ionicons
                              name="book-outline"
                              size={26}
                              color={ui.forest}
                            />
                          </View>
                        )}
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.readingTitle,
                            { color: ui.textPrimary },
                          ]}
                        >
                          {book.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.readingAuthor,
                            { color: ui.textSecondary },
                          ]}
                        >
                          {book.author || 'Unknown author'}
                        </Text>
                        {book.page_count ? (
                          <View style={styles.miniProgressWrap}>
                            <View
                              style={[
                                styles.miniTrack,
                                { backgroundColor: ui.divider },
                              ]}
                            >
                              <View
                                style={[
                                  styles.miniFill,
                                  {
                                    backgroundColor: ui.progressFill,
                                    width: `${pct}%`,
                                  },
                                ]}
                              />
                            </View>
                            <Text
                              style={[
                                styles.miniCaption,
                                { color: ui.textSecondary },
                              ]}
                            >
                              {book.current_page}/{book.page_count} pp
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Quick Search & Filter */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                All books
              </Text>

              <View
                style={[
                  styles.searchWrap,
                  {
                    backgroundColor: ui.searchBg,
                    borderColor: ui.searchBorder,
                  },
                ]}
              >
                <Ionicons name="search" size={18} color={ui.textMuted} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search by title or author..."
                  placeholderTextColor={ui.textMuted}
                  style={[styles.searchInput, { color: ui.textPrimary }]}
                />
                {searchQuery.length > 0 && (
                  <Pressable
                    onPress={() => setSearchQuery('')}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={ui.textMuted}
                    />
                  </Pressable>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {(['All', ...BOOK_STATUSES] as StatusFilter[]).map((status) => {
                  const active = statusFilter === status;
                  const statusTone =
                    status === 'All'
                      ? null
                      : getCozyFilterTone(status, theme.isDark);
                  const chipBg = active
                    ? ui.activePillBg
                    : statusTone
                      ? statusTone.bg
                      : ui.cardBg;
                  const chipBorder = active
                    ? ui.activePillBg
                    : statusTone
                      ? statusTone.border
                      : ui.searchBorder;
                  const chipText = active
                    ? ui.activePillText
                    : statusTone
                      ? statusTone.text
                      : ui.textSecondary;

                  return (
                    <Pressable
                      key={status}
                      onPress={() => setStatusFilter(status)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      hitSlop={4}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: chipBg,
                          borderColor: chipBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.filterChipText, { color: chipText }]}
                      >
                        {status}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Book List */}
              {filteredBooks.length === 0 ? (
                <View
                  style={[
                    styles.emptyCard,
                    {
                      backgroundColor: ui.cardBg,
                      borderColor: ui.cardBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name="library-outline"
                    size={32}
                    color={ui.terracotta}
                  />
                  <Text
                    style={[styles.emptyTitle, { color: ui.textPrimary }]}
                  >
                    {books.length === 0
                      ? 'Your Lumia shelf is empty'
                      : 'No matching books'}
                  </Text>
                  <Text
                    style={[
                      styles.emptySubtitle,
                      { color: ui.textSecondary },
                    ]}
                  >
                    {books.length === 0
                      ? 'Tap Add to start tracking your reading list.'
                      : 'Try adjusting your search or status filter.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.bookList}>
                  {filteredBooks.map((book, index) => {
                    const isEven = index % 2 === 0;
                    const cardBg = isEven ? ui.cardEvenBg : ui.cardOddBg;
                    const placeholderBg = theme.isDark
                      ? '#34324E'
                      : 'rgba(255, 255, 255, 0.72)';

                    return (
                      <Pressable
                        key={book.id}
                        onPress={() => router.push(`/book/${book.id}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`${book.title}, ${book.status}`}
                        style={({ pressed }) => [
                          styles.bookRow,
                          {
                            backgroundColor: cardBg,
                            borderWidth: theme.isDark ? 1 : 0,
                            borderColor: theme.isDark
                              ? ui.cardBorder
                              : 'transparent',
                            opacity: pressed ? 0.88 : 1,
                          },
                        ]}
                      >
                        {book.cover_url ? (
                          <Image
                            source={{ uri: book.cover_url }}
                            style={[
                              styles.rowCover,
                              { backgroundColor: placeholderBg },
                            ]}
                          />
                        ) : (
                          <View
                            style={[
                              styles.rowCover,
                              styles.coverPlaceholder,
                              { backgroundColor: placeholderBg },
                            ]}
                          >
                            <Ionicons
                              name="book-outline"
                              size={22}
                              color={ui.forest}
                            />
                          </View>
                        )}

                        <View style={styles.rowInfo}>
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.rowTitle,
                              { color: ui.textPrimary },
                            ]}
                          >
                            {book.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.rowAuthor,
                              { color: ui.textSecondary },
                            ]}
                          >
                            {book.author || 'Unknown author'}
                          </Text>
                          <View style={styles.rowMeta}>
                            <View
                              style={[
                                styles.statusBadge,
                                {
                                  backgroundColor: theme.isDark
                                    ? '#34324E'
                                    : '#FFFFFF',
                                  borderWidth: theme.isDark ? 1 : 0,
                                  borderColor: theme.isDark
                                    ? ui.cardBorder
                                    : 'transparent',
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.statusBadgeText,
                                  { color: ui.textPrimary },
                                ]}
                              >
                                {book.status}
                              </Text>
                            </View>
                            {book.page_count ? (
                              <Text
                                style={[
                                  styles.pagesMeta,
                                  { color: ui.textSecondary },
                                ]}
                              >
                                {book.page_count} pages
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color={ui.textSecondary}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>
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
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 36,
    gap: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  headerBrand: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerLogoFrame: {
    width: 46,
    height: 46,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(251, 249, 244, 0.28)',
    backgroundColor: '#FAF8F5',
  },
  headerLogo: {
    width: '100%',
    height: '100%',
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  greeting: {
    fontSize: 13,
    fontWeight: '500',
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    letterSpacing: -0.2,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  addPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingWrap: {
    paddingVertical: 64,
    alignItems: 'center',
  },
  statsGroup: {
    gap: 12,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  statCard: {
    flex: 1,
    borderRadius: 20,
    padding: 18,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  statValue: {
    fontSize: 30,
    fontWeight: '700',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  goalCard: {
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  goalHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  goalLabelShrink: {
    flexShrink: 1,
  },
  goalCount: {
    fontSize: 15,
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
  goalCaption: {
    fontSize: 12,
    fontWeight: '500',
  },
  goalFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  goalStatsLink: {
    fontSize: 12,
    fontWeight: '700',
  },
  subFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 34,
    borderRadius: 999,
    borderWidth: 1,
  },
  newCollectionChip: {
    borderStyle: 'dashed',
  },
  subFilterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  horizontalList: {
    gap: 12,
    paddingRight: 8,
    paddingVertical: 2,
  },
  readingCard: {
    width: 144,
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    shadowColor: '#2C3A33',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  bookmarkRibbon: {
    position: 'absolute',
    top: -2,
    right: 10,
    zIndex: 2,
  },
  readingCover: {
    width: '100%',
    height: 168,
    borderRadius: 10,
    borderWidth: 1,
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  readingTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },
  readingAuthor: {
    fontSize: 11,
    marginTop: 2,
  },
  miniProgressWrap: {
    marginTop: 8,
    gap: 4,
  },
  miniTrack: {
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  miniFill: {
    height: '100%',
    borderRadius: 999,
  },
  miniCaption: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  filterRow: {
    gap: 8,
    paddingRight: 8,
  },
  filterChip: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  bookList: {
    gap: 12,
  },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: 20,
    padding: 16,
  },
  rowCover: {
    width: 64,
    height: 96,
    borderRadius: 10,
  },
  rowInfo: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  rowAuthor: {
    fontSize: 13,
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pagesMeta: {
    fontSize: 11,
    fontWeight: '500',
  },
});
