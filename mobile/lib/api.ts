import { WEB_BASE_URL } from './theme';

export interface AiSettingsStatus {
  chatgpt_connected: boolean;
  chatgpt_email: string | null;
  has_api_key: boolean;
  api_key_last4: string | null;
  active_mode: 'chatgpt' | 'api_key' | 'none';
}

export interface PublicShelfStatus {
  enabled: boolean;
  token: string | null;
}

export interface CsvImportSummary {
  added: number;
  duplicates: number;
  failed: Array<{ row: number; reason: string }>;
}

export function getApiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (raw) return raw.replace(/\/+$/, '');
  return WEB_BASE_URL;
}

async function apiJson<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }

  return data;
}

export const mobileApi = {
  getAiSettings(token: string) {
    return apiJson<AiSettingsStatus>('/api/settings/ai', token, {
      method: 'GET',
    });
  },
  saveAiKey(token: string, apiKey: string) {
    return apiJson<AiSettingsStatus>('/api/settings/ai/key', token, {
      method: 'PUT',
      body: JSON.stringify({ api_key: apiKey }),
    });
  },
  removeAiKey(token: string) {
    return apiJson<AiSettingsStatus>('/api/settings/ai/key', token, {
      method: 'DELETE',
    });
  },
  getPublicShelf(token: string) {
    return apiJson<PublicShelfStatus>('/api/settings/public-shelf', token, {
      method: 'GET',
    });
  },
  setPublicShelfEnabled(token: string, enabled: boolean) {
    return apiJson<PublicShelfStatus>('/api/settings/public-shelf', token, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
  },
  regeneratePublicShelf(token: string) {
    return apiJson<PublicShelfStatus>(
      '/api/settings/public-shelf/regenerate',
      token,
      { method: 'POST' }
    );
  },
  async exportBooksCsv(token: string): Promise<string> {
    const base = getApiBaseUrl();
    const res = await fetch(`${base}/api/books/export`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(errData.error || 'Could not export CSV.');
    }
    return res.text();
  },
  async importBooksCsv(
    token: string,
    fileUri: string,
    fileName: string,
    mimeType: string
  ): Promise<CsvImportSummary> {
    const base = getApiBaseUrl();
    const formData = new FormData();
    formData.append('file', {
      uri: fileUri,
      name: fileName || 'books.csv',
      type: mimeType || 'text/csv',
    } as unknown as Blob);

    const res = await fetch(`${base}/api/books/import`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
    } & CsvImportSummary;

    if (!res.ok) {
      throw new Error(data.error || 'Could not import CSV file.');
    }

    return data;
  },
};
