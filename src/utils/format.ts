import { ANIOS_DISPONIBLES, MESES } from '../constants/budget';
import type { MesNombre, Quincena } from '../types/budget';

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Formatea un valor entero a pesos colombianos sin decimales: "$1.250.000" o "-$45.000"
 */
export function formatCOP(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  // Normaliza espacios no separables que algunos navegadores insertan tras el símbolo $
  return copFormatter.format(safe).replace(/\s+/g, '');
}

/**
 * Limpia una cadena numérica a entero positivo en COP.
 */
export function parseCOPInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Formatea solo dígitos con separador de miles colombiano (ej. "1.250.000") para inputs.
 */
export function formatNumberCO(value: number): string {
  if (!value || !Number.isFinite(value)) return '';
  return Math.round(value).toLocaleString('es-CO');
}

/**
 * Retorna la fecha actual en zona horaria local en formato ISO YYYY-MM-DD.
 */
export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Determina la quincena según el día del mes (<= 15 -> 1ra Quincena, > 15 -> 2da Quincena).
 */
export function getQuincenaFromISO(isoDate: string): Quincena {
  const parts = isoDate.split('-');
  const day = Number.parseInt(parts[2] ?? '1', 10);
  return !Number.isNaN(day) && day <= 15 ? '1ra Quincena' : '2da Quincena';
}

/**
 * Año actual acotado al rango soportado (2026-2030).
 */
export function getDefaultYear(): number {
  const current = new Date().getFullYear();
  const min = ANIOS_DISPONIBLES[0];
  const max = ANIOS_DISPONIBLES[ANIOS_DISPONIBLES.length - 1];
  if (current < min) return min;
  if (current > max) return max;
  return current;
}

/**
 * Mes actual en español (Enero..Diciembre).
 */
export function getDefaultMonth(): MesNombre {
  const idx = new Date().getMonth();
  return MESES[idx] ?? 'Enero';
}

/**
 * Suma meses de forma segura respetando fin de mes (ej. 2027-01-31 + 1 -> 2027-02-28).
 */
export function addMonthsSafeISO(isoDate: string, offsetMonths: number): string {
  const parts = isoDate.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const [y, m, d] = parts;
  const totalMonths = y * 12 + (m - 1) + offsetMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = new Date(targetYear, targetMonth, 0).getDate();
  const safeDay = Math.min(d, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

/**
 * Formatea YYYY-MM-DD a formato legible corto (ej. "17 ene 2027").
 */
export function formatShortDateCO(isoDate: string): string {
  const parts = isoDate.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const [y, m, d] = parts;
  const shortMonths = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${String(d).padStart(2, '0')} ${shortMonths[m - 1] ?? ''} ${y}`;
}
