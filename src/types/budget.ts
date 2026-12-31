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

export interface SummaryResponse {
  ok: true;
  anio: number;
  mes: MesNombre;
  ingresos: IngresosMes;
  gastosQuincena: GastosQuincena;
  disponible: DisponibleMes;
  movimientos: Movimiento[];
  fijosCargados: boolean;
}

export interface PingResponse {
  ok: true;
  sheetTitle: string;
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
