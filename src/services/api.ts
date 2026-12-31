import type {
  AddExpensePayload,
  AddIncomePayload,
  AppSettings,
  DeleteIncomePayload,
  LoadFixedExpensesPayload,
  MarkCardPaidPayload,
  MesNombre,
  MoveIncomePayload,
  PingResponse,
  SaveIncomePayload,
  SummaryResponse,
  UpdateStatusPayload,
} from '../types/budget';

export class ApiNetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiNetworkError';
  }
}

export class ApiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiResponseError';
  }
}

interface BaseApiResponse {
  ok: boolean;
  error?: string;
  message?: string;
}

function assertSettings(settings: AppSettings): { url: string; token: string } {
  const url = settings.apiUrl.trim();
  const token = settings.apiToken.trim();
  if (!url || !token) {
    throw new ApiResponseError(
      'Configura primero la URL del Web App (/exec) y tu PIN en la pestaña Ajustes.'
    );
  }
  return { url, token };
}

async function parseJsonResponse<T extends BaseApiResponse>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new ApiResponseError(`Error HTTP ${res.status} al comunicarse con Google Apps Script.`);
  }
  const text = await res.text();
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    throw new ApiResponseError(
      'Google Apps Script devolvió una respuesta no válida (verifica que la URL termine en /exec y el acceso sea "Cualquier usuario").'
    );
  }
  if (!parsed.ok) {
    throw new ApiResponseError(parsed.error || parsed.message || 'Operación rechazada por el servidor.');
  }
  return parsed;
}

async function apiGet<T extends BaseApiResponse>(
  settings: AppSettings,
  params: Record<string, string | number>
): Promise<T> {
  const { url, token } = assertSettings(settings);
  const query = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => query.set(k, String(v)));
  query.set('token', token);

  const separator = url.includes('?') ? '&' : '?';
  const fullUrl = `${url}${separator}${query.toString()}`;

  let res: Response;
  try {
    res = await fetch(fullUrl, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
    });
  } catch {
    throw new ApiNetworkError('Sin conexión o no fue posible contactar el servidor.');
  }

  return parseJsonResponse<T>(res);
}

/**
 * Regla crítica de CORS para Google Apps Script:
 * Enviar siempre Content-Type: text/plain;charset=utf-8 y redirect: "follow"
 * para evitar preflight OPTIONS que Apps Script no soporta.
 */
async function apiPost<T extends BaseApiResponse>(
  settings: AppSettings,
  payload: Record<string, unknown>
): Promise<T> {
  const { url, token } = assertSettings(settings);

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      cache: 'no-store',
      body: JSON.stringify({
        ...payload,
        token,
      }),
    });
  } catch {
    throw new ApiNetworkError('Sin conexión o error de red al enviar los datos.');
  }

  return parseJsonResponse<T>(res);
}

export function pingServer(settings: AppSettings): Promise<PingResponse> {
  return apiGet<PingResponse>(settings, { action: 'ping' });
}

export function fetchSummary(
  settings: AppSettings,
  anio: number,
  mes: MesNombre
): Promise<SummaryResponse> {
  return apiGet<SummaryResponse>(settings, {
    action: 'summary',
    anio,
    mes,
  });
}

export interface AddExpenseResponse extends BaseApiResponse {
  ok: true;
  rowsCreated: number;
  message: string;
}

export function addExpense(
  settings: AppSettings,
  payload: AddExpensePayload
): Promise<AddExpenseResponse> {
  return apiPost<AddExpenseResponse>(settings, {
    action: 'add',
    ...payload,
  });
}

export interface AddIncomeResponse extends BaseApiResponse {
  ok: true;
  rowNumber: number;
  anio: number;
  mes: MesNombre;
  migratedPrior?: boolean;
  ingresos: {
    q1: number;
    q2: number;
    otros: number;
    total: number;
  };
  message: string;
}

export function addIncomeEntry(
  settings: AppSettings,
  payload: AddIncomePayload
): Promise<AddIncomeResponse> {
  return apiPost<AddIncomeResponse>(settings, {
    action: 'addIncome',
    ...payload,
  });
}

export interface MoveIncomeResponse extends BaseApiResponse {
  ok: true;
  split?: boolean;
  rowNumber: number;
  newRowNumber?: number;
  concepto: string;
  nuevoConcepto?: string;
  movedAmount?: number;
  remainingAmount?: number;
  cuenta: string;
  disponibilidad: string;
  message: string;
}

export function moveIncomeEntry(
  settings: AppSettings,
  payload: MoveIncomePayload
): Promise<MoveIncomeResponse> {
  return apiPost<MoveIncomeResponse>(settings, {
    action: 'moveIncome',
    ...payload,
  });
}

export interface DeleteIncomeResponse extends BaseApiResponse {
  ok: true;
  anio: number;
  mes: MesNombre;
  message: string;
}

export function deleteIncomeEntry(
  settings: AppSettings,
  payload: DeleteIncomePayload
): Promise<DeleteIncomeResponse> {
  return apiPost<DeleteIncomeResponse>(settings, {
    action: 'deleteIncome',
    ...payload,
  });
}

export interface ImportLegacyIncomesResponse extends BaseApiResponse {
  ok: true;
  anio: number;
  mes: MesNombre;
  importedCount: number;
  message: string;
}

export function importLegacyIncomes(
  settings: AppSettings,
  payload: { anio: number; mes: MesNombre }
): Promise<ImportLegacyIncomesResponse> {
  return apiPost<ImportLegacyIncomesResponse>(settings, {
    action: 'importLegacyIncomes',
    ...payload,
  });
}

export interface SaveIncomeResponse extends BaseApiResponse {
  ok: true;
  anio: number;
  mes: MesNombre;
  ingresos: {
    q1: number;
    q2: number;
    otros: number;
    total: number;
  };
  message: string;
}

export function saveIncome(
  settings: AppSettings,
  payload: SaveIncomePayload
): Promise<SaveIncomeResponse> {
  return apiPost<SaveIncomeResponse>(settings, {
    action: 'saveIncome',
    ...payload,
  });
}

export interface UpdateStatusResponse extends BaseApiResponse {
  ok: true;
  rowNumber: number;
  concepto: string;
  estado: string;
  message: string;
}

export function updateExpenseStatus(
  settings: AppSettings,
  payload: UpdateStatusPayload
): Promise<UpdateStatusResponse> {
  return apiPost<UpdateStatusResponse>(settings, {
    action: 'updateStatus',
    ...payload,
  });
}

export interface MarkCardPaidResponse extends BaseApiResponse {
  ok: true;
  updatedCount: number;
  totalAmount: number;
  message: string;
}

export function markCardPaid(
  settings: AppSettings,
  payload: MarkCardPaidPayload
): Promise<MarkCardPaidResponse> {
  return apiPost<MarkCardPaidResponse>(settings, {
    action: 'markCardPaid',
    ...payload,
  });
}

export interface LoadFixedExpensesResponse extends BaseApiResponse {
  ok: true;
  insertedCount: number;
  skippedCount: number;
  message: string;
}

export function loadFixedExpenses(
  settings: AppSettings,
  payload: LoadFixedExpensesPayload
): Promise<LoadFixedExpensesResponse> {
  return apiPost<LoadFixedExpensesResponse>(settings, {
    action: 'loadFixedExpenses',
    ...payload,
  });
}
