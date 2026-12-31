import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowRightLeft,
  Check,
  CreditCard,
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
import { SavingsBreakdownModal } from './SavingsBreakdownModal';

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

type SummarySubTab = 'balance' | 'tarjetas' | 'ingresos';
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
  const [subTab, setSubTab] = useState<SummarySubTab>('balance');
  const [quincenaFilter, setQuincenaFilter] = useState<QuincenaFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('POR_PAGAR');
  const [incomeFilter, setIncomeFilter] = useState<IncomeFilter>('TODOS');
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [importingLegacy, setImportingLegacy] = useState(false);
  const [movingIncome, setMovingIncome] = useState<IngresoMovimiento | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const [confirmState, setConfirmState] = useState<
    | null
    | { kind: 'fixed' }
    | { kind: 'payCard'; medio: MedioPago; amount: number; count: number }
  >(null);

  // Apartado para Tarjeta (cliente fallback si Apps Script aún no devuelve apartadoTarjeta)
  const apartadoTarjeta = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, otros: 0, total: 0 };
    if (summary.apartadoTarjeta) return summary.apartadoTarjeta;
    let q1 = 0;
    let q2 = 0;
    let otros = 0;
    for (const inc of summary.ingresosDetalle ?? []) {
      if (inc.disponibilidad !== 'Apartado para Tarjeta') continue;
      if (inc.rubro === '1ra Quincena') q1 += inc.valor;
      else if (inc.rubro === '2da Quincena') q2 += inc.valor;
      else otros += inc.valor;
    }
    return { q1, q2, otros, total: q1 + q2 + otros };
  }, [summary]);

  // Ingresos libres REALES en cuenta (excluyen Cajitas/Bolsillos Y Apartado para Tarjeta)
  const ingresosLibres = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, otros: 0, total: 0 };
    if (summary.apartadoTarjeta && summary.ingresosLibres) {
      return summary.ingresosLibres;
    }
    const base = summary.ingresosLibres ?? summary.ingresos;
    return {
      q1: base.q1 - apartadoTarjeta.q1,
      q2: base.q2 - apartadoTarjeta.q2,
      otros: base.otros - apartadoTarjeta.otros,
      total: base.total - apartadoTarjeta.total,
    };
  }, [summary, apartadoTarjeta]);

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

  // Neto tras tarjetas (NO resta Apartado para Tarjeta dos veces)
  const disponibleParaGastar = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, total: 0 };
    if (summary.apartadoTarjeta) {
      return {
        q1: summary.disponible.paraGastarQ1 ?? summary.disponible.q1,
        q2: summary.disponible.paraGastarQ2 ?? summary.disponible.q2,
        total: summary.disponible.paraGastarTotal ?? summary.disponible.total,
      };
    }
    return {
      q1: (ingresosLibres.q1 + apartadoTarjeta.q1) - summary.gastosQuincena.q1,
      q2: (ingresosLibres.q2 + apartadoTarjeta.q2) - summary.gastosQuincena.q2,
      total: (ingresosLibres.total + apartadoTarjeta.total) - summary.gastosQuincena.total,
    };
  }, [summary, ingresosLibres, apartadoTarjeta]);

  // Gastos Ya Pagados y Saldo "En Cuenta Hoy" (con fallback cliente)
  const gastosPagados = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, sinQuincena: 0, total: 0 };
    if (summary.gastosPagados) return summary.gastosPagados;
    let q1 = 0;
    let q2 = 0;
    let sinQuincena = 0;
    for (const m of summary.movimientos) {
      if (m.estado !== 'Pagado') continue;
      if (m.quincena === '1ra Quincena') q1 += m.valor;
      else if (m.quincena === '2da Quincena') q2 += m.valor;
      else sinQuincena += m.valor;
    }
    return { q1, q2, sinQuincena, total: q1 + q2 + sinQuincena };
  }, [summary]);

  const enCuentaHoy = useMemo(() => {
    if (!summary) return { q1: 0, q2: 0, total: 0 };
    if (summary.apartadoTarjeta && summary.enCuentaHoy) return summary.enCuentaHoy;
    return {
      q1: ingresosLibres.q1 - gastosPagados.q1,
      q2: ingresosLibres.q2 - gastosPagados.q2,
      total: ingresosLibres.total - gastosPagados.total,
    };
  }, [summary, ingresosLibres, gastosPagados]);

  // Totales de tarjetas "Cobrado (Por Pagar)" de todo el mes (para badge y Hero)
  const porPagarMes = useMemo(() => {
    if (!summary) return { total: 0, count: 0 };
    let total = 0;
    let count = 0;
    for (const m of summary.movimientos) {
      if (m.estado === 'Cobrado (Por Pagar)') {
        total += m.valor;
        count++;
      }
    }
    return { total, count };
  }, [summary]);

  // Movimientos de gastos filtrados por quincena activa (sub-pestaña Tarjetas)
  const movimientosQuincena = useMemo(() => {
    if (!summary) return [];
    if (quincenaFilter === 'ALL') return summary.movimientos;
    return summary.movimientos.filter((m) => m.quincena === quincenaFilter);
  }, [summary, quincenaFilter]);

  const ingresosDetalle = summary?.ingresosDetalle ?? [];

  const incomeCounts = useMemo(() => {
    let disponibles = 0;
    let cajitas = 0;
    let plataformas = 0;
    for (const inc of ingresosDetalle) {
      if (
        inc.disponibilidad === 'Ahorro / Cajita / Bolsillo' ||
        inc.disponibilidad === 'Apartado para Tarjeta'
      ) {
        cajitas++;
      } else {
        disponibles++;
      }
      if ((CATEGORIAS_PLATAFORMAS as readonly string[]).includes(inc.categoria)) {
        plataformas++;
      }
    }
    return {
      TODOS: ingresosDetalle.length,
      DISPONIBLES: disponibles,
      CAJITAS: cajitas,
      PLATAFORMAS: plataformas,
    };
  }, [ingresosDetalle]);

  const filteredIngresos = useMemo(() => {
    return ingresosDetalle.filter((inc) => {
      if (incomeFilter === 'DISPONIBLES') {
        return inc.disponibilidad === 'Disponible para gastar';
      }
      if (incomeFilter === 'CAJITAS') {
        return (
          inc.disponibilidad === 'Ahorro / Cajita / Bolsillo' ||
          inc.disponibilidad === 'Apartado para Tarjeta'
        );
      }
      if (incomeFilter === 'PLATAFORMAS') {
        return (CATEGORIAS_PLATAFORMAS as readonly string[]).includes(inc.categoria);
      }
      return true;
    });
  }, [ingresosDetalle, incomeFilter]);

  // Control de tarjetas filtrado por quincena activa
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

  // Barra dual sobre ingresos libres + apartado tarjeta: Ya Pagado (teal) + Falta cubrir Tarjetas (ámbar)
  const faltaCubrirTarjeta = Math.max(0, porPagarMes.total - apartadoTarjeta.total);

  const barPercents = useMemo(() => {
    const baseIngresos = ingresosLibres.total;
    if (baseIngresos <= 0) {
      return {
        paidPct: gastosPagados.total > 0 ? 100 : 0,
        cardPct: gastosPagados.total > 0 ? 0 : faltaCubrirTarjeta > 0 ? 100 : 0,
      };
    }
    const rawPaid = (gastosPagados.total / baseIngresos) * 100;
    const rawCard = (faltaCubrirTarjeta / baseIngresos) * 100;
    const paidPct = Math.min(100, Math.max(0, rawPaid));
    const cardPct = Math.min(100 - paidPct, Math.max(0, rawCard));
    return { paidPct, cardPct };
  }, [ingresosLibres.total, gastosPagados.total, faltaCubrirTarjeta]);

  const cuentasMes = summary?.resumenCuentasMes ?? [];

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

  const prevCards = summary?.tarjetasMesAnterior;
  const showPrevCardsAlert = Boolean(prevCards && prevCards.total > 0);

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

  const handleImportLegacyClick = async () => {
    setImportingLegacy(true);
    try {
      await onImportLegacyIncomes();
    } finally {
      setImportingLegacy(false);
    }
  };

  const openTarjetasForQuincena = (q: QuincenaFilter) => {
    setQuincenaFilter(q);
    setSubTab('tarjetas');
  };

  const handleJumpToPrevCards = () => {
    if (!prevCards) return;
    onChangeAnio(prevCards.anio);
    onChangeMes(prevCards.mes);
    setQuincenaFilter('ALL');
    setStatusFilter('POR_PAGAR');
    setSubTab('tarjetas');
  };

  return (
    <div className="space-y-4">
      {/* Encabezado compacto: Selector Año/Mes/Actualizar + 3 sub-pestañas */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <select
            aria-label="Seleccionar año"
            value={anio}
            onChange={(e) => onChangeAnio(Number(e.target.value))}
            className="min-h-[44px] w-[88px] shrink-0 rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-sm font-semibold text-slate-100 focus:border-teal-400 focus:outline-none"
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
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 text-sm font-semibold text-slate-100 focus:border-teal-400 focus:outline-none"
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
            title="Actualizar resumen"
            className="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-teal-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Sub-pestañas segmentadas */}
        <div
          role="tablist"
          aria-label="Vistas del resumen"
          className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'balance'}
            onClick={() => setSubTab('balance')}
            className={`min-h-[40px] rounded-xl px-2 text-xs font-semibold transition ${
              subTab === 'balance'
                ? 'bg-slate-800 text-slate-50 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Balance
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'tarjetas'}
            onClick={() => setSubTab('tarjetas')}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition ${
              subTab === 'tarjetas'
                ? 'bg-slate-800 text-slate-50 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Tarjetas</span>
            {porPagarMes.count > 0 && (
              <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                {porPagarMes.count}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'ingresos'}
            onClick={() => setSubTab('ingresos')}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition ${
              subTab === 'ingresos'
                ? 'bg-slate-800 text-slate-50 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Ingresos</span>
            {saldosSinDetallar.length > 0 && (
              <span
                aria-label="Saldos previos por importar"
                className="h-2 w-2 rounded-full bg-amber-400"
              />
            )}
          </button>
        </div>
      </div>

      {!isConfigured ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center">
          <Wallet className="mx-auto h-9 w-9 text-teal-400/80" />
          <h2 className="mt-3 text-base font-semibold text-slate-100">Conecta tu Google Sheet</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Ingresa la URL del Web App (`/exec`) y tu PIN secreto en Ajustes para consultar el resumen mensual.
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
          <div className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
            <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
          </div>
          <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
        </div>
      ) : !summary ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
          No hay datos cargados para {mes} {anio}. Pulsa el botón de actualizar cuando tengas conexión.
        </div>
      ) : (
        <>
          {cachedAt && !isOnline && (
            <p className="px-1 text-right text-[11px] text-amber-300/90">
              Caché local ({new Date(cachedAt).toLocaleString('es-CO')})
            </p>
          )}

          {/* ==================== SUB-PESTAÑA 1: BALANCE ==================== */}
          {subTab === 'balance' && (
            <div className="space-y-3.5">
              {/* Aviso compacto de tarjetas pendientes del mes anterior */}
              {showPrevCardsAlert && prevCards && (
                <button
                  type="button"
                  onClick={handleJumpToPrevCards}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-950/30 px-3.5 py-3 text-left transition hover:bg-amber-950/45"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-amber-100">
                        Tarjetas pendientes de {prevCards.mes} {prevCards.anio}:{' '}
                        <span className="text-amber-300">{formatCOP(prevCards.total)}</span>
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-amber-200/80">
                        {prevCards.porMedio
                          .map((pm) => `${pm.medio}: ${formatCOP(pm.total)}`)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                    Ver
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </button>
              )}

              {/* Tarjeta Hero limpia: DISPONIBLE EN CUENTA */}
              <section className="rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/40 p-5 shadow-xl">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-teal-300/90">
                      Disponible en Cuenta
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Cuenta libre − Ya pagados
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-800/90 px-2.5 py-1 text-[11px] font-medium text-slate-300">
                    {mes} {anio}
                  </span>
                </div>

                <p
                  className={`mt-2.5 text-4xl font-extrabold tracking-tight ${
                    enCuentaHoy.total < 0 ? 'text-rose-400' : 'text-slate-50'
                  }`}
                >
                  {formatCOP(enCuentaHoy.total)}
                </p>

                {/* Barra dual minimalista: Pagado (teal) + Falta cubrir Tarjetas (ámbar) */}
                <div className="mt-4">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    {barPercents.paidPct > 0 && (
                      <div
                        className="h-full bg-teal-400 transition-all duration-500"
                        style={{ width: `${barPercents.paidPct}%` }}
                      />
                    )}
                    {barPercents.cardPct > 0 && (
                      <div
                        className="h-full bg-amber-400 transition-all duration-500"
                        style={{ width: `${barPercents.cardPct}%` }}
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
                      Pagado {Math.round(barPercents.paidPct)}%
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                      {apartadoTarjeta.total > 0 ? 'Falta tarjeta' : 'Tarjetas'}{' '}
                      {Math.round(barPercents.cardPct)}%
                    </span>
                  </div>
                </div>

                {/* Fila táctil cuando hay dinero apartado específicamente para pagar tarjeta */}
                {apartadoTarjeta.total > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBreakdown(true)}
                    className="mt-3.5 flex w-full items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-950/25 px-3 py-2 text-left transition hover:bg-amber-950/40"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-amber-200">
                        Apartado Pago Tarjeta
                      </p>
                      <p className="text-[10px] text-amber-200/70">
                        No disponible para gastar · Ver desglose
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-300">
                      {formatCOP(apartadoTarjeta.total)}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </button>
                )}

                {/* Pie limpio con 2 métricas clave */}
                <div className="mt-4 grid grid-cols-2 divide-x divide-slate-800 border-t border-slate-800/90 pt-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('POR_PAGAR');
                      setQuincenaFilter('ALL');
                      setSubTab('tarjetas');
                    }}
                    className="pr-3 text-left transition hover:opacity-85"
                  >
                    <p className="text-[11px] text-slate-400">Tarjetas por pagar</p>
                    <p
                      className={`mt-0.5 text-base font-bold ${
                        porPagarMes.total > 0 ? 'text-amber-300' : 'text-slate-300'
                      }`}
                    >
                      {formatCOP(porPagarMes.total)}
                    </p>
                    {apartadoTarjeta.total > 0 && porPagarMes.total > 0 && (
                      <p className="mt-0.5 text-[10px] text-amber-300/80">
                        {faltaCubrirTarjeta > 0
                          ? `Faltan ${formatCOP(faltaCubrirTarjeta)}`
                          : 'Cubierto por apartado'}
                      </p>
                    )}
                  </button>

                  <div className="pl-3.5 text-right">
                    <p className="text-[11px] text-slate-400">Neto tras tarjetas</p>
                    <p
                      className={`mt-0.5 text-base font-bold ${
                        disponibleParaGastar.total < 0 ? 'text-rose-400' : 'text-teal-300'
                      }`}
                    >
                      {formatCOP(disponibleParaGastar.total)}
                    </p>
                  </div>
                </div>
              </section>

              {/* 2 tarjetas compactas de acceso rápido */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setShowBreakdown(true)}
                  className="rounded-2xl border border-slate-800/90 bg-slate-900/80 p-3.5 text-left transition hover:border-violet-500/40"
                >
                  <div className="flex items-center justify-between text-violet-300">
                    <PiggyBank className="h-4 w-4" />
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </div>
                  <p className="mt-2 text-[11px] font-medium text-slate-400">
                    Cajitas y Bolsillos
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-violet-200">
                    {formatCOP(ahorroCajitas.total)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-violet-300/75">
                    {ahorroCajitas.acumuladoTotal > 0
                      ? `Acum. ${formatCOP(ahorroCajitas.acumuladoTotal)} · Ver`
                      : 'Toca para ver desglose'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('PAGADOS');
                    setQuincenaFilter('ALL');
                    setSubTab('tarjetas');
                  }}
                  className="rounded-2xl border border-slate-800/90 bg-slate-900/80 p-3.5 text-left transition hover:border-emerald-500/40"
                >
                  <div className="flex items-center justify-between text-emerald-300">
                    <Check className="h-4 w-4" />
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </div>
                  <p className="mt-2 text-[11px] font-medium text-slate-400">Ya Pagado</p>
                  <p className="mt-0.5 text-lg font-bold text-emerald-200">
                    {formatCOP(gastosPagados.total)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    de {formatCOP(ingresosLibres.total)} libres
                  </p>
                </button>
              </div>

              {/* Fila compacta de Quincenas */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => openTarjetasForQuincena('1ra Quincena')}
                  className="rounded-2xl border border-slate-800/80 bg-slate-900/60 px-3.5 py-3 text-left transition hover:border-slate-700"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    1ra Quincena
                  </p>
                  <p
                    className={`mt-1 text-base font-bold ${
                      enCuentaHoy.q1 < 0 ? 'text-rose-400' : 'text-slate-100'
                    }`}
                  >
                    {formatCOP(enCuentaHoy.q1)}
                  </p>
                  <p className="mt-1 truncate text-[10px] text-slate-400">
                    Lib {formatCOP(ingresosLibres.q1)} · Pag {formatCOP(gastosPagados.q1)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => openTarjetasForQuincena('2da Quincena')}
                  className="rounded-2xl border border-slate-800/80 bg-slate-900/60 px-3.5 py-3 text-left transition hover:border-slate-700"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    2da Quincena
                  </p>
                  <p
                    className={`mt-1 text-base font-bold ${
                      enCuentaHoy.q2 < 0 ? 'text-rose-400' : 'text-slate-100'
                    }`}
                  >
                    {formatCOP(enCuentaHoy.q2)}
                  </p>
                  <p className="mt-1 truncate text-[10px] text-slate-400">
                    Lib {formatCOP(ingresosLibres.q2)} · Pag {formatCOP(gastosPagados.q2)}
                  </p>
                </button>
              </div>

              {/* Banners condicionales delgados (solo cuando aplican) */}
              {saldosSinDetallar.length > 0 && (
                <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-950/25 px-3.5 py-2.5">
                  <p className="min-w-0 truncate text-xs text-amber-100">
                    Saldos previos sin detallar: <strong>{formatCOP(totalSinDetallar)}</strong>
                  </p>
                  <button
                    type="button"
                    disabled={!isOnline || importingLegacy}
                    onClick={() => void handleImportLegacyClick()}
                    className="min-h-[38px] shrink-0 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {importingLegacy ? 'Importando...' : 'Importar'}
                  </button>
                </div>
              )}

              {!summary.fijosCargados && (
                <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-teal-500/25 bg-teal-950/25 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-teal-300" />
                    <p className="truncate text-xs text-teal-100">
                      Fijos de {mes} sin cargar
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => setConfirmState({ kind: 'fixed' })}
                    className="min-h-[38px] shrink-0 rounded-xl bg-teal-500 px-3 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
                  >
                    Cargar fijos
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== SUB-PESTAÑA 2: TARJETAS Y GASTOS ==================== */}
          {subTab === 'tarjetas' && (
            <div className="space-y-3.5">
              {/* Filtro Quincena (solo en Tarjetas y Gastos) */}
              <div className="grid grid-cols-3 gap-1.5">
                {QUINCENA_CHIPS.map((chip) => {
                  const active = quincenaFilter === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      onClick={() => setQuincenaFilter(chip.value)}
                      className={`min-h-[38px] rounded-xl border px-2 text-xs font-semibold transition ${
                        active
                          ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* Control de Tarjetas compacto */}
              <section className="rounded-2xl border border-slate-800/90 bg-slate-900/80 p-3.5">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <CreditCard className="h-3.5 w-3.5 text-teal-400" />
                    Tarjetas
                  </h2>
                  <div className="flex items-center gap-3 text-xs">
                    <span>
                      <span className="text-slate-400">Por pagar </span>
                      <strong className="text-amber-300">
                        {formatCOP(cardControl.porPagarTotal)}
                      </strong>
                    </span>
                    <span>
                      <span className="text-slate-400">Pagado </span>
                      <strong className="text-emerald-300">
                        {formatCOP(cardControl.yaPagadoTotal)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 divide-y divide-slate-800/70">
                  {cardControl.cards.map((card) => (
                    <div
                      key={card.medio}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-100">
                          {card.medio}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          <span
                            className={`font-semibold ${
                              card.porPagar > 0 ? 'text-amber-300' : 'text-slate-400'
                            }`}
                          >
                            {formatCOP(card.porPagar)}
                          </span>{' '}
                          por pagar
                          {card.porPagarCount > 0 ? ` (${card.porPagarCount})` : ''} · Pend.{' '}
                          {formatCOP(card.pendiente)}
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
                        className="min-h-[40px] shrink-0 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                      >
                        {payButtonLabel}
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* Chips filtro por estado de gastos */}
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
                      className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl border px-1 py-1 text-[11px] font-semibold transition ${
                        active
                          ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{tab.label}</span>
                      <span className="text-[10px] opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Lista compacta de gastos */}
              {filteredMovimientos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center text-xs text-slate-400">
                  No hay gastos en esta vista.
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/80 overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/70">
                  {filteredMovimientos.map((mov) => {
                    const isBusy = busyRow === mov.rowNumber;
                    const badgeClass =
                      mov.estado === 'Pagado'
                        ? 'text-emerald-300'
                        : mov.estado === 'Cobrado (Por Pagar)'
                          ? 'text-amber-300'
                          : 'text-sky-300';

                    return (
                      <li key={`${mov.rowNumber}-${mov.concepto}`} className="p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-semibold text-slate-100">
                                {mov.concepto}
                              </p>
                              {mov.cuotas && mov.cuotas !== '1/1' && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-teal-300">
                                  {mov.cuotas}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              {formatShortDateCO(mov.fecha)} · {mov.medio} · {mov.quincena}
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p className="text-sm font-bold text-slate-50">
                              {formatCOP(mov.valor)}
                            </p>
                            <p className={`mt-0.5 text-[10px] font-semibold ${badgeClass}`}>
                              {mov.estado}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex justify-end">
                          {mov.estado === 'Cobrado (Por Pagar)' && (
                            <button
                              type="button"
                              disabled={!isOnline || isBusy}
                              onClick={() => handleRowStatusClick(mov, 'Pagado')}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {isBusy ? 'Actualizando...' : 'Marcar Pagado'}
                            </button>
                          )}

                          {mov.estado === 'Pendiente' && (
                            <button
                              type="button"
                              disabled={!isOnline || isBusy}
                              onClick={() => handleRowStatusClick(mov, 'Cobrado (Por Pagar)')}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              {isBusy ? 'Actualizando...' : 'Ya cobrado'}
                            </button>
                          )}

                          {mov.estado === 'Pagado' && (
                            <button
                              type="button"
                              disabled={!isOnline || isBusy}
                              onClick={() => handleRowStatusClick(mov, 'Cobrado (Por Pagar)')}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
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
            </div>
          )}

          {/* ==================== SUB-PESTAÑA 3: INGRESOS Y CAJITAS ==================== */}
          {subTab === 'ingresos' && (
            <div className="space-y-3.5">
              {saldosSinDetallar.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-amber-500/35 bg-amber-950/30 p-3.5">
                  <div className="text-xs text-amber-100">
                    <p className="font-semibold">
                      Ingresos previos sin detallar en {mes} {anio}:
                    </p>
                    <p className="mt-0.5 text-amber-200/90">
                      {saldosSinDetallar
                        .map((s) => `${s.rubro} (${formatCOP(s.valor)})`)
                        .join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isOnline || importingLegacy}
                    onClick={() => void handleImportLegacyClick()}
                    className="min-h-[42px] w-full rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {importingLegacy
                      ? 'Importando...'
                      : `Importar a Detalle de Ingresos (${formatCOP(totalSinDetallar)})`}
                  </button>
                </div>
              )}

              {/* Resumen compacto de Cajitas, Bolsillos y Cuentas */}
              <section className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-900/80 p-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowBreakdown(true)}
                    className="rounded-xl border border-violet-500/25 bg-violet-950/25 p-3 text-left transition hover:border-violet-400/50"
                  >
                    <p className="text-[11px] font-medium text-violet-300">
                      Cajitas / Bolsillos
                    </p>
                    <p className="mt-0.5 text-lg font-bold text-violet-200">
                      {formatCOP(ahorroCajitas.total)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-violet-300/75">
                      Ver desglose →
                    </p>
                  </button>
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/25 p-3">
                    <p className="text-[11px] font-medium text-emerald-300">
                      Ingresos Libres
                    </p>
                    <p className="mt-0.5 text-lg font-bold text-emerald-200">
                      {formatCOP(ingresosLibres.total)}
                    </p>
                    {apartadoTarjeta.total > 0 && (
                      <p className="mt-0.5 text-[10px] text-amber-300/90">
                        +{formatCOP(apartadoTarjeta.total)} tarjeta
                      </p>
                    )}
                  </div>
                </div>

                {cuentasMes.length > 0 && (
                  <div className="divide-y divide-slate-800/70">
                    {cuentasMes.map((c) => {
                      const isAhorro = c.disponibilidad === 'Ahorro / Cajita / Bolsillo';
                      const isTarjeta = c.disponibilidad === 'Apartado para Tarjeta';
                      return (
                        <div
                          key={`${c.cuenta}-${c.disponibilidad}`}
                          className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-100">
                              {c.cuenta}
                            </p>
                            <p
                              className={`text-[10px] ${
                                isAhorro
                                  ? 'text-violet-300'
                                  : isTarjeta
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              }`}
                            >
                              {isAhorro
                                ? 'Cajita / Bolsillo'
                                : isTarjeta
                                  ? 'Pago Tarjeta'
                                  : 'Disponible'}{' '}
                              · {c.count} {c.count === 1 ? 'mov.' : 'movs.'}
                            </p>
                          </div>
                          <p
                            className={`shrink-0 text-xs font-bold ${
                              isAhorro
                                ? 'text-violet-200'
                                : isTarjeta
                                  ? 'text-amber-200'
                                  : 'text-emerald-200'
                            }`}
                          >
                            {formatCOP(c.total)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {ahorroCajitas.acumuladoPorCuenta.length > 0 && (
                  <div className="border-t border-slate-800/80 pt-2.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Acumulado histórico
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {ahorroCajitas.acumuladoPorCuenta.map((item) => (
                        <span
                          key={item.cuenta}
                          className="rounded-lg bg-violet-500/10 px-2 py-1 text-[11px] font-semibold text-violet-200"
                        >
                          {item.cuenta}: {formatCOP(item.total)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Filtros de Detalle de Ingresos */}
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
                      className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl border px-1 py-1 text-[11px] font-semibold transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{tab.label}</span>
                      <span className="text-[10px] opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Lista compacta de ingresos */}
              {filteredIngresos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center text-xs text-slate-400">
                  No hay ingresos detallados en esta vista para {mes} {anio}.
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/80 overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/70">
                  {filteredIngresos.map((inc) => {
                    const isAhorro = inc.disponibilidad === 'Ahorro / Cajita / Bolsillo';
                    const isTarjeta = inc.disponibilidad === 'Apartado para Tarjeta';
                    return (
                      <li key={`${inc.rowNumber}-${inc.concepto}`} className="p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-100">
                              {inc.concepto}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              {formatShortDateCO(inc.fecha)} · {inc.categoria} ·{' '}
                              <span
                                className={
                                  isAhorro
                                    ? 'text-violet-300'
                                    : isTarjeta
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }
                              >
                                {inc.cuenta}
                              </span>
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p className="text-sm font-bold text-emerald-300">
                              +{formatCOP(inc.valor)}
                            </p>
                            <p
                              className={`mt-0.5 text-[10px] font-semibold ${
                                isAhorro
                                  ? 'text-violet-300'
                                  : isTarjeta
                                    ? 'text-amber-300'
                                    : 'text-slate-400'
                              }`}
                            >
                              {isAhorro
                                ? 'Cajita / Bolsillo'
                                : isTarjeta
                                  ? 'Pago Tarjeta'
                                  : 'Disponible'}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() => setMovingIncome(inc)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            Mover
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      {/* Modal de desglose de Cajitas, Bolsillos y Apartado Pago Tarjeta */}
      <SavingsBreakdownModal
        open={showBreakdown}
        mes={mes}
        anio={anio}
        ingresosDetalle={ingresosDetalle}
        ahorroCajitas={ahorroCajitas}
        apartadoTarjetaTotal={apartadoTarjeta.total}
        isOnline={isOnline}
        onClose={() => setShowBreakdown(false)}
        onMoveClick={(inc) => {
          setShowBreakdown(false);
          setMovingIncome(inc);
        }}
      />

      {/* Modal para mover (todo o una parte) o eliminar ingreso */}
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
