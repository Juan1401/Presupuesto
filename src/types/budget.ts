export type Quincena = '1ra Quincena' | '2da Quincena';
export type QuincenaFilter = 'ALL' | Quincena;

export type MedioPago =
  | 'PLATINUM BBVA'
  | 'NU CRÉDITO'
  | 'EFECTIVO / DÉBITO'
  | 'OTRO';

export type CategoriaGasto =
  | 'Suscripciones y Streaming'
  | 'Servicios y Telecom'
  | 'Salud y Gym'
  | 'Bancos / Cuotas de Manejo'
  | 'Hogar y Familia'
  | 'Mercado y Alimentación'
  | 'Restaurantes y Antojos'
  | 'Transporte y Moto'
  | 'Mascotas'
  | 'Ropa y Compras Personales'
  | 'Regalos y Salidas'
  | 'Otros / Imprevistos';

export type TipoGasto = 'Fijo' | 'Variable' | 'Cuota (Diferido)';

export type EstadoGasto = 'Pendiente' | 'Cobrado (Por Pagar)' | 'Pagado';

export type MesNombre =
  | 'Enero'
  | 'Febrero'
  | 'Marzo'
  | 'Abril'
  | 'Mayo'
  | 'Junio'
  | 'Julio'
  | 'Agosto'
  | 'Septiembre'
  | 'Octubre'
  | 'Noviembre'
  | 'Diciembre';

export type CampoIngreso = 'q1' | 'q2' | 'otros';
export type ModoIngreso = 'reemplazar' | 'sumar';

export type RubroIngreso = '1ra Quincena' | '2da Quincena' | 'Otros Ingresos';

export type CategoriaIngreso =
  | 'Salario / Nómina'
  | 'Netflix'
  | 'Disney Plus'
  | 'Spotify'
  | 'HBO Max'
  | 'Otra Plataforma'
  | 'Freelance / Extra'
  | 'Reembolso'
  | 'Otros';

export type CuentaIngreso =
  | 'Nequi'
  | 'Cuenta Nu (Disponible)'
  | 'Cajita de Ahorro Nu'
  | 'Bancolombia Ahorros (Disponible)'
  | 'Bolsillo Bancolombia'
  | 'Efectivo'
  | 'Sin asignar';

export type DisponibilidadIngreso =
  | 'Disponible para gastar'
  | 'Apartado para Tarjeta'
  | 'Ahorro / Cajita / Bolsillo';

export type AppTab = 'register' | 'summary' | 'settings';

export interface AppSettings {
  apiUrl: string;
  apiToken: string;
}

export interface IngresosMes {
  q1: number;
  q2: number;
  otros: number;
  total: number;
}

export interface ResumenCuentaIngreso {
  cuenta: CuentaIngreso | string;
  disponibilidad: DisponibilidadIngreso;
  total: number;
  count: number;
}

export interface AhorroCuentaAcumulado {
  cuenta: CuentaIngreso | string;
  total: number;
  count: number;
}

export interface AhorroCajitasResumen {
  q1: number;
  q2: number;
  otros: number;
  total: number;
  acumuladoTotal: number;
  acumuladoPorCuenta: AhorroCuentaAcumulado[];
}

export interface IngresoMovimiento {
  rowNumber: number;
  fecha: string;
  anio: number;
  mes: MesNombre;
  rubro: RubroIngreso;
  categoria: CategoriaIngreso | string;
  concepto: string;
  valor: number;
  cuenta: CuentaIngreso | string;
  disponibilidad: DisponibilidadIngreso;
}

export interface GastosQuincena {
  q1: number;
  q2: number;
  sinQuincena: number;
  total: number;
}

export interface DisponibleMes {
  q1: number;
  q2: number;
  total: number;
  paraGastarQ1?: number;
  paraGastarQ2?: number;
  paraGastarTotal?: number;
}

export interface Movimiento {
  rowNumber: number;
  fecha: string;
  quincena: Quincena | string;
  medio: MedioPago | string;
  concepto: string;
  valor: number;
  categoria: CategoriaGasto | string;
  tipo: TipoGasto | string;
  cuotas: string;
  estado: EstadoGasto;
}

export interface SaldoSinDetallar {
  rubro: RubroIngreso;
  valor: number;
}

export interface TarjetasMesAnteriorMedio {
  medio: string;
  total: number;
  count: number;
}

export interface TarjetasMesAnterior {
  anio: number;
  mes: MesNombre;
  total: number;
  count: number;
  porMedio: TarjetasMesAnteriorMedio[];
}

export interface SummaryResponse {
  ok: true;
  anio: number;
  mes: MesNombre;
  ingresos: IngresosMes;
  ingresosLibres?: IngresosMes;
  ahorroCajitas?: AhorroCajitasResumen;
  apartadoTarjeta?: IngresosMes;
  resumenCuentasMes?: ResumenCuentaIngreso[];
  ingresosDetalle?: IngresoMovimiento[];
  saldosSinDetallar?: SaldoSinDetallar[];
  gastosQuincena: GastosQuincena;
  gastosPagados?: GastosQuincena;
  enCuentaHoy?: {
    q1: number;
    q2: number;
    total: number;
  };
  tarjetasMesAnterior?: TarjetasMesAnterior;
  disponible: DisponibleMes;
  movimientos: Movimiento[];
  fijosCargados: boolean;
}

export interface PingResponse {
  ok: true;
  sheetTitle: string;
  hasIncomeLog?: boolean;
  message: string;
}

export interface AddExpensePayload {
  fecha: string;
  quincena: Quincena;
  medio: MedioPago;
  concepto: string;
  valor: number;
  categoria: CategoriaGasto;
  totalCuotas: number;
  programarFuturas: boolean;
  estado: EstadoGasto;
}

export interface AddIncomePayload {
  fecha: string;
  anio: number;
  mes: MesNombre;
  rubro: RubroIngreso;
  categoria: CategoriaIngreso;
  concepto: string;
  valor: number;
  cuenta: CuentaIngreso;
  disponibilidad: DisponibilidadIngreso;
}

export interface MoveIncomePayload {
  rowNumber: number;
  concepto: string;
  cuenta: CuentaIngreso;
  disponibilidad: DisponibilidadIngreso;
  monto?: number;
  nuevoConcepto?: string;
  fechaMovimiento?: string;
}

export interface DeleteIncomePayload {
  rowNumber: number;
  concepto: string;
}

export interface SaveIncomePayload {
  anio: number;
  mes: MesNombre;
  campo: CampoIngreso;
  modo: ModoIngreso;
  valor: number;
}

export interface UpdateStatusPayload {
  rowNumber: number;
  concepto: string;
  estado: EstadoGasto;
}

export interface MarkCardPaidPayload {
  anio: number;
  mes: MesNombre;
  medio: MedioPago;
  quincena: QuincenaFilter;
}

export interface LoadFixedExpensesPayload {
  anio: number;
  mes: MesNombre;
}

export type OfflineOperation =
  | {
      id: string;
      type: 'add';
      createdAt: string;
      payload: AddExpensePayload;
    }
  | {
      id: string;
      type: 'addIncome';
      createdAt: string;
      payload: AddIncomePayload;
    }
  | {
      id: string;
      type: 'saveIncome';
      createdAt: string;
      payload: SaveIncomePayload;
    };

export interface LocalMovementItem {
  id: string;
  kind: 'gasto' | 'ingreso';
  fecha: string;
  concepto: string;
  valor: number;
  detalle: string;
  estadoSync: 'synced' | 'queued';
  createdAt: string;
  // Metadata opcional para respaldo CSV
  quincena?: string;
  medio?: string;
  categoria?: string;
  cuotas?: string;
  estado?: string;
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info' | 'warning';
  text: string;
}
