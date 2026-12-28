import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useTheme } from '../lib/theme';
import type { Collection } from '../lib/types';

export const COLLECTION_COLOR_OPTIONS = [
  { id: 'lavender', bg: '#E3DFEE', text: '#3A3550', border: '#D4CEE6' },
  { id: 'peach', bg: '#F4DDD0', text: '#6E3524', border: '#EACBB9' },
  { id: 'sage', bg: '#DDE8DE', text: '#2F5244', border: '#CBDCCB' },
  { id: 'ice', bg: '#ECEFF9', text: '#2C3A33', border: '#DAE0F3' },
  { id: 'amber', bg: '#F6E8CC', text: '#6B4A16', border: '#E8D3A8' },
  { id: 'blush', bg: '#FDF0EB', text: '#7A3338', border: '#F0D8CE' },
] as const;

export type CollectionColorId = (typeof COLLECTION_COLOR_OPTIONS)[number]['id'];

const STORAGE_KEY = 'lumia_collection_colors_v1';

export async function loadCollectionColorMap(): Promise<
  Record<number, CollectionColorId>
> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, CollectionColorId>;
  } catch {
    return {};
  }
}

export async function saveCollectionColor(
  collectionId: number,
  colorId: CollectionColorId
): Promise<Record<number, CollectionColorId>> {
  const current = await loadCollectionColorMap();
  const next = { ...current, [collectionId]: colorId };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function getCollectionSwatch(
  collectionId: number,
  colorMap: Record<number, CollectionColorId>,
  isDark: boolean
): { bg: string; text: string; border: string } {
  if (isDark) {
    return { bg: '#292840', text: '#F5F3FF', border: '#41405C' };
  }
  const chosenId = colorMap[collectionId];
  const found = COLLECTION_COLOR_OPTIONS.find((c) => c.id === chosenId);
  if (found) return found;
  return COLLECTION_COLOR_OPTIONS[
    Math.abs(collectionId) % COLLECTION_COLOR_OPTIONS.length
  ];
}

interface NewCollectionModalProps {
  visible: boolean;
  userId: string;
  onClose: () => void;
  onCreated: (
    collection: Collection,
    colorId: CollectionColorId
  ) => void | Promise<void>;
}

export function NewCollectionModal({
  visible,
  userId,
  onClose,
  onCreated,
}: NewCollectionModalProps) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [selectedColor, setSelectedColor] =
    useState<CollectionColorId>('lavender');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName('');
      setSelectedColor('lavender');
      setError(null);
    }
  }, [visible]);

  async function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a collection name.');
      return;
    }
    if (trimmed.length > 60) {
      setError('Collection name must be 60 characters or fewer.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const { data, error: insertError } = await supabase
        .from('collections')
        .insert({
          user_id: userId,
          name: trimmed,
        })
        .select('*')
        .single();

      if (insertError || !data) {
        if (insertError?.code === '23505') {
          setError('You already have a collection with that name.');
        } else {
          setError(insertError?.message || 'Could not create collection.');
        }
        return;
      }

      const created = data as Collection;
      await saveCollectionColor(created.id, selectedColor);
      await onCreated(created, selectedColor);
      onClose();
    } catch {
      setError('Could not create collection. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const cardBg = theme.isDark ? theme.bgSecondary : '#FBF8F2';
  const border = theme.isDark ? theme.border : '#E6DDD0';
  const textPrimary = theme.isDark ? theme.textPrimary : '#2C3A33';
  const textSecondary = theme.isDark ? theme.textSecondary : '#6B7069';
  const inputBg = theme.isDark ? theme.bgCard : '#FFFFFF';
  const inputBorder = theme.isDark ? theme.border : '#E2D9CC';
  const primaryBg = theme.isDark ? theme.buttonPrimaryBg : '#204336';
  const primaryText = theme.isDark ? theme.buttonPrimaryText : '#FAF8F5';
  const dangerText = theme.isDark ? theme.dangerText : '#7A3338';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable style={styles.backdropTap} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: cardBg, borderColor: border },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: textPrimary }]}>
              New Collection
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={textSecondary} />
            </Pressable>
          </View>

          <Text style={[styles.helper, { color: textSecondary }]}>
            Group books into custom shelves like Favorites, 2026 Reads, or Cozy
            Mysteries.
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: textPrimary }]}>Name</Text>
            <TextInput
              value={name}
              onChangeText={(t) => {
                setError(null);
                setName(t);
              }}
              placeholder="e.g. Favorites"
              placeholderTextColor="#8A948D"
              autoFocus
              maxLength={60}
              onSubmitEditing={handleCreate}
              returnKeyType="done"
              style={[
                styles.input,
                {
                  backgroundColor: inputBg,
                  borderColor: inputBorder,
                  color: textPrimary,
                },
              ]}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: textPrimary }]}>
              Pastel tag color
            </Text>
            <View style={styles.swatchRow}>
              {COLLECTION_COLOR_OPTIONS.map((swatch) => {
                const active = selectedColor === swatch.id;
                return (
                  <Pressable
                    key={swatch.id}
                    onPress={() => setSelectedColor(swatch.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${swatch.id} color`}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: swatch.bg,
                        borderColor: active ? '#204336' : swatch.border,
                        borderWidth: active ? 2.5 : 1,
                      },
                    ]}
                  >
                    {active && (
                      <Ionicons name="checkmark" size={16} color="#204336" />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {error && (
            <Text style={[styles.errorText, { color: dangerText }]}>
              {error}
            </Text>
          )}

          <View style={styles.actionsRow}>
            <Pressable
              onPress={onClose}
              style={[
                styles.cancelBtn,
                { borderColor: border, backgroundColor: inputBg },
              ]}
            >
              <Text style={[styles.cancelText, { color: textSecondary }]}>
                Cancel
              </Text>
            </Pressable>

            <Pressable
              onPress={handleCreate}
              disabled={saving}
              style={({ pressed }) => [
                styles.createBtn,
                {
                  backgroundColor: primaryBg,
                  opacity: saving ? 0.65 : pressed ? 0.85 : 1,
                },
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={primaryText} />
              ) : (
                <Text style={[styles.createText, { color: primaryText }]}>
                  Create
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(28, 38, 33, 0.45)',
  },
  backdropTap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheet: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    gap: 14,
    shadowColor: '#1B3027',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 8,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  helper: {
    fontSize: 13,
    lineHeight: 19,
  },
  fieldGroup: {
    gap: 8,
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
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
  },
  createBtn: {
    flex: 1.4,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
