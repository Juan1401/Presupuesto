import type {
  CampoIngreso,
  CategoriaGasto,
  CategoriaIngreso,
  CuentaIngreso,
  DisponibilidadIngreso,
  EstadoGasto,
  MedioPago,
  MesNombre,
  Quincena,
  RubroIngreso,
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

export const RUBROS_INGRESO: readonly RubroIngreso[] = [
  '1ra Quincena',
  '2da Quincena',
  'Otros Ingresos',
] as const;

export const CATEGORIAS_INGRESO: readonly CategoriaIngreso[] = [
  'Salario / Nómina',
  'Netflix',
  'Disney Plus',
  'Spotify',
  'HBO Max',
  'Otra Plataforma',
  'Freelance / Extra',
  'Reembolso',
  'Otros',
] as const;

export const CATEGORIAS_PLATAFORMAS: readonly CategoriaIngreso[] = [
  'Netflix',
  'Disney Plus',
  'Spotify',
  'HBO Max',
  'Otra Plataforma',
] as const;

export const CUENTAS_LIBRES: readonly CuentaIngreso[] = [
  'Nequi',
  'Cuenta Nu (Disponible)',
  'Bancolombia Ahorros (Disponible)',
  'Efectivo',
] as const;

export const CUENTAS_AHORRO: readonly CuentaIngreso[] = [
  'Cajita de Ahorro Nu',
  'Bolsillo Bancolombia',
] as const;

export const CUENTAS_INGRESO_ACTIVAS: readonly CuentaIngreso[] = [
  ...CUENTAS_LIBRES,
  ...CUENTAS_AHORRO,
] as const;

export const DISPONIBILIDADES_INGRESO: readonly DisponibilidadIngreso[] = [
  'Disponible para gastar',
  'Apartado para Tarjeta',
  'Ahorro / Cajita / Bolsillo',
] as const;

export function getSuggestedEstadoForMedio(medio: MedioPago): EstadoGasto {
  return medio === 'EFECTIVO / DÉBITO' ? 'Pagado' : 'Cobrado (Por Pagar)';
}

export function getDefaultDisponibilidadForCuenta(cuenta: CuentaIngreso): DisponibilidadIngreso {
  return (CUENTAS_AHORRO as readonly string[]).includes(cuenta)
    ? 'Ahorro / Cajita / Bolsillo'
    : 'Disponible para gastar';
}

export function isCuentaAhorro(cuenta: string): boolean {
  return (CUENTAS_AHORRO as readonly string[]).includes(cuenta);
}
