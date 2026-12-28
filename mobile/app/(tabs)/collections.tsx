import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getCollectionSwatch,
  loadCollectionColorMap,
  NewCollectionModal,
  type CollectionColorId,
} from '../../components/NewCollectionModal';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../lib/theme';
import type {
  Book,
  BookCollectionRow,
  BookTagRow,
  Collection,
  Tag,
} from '../../lib/types';

export default function CollectionsScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const router = useRouter();

  const [books, setBooks] = useState<Book[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [bookCollections, setBookCollections] = useState<BookCollectionRow[]>(
    []
  );
  const [collectionColors, setCollectionColors] = useState<
    Record<number, CollectionColorId>
  >({});
  const [tags, setTags] = useState<Tag[]>([]);
  const [bookTags, setBookTags] = useState<BookTagRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeSegment, setActiveSegment] = useState<'collections' | 'tags'>(
    'collections'
  );
  const [selectedCollectionId, setSelectedCollectionId] = useState<
    number | null
  >(null);
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;

    const [
      { data: booksData },
      { data: collectionsData },
      { data: bookCollectionsData },
      { data: tagsData },
      { data: bookTagsData },
      colorMap,
    ] = await Promise.all([
      supabase
        .from('books')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('collections')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true }),
      supabase.from('book_collections').select('book_id, collection_id'),
      supabase
        .from('tags')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true }),
      supabase.from('book_tags').select('book_id, tag_id'),
      loadCollectionColorMap(),
    ]);

    setBooks((booksData as Book[] | null) ?? []);
    setCollections((collectionsData as Collection[] | null) ?? []);
    setBookCollections(
      (bookCollectionsData as BookCollectionRow[] | null) ?? []
    );
    setTags((tagsData as Tag[] | null) ?? []);
    setBookTags((bookTagsData as BookTagRow[] | null) ?? []);
    setCollectionColors(colorMap);
    setLoading(false);
    setRefreshing(false);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadData();
  }, [loadData]);

  const booksById = useMemo(
    () => new Map(books.map((b) => [b.id, b])),
    [books]
  );

  const collectionBooksMap = useMemo(() => {
    const map = new Map<number, Book[]>();
    for (const row of bookCollections) {
      const book = booksById.get(row.book_id);
      if (!book) continue;
      const list = map.get(row.collection_id) ?? [];
      list.push(book);
      map.set(row.collection_id, list);
    }
    return map;
  }, [bookCollections, booksById]);

  const tagBooksMap = useMemo(() => {
    const map = new Map<number, Book[]>();
    for (const row of bookTags) {
      const book = booksById.get(row.book_id);
      if (!book) continue;
      const list = map.get(row.tag_id) ?? [];
      list.push(book);
      map.set(row.tag_id, list);
    }
    return map;
  }, [bookTags, booksById]);

  const visibleTags = useMemo(
    () => tags.filter((t) => (tagBooksMap.get(t.id)?.length ?? 0) > 0),
    [tags, tagBooksMap]
  );

  const activeCollection = useMemo(
    () => collections.find((c) => c.id === selectedCollectionId) ?? null,
    [collections, selectedCollectionId]
  );

  const activeTag = useMemo(
    () => tags.find((t) => t.id === selectedTagId) ?? null,
    [tags, selectedTagId]
  );

  const filteredBooks = useMemo(() => {
    if (activeSegment === 'collections' && selectedCollectionId !== null) {
      return collectionBooksMap.get(selectedCollectionId) ?? [];
    }
    if (activeSegment === 'tags' && selectedTagId !== null) {
      return tagBooksMap.get(selectedTagId) ?? [];
    }
    return [];
  }, [
    activeSegment,
    selectedCollectionId,
    selectedTagId,
    collectionBooksMap,
    tagBooksMap,
  ]);

  function handleConfirmDeleteCollection(col: Collection) {
    Alert.alert(
      'Delete collection',
      `Remove "${col.name}"? Your books will stay safely on your shelf.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!user) return;
            const { error } = await supabase
              .from('collections')
              .delete()
              .eq('id', col.id)
              .eq('user_id', user.id);

            if (!error) {
              setCollections((prev) => prev.filter((c) => c.id !== col.id));
              setBookCollections((prev) =>
                prev.filter((r) => r.collection_id !== col.id)
              );
              if (selectedCollectionId === col.id) {
                setSelectedCollectionId(null);
              }
            }
          },
        },
      ]
    );
  }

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
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#8A948D',
        forest: '#204336',
        terracotta: '#C25E41',
        cardEvenBg: '#E6EAF8',
        cardOddBg: '#FCEBE6',
      };

  const tagPastels = theme.isDark
    ? [
        { bg: '#292840', text: '#9995F5', border: '#41405C' },
        { bg: '#302B43', text: '#F3B2A6', border: '#41405C' },
        { bg: '#382D46', text: '#D6B8F4', border: '#41405C' },
      ]
    : [
        { bg: '#E3DFEE', text: '#3A3550', border: '#D4CEE6' },
        { bg: '#F4DDD0', text: '#6E3524', border: '#EACBB9' },
        { bg: '#DDE8DE', text: '#2F5244', border: '#CBDCCB' },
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
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.title, { color: ui.headerTitle }]}>
              Collections
            </Text>
            <Text style={[styles.headerSubtitle, { color: ui.headerSub }]}>
              Custom shelves and tags for your library.
            </Text>
          </View>

          {activeSegment === 'collections' && (
            <Pressable
              onPress={() => setNewCollectionOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="New Collection"
              hitSlop={6}
              style={({ pressed }) => [
                styles.newHeaderBtn,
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
                  styles.newHeaderBtnText,
                  { color: theme.isDark ? theme.buttonPrimaryText : '#FBF9F4' },
                ]}
              >
                New
              </Text>
            </Pressable>
          )}
        </View>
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
          {/* Segmented Control (Collections | Tags) */}
          <View
            style={[
              styles.segmentTrack,
              {
                backgroundColor: theme.isDark ? '#292840' : '#EAE2D4',
              },
            ]}
          >
            <Pressable
              onPress={() => setActiveSegment('collections')}
              accessibilityRole="tab"
              accessibilityState={{
                selected: activeSegment === 'collections',
              }}
              style={[
                styles.segmentBtn,
                activeSegment === 'collections' && [
                  styles.segmentBtnActive,
                  {
                    backgroundColor: theme.isDark
                      ? theme.buttonPrimaryBg
                      : '#FBF8F2',
                  },
                ],
              ]}
            >
              <Text
                style={[
                  styles.segmentBtnText,
                  {
                    color:
                      activeSegment === 'collections'
                        ? theme.isDark
                          ? theme.buttonPrimaryText
                          : '#2F5244'
                        : theme.isDark
                          ? theme.textSecondary
                          : '#6B7069',
                  },
                ]}
              >
                Collections
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveSegment('tags')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeSegment === 'tags' }}
              style={[
                styles.segmentBtn,
                activeSegment === 'tags' && [
                  styles.segmentBtnActive,
                  {
                    backgroundColor: theme.isDark
                      ? theme.buttonPrimaryBg
                      : '#FBF8F2',
                  },
                ],
              ]}
            >
              <Text
                style={[
                  styles.segmentBtnText,
                  {
                    color:
                      activeSegment === 'tags'
                        ? theme.isDark
                          ? theme.buttonPrimaryText
                          : '#2F5244'
                        : theme.isDark
                          ? theme.textSecondary
                          : '#6B7069',
                  },
                ]}
              >
                Tags
              </Text>
            </Pressable>
          </View>

          {/* Collections View */}
          {activeSegment === 'collections' && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                  Your Shelves
                </Text>
                <Text
                  style={[styles.sectionCount, { color: ui.textSecondary }]}
                >
                  {collections.length}{' '}
                  {collections.length === 1 ? 'shelf' : 'shelves'}
                </Text>
              </View>

              {collections.length === 0 ? (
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
                    name="albums-outline"
                    size={30}
                    color={ui.terracotta}
                  />
                  <Text style={[styles.emptyTitle, { color: ui.textPrimary }]}>
                    No collections yet
                  </Text>
                  <Text
                    style={[styles.emptySubtitle, { color: ui.textSecondary }]}
                  >
                    Tap + New above to create custom shelves like Favorites or
                    2026 Reads.
                  </Text>
                </View>
              ) : (
                <View style={styles.collectionGrid}>
                  {collections.map((col) => {
                    const colBooks = collectionBooksMap.get(col.id) ?? [];
                    const swatch = getCollectionSwatch(
                      col.id,
                      collectionColors,
                      theme.isDark
                    );
                    const isSelected = selectedCollectionId === col.id;
                    const coverPreviews = colBooks
                      .filter((b) => Boolean(b.cover_url))
                      .slice(0, 3);

                    return (
                      <Pressable
                        key={col.id}
                        onPress={() =>
                          setSelectedCollectionId(isSelected ? null : col.id)
                        }
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        style={({ pressed }) => [
                          styles.collectionCard,
                          {
                            backgroundColor: swatch.bg,
                            borderColor: isSelected ? ui.forest : swatch.border,
                            borderWidth: isSelected ? 2 : 1,
                            opacity: pressed ? 0.86 : 1,
                          },
                        ]}
                      >
                        <View style={styles.collectionCardTop}>
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.collectionName,
                              { color: swatch.text },
                            ]}
                          >
                            {col.name}
                          </Text>
                          <Pressable
                            onPress={() => handleConfirmDeleteCollection(col)}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={`Delete ${col.name}`}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={15}
                              color={theme.isDark ? theme.textMuted : '#7A3338'}
                            />
                          </Pressable>
                        </View>

                        <View style={styles.collectionCardBottom}>
                          <View
                            style={[
                              styles.countPill,
                              {
                                backgroundColor: theme.isDark
                                  ? '#34324E'
                                  : 'rgba(255, 255, 255, 0.85)',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.countPillText,
                                { color: ui.textPrimary },
                              ]}
                            >
                              {colBooks.length}{' '}
                              {colBooks.length === 1 ? 'book' : 'books'}
                            </Text>
                          </View>

                          {coverPreviews.length > 0 && (
                            <View style={styles.miniCoversRow}>
                              {coverPreviews.map((b, i) => (
                                <Image
                                  key={b.id}
                                  source={{ uri: b.cover_url! }}
                                  style={[
                                    styles.miniCover,
                                    i > 0 && { marginLeft: -8 },
                                  ]}
                                />
                              ))}
                            </View>
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* Tags View */}
          {activeSegment === 'tags' && (
            <View
              style={[
                styles.card,
                { backgroundColor: ui.cardBg, borderColor: ui.cardBorder },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                  Your Tags
                </Text>
                <Text
                  style={[styles.sectionCount, { color: ui.textSecondary }]}
                >
                  {visibleTags.length}
                </Text>
              </View>

              {visibleTags.length === 0 ? (
                <Text style={[styles.emptyHint, { color: ui.textMuted }]}>
                  No tags yet. Open any book&apos;s detail page to add tags like
                  #classic or #favorite.
                </Text>
              ) : (
                <View style={styles.tagsWrap}>
                  {visibleTags.map((tag, idx) => {
                    const active = selectedTagId === tag.id;
                    const count = tagBooksMap.get(tag.id)?.length ?? 0;
                    const tone = tagPastels[idx % tagPastels.length];
                    return (
                      <Pressable
                        key={tag.id}
                        onPress={() =>
                          setSelectedTagId(active ? null : tag.id)
                        }
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        hitSlop={4}
                        style={[
                          styles.tagPill,
                          {
                            backgroundColor: active ? ui.terracotta : tone.bg,
                            borderColor: active ? ui.terracotta : tone.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.tagPillText,
                            { color: active ? '#FBF9F4' : tone.text },
                          ]}
                        >
                          #{tag.name} ({count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* Filtered Books for Active Segment's Selection */}
          {((activeSegment === 'collections' && activeCollection) ||
            (activeSegment === 'tags' && activeTag)) && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.sectionTitle,
                    { color: ui.textPrimary, flex: 1 },
                  ]}
                >
                  {activeSegment === 'collections'
                    ? activeCollection?.name
                    : `#${activeTag?.name}`}
                </Text>
                <Pressable
                  onPress={() => {
                    if (activeSegment === 'collections') {
                      setSelectedCollectionId(null);
                    } else {
                      setSelectedTagId(null);
                    }
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text
                    style={[styles.clearFilterText, { color: ui.terracotta }]}
                  >
                    Clear
                  </Text>
                </Pressable>
              </View>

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
                  <Text
                    style={[styles.emptySubtitle, { color: ui.textSecondary }]}
                  >
                    No books in this{' '}
                    {activeCollection ? 'collection' : 'tag'} yet. Open any book
                    to assign it here.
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
          )}
        </ScrollView>
      )}

      {user && (
        <NewCollectionModal
          visible={newCollectionOpen}
          userId={user.id}
          onClose={() => setNewCollectionOpen(false)}
          onCreated={(created, colorId) => {
            setCollections((prev) =>
              [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
            );
            setCollectionColors((prev) => ({
              ...prev,
              [created.id]: colorId,
            }));
          }}
        />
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
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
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
  newHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  newHeaderBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 36,
    gap: 18,
  },
  segmentTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    shadowColor: '#2C3A33',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  segmentBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  collectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  collectionCard: {
    width: '48%',
    flexGrow: 1,
    minHeight: 112,
    borderRadius: 20,
    padding: 14,
    justifyContent: 'space-between',
    gap: 12,
  },
  collectionCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  collectionName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  collectionCardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  miniCoversRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  miniCover: {
    width: 22,
    height: 32,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    shadowColor: '#2C3A33',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  tagPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  clearFilterText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyHint: {
    fontSize: 13,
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
    width: 60,
    height: 90,
    borderRadius: 10,
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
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
    marginTop: 6,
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
});
