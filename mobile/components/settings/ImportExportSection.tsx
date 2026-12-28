import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { mobileApi, type CsvImportSummary } from '../../lib/api';
import type { ThemePalette } from '../../lib/theme';

const MAX_CSV_BYTES = 2 * 1024 * 1024;

interface ImportExportSectionProps {
  theme: ThemePalette;
  accessToken: string | null;
}

export function ImportExportSection({
  theme,
  accessToken,
}: ImportExportSectionProps) {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<CsvImportSummary | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExportCsv() {
    if (!accessToken || exporting) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setExporting(true);

    try {
      const csvText = await mobileApi.exportBooksCsv(accessToken);
      const exportFile = new File(Paths.cache, 'lumia-export.csv');
      exportFile.write(csvText);

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(exportFile.uri, {
          mimeType: 'text/csv',
          dialogTitle: 'Export Lumia CSV',
          UTI: 'public.comma-separated-values-text',
        });
        setStatusMessage('CSV export ready.');
      } else {
        setStatusMessage(`CSV saved to ${exportFile.uri}`);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not export CSV.'
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleImportCsv() {
    if (!accessToken || importing) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setImportSummary(null);

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'text/csv',
          'text/comma-separated-values',
          'public.comma-separated-values-text',
          '*/*',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      if (typeof asset.size === 'number' && asset.size > MAX_CSV_BYTES) {
        setErrorMessage('CSV file must be 2 MB or smaller.');
        return;
      }

      setImporting(true);
      const summary = await mobileApi.importBooksCsv(
        accessToken,
        asset.uri,
        asset.name || 'books.csv',
        asset.mimeType || 'text/csv'
      );
      setImportSummary(summary);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not import CSV file.'
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.bgSecondary, borderColor: theme.border },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
        Import &amp; Export CSV
      </Text>
      <Text style={[styles.helperText, { color: theme.textSecondary }]}>
        Export all your books, dates, ratings, and notes, or import a CSV
        (Goodreads exports supported, up to 2 MB). Duplicates are skipped by
        matching title and author.
      </Text>

      <View style={styles.btnRow}>
        <Pressable
          onPress={handleExportCsv}
          disabled={exporting}
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: theme.buttonPrimaryBg,
              opacity: exporting ? 0.65 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {exporting ? (
            <ActivityIndicator size="small" color={theme.buttonPrimaryText} />
          ) : (
            <>
              <Ionicons
                name="share-outline"
                size={16}
                color={theme.buttonPrimaryText}
              />
              <Text
                style={[
                  styles.primaryBtnText,
                  { color: theme.buttonPrimaryText },
                ]}
              >
                Share CSV
              </Text>
            </>
          )}
        </Pressable>

        <Pressable
          onPress={handleImportCsv}
          disabled={importing}
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              backgroundColor: theme.bgCardHover,
              borderColor: theme.border,
              opacity: importing ? 0.65 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {importing ? (
            <ActivityIndicator size="small" color={theme.accentPrimary} />
          ) : (
            <>
              <Ionicons
                name="cloud-upload-outline"
                size={16}
                color={theme.accentPrimary}
              />
              <Text
                style={[
                  styles.secondaryBtnText,
                  { color: theme.textPrimary },
                ]}
              >
                Import CSV
              </Text>
            </>
          )}
        </Pressable>
      </View>

      {statusMessage && (
        <Text style={[styles.statusText, { color: theme.accentPrimary }]}>
          {statusMessage}
        </Text>
      )}

      {errorMessage && (
        <Text style={[styles.statusText, { color: theme.dangerText }]}>
          {errorMessage}
        </Text>
      )}

      {importSummary && (
        <View
          style={[
            styles.summaryBox,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.summaryTitle, { color: theme.accentPrimary }]}>
            Import complete: {importSummary.added} added,{' '}
            {importSummary.duplicates} duplicates skipped
            {importSummary.failed.length > 0
              ? `, ${importSummary.failed.length} failed`
              : ''}
            .
          </Text>
          {importSummary.failed.slice(0, 5).map((item) => (
            <Text
              key={`${item.row}-${item.reason}`}
              style={[styles.failedLine, { color: theme.dangerText }]}
            >
              • Row {item.row}: {item.reason}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  summaryBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  summaryTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  failedLine: {
    fontSize: 12,
  },
});
