import type {
  AppSettings,
  LocalMovementItem,
  OfflineOperation,
  SummaryResponse,
} from '../types/budget';

const KEYS = {
  SETTINGS: 'presupuesto_pwa_settings_v1',
  QUEUE: 'presupuesto_pwa_offline_queue_v1',
  LOCAL_HISTORY: 'presupuesto_pwa_local_history_v1',
  SUMMARY_CACHE: 'presupuesto_pwa_summary_cache_v1',
} as const;

const MAX_LOCAL_HISTORY = 15;

function safeReadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJSON<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Silenciar errores de cuota en navegadores privados
  }
}

export function loadSettings(): AppSettings {
  const saved = safeReadJSON<Partial<AppSettings>>(KEYS.SETTINGS, {});
  return {
    apiUrl: typeof saved.apiUrl === 'string' ? saved.apiUrl.trim() : '',
    apiToken: typeof saved.apiToken === 'string' ? saved.apiToken.trim() : '',
  };
}

export function saveSettings(settings: AppSettings): void {
  safeWriteJSON(KEYS.SETTINGS, {
    apiUrl: settings.apiUrl.trim(),
    apiToken: settings.apiToken.trim(),
  });
}

export function isConfigured(settings: AppSettings): boolean {
  return Boolean(settings.apiUrl.trim() && settings.apiToken.trim());
}

export function loadOfflineQueue(): OfflineOperation[] {
  const list = safeReadJSON<OfflineOperation[]>(KEYS.QUEUE, []);
  return Array.isArray(list) ? list : [];
}

export function saveOfflineQueue(queue: OfflineOperation[]): void {
  safeWriteJSON(KEYS.QUEUE, queue);
}

export function loadLocalHistory(): LocalMovementItem[] {
  const list = safeReadJSON<LocalMovementItem[]>(KEYS.LOCAL_HISTORY, []);
  return Array.isArray(list) ? list.slice(0, MAX_LOCAL_HISTORY) : [];
}

export function saveLocalHistory(items: LocalMovementItem[]): void {
  safeWriteJSON(KEYS.LOCAL_HISTORY, items.slice(0, MAX_LOCAL_HISTORY));
}

export function prependLocalHistory(
  current: LocalMovementItem[],
  item: LocalMovementItem
): LocalMovementItem[] {
  const next = [item, ...current.filter((x) => x.id !== item.id)].slice(0, MAX_LOCAL_HISTORY);
  saveLocalHistory(next);
  return next;
}

export function markLocalHistorySynced(
  current: LocalMovementItem[],
  ids: string[]
): LocalMovementItem[] {
  if (ids.length === 0) return current;
  const idSet = new Set(ids);
  const next = current.map((item) =>
    idSet.has(item.id) ? { ...item, estadoSync: 'synced' as const } : item
  );
  saveLocalHistory(next);
  return next;
}

type SummaryCacheMap = Record<string, { cachedAt: string; data: SummaryResponse }>;

export function getSummaryCacheKey(anio: number, mes: string): string {
  return `${anio}-${mes}`;
}

export function loadCachedSummary(anio: number, mes: string): { cachedAt: string; data: SummaryResponse } | null {
  const map = safeReadJSON<SummaryCacheMap>(KEYS.SUMMARY_CACHE, {});
  return map[getSummaryCacheKey(anio, mes)] ?? null;
}

export function saveCachedSummary(data: SummaryResponse): void {
  const map = safeReadJSON<SummaryCacheMap>(KEYS.SUMMARY_CACHE, {});
  map[getSummaryCacheKey(data.anio, data.mes)] = {
    cachedAt: new Date().toISOString(),
    data,
  };
  safeWriteJSON(KEYS.SUMMARY_CACHE, map);
}

export function createOperationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
