import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth-context';
import { lookupBookByIsbn } from '../../lib/isbnLookup';
import { supabase } from '../../lib/supabase';
import { getStatusColors, useTheme } from '../../lib/theme';
import { BOOK_STATUSES, type BookStatus } from '../../lib/types';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  number_of_pages_median?: number;
}

interface SearchBookResult {
  key: string;
  title: string;
  author: string | null;
  year: number | null;
  pageCount: number | null;
  coverUrl: string | null;
}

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

export default function AddBookScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const router = useRouter();

  // Open Library Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<SearchBookResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [autoFillBanner, setAutoFillBanner] = useState<string | null>(null);

  // ISBN Barcode Scanner state
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lookingUpIsbn, setLookingUpIsbn] = useState(false);
  const [cameraPermissionError, setCameraPermissionError] = useState<
    string | null
  >(null);
  const scanLockRef = useRef(false);

  // Book Form state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [year, setYear] = useState<number | null>(null);
  const [status, setStatus] = useState<BookStatus>('Want to read');
  const [localCoverUri, setLocalCoverUri] = useState<string | null>(null);
  const [localCoverMime, setLocalCoverMime] = useState<string>('image/jpeg');
  const [remoteCoverUrl, setRemoteCoverUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focusedField, setFocusedField] = useState<
    'search' | 'title' | 'author' | 'pages' | null
  >(null);

  const ui = theme.isDark
    ? {
        bg: theme.bgPrimary,
        headerBg: theme.bgSecondary,
        headerTitle: theme.textPrimary,
        headerSub: theme.textSecondary,
        cardBg: theme.bgSecondary,
        cardBorder: theme.border,
        pastelBlue: '#292840',
        pastelPeach: '#302B43',
        inputBg: theme.bgCard,
        inputBorder: theme.border,
        inputFocus: theme.accentPrimary,
        textPrimary: theme.textPrimary,
        textSecondary: theme.textSecondary,
        textMuted: theme.textMuted,
        primaryBg: theme.buttonPrimaryBg,
        primaryText: theme.buttonPrimaryText,
        accent: theme.accentPrimary,
        dangerBg: theme.dangerBg,
        dangerText: theme.dangerText,
      }
    : {
        bg: '#F6F1E7',
        headerBg: '#2F5244',
        headerTitle: '#FBF9F4',
        headerSub: '#ECE7DD',
        cardBg: '#FBF8F2',
        cardBorder: '#E6DDD0',
        pastelBlue: '#ECEFF9',
        pastelPeach: '#FDF0EB',
        inputBg: '#FFFFFF',
        inputBorder: '#E2D9CC',
        inputFocus: '#204336',
        textPrimary: '#2C3A33',
        textSecondary: '#6B7069',
        textMuted: '#8A948D',
        primaryBg: '#204336',
        primaryText: '#FAF8F5',
        accent: '#204336',
        dangerBg: '#FDF0EB',
        dangerText: '#7A3338',
      };

  const previewCoverUri = localCoverUri || remoteCoverUrl;

  async function handleSearchBooks() {
    const q = searchQuery.trim();
    if (!q) {
      setSearchError('Enter a book title, author, or ISBN to search.');
      return;
    }

    Keyboard.dismiss();
    setSearchError(null);
    setAutoFillBanner(null);
    setSearching(true);
    setHasSearched(true);

    try {
      const url =
        `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}` +
        `&limit=8&fields=key,title,author_name,first_publish_year,cover_i,number_of_pages_median`;

      const res = await fetch(url);
      if (!res.ok) {
        setSearchError('Book search is temporarily unavailable. Try again.');
        setSearchResults([]);
        return;
      }

      const payload = (await res.json()) as { docs?: OpenLibraryDoc[] };
      const docs = Array.isArray(payload.docs) ? payload.docs : [];

      const mapped: SearchBookResult[] = docs
        .filter(
          (doc) =>
            typeof doc.key === 'string' &&
            typeof doc.title === 'string' &&
            doc.title.trim().length > 0
        )
        .map((doc) => ({
          key: doc.key!,
          title: doc.title!.trim(),
          author:
            Array.isArray(doc.author_name) && doc.author_name.length > 0
              ? doc.author_name.slice(0, 2).join(', ')
              : null,
          year:
            typeof doc.first_publish_year === 'number'
              ? doc.first_publish_year
              : null,
          pageCount:
            typeof doc.number_of_pages_median === 'number' &&
            doc.number_of_pages_median > 0
              ? doc.number_of_pages_median
              : null,
          coverUrl:
            typeof doc.cover_i === 'number'
              ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
              : null,
        }));

      setSearchResults(mapped);
    } catch {
      setSearchError('Could not reach Open Library. Check your connection.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  function handleSelectSearchResult(item: SearchBookResult) {
    setError(null);
    setTitle(item.title);
    setAuthor(item.author ?? '');
    setTotalPages(item.pageCount ? String(item.pageCount) : '');
    setYear(item.year);
    setLocalCoverUri(null);
    setRemoteCoverUrl(item.coverUrl);
    setSearchResults([]);
    setHasSearched(false);
    setAutoFillBanner(
      `Filled "${item.title}" — pick a status below and tap Add Book.`
    );
  }

  async function handleOpenScanner() {
    setCameraPermissionError(null);
    setSearchError(null);

    if (!cameraPermission?.granted) {
      const next = await requestCameraPermission();
      if (!next.granted) {
        setCameraPermissionError(
          next.canAskAgain
            ? 'Camera access is needed to scan ISBN barcodes.'
            : 'Camera access was denied. Enable it in Settings to scan ISBN barcodes.'
        );
        return;
      }
    }

    scanLockRef.current = false;
    setScannerOpen(true);
  }

  async function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (scanLockRef.current) return;
    const raw = result.data?.trim();
    if (!raw) return;

    const cleanedIsbn = raw.replace(/[^0-9Xx]/g, '');
    if (cleanedIsbn.length < 8) return;

    scanLockRef.current = true;
    setScannerOpen(false);
    setLookingUpIsbn(true);
    setSearchError(null);
    setAutoFillBanner(null);
    setError(null);

    try {
      const found = await lookupBookByIsbn(cleanedIsbn);
      if (!found) {
        setSearchError(
          `No book found for ISBN ${cleanedIsbn}. Try searching by title or enter it manually below.`
        );
        return;
      }

      setTitle(found.title);
      setAuthor(found.author ?? '');
      setTotalPages(found.pageCount ? String(found.pageCount) : '');
      setYear(found.year);
      setLocalCoverUri(null);
      setRemoteCoverUrl(found.coverUrl);
      setSearchResults([]);
      setHasSearched(false);
      setAutoFillBanner(
        `Found via ISBN: ${found.isbn} (${found.source}) — pick a status and tap Add Book.`
      );
    } finally {
      setLookingUpIsbn(false);
    }
  }

  async function handlePickCover() {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library permission is required to choose a cover image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [2, 3],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setLocalCoverUri(asset.uri);
      setLocalCoverMime(asset.mimeType || 'image/jpeg');
      setRemoteCoverUrl(null);
    }
  }

  async function uploadCoverToStorage(userId: string): Promise<string | null> {
    if (!localCoverUri) return remoteCoverUrl;

    const ext =
      localCoverMime === 'image/png'
        ? 'png'
        : localCoverMime === 'image/webp'
          ? 'webp'
          : 'jpg';
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const storagePath = `${userId}/${fileName}`;

    const response = await fetch(localCoverUri);
    const arrayBuffer = await response.arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from('book-covers')
      .upload(storagePath, arrayBuffer, {
        contentType: localCoverMime,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message || 'Could not upload cover image.');
    }

    const { data } = supabase.storage
      .from('book-covers')
      .getPublicUrl(storagePath);

    return data.publicUrl;
  }

  async function handleAddBook() {
    if (!user) return;
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Book title is required.');
      return;
    }

    let parsedPageCount: number | null = null;
    if (totalPages.trim().length > 0) {
      const n = Number(totalPages.trim());
      if (!Number.isInteger(n) || n < 1) {
        setError('Total pages must be a positive whole number.');
        return;
      }
      parsedPageCount = n;
    }

    setSubmitting(true);
    try {
      const finalCoverUrl = await uploadCoverToStorage(user.id);
      const today = todayIsoDate();

      const startedAt =
        status === 'Reading' || status === 'Finished' ? today : null;
      const finishedAt = status === 'Finished' ? today : null;
      const currentPage =
        status === 'Finished' && parsedPageCount !== null ? parsedPageCount : 0;

      const { error: insertError } = await supabase.from('books').insert({
        user_id: user.id,
        title: trimmedTitle,
        author: author.trim() || null,
        year,
        page_count: parsedPageCount,
        current_page: currentPage,
        status,
        started_at: startedAt,
        finished_at: finishedAt,
        cover_url: finalCoverUrl,
      });

      if (insertError) {
        setError(insertError.message || 'Could not save book.');
        return;
      }

      setTitle('');
      setAuthor('');
      setTotalPages('');
      setYear(null);
      setStatus('Want to read');
      setLocalCoverUri(null);
      setRemoteCoverUrl(null);
      setSearchQuery('');
      setSearchResults([]);
      setHasSearched(false);
      setAutoFillBanner(null);
      router.push('/(tabs)');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong. Try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={[styles.safe, { backgroundColor: ui.bg }]}>
      <StatusBar style="light" />

      {/* Sage & Forest Top Header */}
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
        <Text style={[styles.title, { color: ui.headerTitle }]}>
          Add a book
        </Text>
        <Text style={[styles.headerSubtitle, { color: ui.headerSub }]}>
          Search Open Library, scan an ISBN, or enter details by hand.
        </Text>
      </SafeAreaView>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >

          {/* Search Books Section (Open Library) */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: ui.cardBg,
                borderColor: ui.cardBorder,
              },
            ]}
          >
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeader}>
                <Ionicons name="search" size={18} color={ui.accent} />
                <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
                  Search Books
                </Text>
              </View>

              <Pressable
                onPress={handleOpenScanner}
                disabled={lookingUpIsbn}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Scan ISBN barcode"
                style={({ pressed }) => [
                  styles.scanBtn,
                  {
                    backgroundColor: ui.pastelBlue,
                    borderColor: theme.isDark ? ui.cardBorder : 'transparent',
                    opacity: lookingUpIsbn ? 0.6 : pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="barcode-outline"
                  size={16}
                  color={ui.accent}
                />
                <Text
                  style={[styles.scanBtnText, { color: ui.textPrimary }]}
                >
                  Scan ISBN
                </Text>
              </Pressable>
            </View>
            <Text style={[styles.helperText, { color: ui.textSecondary }]}>
              Search via Open Library or scan a book&apos;s ISBN barcode to
              auto-fill the form.
            </Text>

            {lookingUpIsbn && (
              <View
                style={[
                  styles.isbnLoadingBox,
                  {
                    backgroundColor: ui.pastelBlue,
                    borderColor: ui.cardBorder,
                  },
                ]}
              >
                <ActivityIndicator size="small" color={ui.accent} />
                <Text
                  style={[styles.isbnLoadingText, { color: ui.textPrimary }]}
                >
                  Looking up ISBN details...
                </Text>
              </View>
            )}

            {cameraPermissionError && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: ui.dangerBg,
                    borderColor: ui.cardBorder,
                    gap: 8,
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: ui.dangerText }]}>
                  {cameraPermissionError}
                </Text>
                <Pressable
                  onPress={() => Linking.openSettings()}
                  style={[
                    styles.secondaryBtn,
                    {
                      alignSelf: 'flex-start',
                      backgroundColor: ui.cardBg,
                      borderColor: ui.cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.secondaryBtnText,
                      { color: ui.textPrimary },
                    ]}
                  >
                    Open Settings
                  </Text>
                </Pressable>
              </View>
            )}

            <View style={styles.searchRow}>
              <View
                style={[
                  styles.searchInputWrap,
                  {
                    backgroundColor: ui.inputBg,
                    borderColor:
                      focusedField === 'search'
                        ? ui.inputFocus
                        : ui.inputBorder,
                  },
                ]}
              >
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onFocus={() => setFocusedField('search')}
                  onBlur={() => setFocusedField(null)}
                  onSubmitEditing={handleSearchBooks}
                  returnKeyType="search"
                  placeholder="Title, author, or ISBN..."
                  placeholderTextColor={ui.textMuted}
                  style={[styles.searchInput, { color: ui.textPrimary }]}
                />
                {searchQuery.length > 0 && (
                  <Pressable
                    onPress={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                      setSearchError(null);
                      setHasSearched(false);
                    }}
                    hitSlop={6}
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={ui.textMuted}
                    />
                  </Pressable>
                )}
              </View>

              <Pressable
                onPress={handleSearchBooks}
                disabled={searching}
                style={({ pressed }) => [
                  styles.searchBtn,
                  {
                    backgroundColor: ui.primaryBg,
                    opacity: searching ? 0.65 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                {searching ? (
                  <ActivityIndicator
                    size="small"
                    color={ui.primaryText}
                  />
                ) : (
                  <Text
                    style={[
                      styles.searchBtnText,
                      { color: ui.primaryText },
                    ]}
                  >
                    Search
                  </Text>
                )}
              </Pressable>
            </View>

            {searchError && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: ui.dangerBg,
                    borderColor: ui.cardBorder,
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: ui.dangerText }]}>
                  {searchError}
                </Text>
              </View>
            )}

            {!searching && hasSearched && searchResults.length === 0 && !searchError && (
              <Text style={[styles.emptySearchText, { color: ui.textMuted }]}>
                No books found. Try another search or enter details manually
                below.
              </Text>
            )}

            {searchResults.length > 0 && (
              <View style={styles.resultsList}>
                {searchResults.map((item, idx) => (
                  <Pressable
                    key={item.key}
                    onPress={() => handleSelectSearchResult(item)}
                    style={({ pressed }) => [
                      styles.resultCard,
                      {
                        backgroundColor:
                          idx % 2 === 0 ? ui.pastelBlue : ui.pastelPeach,
                        borderColor: theme.isDark
                          ? ui.cardBorder
                          : 'transparent',
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    {item.coverUrl ? (
                      <Image
                        source={{ uri: item.coverUrl }}
                        style={[
                          styles.resultThumb,
                          {
                            backgroundColor: theme.isDark
                              ? theme.bgCardHover
                              : '#FFFFFF',
                          },
                        ]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.resultThumb,
                          styles.resultThumbPlaceholder,
                          {
                            backgroundColor: theme.isDark
                              ? theme.bgCardHover
                              : 'rgba(255,255,255,0.75)',
                          },
                        ]}
                      >
                        <Ionicons
                          name="book-outline"
                          size={18}
                          color={ui.accent}
                        />
                      </View>
                    )}

                    <View style={styles.resultInfo}>
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.resultTitle,
                          { color: ui.textPrimary },
                        ]}
                      >
                        {item.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.resultAuthor,
                          { color: ui.textSecondary },
                        ]}
                      >
                        {item.author || 'Unknown author'}
                      </Text>
                      <View style={styles.resultMetaRow}>
                        {item.year ? (
                          <Text
                            style={[
                              styles.resultMeta,
                              { color: ui.textMuted },
                            ]}
                          >
                            {item.year}
                          </Text>
                        ) : null}
                        {item.year && item.pageCount ? (
                          <Text
                            style={[
                              styles.resultMeta,
                              { color: ui.textMuted },
                            ]}
                          >
                            ·
                          </Text>
                        ) : null}
                        {item.pageCount ? (
                          <Text
                            style={[
                              styles.resultMeta,
                              { color: ui.textMuted },
                            ]}
                          >
                            {item.pageCount} pages
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <Ionicons
                      name="add-circle-outline"
                      size={22}
                      color={ui.accent}
                    />
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {autoFillBanner && (
            <View
              style={[
                styles.bannerBox,
                {
                  backgroundColor: ui.pastelBlue,
                  borderColor: ui.accent,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={ui.accent}
              />
              <Text style={[styles.bannerText, { color: ui.textPrimary }]}>
                {autoFillBanner}
              </Text>
              <Pressable onPress={() => setAutoFillBanner(null)} hitSlop={6}>
                <Ionicons name="close" size={16} color={ui.textMuted} />
              </Pressable>
            </View>
          )}

          {/* Manual Entry Form */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: ui.cardBg,
                borderColor: ui.cardBorder,
              },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: ui.textPrimary }]}>
              Book Details
            </Text>

            {/* Cover picker */}
            <View style={styles.coverRow}>
              <Pressable
                onPress={handlePickCover}
                style={[
                  styles.coverBox,
                  {
                    backgroundColor: ui.inputBg,
                    borderColor: ui.inputBorder,
                  },
                ]}
              >
                {previewCoverUri ? (
                  <Image
                    source={{ uri: previewCoverUri }}
                    style={styles.coverImage}
                  />
                ) : (
                  <View style={styles.coverEmpty}>
                    <Ionicons
                      name="image-outline"
                      size={26}
                      color={ui.accent}
                    />
                    <Text
                      style={[styles.coverHint, { color: ui.textMuted }]}
                    >
                      Cover
                    </Text>
                  </View>
                )}
              </Pressable>

              <View style={styles.coverActions}>
                <Text style={[styles.label, { color: ui.textPrimary }]}>
                  Book cover (optional)
                </Text>
                <Text
                  style={[styles.helperText, { color: ui.textSecondary }]}
                >
                  Auto-filled from search, or pick a custom photo from your
                  device.
                </Text>
                <View style={styles.coverBtnRow}>
                  <Pressable
                    onPress={handlePickCover}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: ui.pastelBlue,
                        borderColor: theme.isDark
                          ? ui.cardBorder
                          : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.secondaryBtnText,
                        { color: ui.textPrimary },
                      ]}
                    >
                      {previewCoverUri ? 'Change image' : 'Choose image'}
                    </Text>
                  </Pressable>
                  {previewCoverUri && (
                    <Pressable
                      onPress={() => {
                        setLocalCoverUri(null);
                        setRemoteCoverUrl(null);
                      }}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Remove cover image"
                    >
                      <Text
                        style={[
                          styles.removeText,
                          { color: ui.dangerText },
                        ]}
                      >
                        Remove
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: ui.textPrimary }]}>
                Title *
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                onFocus={() => setFocusedField('title')}
                onBlur={() => setFocusedField(null)}
                placeholder="e.g. Pride and Prejudice"
                placeholderTextColor={ui.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: ui.inputBg,
                    borderColor:
                      focusedField === 'title' ? ui.inputFocus : ui.inputBorder,
                    color: ui.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: ui.textPrimary }]}>
                Author
              </Text>
              <TextInput
                value={author}
                onChangeText={setAuthor}
                onFocus={() => setFocusedField('author')}
                onBlur={() => setFocusedField(null)}
                placeholder="e.g. Jane Austen"
                placeholderTextColor={ui.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: ui.inputBg,
                    borderColor:
                      focusedField === 'author'
                        ? ui.inputFocus
                        : ui.inputBorder,
                    color: ui.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: ui.textPrimary }]}>
                Total pages
              </Text>
              <TextInput
                value={totalPages}
                onChangeText={(t) => setTotalPages(t.replace(/[^0-9]/g, ''))}
                onFocus={() => setFocusedField('pages')}
                onBlur={() => setFocusedField(null)}
                placeholder="e.g. 320"
                placeholderTextColor={ui.textMuted}
                keyboardType="number-pad"
                style={[
                  styles.input,
                  {
                    backgroundColor: ui.inputBg,
                    borderColor:
                      focusedField === 'pages' ? ui.inputFocus : ui.inputBorder,
                    color: ui.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: ui.textPrimary }]}>
                Status
              </Text>
              <View style={styles.statusRow}>
                {BOOK_STATUSES.map((item) => {
                  const active = status === item;
                  const tone = getWarmStatusTone(item, theme.isDark);
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setStatus(item)}
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: active ? ui.primaryBg : tone.bg,
                          borderColor: active ? ui.primaryBg : tone.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          {
                            color: active ? ui.primaryText : tone.text,
                          },
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {error && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: ui.dangerBg,
                    borderColor: ui.cardBorder,
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: ui.dangerText }]}>
                  {error}
                </Text>
              </View>
            )}

            <Pressable
              onPress={handleAddBook}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: ui.primaryBg,
                  opacity: submitting ? 0.65 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={ui.primaryText} />
              ) : (
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: ui.primaryText },
                  ]}
                >
                  Add Book
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Full-Screen ISBN Barcode Scanner Modal */}
      <Modal
        visible={scannerOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setScannerOpen(false)}
      >
        <View style={styles.scannerContainer}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['ean13', 'ean8', 'upc_a'],
            }}
            onBarcodeScanned={handleBarcodeScanned}
          />

          <SafeAreaView style={styles.scannerOverlay} edges={['top', 'bottom']}>
            <View style={styles.scannerTopBar}>
              <Text style={styles.scannerTitle}>Scan ISBN Barcode</Text>
              <Pressable
                onPress={() => setScannerOpen(false)}
                style={({ pressed }) => [
                  styles.scannerCloseBtn,
                  { opacity: pressed ? 0.75 : 1 },
                ]}
              >
                <Ionicons name="close" size={20} color="#F5F3FF" />
                <Text style={styles.scannerCloseText}>Cancel</Text>
              </Pressable>
            </View>

            <View style={styles.scannerCenter}>
              <View
                style={[
                  styles.scannerGuideBox,
                  { borderColor: theme.accentPrimary },
                ]}
              />
              <Text style={styles.scannerHint}>
                Align the book&apos;s ISBN barcode inside the frame
              </Text>
            </View>

            <View style={styles.scannerBottomSpacer} />
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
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
  headerSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 36,
    gap: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
    letterSpacing: -0.2,
  },
  titleAccent: {
    width: 44,
    height: 4,
    borderRadius: 999,
    marginTop: 6,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
    shadowColor: '#2C3A33',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionHeader: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  scanBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  isbnLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  isbnLoadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  scannerContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  scannerOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(23, 23, 42, 0.45)',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  scannerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scannerTitle: {
    color: '#F5F3FF',
    fontSize: 18,
    fontWeight: '700',
  },
  scannerCloseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(23, 23, 42, 0.78)',
    borderColor: 'rgba(245, 243, 255, 0.25)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  scannerCloseText: {
    color: '#F5F3FF',
    fontSize: 13,
    fontWeight: '600',
  },
  scannerCenter: {
    alignItems: 'center',
    gap: 16,
  },
  scannerGuideBox: {
    width: '86%',
    height: 170,
    borderRadius: 20,
    borderWidth: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  scannerHint: {
    color: '#F5F3FF',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    backgroundColor: 'rgba(23, 23, 42, 0.75)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  scannerBottomSpacer: {
    height: 36,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  searchBtn: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptySearchText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 4,
  },
  resultsList: {
    gap: 8,
    marginTop: 2,
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
  },
  resultThumb: {
    width: 44,
    height: 64,
    borderRadius: 8,
  },
  resultThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultInfo: {
    flex: 1,
    gap: 2,
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  resultAuthor: {
    fontSize: 12,
  },
  resultMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  resultMeta: {
    fontSize: 11,
    fontWeight: '500',
  },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  coverRow: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
  },
  coverBox: {
    width: 82,
    height: 122,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverEmpty: {
    alignItems: 'center',
    gap: 4,
  },
  coverHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  coverActions: {
    flex: 1,
    gap: 6,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
  },
  coverBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  removeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  primaryButton: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
