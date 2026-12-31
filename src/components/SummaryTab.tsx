import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  ArrowUpCircle,
  Check,
  CreditCard,
  ListChecks,
  PiggyBank,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  ANIOS_DISPONIBLES,
  CATEGORIAS_PLATAFORMAS,
  MESES,
  TARJETAS_CREDITO,
} from '../constants/budget';
import type {
  EstadoGasto,
  IngresoMovimiento,
  MedioPago,
  MesNombre,
  Movimiento,
  QuincenaFilter,
  SummaryResponse,
} from '../types/budget';
import { formatCOP, formatShortDateCO } from '../utils/format';
import { ConfirmModal } from './ConfirmModal';
import { MoveIncomeModal, type MoveIncomeActionOptions } from './MoveIncomeModal';

interface SummaryTabProps {
  anio: number;
  mes: MesNombre;
  summary: SummaryResponse | null;
  cachedAt: string | null;
  loading: boolean;
  isConfigured: boolean;
  isOnline: boolean;
  onChangeAnio: (anio: number) => void;
  onChangeMes: (mes: MesNombre) => void;
  onRefresh: () => void;
  onLoadFixedExpenses: () => Promise<void>;
  onMarkCardPaid: (medio: MedioPago, quincena: QuincenaFilter) => Promise<void>;
  onUpdateStatus: (mov: Movimiento, nextEstado: EstadoGasto) => Promise<void>;
  onMoveIncome: (
    income: IngresoMovimiento,
    options: MoveIncomeActionOptions
  ) => Promise<void>;
  onDeleteIncome: (income: IngresoMovimiento) => Promise<void>;
  onImportLegacyIncomes: () => Promise<void>;
  onGoToSettings: () => void;
}

type StatusFilter = 'POR_PAGAR' | 'PENDIENTES' | 'PAGADOS' | 'TODOS';
type IncomeFilter = 'TODOS' | 'DISPONIBLES' | 'CAJITAS' | 'PLATAFORMAS';

const QUINCENA_CHIPS: ReadonlyArray<{ value: QuincenaFilter; label: string }> = [
  { value: 'ALL', label: 'Todo el mes' },
  { value: '1ra Quincena', label: '1ra Quincena' },
  { value: '2da Quincena', label: '2da Quincena' },
];

export function SummaryTab({
  anio,
  mes,
  summary,
  cachedAt,
  loading,
  isConfigured,
  isOnline,
  onChangeAnio,
  onChangeMes,
  onRefresh,
  onLoadFixedExpenses,
  onMarkCardPaid,
  onUpdateStatus,
  onMoveIncome,
  onDeleteIncome,
  onImportLegacyIncomes,
  onGoToSettings,
}: SummaryTabProps) {
  const [quincenaFilter, setQuincenaFilter] = useState<QuincenaFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('POR_PAGAR');
  const [incomeFilter, setIncomeFilter] = useState<IncomeFilter>('TODOS');
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [importingLegacy, setImportingLegacy] = useState(false);
  const [movingIncome, setMovingIncome] = useState<IngresoMovimiento | null>(null);

  const [confirmState, setConfirmState] = useState<
    | null
    | { kind: 'fixed' }
    | { kind: 'payCard'; medio: MedioPago; amount: number; count: number }
  >(null);

  // Datos seguros de ingresos libres y cajitas (retrocompatible si el Apps Script aún no se actualiza)
  const ingresosLibres = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, otros: 0, total: 0 };
    return summary.ingresosLibres ?? summary.ingresos;
  }, [summary]);

  const ahorroCajitas = useMemo(() => {
    if (!summary?.ahorroCajitas) {
      return {
        q1: 0,
        q2: 0,
        otros: 0,
        total: 0,
        acumuladoTotal: 0,
        acumuladoPorCuenta: [],
      };
    }
    return summary.ahorroCajitas;
  }, [summary]);

  const disponibleParaGastar = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, total: 0 };
    return {
      q1: summary.disponible.paraGastarQ1 ?? summary.disponible.q1,
      q2: summary.disponible.paraGastarQ2 ?? summary.disponible.q2,
      total: summary.disponible.paraGastarTotal ?? summary.disponible.total,
    };
  }, [summary]);

  // Movimientos de gastos filtrados por quincena activa
  const movimientosQuincena = useMemo(() => {
    if (!summary) return [];
    if (quincenaFilter === 'ALL') return summary.movimientos;
    return summary.movimientos.filter((m) => m.quincena === quincenaFilter);
  }, [summary, quincenaFilter]);

  // Movimientos de ingresos filtrados por quincena activa
  const ingresosDetalleQuincena = useMemo(() => {
    const list = summary?.ingresosDetalle ?? [];
    if (quincenaFilter === 'ALL') return list;
    return list.filter((inc) => inc.rubro === quincenaFilter);
  }, [summary, quincenaFilter]);

  const incomeCounts = useMemo(() => {
    let disponibles = 0;
    let cajitas = 0;
    let plataformas = 0;
    for (const inc of ingresosDetalleQuincena) {
      if (inc.disponibilidad === 'Ahorro / Cajita / Bolsillo') cajitas++;
      else disponibles++;
      if ((CATEGORIAS_PLATAFORMAS as readonly string[]).includes(inc.categoria)) {
        plataformas++;
      }
    }
    return {
      TODOS: ingresosDetalleQuincena.length,
      DISPONIBLES: disponibles,
      CAJITAS: cajitas,
      PLATAFORMAS: plataformas,
    };
  }, [ingresosDetalleQuincena]);

  const filteredIngresos = useMemo(() => {
    return ingresosDetalleQuincena.filter((inc) => {
      if (incomeFilter === 'DISPONIBLES') {
        return inc.disponibilidad !== 'Ahorro / Cajita / Bolsillo';
      }
      if (incomeFilter === 'CAJITAS') {
        return inc.disponibilidad === 'Ahorro / Cajita / Bolsillo';
      }
      if (incomeFilter === 'PLATAFORMAS') {
        return (CATEGORIAS_PLATAFORMAS as readonly string[]).includes(inc.categoria);
      }
      return true;
    });
  }, [ingresosDetalleQuincena, incomeFilter]);

  // KPIs de tarjetas y desglose por medio de pago (según quincena activa)
  const cardControl = useMemo(() => {
    let porPagarTotal = 0;
    let yaPagadoTotal = 0;

    const map = new Map<
      string,
      { medio: MedioPago; porPagar: number; porPagarCount: number; pagado: number; pendiente: number }
    >();

    for (const tc of TARJETAS_CREDITO) {
      map.set(tc, { medio: tc, porPagar: 0, porPagarCount: 0, pagado: 0, pendiente: 0 });
    }

    for (const m of movimientosQuincena) {
      if (m.estado === 'Cobrado (Por Pagar)') porPagarTotal += m.valor;
      if (m.estado === 'Pagado') yaPagadoTotal += m.valor;

      const key = m.medio as MedioPago;
      if (!map.has(key)) {
        map.set(key, { medio: key, porPagar: 0, porPagarCount: 0, pagado: 0, pendiente: 0 });
      }
      const entry = map.get(key)!;
      if (m.estado === 'Cobrado (Por Pagar)') {
        entry.porPagar += m.valor;
        entry.porPagarCount += 1;
      } else if (m.estado === 'Pagado') {
        entry.pagado += m.valor;
      } else {
        entry.pendiente += m.valor;
      }
    }

    const cards = Array.from(map.values()).filter(
      (item) =>
        (TARJETAS_CREDITO as readonly string[]).includes(item.medio) ||
        item.porPagar > 0
    );

    return { porPagarTotal, yaPagadoTotal, cards };
  }, [movimientosQuincena]);

  // Contadores por estado para los chips de gastos
  const statusCounts = useMemo(() => {
    let porPagar = 0;
    let pendientes = 0;
    let pagados = 0;
    for (const m of movimientosQuincena) {
      if (m.estado === 'Cobrado (Por Pagar)') porPagar++;
      else if (m.estado === 'Pendiente') pendientes++;
      else if (m.estado === 'Pagado') pagados++;
    }
    return {
      POR_PAGAR: porPagar,
      PENDIENTES: pendientes,
      PAGADOS: pagados,
      TODOS: movimientosQuincena.length,
    };
  }, [movimientosQuincena]);

  const filteredMovimientos = useMemo(() => {
    return movimientosQuincena.filter((m) => {
      if (statusFilter === 'POR_PAGAR') return m.estado === 'Cobrado (Por Pagar)';
      if (statusFilter === 'PENDIENTES') return m.estado === 'Pendiente';
      if (statusFilter === 'PAGADOS') return m.estado === 'Pagado';
      return true;
    });
  }, [movimientosQuincena, statusFilter]);

  const payButtonLabel =
    quincenaFilter === '1ra Quincena'
      ? 'Pagar 1raQ'
      : quincenaFilter === '2da Quincena'
        ? 'Pagar 2daQ'
        : 'Pagar mes';

  const usedPercent = useMemo(() => {
    if (!summary || ingresosLibres.total <= 0) {
      return summary && summary.gastosQuincena.total > 0 ? 100 : 0;
    }
    return Math.round((summary.gastosQuincena.total / ingresosLibres.total) * 100);
  }, [summary, ingresosLibres.total]);

  const progressBarColor =
    usedPercent >= 100
      ? 'bg-rose-500'
      : usedPercent >= 85
        ? 'bg-amber-400'
        : 'bg-teal-400';

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setModalBusy(true);
    try {
      if (confirmState.kind === 'fixed') {
        await onLoadFixedExpenses();
      } else {
        await onMarkCardPaid(confirmState.medio, quincenaFilter);
      }
      setConfirmState(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleRowStatusClick = async (mov: Movimiento, nextEstado: EstadoGasto) => {
    setBusyRow(mov.rowNumber);
    try {
      await onUpdateStatus(mov, nextEstado);
    } finally {
      setBusyRow(null);
    }
  };

  const handleMoveSubmit = async (
    income: IngresoMovimiento,
    options: MoveIncomeActionOptions
  ) => {
    setModalBusy(true);
    try {
      await onMoveIncome(income, options);
      setMovingIncome(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleDeleteSubmit = async (income: IngresoMovimiento) => {
    setModalBusy(true);
    try {
      await onDeleteIncome(income);
      setMovingIncome(null);
    } finally {
      setModalBusy(false);
    }
  };

  const cuentasMes = summary?.resumenCuentasMes ?? [];

  // Fallback cliente: si Apps Script aún no devuelve saldosSinDetallar, lo inferimos comparando Ingresos vs ingresosDetalle
  const saldosSinDetallar = useMemo(() => {
    if (!summary) return [];
    if (summary.saldosSinDetallar) return summary.saldosSinDetallar;
    const detalle = summary.ingresosDetalle ?? [];
    const hasQ1 = detalle.some((i) => i.rubro === '1ra Quincena');
    const hasQ2 = detalle.some((i) => i.rubro === '2da Quincena');
    const hasOtros = detalle.some((i) => i.rubro === 'Otros Ingresos');
    const missing: Array<{ rubro: string; valor: number }> = [];
    if (summary.ingresos.q1 > 0 && !hasQ1) {
      missing.push({ rubro: '1ra Quincena', valor: summary.ingresos.q1 });
    }
    if (summary.ingresos.q2 > 0 && !hasQ2) {
      missing.push({ rubro: '2da Quincena', valor: summary.ingresos.q2 });
    }
    if (summary.ingresos.otros > 0 && !hasOtros) {
      missing.push({ rubro: 'Otros Ingresos', valor: summary.ingresos.otros });
    }
    return missing;
  }, [summary]);

  const totalSinDetallar = useMemo(
    () => saldosSinDetallar.reduce((acc, s) => acc + s.valor, 0),
    [saldosSinDetallar]
  );

  const handleImportLegacyClick = async () => {
    setImportingLegacy(true);
    try {
      await onImportLegacyIncomes();
    } finally {
      setImportingLegacy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra superior compacta: Año, Mes, Actualizar + Quincena */}
      <div className="space-y-2.5 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-3">
        <div className="flex items-center gap-2">
          <select
            aria-label="Seleccionar año"
            value={anio}
            onChange={(e) => onChangeAnio(Number(e.target.value))}
            className="min-h-[44px] w-24 shrink-0 rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 text-sm font-semibold text-slate-100 focus:border-teal-400 focus:outline-none"
          >
            {ANIOS_DISPONIBLES.map((a) => (
              <option key={a} value={a} className="bg-slate-900">
                {a}
              </option>
            ))}
          </select>

          <select
            aria-label="Seleccionar mes"
            value={mes}
            onChange={(e) => onChangeMes(e.target.value as MesNombre)}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-950 px-3 text-sm font-semibold text-slate-100 focus:border-teal-400 focus:outline-none"
          >
            {MESES.map((m) => (
              <option key={m} value={m} className="bg-slate-900">
                {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loading || !isConfigured}
            onClick={onRefresh}
            aria-label="Actualizar resumen"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-teal-500/20 px-3.5 text-xs font-semibold text-teal-200 ring-1 ring-teal-500/40 transition hover:bg-teal-500/30 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden xs:inline sm:inline">Actualizar</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {QUINCENA_CHIPS.map((chip) => {
            const active = quincenaFilter === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => setQuincenaFilter(chip.value)}
                className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold transition ${
                  active
                    ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {!isConfigured ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center">
          <Wallet className="mx-auto h-9 w-9 text-teal-400/80" />
          <h2 className="mt-3 text-base font-semibold text-slate-100">Conecta tu Google Sheet</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Ingresa la URL del Web App (`/exec`) y tu PIN secreto en Ajustes para consultar el resumen mensual y gestionar pagos.
          </p>
          <button
            type="button"
            onClick={onGoToSettings}
            className="mt-4 min-h-[44px] rounded-xl bg-teal-500 px-5 text-sm font-semibold text-slate-950 hover:bg-teal-400"
          >
            Configurar ahora
          </button>
        </div>
      ) : loading && !summary ? (
        <div className="space-y-3">
          <div className="h-48 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
          <div className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
          <div className="h-40 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
        </div>
      ) : !summary ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
          No hay datos cargados para {mes} {anio}. Pulsa <strong>Actualizar</strong> cuando tengas conexión.
        </div>
      ) : (
        <>
          {cachedAt && !isOnline && (
            <p className="px-1 text-right text-[11px] text-amber-300/90">
              Vista desde caché local ({new Date(cachedAt).toLocaleString('es-CO')})
            </p>
          )}

          {/* Tarjeta Hero de Presupuesto: Disponible PARA GASTAR (solo cuentas libres) */}
          <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/50 p-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Disponible para gastar
                </p>
                <p className="text-[11px] text-slate-400">
                  Ingresos libres - Gastos ({mes} {anio})
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  usedPercent >= 100
                    ? 'bg-rose-500/20 text-rose-300'
                    : usedPercent >= 85
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-teal-500/20 text-teal-300'
                }`}
              >
                {usedPercent}% usado
              </span>
            </div>

            <p
              className={`mt-2 text-3xl font-extrabold tracking-tight ${
                disponibleParaGastar.total < 0 ? 'text-rose-400' : 'text-slate-50'
              }`}
            >
              {formatCOP(disponibleParaGastar.total)}
            </p>

            {/* Barra de progreso % usado sobre ingresos libres */}
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-500 ${progressBarColor}`}
                style={{ width: `${Math.min(100, Math.max(0, usedPercent))}%` }}
              />
            </div>

            {/* Totales Ingresos libres vs Cajitas vs Gastos */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-y-1 text-xs">
              <div>
                <span className="text-slate-400">Libres: </span>
                <span className="font-semibold text-emerald-300">
                  {formatCOP(ingresosLibres.total)}
                </span>
                {ahorroCajitas.total > 0 && (
                  <span className="ml-1.5 rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300">
                    +{formatCOP(ahorroCajitas.total)} cajitas
                  </span>
                )}
              </div>
              <div>
                <span className="text-slate-400">Gastos: </span>
                <span className="font-semibold text-slate-100">
                  {formatCOP(summary.gastosQuincena.total)}
                </span>
              </div>
            </div>

            {/* Sub-tarjetas 1ra Quincena vs 2da Quincena */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setQuincenaFilter(quincenaFilter === '1ra Quincena' ? 'ALL' : '1ra Quincena')
                }
                className={`rounded-xl border p-3 text-left transition ${
                  quincenaFilter === '1ra Quincena'
                    ? 'border-teal-400 bg-teal-500/15 ring-2 ring-teal-400/25'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-300">
                  1ra Quincena
                </p>
                <p
                  className={`mt-1 text-lg font-bold ${
                    disponibleParaGastar.q1 < 0 ? 'text-rose-400' : 'text-slate-50'
                  }`}
                >
                  {formatCOP(disponibleParaGastar.q1)}
                </p>
                <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-400">
                  <p className="flex justify-between">
                    <span>Libre:</span>
                    <span className="text-emerald-300">{formatCOP(ingresosLibres.q1)}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Gas:</span>
                    <span className="text-slate-200">{formatCOP(summary.gastosQuincena.q1)}</span>
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setQuincenaFilter(quincenaFilter === '2da Quincena' ? 'ALL' : '2da Quincena')
                }
                className={`rounded-xl border p-3 text-left transition ${
                  quincenaFilter === '2da Quincena'
                    ? 'border-teal-400 bg-teal-500/15 ring-2 ring-teal-400/25'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-300">
                  2da Quincena
                </p>
                <p
                  className={`mt-1 text-lg font-bold ${
                    disponibleParaGastar.q2 < 0 ? 'text-rose-400' : 'text-slate-50'
                  }`}
                >
                  {formatCOP(disponibleParaGastar.q2)}
                </p>
                <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-400">
                  <p className="flex justify-between">
                    <span>Libre:</span>
                    <span className="text-emerald-300">{formatCOP(ingresosLibres.q2)}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Gas:</span>
                    <span className="text-slate-200">{formatCOP(summary.gastosQuincena.q2)}</span>
                  </p>
                </div>
              </button>
            </div>

            {summary.gastosQuincena.sinQuincena > 0 && (
              <p className="mt-2.5 text-[11px] text-slate-400">
                * Incluye {formatCOP(summary.gastosQuincena.sinQuincena)} en gastos sin quincena asignada.
              </p>
            )}
          </section>

          {/* Tarjeta dedicada: Cajitas, Bolsillos y Ubicación de Ingresos */}
          <section className="space-y-3 rounded-2xl border border-violet-500/25 bg-gradient-to-br from-slate-900 via-slate-900 to-violet-950/35 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <PiggyBank className="h-4 w-4 text-violet-300" />
                Cajitas, Bolsillos y Cuentas
              </h2>
              <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                {mes} {anio}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-violet-500/30 bg-violet-950/35 p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-violet-300">
                  Cajitas / Bolsillos ({mes})
                </p>
                <p className="mt-1 text-xl font-bold text-violet-200">
                  {formatCOP(ahorroCajitas.total)}
                </p>
                {ahorroCajitas.acumuladoTotal > 0 && (
                  <p className="mt-1 text-[10px] text-violet-300/80">
                    Acumulado total: {formatCOP(ahorroCajitas.acumuladoTotal)}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/25 p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-300">
                  Ingresos Libres ({mes})
                </p>
                <p className="mt-1 text-xl font-bold text-emerald-200">
                  {formatCOP(ingresosLibres.total)}
                </p>
                <p className="mt-1 text-[10px] text-slate-400">
                  Total mes: {formatCOP(summary.ingresos.total)}
                </p>
              </div>
            </div>

            {cuentasMes.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-400">
                  Distribución por cuenta en {mes}:
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {cuentasMes.map((c) => {
                    const isAhorro = c.disponibilidad === 'Ahorro / Cajita / Bolsillo';
                    return (
                      <div
                        key={`${c.cuenta}-${c.disponibilidad}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/75 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-100">
                            {c.cuenta}
                          </p>
                          <p
                            className={`text-[10px] ${
                              isAhorro ? 'text-violet-300' : 'text-emerald-300'
                            }`}
                          >
                            {isAhorro ? 'Cajita / Bolsillo' : 'Disponible'} · {c.count}{' '}
                            {c.count === 1 ? 'mov.' : 'movs.'}
                          </p>
                        </div>
                        <p
                          className={`shrink-0 text-xs font-bold ${
                            isAhorro ? 'text-violet-200' : 'text-emerald-200'
                          }`}
                        >
                          {formatCOP(c.total)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
                {summary.ingresos.total > 0
                  ? 'Este mes tiene ingresos globales en la hoja Ingresos. Al registrar tu próximo ingreso detallado aquí, se conservará ese saldo y podrás ver y mover cada peso entre Nequi, Nu, Cajitas y Bancolombia.'
                  : 'Registra tus ingresos (nómina, Netflix, Disney+, Spotify...) en la pestaña Registrar para ver cuánto tienes en Nequi, Nu, Bancolombia y tus Cajitas/Bolsillos.'}
              </p>
            )}

            {ahorroCajitas.acumuladoPorCuenta.length > 0 && (
              <div className="border-t border-slate-800/80 pt-2.5">
                <p className="text-[11px] font-medium text-violet-300/90">
                  Acumulado histórico en Cajitas y Bolsillos:
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ahorroCajitas.acumuladoPorCuenta.map((item) => (
                    <span
                      key={item.cuenta}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-semibold text-violet-200"
                    >
                      <span>{item.cuenta}:</span>
                      <span>{formatCOP(item.total)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Acción rápida de Gastos Fijos */}
          {!summary.fijosCargados && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-teal-500/30 bg-teal-950/35 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                <div>
                  <p className="text-xs font-semibold text-teal-100">
                    Gastos fijos sin cargar en {mes} {anio}
                  </p>
                  <p className="text-[11px] text-slate-300">
                    Inserta automáticamente la plantilla mensual de Configuración sin duplicar registros.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => setConfirmState({ kind: 'fixed' })}
                className="min-h-[44px] shrink-0 rounded-xl bg-teal-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-teal-400 disabled:opacity-50"
              >
                Cargar gastos fijos de {mes} {anio}
              </button>
            </div>
          )}

          {/* Control de Tarjetas (filtrado por la quincena activa) */}
          <section className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <CreditCard className="h-4 w-4 text-teal-400" />
                Control de Tarjetas
              </h2>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                {quincenaFilter === 'ALL' ? 'Todo el mes' : quincenaFilter}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-amber-500/25 bg-amber-950/25 p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-amber-300">
                  Por Pagar
                </p>
                <p className="mt-1 text-xl font-bold text-amber-300">
                  {formatCOP(cardControl.porPagarTotal)}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/25 p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-300">
                  Ya Pagado
                </p>
                <p className="mt-1 text-xl font-bold text-emerald-300">
                  {formatCOP(cardControl.yaPagadoTotal)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {cardControl.cards.map((card) => (
                <div
                  key={card.medio}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-100">
                      {card.medio}
                    </p>
                    <p className="mt-0.5 text-xs">
                      <span className="text-slate-400">Por pagar: </span>
                      <span
                        className={`font-bold ${
                          card.porPagar > 0 ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      >
                        {formatCOP(card.porPagar)}
                      </span>
                      {card.porPagarCount > 0 && (
                        <span className="ml-1 text-[11px] text-slate-400">
                          ({card.porPagarCount})
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Pagado: {formatCOP(card.pagado)} · Pendiente: {formatCOP(card.pendiente)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!isOnline || card.porPagar <= 0}
                    onClick={() =>
                      setConfirmState({
                        kind: 'payCard',
                        medio: card.medio,
                        amount: card.porPagar,
                        count: card.porPagarCount,
                      })
                    }
                    className="min-h-[44px] shrink-0 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    {payButtonLabel}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Detalle de Ingresos del Mes (con botón Mover cuenta / Cajita) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <ArrowUpCircle className="h-4 w-4 text-emerald-400" />
                Detalle de Ingresos
              </h2>
              <span className="text-xs text-slate-400">
                {filteredIngresos.length} mostrados
              </span>
            </div>

            {saldosSinDetallar.length > 0 && (
              <div className="space-y-2.5 rounded-2xl border border-amber-500/35 bg-amber-950/30 p-3.5">
                <div className="text-xs text-amber-100">
                  <p className="font-semibold">
                    Tienes ingresos previos sin detallar en {mes} {anio}:
                  </p>
                  <p className="mt-1 text-amber-200/90">
                    {saldosSinDetallar
                      .map((s) => `${s.rubro} (${formatCOP(s.valor)})`)
                      .join(' · ')}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    Impórtalos a Detalle de Ingresos para asignarlos a tu cuenta o mover una parte (ej. $200.000) a una Cajita/Bolsillo.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isOnline || importingLegacy}
                  onClick={() => void handleImportLegacyClick()}
                  className="min-h-[44px] w-full rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                >
                  {importingLegacy
                    ? 'Importando...'
                    : `Importar a Detalle de Ingresos (${formatCOP(totalSinDetallar)})`}
                </button>
              </div>
            )}

            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'DISPONIBLES', label: 'Libres' },
                  { id: 'CAJITAS', label: 'Cajitas' },
                  { id: 'PLATAFORMAS', label: 'Cuentas' },
                ] as const
              ).map((tab) => {
                const active = incomeFilter === tab.id;
                const count = incomeCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setIncomeFilter(tab.id)}
                    className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span className="text-[10px] opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>

            {filteredIngresos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-5 text-center text-xs text-slate-400">
                No hay ingresos detallados en esta vista para {mes} {anio}.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filteredIngresos.map((inc) => {
                  const isAhorro = inc.disponibilidad === 'Ahorro / Cajita / Bolsillo';
                  return (
                    <li
                      key={`${inc.rowNumber}-${inc.concepto}`}
                      className="rounded-2xl border border-slate-800/90 bg-slate-900/85 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-100">
                              {inc.concepto}
                            </p>
                            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              {inc.categoria}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            {formatShortDateCO(inc.fecha)} · {inc.rubro}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                isAhorro
                                  ? 'border-violet-500/35 bg-violet-500/15 text-violet-200'
                                  : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                              }`}
                            >
                              {inc.cuenta}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {isAhorro ? 'En Cajita / Bolsillo' : 'Disponible para gastar'}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="text-base font-bold text-emerald-300">
                            +{formatCOP(inc.valor)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex justify-end border-t border-slate-800/80 pt-2.5">
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => setMovingIncome(inc)}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3.5 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          {isAhorro ? 'Mover / Liberar' : 'Mover a Cajita / Cuenta'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Lista de Movimientos de Gastos */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <ListChecks className="h-4 w-4 text-teal-400" />
                Movimientos de Gastos
              </h2>
              <span className="text-xs text-slate-400">
                {filteredMovimientos.length} mostrados
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'POR_PAGAR', label: 'Por Pagar' },
                  { id: 'PENDIENTES', label: 'Pendientes' },
                  { id: 'PAGADOS', label: 'Pagados' },
                  { id: 'TODOS', label: 'Todos' },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                const count = statusCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span className="text-[10px] opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>

            {filteredMovimientos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
                No hay movimientos en esta vista.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filteredMovimientos.map((mov) => {
                  const isBusy = busyRow === mov.rowNumber;
                  const badgeClass =
                    mov.estado === 'Pagado'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : mov.estado === 'Cobrado (Por Pagar)'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-sky-500/15 text-sky-300 border-sky-500/30';

                  return (
                    <li
                      key={`${mov.rowNumber}-${mov.concepto}`}
                      className="rounded-2xl border border-slate-800/90 bg-slate-900/85 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-100">
                              {mov.concepto}
                            </p>
                            {mov.cuotas && mov.cuotas !== '1/1' && (
                              <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-teal-300">
                                {mov.cuotas}
                              </span>
                            )}
                            {mov.tipo === 'Fijo' && (
                              <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                Fijo
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            {formatShortDateCO(mov.fecha)} · {mov.medio} · {mov.quincena}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{mov.categoria}</p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="text-base font-bold text-slate-50">
                            {formatCOP(mov.valor)}
                          </p>
                          <span
                            className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                          >
                            {mov.estado}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex justify-end border-t border-slate-800/80 pt-2.5">
                        {mov.estado === 'Cobrado (Por Pagar)' && (
                          <button
                            type="button"
                            disabled={!isOnline || isBusy}
                            onClick={() => handleRowStatusClick(mov, 'Pagado')}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                            {isBusy ? 'Actualizando...' : 'Marcar Pagado'}
                          </button>
                        )}

                        {mov.estado === 'Pendiente' && (
                          <button
                            type="button"
                            disabled={!isOnline || isBusy}
                            onClick={() => handleRowStatusClick(mov, 'Cobrado (Por Pagar)')}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                          >
                            <CreditCard className="h-4 w-4" />
                            {isBusy ? 'Actualizando...' : 'Ya cobrado'}
                          </button>
                        )}

                        {mov.estado === 'Pagado' && (
                          <button
                            type="button"
                            disabled={!isOnline || isBusy}
                            onClick={() => handleRowStatusClick(mov, 'Cobrado (Por Pagar)')}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {isBusy ? 'Actualizando...' : '↩ Deshacer'}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Modal para mover o eliminar ingreso */}
      <MoveIncomeModal
        income={movingIncome}
        busy={modalBusy}
        onClose={() => !modalBusy && setMovingIncome(null)}
        onMove={handleMoveSubmit}
        onDelete={handleDeleteSubmit}
      />

      {/* Modal de confirmación */}
      <ConfirmModal
        open={confirmState !== null}
        busy={modalBusy}
        tone={confirmState?.kind === 'payCard' ? 'emerald' : 'teal'}
        title={
          confirmState?.kind === 'fixed'
            ? `Cargar gastos fijos de ${mes} ${anio}`
            : confirmState?.kind === 'payCard'
              ? `Pagar ${confirmState.medio}`
              : ''
        }
        description={
          confirmState?.kind === 'fixed'
            ? `Se leerá la plantilla de Configuración e insertarán los gastos fijos en Registro_Gastos para ${mes} ${anio} con estado "Pendiente" (se omitirán automáticamente los ya existentes).`
            : confirmState?.kind === 'payCard'
              ? `Se marcarán como "Pagado" ${confirmState.count} ${
                  confirmState.count === 1 ? 'movimiento' : 'movimientos'
                } en estado "Cobrado (Por Pagar)" de ${confirmState.medio} por un total de ${formatCOP(
                  confirmState.amount
                )} (${quincenaFilter === 'ALL' ? `todo ${mes}` : `${quincenaFilter} de ${mes}`}).`
              : ''
        }
        confirmLabel={
          confirmState?.kind === 'fixed' ? 'Cargar fijos' : 'Confirmar pago'
        }
        onCancel={() => !modalBusy && setConfirmState(null)}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
