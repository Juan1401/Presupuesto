import type {
  CampoIngreso,
  CategoriaGasto,
  EstadoGasto,
  MedioPago,
  MesNombre,
  Quincena,
} from '../types/budget';

export const ANIOS_DISPONIBLES = [2026, 2027, 2028, 2029, 2030] as const;

export const MESES: readonly MesNombre[] = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const QUINCENAS: readonly Quincena[] = [
  '1ra Quincena',
  '2da Quincena',
] as const;

export const MEDIOS_PAGO: readonly MedioPago[] = [
  'PLATINUM BBVA',
  'NU CRÉDITO',
  'EFECTIVO / DÉBITO',
  'OTRO',
] as const;

export const TARJETAS_CREDITO: readonly MedioPago[] = [
  'PLATINUM BBVA',
  'NU CRÉDITO',
] as const;

export const CATEGORIAS: readonly CategoriaGasto[] = [
  'Suscripciones y Streaming',
  'Servicios y Telecom',
  'Salud y Gym',
  'Bancos / Cuotas de Manejo',
  'Hogar y Familia',
  'Mercado y Alimentación',
  'Restaurantes y Antojos',
  'Transporte y Moto',
  'Mascotas',
  'Ropa y Compras Personales',
  'Regalos y Salidas',
  'Otros / Imprevistos',
] as const;

export const ESTADOS_GASTO: readonly EstadoGasto[] = [
  'Cobrado (Por Pagar)',
  'Pagado',
  'Pendiente',
] as const;

export const CAMPOS_INGRESO: ReadonlyArray<{
  value: CampoIngreso;
  label: string;
  shortLabel: string;
}> = [
  { value: 'q1', label: '1ra Quincena', shortLabel: '1ra Quincena' },
  { value: 'q2', label: '2da Quincena', shortLabel: '2da Quincena' },
  { value: 'otros', label: 'Otros Ingresos', shortLabel: 'Otros' },
] as const;

export function getSuggestedEstadoForMedio(medio: MedioPago): EstadoGasto {
  return medio === 'EFECTIVO / DÉBITO' ? 'Pagado' : 'Cobrado (Por Pagar)';
}
