import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { getStatusColors, useTheme } from '../../lib/theme';
import {
  BOOK_STATUSES,
  type Book,
  type BookQuote,
  type BookStatus,
  type Collection,
  type Tag,
} from '../../lib/types';
import {
  getCollectionSwatch,
  loadCollectionColorMap,
  NewCollectionModal,
  type CollectionColorId,
} from '../../components/NewCollectionModal';

const MAX_NOTES_LENGTH = 2000;
const MAX_QUOTE_LENGTH = 1000;
const QUICK_INCREMENTS = [5, 10, 25] as const;

function todayIsoDate(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getWarmStatusTone(
  status: BookStatus,
  isDark: boolean
): { bg: string; text: string; border: string } {
  if (isDark) return getStatusColors(status, true);
  switch (status) {
    case 'Want to read':
      return { bg: '#E3DFEE', text: '#3A3550', border: '#D4CEE6' };
    case 'Reading':
      return { bg: '#F4DDD0', text: '#6E3524', border: '#EACBB9' };
    case 'Finished':
      return { bg: '#DDE8DE', text: '#2F5244', border: '#CBDCCB' };
  }
}

function extractBookCoverStoragePath(coverUrl: string | null): string | null {
  if (!coverUrl) return null;
  const marker = '/storage/v1/object/public/book-covers/';
  const idx = coverUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(coverUrl.slice(idx + marker.length));
}

export default function BookDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const theme = useTheme();
  const router = useRouter();

  const bookId = Number(id);
  const validId = Number.isInteger(bookId) && bookId > 0;

  const [book, setBook] = useState<Book | null>(null);
  const [quotes, setQuotes] = useState<BookQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Progress state
  const [pageInput, setPageInput] = useState('0');
  const [savingProgress, setSavingProgress] = useState(false);
  const [progressFeedback, setProgressFeedback] = useState<string | null>(null);

  // Status & rating state
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingRating, setSavingRating] = useState(false);

  // Notes & Quotes tabs
  const [activeTab, setActiveTab] = useState<'quotes' | 'notes'>('quotes');
  const [notesInput, setNotesInput] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesFeedback, setNotesFeedback] = useState<string | null>(null);

  const [quoteText, setQuoteText] = useState('');
  const [quotePage, setQuotePage] = useState('');
  const [savingQuote, setSavingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Collections & Tags state
  const [collections, setCollections] = useState<Collection[]>([]);
  const [bookCollectionIds, setBookCollectionIds] = useState<number[]>([]);
  const [collectionColors, setCollectionColors] = useState<
    Record<number, CollectionColorId>
  >({});
  const [togglingCollectionId, setTogglingCollectionId] = useState<
    number | null
  >(null);
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);

  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [bookTags, setBookTags] = useState<Tag[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [savingTag, setSavingTag] = useState(false);

  // Delete state
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadBook = useCallback(async () => {
    if (!user || !validId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    const [
      { data: bookData, error: bookErr },
      { data: quotesData },
      { data: collectionsData },
      { data: bookColData },
      { data: allTagsData },
      { data: bookTagsData },
      colorMap,
    ] = await Promise.all([
      supabase
        .from('books')
        .select('*')
        .eq('id', bookId)
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('book_quotes')
        .select('*')
        .eq('book_id', bookId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('collections')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true }),
      supabase
        .from('book_collections')
        .select('collection_id')
        .eq('book_id', bookId),
      supabase
        .from('tags')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true }),
      supabase.from('book_tags').select('tag_id').eq('book_id', bookId),
      loadCollectionColorMap(),
    ]);

    if (bookErr || !bookData) {
      setNotFound(true);
      setBook(null);
    } else {
      const loaded = bookData as Book;
      const loadedAllTags = (allTagsData as Tag[] | null) ?? [];
      const linkedTagIds = new Set(
        ((bookTagsData as { tag_id: number }[] | null) ?? []).map(
          (r) => r.tag_id
        )
      );

      setBook(loaded);
      setPageInput(String(loaded.current_page ?? 0));
      setNotesInput(loaded.notes ?? '');
      setQuotes((quotesData as BookQuote[] | null) ?? []);
      setCollections((collectionsData as Collection[] | null) ?? []);
      setBookCollectionIds(
        ((bookColData as { collection_id: number }[] | null) ?? []).map(
          (r) => r.collection_id
        )
      );
      setCollectionColors(colorMap);
      setAllTags(loadedAllTags);
      setBookTags(loadedAllTags.filter((t) => linkedTagIds.has(t.id)));
      setNotFound(false);
    }

    setLoading(false);
  }, [bookId, user, validId]);

  useEffect(() => {
    void loadBook();
  }, [loadBook]);

  function clampPage(value: number, pageCount: number | null): number {
    const nonNegative = Math.max(0, Math.floor(value));
    if (pageCount !== null && pageCount > 0) {
      return Math.min(pageCount, nonNegative);
    }
    return nonNegative;
  }

  function handleQuickIncrement(delta: number) {
    if (!book) return;
    setProgressFeedback(null);
    const current = Number.parseInt(pageInput.trim() || '0', 10);
    const safeCurrent = Number.isNaN(current) ? 0 : current;
    const next = clampPage(safeCurrent + delta, book.page_count);
    setPageInput(String(next));
  }

  async function handleSaveProgress() {
    if (!user || !book) return;
    setProgressFeedback(null);
    setErrorMessage(null);

    const raw = Number.parseInt(pageInput.trim() || '0', 10);
    const clamped = clampPage(Number.isNaN(raw) ? 0 : raw, book.page_count);
    setPageInput(String(clamped));

    setSavingProgress(true);
    try {
      const updates: Partial<Book> = { current_page: clamped };
      if (clamped > 0 && book.status === 'Want to read') {
        updates.status = 'Reading';
        if (!book.started_at) {
          updates.started_at = todayIsoDate();
        }
      }

      const { data, error } = await supabase
        .from('books')
        .update(updates)
        .eq('id', book.id)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error || !data) {
        setErrorMessage(error?.message || 'Could not save progress.');
      } else {
        const updated = data as Book;
        setBook(updated);
        setPageInput(String(updated.current_page));
        setProgressFeedback('Progress saved!');
      }
    } finally {
      setSavingProgress(false);
    }
  }

  async function handleStatusChange(nextStatus: BookStatus) {
    if (!user || !book || book.status === nextStatus || savingStatus) return;

    setSavingStatus(true);
    setErrorMessage(null);
    setProgressFeedback(null);

    const today = todayIsoDate();
    const updates: Partial<Book> = { status: nextStatus };

    if (nextStatus === 'Want to read') {
      updates.current_page = 0;
      updates.finished_at = null;
    } else if (nextStatus === 'Reading') {
      if (!book.started_at) {
        updates.started_at = today;
      }
      updates.finished_at = null;
    } else if (nextStatus === 'Finished') {
      if (book.page_count !== null && book.page_count > 0) {
        updates.current_page = book.page_count;
      }
      if (!book.finished_at) {
        updates.finished_at = today;
      }
      if (!book.started_at) {
        updates.started_at = book.finished_at || today;
      }
    }

    try {
      const { data, error } = await supabase
        .from('books')
        .update(updates)
        .eq('id', book.id)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error || !data) {
        setErrorMessage(error?.message || 'Could not update status.');
      } else {
        const updated = data as Book;
        setBook(updated);
        setPageInput(String(updated.current_page));
      }
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleRatingPress(star: number) {
    if (!user || !book || savingRating) return;
    const nextRating = book.rating === star ? null : star;
    setSavingRating(true);
    setErrorMessage(null);
    try {
      const { data, error } = await supabase
        .from('books')
        .update({ rating: nextRating })
        .eq('id', book.id)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error || !data) {
        setErrorMessage(error?.message || 'Could not update rating.');
      } else {
        setBook(data as Book);
      }
    } finally {
      setSavingRating(false);
    }
  }

  async function handleSaveNotes() {
    if (!user || !book) return;
    setSavingNotes(true);
    setNotesFeedback(null);
    setErrorMessage(null);

    const trimmed = notesInput.trim();
    if (trimmed.length > MAX_NOTES_LENGTH) {
      setErrorMessage(`Notes cannot exceed ${MAX_NOTES_LENGTH} characters.`);
      setSavingNotes(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('books')
        .update({ notes: trimmed.length > 0 ? trimmed : null })
        .eq('id', book.id)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error || !data) {
        setErrorMessage(error?.message || 'Could not save notes.');
      } else {
        setBook(data as Book);
        setNotesFeedback('Notes saved!');
      }
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleAddQuote() {
    if (!user || !book) return;
    setQuoteError(null);

    const trimmed = quoteText.trim();
    if (!trimmed) {
      setQuoteError('Please enter a quote.');
      return;
    }
    if (trimmed.length > MAX_QUOTE_LENGTH) {
      setQuoteError(`Quote cannot exceed ${MAX_QUOTE_LENGTH} characters.`);
      return;
    }

    let parsedPage: number | null = null;
    if (quotePage.trim().length > 0) {
      const n = Number(quotePage.trim());
      if (!Number.isInteger(n) || n < 1) {
        setQuoteError('Page number must be a positive whole number.');
        return;
      }
      parsedPage = n;
    }

    setSavingQuote(true);
    try {
      const { data, error } = await supabase
        .from('book_quotes')
        .insert({
          book_id: book.id,
          user_id: user.id,
          content: trimmed,
          page_number: parsedPage,
        })
        .select('*')
        .single();

      if (error || !data) {
        setQuoteError(error?.message || 'Could not save quote.');
      } else {
        setQuotes((prev) => [data as BookQuote, ...prev]);
        setQuoteText('');
        setQuotePage('');
      }
    } finally {
      setSavingQuote(false);
    }
  }

  async function handleToggleCollection(collectionId: number) {
    if (!user || !book || togglingCollectionId !== null) return;
    setTogglingCollectionId(collectionId);
    setErrorMessage(null);
    const isLinked = bookCollectionIds.includes(collectionId);
    try {
      if (isLinked) {
        const { error } = await supabase
          .from('book_collections')
          .delete()
          .eq('book_id', book.id)
          .eq('collection_id', collectionId);
        if (error) {
          setErrorMessage(error.message || 'Could not update collection.');
        } else {
          setBookCollectionIds((prev) =>
            prev.filter((cid) => cid !== collectionId)
          );
        }
      } else {
        const { error } = await supabase.from('book_collections').insert({
          book_id: book.id,
          collection_id: collectionId,
        });
        if (error) {
          setErrorMessage(error.message || 'Could not add to collection.');
        } else {
          setBookCollectionIds((prev) => [...prev, collectionId]);
        }
      }
    } finally {
      setTogglingCollectionId(null);
    }
  }

  async function handleAddTag() {
    if (!user || !book || savingTag) return;
    const normalized = tagInput.trim().replace(/^#+/, '').toLowerCase();
    if (!normalized) return;
    if (bookTags.some((t) => t.name === normalized)) {
      setTagInput('');
      return;
    }

    setSavingTag(true);
    setErrorMessage(null);
    try {
      let tagRecord = allTags.find((t) => t.name === normalized) ?? null;

      if (!tagRecord) {
        const { data: insertedTag, error: tagErr } = await supabase
          .from('tags')
          .upsert(
            { user_id: user.id, name: normalized },
            { onConflict: 'user_id,name' }
          )
          .select('*')
          .single();

        if (tagErr || !insertedTag) {
          setErrorMessage(tagErr?.message || 'Could not create tag.');
          return;
        }
        tagRecord = insertedTag as Tag;
        setAllTags((prev) =>
          prev.some((t) => t.id === tagRecord!.id)
            ? prev
            : [...prev, tagRecord!].sort((a, b) => a.name.localeCompare(b.name))
        );
      }

      const { error: linkErr } = await supabase.from('book_tags').insert({
        book_id: book.id,
        tag_id: tagRecord.id,
      });

      if (linkErr && linkErr.code !== '23505') {
        setErrorMessage(linkErr.message || 'Could not add tag.');
        return;
      }

      setBookTags((prev) =>
        prev.some((t) => t.id === tagRecord!.id)
          ? prev
          : [...prev, tagRecord!].sort((a, b) => a.name.localeCompare(b.name))
      );
      setTagInput('');
    } finally {
      setSavingTag(false);
    }
  }

  async function handleRemoveTag(tagId: number) {
    if (!book) return;
    const { error } = await supabase
      .from('book_tags')
      .delete()
      .eq('book_id', book.id)
      .eq('tag_id', tagId);

    if (!error) {
      setBookTags((prev) => prev.filter((t) => t.id !== tagId));
    }
  }

  async function handleDeleteQuote(quoteId: number) {
    if (!user) return;
    const { error } = await supabase
      .from('book_quotes')
      .delete()
      .eq('id', quoteId)
      .eq('user_id', user.id);

    if (!error) {
      setQuotes((prev) => prev.filter((q) => q.id !== quoteId));
    }
  }

  function handleConfirmDeleteBook() {
    if (!book || deleting) return;
    Alert.alert(
      'Delete book',
      `Remove "${book.title}" from Lumia? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!user) return;
            setDeleting(true);
            try {
              const storagePath = extractBookCoverStoragePath(book.cover_url);
              const { error } = await supabase
                .from('books')
                .delete()
                .eq('id', book.id)
                .eq('user_id', user.id);

              if (error) {
                setErrorMessage(error.message || 'Could not delete book.');
                setDeleting(false);
                return;
              }

              if (storagePath) {
                await supabase.storage
                  .from('book-covers')
                  .remove([storagePath]);
              }

              router.replace('/(tabs)');
            } catch {
              setErrorMessage('Could not delete book.');
              setDeleting(false);
            }
          },
        },
      ]
    );
  }

  const parsedCurrent = Number.parseInt(pageInput.trim() || '0', 10);
  const displayPage = Number.isNaN(parsedCurrent) ? 0 : Math.max(0, parsedCurrent);
  const progressPct =
    book?.page_count && book.page_count > 0
      ? Math.min(100, Math.round((displayPage / book.page_count) * 100))
      : 0;

  const ui = theme.isDark
    ? {
        bg: theme.bgPrimary,
        headerBg: theme.bgSecondary,
        headerTitle: theme.textPrimary,
        surface: theme.bgSecondary,
        border: theme.border,
        heroBg: '#292840',
        heroBorder: theme.border,
        pastelBlue: '#292840',
        pastelPeach: '#302B43',
        inputBg: theme.bgCard,
        inputBorder: theme.border,
        textPrimary: theme.textPrimary,
        textSecondary: theme.textSecondary,
        textMuted: theme.textMuted,
        primaryBg: theme.buttonPrimaryBg,
        primaryText: theme.buttonPrimaryText,
        accent: theme.accentPrimary,
        terracotta: theme.accentSecondary,
        progressTrack: theme.progressTrack,
        progressFill: theme.progressFill,
        badgeBg: '#34324E',
        badgeBorder: theme.border,
        badgeText: theme.textPrimary,
        dangerSolidBg: theme.dangerBg,
        dangerSolidText: theme.dangerText,
        dangerSoftBg: theme.dangerBg,
        dangerSoftText: theme.dangerText,
      }
    : {
        bg: '#F6F1E7',
        headerBg: '#2F5244',
        headerTitle: '#FBF9F4',
        surface: '#FBF8F2',
        border: '#E6DDD0',
        heroBg: '#ECEFF9',
        heroBorder: 'transparent',
        pastelBlue: '#ECEFF9',
        pastelPeach: '#FDF0EB',
        inputBg: '#FFFFFF',
        inputBorder: '#E2D9CC',
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#8A948D',
        primaryBg: '#204336',
        primaryText: '#FAF8F5',
        accent: '#204336',
        terracotta: '#C25E41',
        progressTrack: '#FFFFFF',
        progressFill: '#C25E41',
        badgeBg: '#FFFFFF',
        badgeBorder: 'transparent',
        badgeText: '#2C3A33',
        dangerSolidBg: '#7A3338',
        dangerSolidText: '#FAF8F5',
        dangerSoftBg: '#FDF0EB',
        dangerSoftText: '#7A3338',
      };

  return (
    <View style={[styles.safe, { backgroundColor: ui.bg }]}>
      <StatusBar style="light" />

      {/* Sage & Forest Top Bar */}
      <SafeAreaView
        edges={['top']}
        style={[
          styles.topBarShell,
          {
            backgroundColor: ui.headerBg,
            borderBottomColor: theme.isDark ? ui.border : 'transparent',
            borderBottomWidth: theme.isDark ? 1 : 0,
          },
        ]}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Back to Shelf"
            style={({ pressed }) => [
              styles.backBtn,
              {
                backgroundColor: theme.isDark
                  ? ui.inputBg
                  : 'rgba(251, 249, 244, 0.16)',
                borderColor: theme.isDark
                  ? ui.inputBorder
                  : 'rgba(251, 249, 244, 0.28)',
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons
              name="arrow-back"
              size={18}
              color={ui.headerTitle}
            />
            <Text style={[styles.backBtnText, { color: ui.headerTitle }]}>
              Shelf
            </Text>
          </Pressable>

          <Text
            numberOfLines={1}
            style={[styles.topBarTitle, { color: ui.headerTitle }]}
          >
            Book Details
          </Text>

          <View style={styles.topBarSpacer} />
        </View>
      </SafeAreaView>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={ui.accent} />
        </View>
      ) : notFound || !book ? (
        <View style={styles.centerState}>
          <Ionicons name="book-outline" size={40} color={ui.accent} />
          <Text style={[styles.notFoundTitle, { color: ui.textPrimary }]}>
            Book not found
          </Text>
          <Pressable
            onPress={() => router.replace('/(tabs)')}
            style={[
              styles.primaryBtn,
              { backgroundColor: ui.primaryBg, marginTop: 12 },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: ui.primaryText }]}>
              Back to Shelf
            </Text>
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Pastel Hero Cover & Info Card */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: ui.heroBg,
                  borderWidth: theme.isDark ? 1 : 0,
                  borderColor: ui.heroBorder,
                },
              ]}
            >
              <View style={styles.heroRow}>
                {book.cover_url ? (
                  <Image
                    source={{ uri: book.cover_url }}
                    style={[
                      styles.cover,
                      {
                        backgroundColor: theme.isDark
                          ? '#34324E'
                          : 'rgba(255,255,255,0.75)',
                        borderColor: theme.isDark
                          ? ui.border
                          : 'rgba(255,255,255,0.9)',
                      },
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.cover,
                      styles.coverPlaceholder,
                      {
                        backgroundColor: theme.isDark
                          ? '#34324E'
                          : 'rgba(255,255,255,0.75)',
                        borderColor: theme.isDark
                          ? ui.border
                          : 'rgba(255,255,255,0.9)',
                      },
                    ]}
                  >
                    <Ionicons
                      name="book-outline"
                      size={34}
                      color={ui.accent}
                    />
                  </View>
                )}

                <View style={styles.heroMeta}>
                  <Text
                    style={[styles.bookTitle, { color: ui.textPrimary }]}
                  >
                    {book.title}
                  </Text>
                  <Text
                    style={[styles.bookAuthor, { color: ui.textSecondary }]}
                  >
                    {book.author || 'Unknown author'}
                  </Text>

                  {book.page_count ? (
                    <Text
                      style={[styles.pageSummary, { color: ui.textMuted }]}
                    >
                      {book.page_count} total pages
                    </Text>
                  ) : null}

                  <View
                    style={[
                      styles.statusBadge,
                      {
                        backgroundColor: ui.badgeBg,
                        borderWidth: theme.isDark ? 1 : 0,
                        borderColor: ui.badgeBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        { color: ui.badgeText },
                      ]}
                    >
                      {book.status}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Progress Bar */}
              {book.page_count !== null && book.page_count > 0 && (
                <View style={styles.progressSection}>
                  <View style={styles.progressHeader}>
                    <Text
                      style={[
                        styles.progressLabel,
                        { color: ui.textSecondary },
                      ]}
                    >
                      Reading progress
                    </Text>
                    <Text
                      style={[styles.progressValue, { color: ui.accent }]}
                    >
                      Page {displayPage} of {book.page_count} ({progressPct}%)
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: ui.progressTrack },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: ui.progressFill,
                          width: `${progressPct}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              )}
            </View>

            {errorMessage && (
              <View
                style={[
                  styles.alertBox,
                  {
                    backgroundColor: ui.dangerSoftBg,
                    borderColor: ui.border,
                  },
                ]}
              >
                <Text
                  style={[styles.alertText, { color: ui.dangerSoftText }]}
                >
                  {errorMessage}
                </Text>
              </View>
            )}

            {/* Quick Progress Updater */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: ui.surface,
                  borderColor: ui.border,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                Quick progress update
              </Text>

              <View style={styles.progressControlsRow}>
                <TextInput
                  value={pageInput}
                  onChangeText={(text) => {
                    setProgressFeedback(null);
                    setPageInput(text.replace(/[^0-9]/g, ''));
                  }}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={ui.textMuted}
                  style={[
                    styles.pageInput,
                    {
                      backgroundColor: ui.inputBg,
                      borderColor: ui.inputBorder,
                      color: ui.textPrimary,
                    },
                  ]}
                />

                <View style={styles.incrementRow}>
                  {QUICK_INCREMENTS.map((delta) => (
                    <Pressable
                      key={delta}
                      onPress={() => handleQuickIncrement(delta)}
                      style={({ pressed }) => [
                        styles.incrementBtn,
                        {
                          backgroundColor: ui.pastelBlue,
                          borderColor: theme.isDark ? ui.border : 'transparent',
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.incrementBtnText,
                          { color: ui.textPrimary },
                        ]}
                      >
                        +{delta}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <Pressable
                onPress={handleSaveProgress}
                disabled={savingProgress}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  {
                    backgroundColor: ui.primaryBg,
                    opacity: savingProgress ? 0.65 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                {savingProgress ? (
                  <ActivityIndicator color={ui.primaryText} />
                ) : (
                  <Text
                    style={[
                      styles.primaryBtnText,
                      { color: ui.primaryText },
                    ]}
                  >
                    Save Progress
                  </Text>
                )}
              </Pressable>

              {progressFeedback && (
                <Text
                  style={[styles.feedbackText, { color: ui.accent }]}
                >
                  {progressFeedback}
                </Text>
              )}
            </View>

            {/* Status Switcher */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: ui.surface,
                  borderColor: ui.border,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                Reading status
              </Text>
              <View style={styles.statusRow}>
                {BOOK_STATUSES.map((status) => {
                  const active = book.status === status;
                  const tone = getWarmStatusTone(status, theme.isDark);
                  return (
                    <Pressable
                      key={status}
                      disabled={savingStatus}
                      onPress={() => handleStatusChange(status)}
                      style={({ pressed }) => [
                        styles.statusChip,
                        {
                          backgroundColor: active ? ui.primaryBg : tone.bg,
                          borderColor: active ? ui.primaryBg : tone.border,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusChipText,
                          {
                            color: active ? ui.primaryText : tone.text,
                          },
                        ]}
                      >
                        {status}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 5-Star Rating Card */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: ui.surface,
                  borderColor: ui.border,
                },
              ]}
            >
              <View style={styles.ratingHeader}>
                <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                  Rating
                </Text>
                <Text style={[styles.ratingLabel, { color: ui.textSecondary }]}>
                  {book.rating ? `${book.rating} / 5` : 'Tap a star to rate'}
                </Text>
              </View>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled = book.rating !== null && star <= book.rating;
                  return (
                    <Pressable
                      key={star}
                      onPress={() => handleRatingPress(star)}
                      disabled={savingRating}
                      accessibilityRole="button"
                      accessibilityLabel={`Rate ${star} out of 5`}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={filled ? 'star' : 'star-outline'}
                        size={26}
                        color={ui.terracotta}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Collections & Tags Card */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: ui.surface,
                  borderColor: ui.border,
                },
              ]}
            >
              <View style={styles.colHeaderRow}>
                <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                  Collections
                </Text>
                <Pressable
                  onPress={() => setNewCollectionOpen(true)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="New Collection"
                  style={[
                    styles.newColBtn,
                    {
                      backgroundColor: ui.pastelBlue,
                      borderColor: theme.isDark ? ui.border : 'transparent',
                    },
                  ]}
                >
                  <Ionicons name="add" size={14} color={ui.accent} />
                  <Text style={[styles.newColBtnText, { color: ui.accent }]}>
                    New
                  </Text>
                </Pressable>
              </View>

              {collections.length === 0 ? (
                <Text style={[styles.emptyHintLeft, { color: ui.textMuted }]}>
                  No collections yet. Tap + New to organize this book.
                </Text>
              ) : (
                <View style={styles.pillWrap}>
                  {collections.map((col) => {
                    const active = bookCollectionIds.includes(col.id);
                    const swatch = getCollectionSwatch(
                      col.id,
                      collectionColors,
                      theme.isDark
                    );
                    return (
                      <Pressable
                        key={col.id}
                        disabled={togglingCollectionId === col.id}
                        onPress={() => void handleToggleCollection(col.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        style={({ pressed }) => [
                          styles.colPill,
                          {
                            backgroundColor: active ? ui.primaryBg : swatch.bg,
                            borderColor: active ? ui.primaryBg : swatch.border,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <Ionicons
                          name={active ? 'checkmark-circle' : 'folder-outline'}
                          size={14}
                          color={active ? ui.primaryText : swatch.text}
                        />
                        <Text
                          style={[
                            styles.colPillText,
                            { color: active ? ui.primaryText : swatch.text },
                          ]}
                        >
                          {col.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <View
                style={[styles.innerDivider, { backgroundColor: ui.border }]}
              />

              <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                Tags
              </Text>

              {bookTags.length > 0 && (
                <View style={styles.pillWrap}>
                  {bookTags.map((tag) => (
                    <View
                      key={tag.id}
                      style={[
                        styles.tagPill,
                        {
                          backgroundColor: ui.pastelPeach,
                          borderColor: theme.isDark ? ui.border : '#EACBB9',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tagPillText,
                          { color: theme.isDark ? ui.textPrimary : '#6E3524' },
                        ]}
                      >
                        #{tag.name}
                      </Text>
                      <Pressable
                        onPress={() => void handleRemoveTag(tag.id)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove tag ${tag.name}`}
                      >
                        <Ionicons
                          name="close-circle"
                          size={15}
                          color={theme.isDark ? ui.textMuted : '#7A3338'}
                        />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.tagInputRow}>
                <TextInput
                  value={tagInput}
                  onChangeText={setTagInput}
                  onSubmitEditing={() => void handleAddTag()}
                  returnKeyType="done"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="#klasik, #favori..."
                  placeholderTextColor={ui.textMuted}
                  style={[
                    styles.tagInput,
                    {
                      backgroundColor: ui.inputBg,
                      borderColor: ui.inputBorder,
                      color: ui.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => void handleAddTag()}
                  disabled={savingTag || !tagInput.trim()}
                  style={({ pressed }) => [
                    styles.addTagBtn,
                    {
                      backgroundColor: ui.primaryBg,
                      opacity:
                        savingTag || !tagInput.trim()
                          ? 0.5
                          : pressed
                            ? 0.85
                            : 1,
                    },
                  ]}
                >
                  {savingTag ? (
                    <ActivityIndicator size="small" color={ui.primaryText} />
                  ) : (
                    <Text
                      style={[
                        styles.primaryBtnText,
                        { color: ui.primaryText },
                      ]}
                    >
                      Add
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>

            {/* Quotes & Notes */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: ui.surface,
                  borderColor: ui.border,
                },
              ]}
            >
              <View style={styles.tabRow}>
                <Pressable
                  onPress={() => setActiveTab('quotes')}
                  style={[
                    styles.tabPill,
                    {
                      backgroundColor:
                        activeTab === 'quotes' ? ui.primaryBg : ui.inputBg,
                      borderColor:
                        activeTab === 'quotes' ? ui.primaryBg : ui.inputBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabPillText,
                      {
                        color:
                          activeTab === 'quotes'
                            ? ui.primaryText
                            : ui.textPrimary,
                      },
                    ]}
                  >
                    Quotes ({quotes.length})
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setActiveTab('notes')}
                  style={[
                    styles.tabPill,
                    {
                      backgroundColor:
                        activeTab === 'notes' ? ui.primaryBg : ui.inputBg,
                      borderColor:
                        activeTab === 'notes' ? ui.primaryBg : ui.inputBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabPillText,
                      {
                        color:
                          activeTab === 'notes'
                            ? ui.primaryText
                            : ui.textPrimary,
                      },
                    ]}
                  >
                    Notes
                  </Text>
                </Pressable>
              </View>

              {activeTab === 'quotes' ? (
                <View style={styles.tabBody}>
                  <TextInput
                    value={quoteText}
                    onChangeText={setQuoteText}
                    placeholder="Save a favorite quote from this book..."
                    placeholderTextColor={ui.textMuted}
                    multiline
                    maxLength={MAX_QUOTE_LENGTH}
                    style={[
                      styles.textArea,
                      {
                        backgroundColor: ui.inputBg,
                        borderColor: ui.inputBorder,
                        color: ui.textPrimary,
                      },
                    ]}
                  />

                  <View style={styles.quoteFormRow}>
                    <TextInput
                      value={quotePage}
                      onChangeText={(t) =>
                        setQuotePage(t.replace(/[^0-9]/g, ''))
                      }
                      placeholder="Page (opt.)"
                      placeholderTextColor={ui.textMuted}
                      keyboardType="number-pad"
                      style={[
                        styles.quotePageInput,
                        {
                          backgroundColor: ui.inputBg,
                          borderColor: ui.inputBorder,
                          color: ui.textPrimary,
                        },
                      ]}
                    />

                    <Pressable
                      onPress={handleAddQuote}
                      disabled={savingQuote}
                      style={({ pressed }) => [
                        styles.addQuoteBtn,
                        {
                          backgroundColor: ui.primaryBg,
                          opacity: savingQuote ? 0.65 : pressed ? 0.88 : 1,
                        },
                      ]}
                    >
                      {savingQuote ? (
                        <ActivityIndicator
                          size="small"
                          color={ui.primaryText}
                        />
                      ) : (
                        <Text
                          style={[
                            styles.primaryBtnText,
                            { color: ui.primaryText },
                          ]}
                        >
                          Add quote
                        </Text>
                      )}
                    </Pressable>
                  </View>

                  {quoteError && (
                    <Text
                      style={[styles.alertText, { color: ui.dangerSoftText }]}
                    >
                      {quoteError}
                    </Text>
                  )}

                  {quotes.length === 0 ? (
                    <Text
                      style={[styles.emptyHint, { color: ui.textMuted }]}
                    >
                      No quotes saved yet.
                    </Text>
                  ) : (
                    <View style={styles.quoteList}>
                      {quotes.map((q) => (
                        <View
                          key={q.id}
                          style={[
                            styles.quoteCard,
                            {
                              backgroundColor: ui.inputBg,
                              borderColor: ui.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.quoteContent,
                              { color: ui.textPrimary },
                            ]}
                          >
                            &ldquo;{q.content}&rdquo;
                          </Text>
                          <View style={styles.quoteFooter}>
                            <Text
                              style={[
                                styles.quotePageBadge,
                                { color: ui.accent },
                              ]}
                            >
                              {q.page_number ? `Page ${q.page_number}` : ''}
                            </Text>
                            <Pressable
                              onPress={() => handleDeleteQuote(q.id)}
                              hitSlop={10}
                              accessibilityRole="button"
                              accessibilityLabel="Delete quote"
                            >
                              <Ionicons
                                name="trash-outline"
                                size={16}
                                color={ui.dangerSoftText}
                              />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.tabBody}>
                  <TextInput
                    value={notesInput}
                    onChangeText={(t) => {
                      setNotesFeedback(null);
                      setNotesInput(t);
                    }}
                    placeholder="Write your thoughts, highlights, or review..."
                    placeholderTextColor={ui.textMuted}
                    multiline
                    maxLength={MAX_NOTES_LENGTH}
                    style={[
                      styles.textArea,
                      styles.notesArea,
                      {
                        backgroundColor: ui.inputBg,
                        borderColor: ui.inputBorder,
                        color: ui.textPrimary,
                      },
                    ]}
                  />
                  <Text
                    style={[styles.charCounter, { color: ui.textMuted }]}
                  >
                    {notesInput.length}/{MAX_NOTES_LENGTH}
                  </Text>
                  <Pressable
                    onPress={handleSaveNotes}
                    disabled={savingNotes}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      {
                        backgroundColor: ui.primaryBg,
                        opacity: savingNotes ? 0.65 : pressed ? 0.88 : 1,
                      },
                    ]}
                  >
                    {savingNotes ? (
                      <ActivityIndicator color={ui.primaryText} />
                    ) : (
                      <Text
                        style={[
                          styles.primaryBtnText,
                          { color: ui.primaryText },
                        ]}
                      >
                        Save Notes
                      </Text>
                    )}
                  </Pressable>
                  {notesFeedback && (
                    <Text
                      style={[
                        styles.feedbackText,
                        { color: ui.accent },
                      ]}
                    >
                      {notesFeedback}
                    </Text>
                  )}
                </View>
              )}
            </View>

            {/* Delete Book */}
            <Pressable
              onPress={handleConfirmDeleteBook}
              disabled={deleting}
              style={({ pressed }) => [
                styles.deleteBtn,
                {
                  backgroundColor: ui.dangerSolidBg,
                  borderColor: theme.isDark ? ui.border : ui.dangerSolidBg,
                  opacity: deleting ? 0.65 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons
                name="trash-outline"
                size={18}
                color={ui.dangerSolidText}
              />
              <Text
                style={[styles.deleteBtnText, { color: ui.dangerSolidText }]}
              >
                {deleting ? 'Deleting...' : 'Delete Book'}
              </Text>
            </Pressable>
            <SafeAreaView edges={['bottom']} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {user && book && (
        <NewCollectionModal
          visible={newCollectionOpen}
          userId={user.id}
          onClose={() => setNewCollectionOpen(false)}
          onCreated={async (created, colorId) => {
            setCollections((prev) =>
              [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
            );
            setCollectionColors((prev) => ({
              ...prev,
              [created.id]: colorId,
            }));
            const { error } = await supabase.from('book_collections').insert({
              book_id: book.id,
              collection_id: created.id,
            });
            if (!error) {
              setBookCollectionIds((prev) => [...prev, created.id]);
            }
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBarShell: {
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 18,
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  topBarSpacer: {
    width: 72,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  notFoundTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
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
  heroRow: {
    flexDirection: 'row',
    gap: 16,
  },
  cover: {
    width: 100,
    height: 150,
    borderRadius: 14,
    borderWidth: 1,
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMeta: {
    flex: 1,
    gap: 6,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginTop: 6,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bookTitle: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 24,
  },
  bookAuthor: {
    fontSize: 14,
    fontWeight: '500',
  },
  pageSummary: {
    fontSize: 12,
  },
  ratingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ratingLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  starsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  progressSection: {
    gap: 8,
    paddingTop: 4,
  },
  progressHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressValue: {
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
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  progressControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pageInput: {
    width: 92,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  incrementRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  incrementBtn: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  incrementBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  primaryBtn: {
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  tabPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  tabBody: {
    gap: 10,
  },
  textArea: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    fontSize: 14,
    minHeight: 84,
    textAlignVertical: 'top',
  },
  notesArea: {
    minHeight: 120,
  },
  charCounter: {
    fontSize: 11,
    textAlign: 'right',
  },
  quoteFormRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  quotePageInput: {
    width: 110,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13,
    textAlign: 'center',
  },
  addQuoteBtn: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyHint: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 8,
  },
  quoteList: {
    gap: 10,
    marginTop: 4,
  },
  quoteCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  quoteContent: {
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  quoteFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quotePageBadge: {
    fontSize: 12,
    fontWeight: '600',
  },
  alertBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  alertText: {
    fontSize: 13,
    fontWeight: '500',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 14,
    marginTop: 4,
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  colHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  newColBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  newColBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyHintLeft: {
    fontSize: 13,
    lineHeight: 19,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  colPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  colPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  innerDivider: {
    height: 1,
    marginVertical: 2,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  tagPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  tagInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tagInput: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  addTagBtn: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
