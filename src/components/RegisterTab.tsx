import { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  Minus,
  PiggyBank,
  Plus,
  Send,
  Tag,
  Wallet,
} from 'lucide-react';
import {
  ANIOS_DISPONIBLES,
  CATEGORIAS,
  CATEGORIAS_INGRESO,
  CATEGORIAS_PLATAFORMAS,
  CUENTAS_AHORRO,
  CUENTAS_LIBRES,
  DISPONIBILIDADES_INGRESO,
  ESTADOS_GASTO,
  MEDIOS_PAGO,
  MESES,
  QUINCENAS,
  RUBROS_INGRESO,
  getDefaultDisponibilidadForCuenta,
  getSuggestedEstadoForMedio,
} from '../constants/budget';
import type {
  AddExpensePayload,
  AddIncomePayload,
  CategoriaGasto,
  CategoriaIngreso,
  CuentaIngreso,
  DisponibilidadIngreso,
  EstadoGasto,
  LocalMovementItem,
  MedioPago,
  MesNombre,
  Quincena,
  RubroIngreso,
} from '../types/budget';
import {
  addMonthsSafeISO,
  formatCOP,
  formatNumberCO,
  formatShortDateCO,
  getDefaultMonth,
  getDefaultYear,
  getQuincenaFromISO,
  getTodayISO,
  parseCOPInput,
} from '../utils/format';

interface RegisterTabProps {
  isOnline: boolean;
  isConfigured: boolean;
  localHistory: LocalMovementItem[];
  onSubmitExpense: (payload: AddExpensePayload) => Promise<boolean>;
  onSubmitIncome: (payload: AddIncomePayload) => Promise<boolean>;
  onGoToSettings: () => void;
}

type FormMode = 'gasto' | 'ingreso';

export function RegisterTab({
  isOnline,
  isConfigured,
  localHistory,
  onSubmitExpense,
  onSubmitIncome,
  onGoToSettings,
}: RegisterTabProps) {
  const [mode, setMode] = useState<FormMode>('gasto');
  const [submitting, setSubmitting] = useState(false);

  // Estado formulario Gasto
  const initialDate = useMemo(() => getTodayISO(), []);
  const [valorGasto, setValorGasto] = useState<number>(0);
  const [concepto, setConcepto] = useState('');
  const [categoria, setCategoria] = useState<CategoriaGasto>('Mercado y Alimentación');
  const [fecha, setFecha] = useState(initialDate);
  const [quincena, setQuincena] = useState<Quincena>(() => getQuincenaFromISO(initialDate));
  const [medio, setMedio] = useState<MedioPago>('NU CRÉDITO');
  const [totalCuotas, setTotalCuotas] = useState<number>(1);
  const [programarFuturas, setProgramarFuturas] = useState<boolean>(true);
  const [estado, setEstado] = useState<EstadoGasto>(() => getSuggestedEstadoForMedio('NU CRÉDITO'));

  // Estado formulario Ingreso detallado
  const [valorIngreso, setValorIngreso] = useState<number>(0);
  const [fechaIngreso, setFechaIngreso] = useState(initialDate);
  const [anioIngreso, setAnioIngreso] = useState<number>(() => getDefaultYear());
  const [mesIngreso, setMesIngreso] = useState<MesNombre>(() => getDefaultMonth());
  const [categoriaIngreso, setCategoriaIngreso] = useState<CategoriaIngreso>('Netflix');
  const [conceptoIngreso, setConceptoIngreso] = useState('');
  const [rubroIngreso, setRubroIngreso] = useState<RubroIngreso>('Otros Ingresos');
  const [cuentaIngreso, setCuentaIngreso] = useState<CuentaIngreso>('Nequi');
  const [disponibilidadIngreso, setDisponibilidadIngreso] =
    useState<DisponibilidadIngreso>('Disponible para gastar');

  const handleDateChange = (nextFecha: string) => {
    setFecha(nextFecha);
    if (/^\d{4}-\d{2}-\d{2}$/.test(nextFecha)) {
      setQuincena(getQuincenaFromISO(nextFecha));
    }
  };

  const handleIncomeDateChange = (nextFecha: string) => {
    setFechaIngreso(nextFecha);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nextFecha);
    if (m) {
      const y = Number.parseInt(m[1], 10);
      const monthIdx = Number.parseInt(m[2], 10) - 1;
      if ((ANIOS_DISPONIBLES as readonly number[]).includes(y)) {
        setAnioIngreso(y);
      }
      if (MESES[monthIdx]) {
        setMesIngreso(MESES[monthIdx]);
      }
      if (categoriaIngreso === 'Salario / Nómina') {
        setRubroIngreso(getQuincenaFromISO(nextFecha));
      }
    }
  };

  const handleCategoriaIngresoChange = (nextCat: CategoriaIngreso) => {
    setCategoriaIngreso(nextCat);
    if (nextCat === 'Salario / Nómina') {
      setRubroIngreso(getQuincenaFromISO(fechaIngreso));
    } else {
      setRubroIngreso('Otros Ingresos');
    }
  };

  const handleCuentaIngresoChange = (nextCuenta: CuentaIngreso) => {
    setCuentaIngreso(nextCuenta);
    setDisponibilidadIngreso(getDefaultDisponibilidadForCuenta(nextCuenta));
  };

  const handleMedioChange = (nextMedio: MedioPago) => {
    setMedio(nextMedio);
    setEstado(getSuggestedEstadoForMedio(nextMedio));
  };

  const handleCuotasChange = (next: number) => {
    const clamped = Math.max(1, Math.min(48, Math.round(next) || 1));
    setTotalCuotas(clamped);
  };

  const ultimaCuotaFecha = useMemo(() => {
    if (totalCuotas <= 1 || !programarFuturas) return '';
    return addMonthsSafeISO(fecha, totalCuotas - 1);
  }, [fecha, totalCuotas, programarFuturas]);

  const conceptoIngresoPlaceholder = useMemo(() => {
    if ((CATEGORIAS_PLATAFORMAS as readonly string[]).includes(categoriaIngreso)) {
      return `Ej. ${categoriaIngreso} - Nombre de tu amigo`;
    }
    if (categoriaIngreso === 'Salario / Nómina') {
      return `Ej. Nómina ${rubroIngreso}`;
    }
    return 'Ej. Pago freelance, reembolso, venta extra...';
  }, [categoriaIngreso, rubroIngreso]);

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanConcepto = concepto.trim();
    if (!cleanConcepto || valorGasto <= 0 || !fecha) return;

    setSubmitting(true);
    try {
      const ok = await onSubmitExpense({
        fecha,
        quincena,
        medio,
        concepto: cleanConcepto,
        valor: valorGasto,
        categoria,
        totalCuotas,
        programarFuturas: totalCuotas > 1 ? programarFuturas : false,
        estado,
      });

      if (ok) {
        setValorGasto(0);
        setConcepto('');
        setTotalCuotas(1);
        setProgramarFuturas(true);
        setEstado(getSuggestedEstadoForMedio(medio));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleIncomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanConcepto = conceptoIngreso.trim();
    if (valorIngreso <= 0 || !cleanConcepto || !fechaIngreso) return;

    setSubmitting(true);
    try {
      const ok = await onSubmitIncome({
        fecha: fechaIngreso,
        anio: anioIngreso,
        mes: mesIngreso,
        rubro: rubroIngreso,
        categoria: categoriaIngreso,
        concepto: cleanConcepto,
        valor: valorIngreso,
        cuenta: cuentaIngreso,
        disponibilidad: disponibilidadIngreso,
      });

      if (ok) {
        setValorIngreso(0);
        setConceptoIngreso('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {!isConfigured && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-950/40 p-3.5 text-sm text-amber-100">
          <p className="text-xs leading-relaxed">
            Configura tu URL de Apps Script y PIN en <strong>Ajustes</strong> para sincronizar con Google Sheets.
          </p>
          <button
            type="button"
            onClick={onGoToSettings}
            className="min-h-[38px] shrink-0 rounded-xl bg-amber-400 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-300"
          >
            Ir a Ajustes
          </button>
        </div>
      )}

      {/* Selector segmentado Gasto / Ingreso */}
      <div
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-900 p-1.5"
        role="tablist"
        aria-label="Tipo de registro"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'gasto'}
          onClick={() => setMode('gasto')}
          className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${
            mode === 'gasto'
              ? 'bg-teal-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800/80'
          }`}
        >
          <ArrowDownCircle className="h-4 w-4" />
          Gasto
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'ingreso'}
          onClick={() => setMode('ingreso')}
          className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${
            mode === 'ingreso'
              ? 'bg-emerald-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800/80'
          }`}
        >
          <ArrowUpCircle className="h-4 w-4" />
          Ingreso
        </button>
      </div>

      {/* Formulario Gasto */}
      {mode === 'gasto' ? (
        <form
          onSubmit={handleExpenseSubmit}
          className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-4 shadow-lg"
        >
          {/* Monto COP grande */}
          <div>
            <label htmlFor="gasto-valor" className="block text-xs font-medium uppercase tracking-wider text-slate-400">
              Valor del gasto (COP)
            </label>
            <div className="mt-1.5 flex items-center rounded-2xl border border-slate-700/80 bg-slate-950 px-3.5 py-2.5 focus-within:border-teal-400 focus-within:ring-2 focus-within:ring-teal-500/20">
              <span className="mr-2 text-2xl font-bold text-teal-400">$</span>
              <input
                id="gasto-valor"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={formatNumberCO(valorGasto)}
                onChange={(e) => setValorGasto(parseCOPInput(e.target.value))}
                className="w-full bg-transparent text-3xl font-bold tracking-tight text-slate-50 placeholder-slate-600 focus:outline-none"
                required
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400">
              <span>Vista previa COP:</span>
              <span className="font-semibold text-teal-300">{formatCOP(valorGasto)}</span>
            </div>
          </div>

          {/* Concepto */}
          <div>
            <label htmlFor="gasto-concepto" className="block text-xs font-medium text-slate-300">
              Concepto
            </label>
            <input
              id="gasto-concepto"
              type="text"
              placeholder="Ej. Mercado D1, Gasolina moto, Almuerzo..."
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              maxLength={120}
              required
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3.5 text-sm text-slate-100 placeholder-slate-500 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          {/* Categoría */}
          <div>
            <label htmlFor="gasto-categoria" className="block text-xs font-medium text-slate-300">
              Categoría
            </label>
            <select
              id="gasto-categoria"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaGasto)}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3.5 text-sm text-slate-100 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            >
              {CATEGORIAS.map((cat) => (
                <option key={cat} value={cat} className="bg-slate-900 text-slate-100">
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Chips Quincena */}
          <div>
            <span className="block text-xs font-medium text-slate-300">Quincena</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {QUINCENAS.map((q) => {
                const active = quincena === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuincena(q)}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold transition ${
                      active
                        ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                        : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {q}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chips Medio de Pago */}
          <div>
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <CreditCard className="h-3.5 w-3.5 text-teal-400" />
              Medio de Pago
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {MEDIOS_PAGO.map((m) => {
                const active = medio === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleMedioChange(m)}
                    className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold transition ${
                      active
                        ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                        : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fecha y Cuotas */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gasto-fecha" className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-teal-400" />
                Fecha
              </label>
              <input
                id="gasto-fecha"
                type="date"
                value={fecha}
                onChange={(e) => handleDateChange(e.target.value)}
                required
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 text-sm text-slate-100 focus:border-teal-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="gasto-cuotas" className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Layers className="h-3.5 w-3.5 text-teal-400" />
                Cuotas
              </label>
              <div className="mt-1.5 flex min-h-[46px] items-center rounded-xl border border-slate-700/80 bg-slate-950 px-1">
                <button
                  type="button"
                  aria-label="Disminuir cuotas"
                  onClick={() => handleCuotasChange(totalCuotas - 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 active:bg-slate-700"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  id="gasto-cuotas"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={48}
                  value={totalCuotas}
                  onChange={(e) => handleCuotasChange(Number.parseInt(e.target.value, 10))}
                  className="w-full bg-transparent text-center text-sm font-semibold text-slate-100 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Aumentar cuotas"
                  onClick={() => handleCuotasChange(totalCuotas + 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 active:bg-slate-700"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Checkbox cuotas futuras cuando totalCuotas > 1 */}
          {totalCuotas > 1 && (
            <div className="rounded-xl border border-teal-500/30 bg-teal-950/30 p-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-teal-100">
                <input
                  type="checkbox"
                  checked={programarFuturas}
                  onChange={(e) => setProgramarFuturas(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 accent-teal-500"
                />
                <span>
                  <strong className="block text-sm font-semibold text-teal-200">
                    Programar cuotas futuras como Pendiente
                  </strong>
                  <span className="mt-0.5 block text-slate-300">
                    {programarFuturas
                      ? `Se crearán ${totalCuotas} filas (${formatShortDateCO(fecha)} hasta ${formatShortDateCO(ultimaCuotaFecha)}). La cuota 1 usará "${estado}" y las cuotas 2..${totalCuotas} quedarán como "Pendiente".`
                      : `Solo se registrará esta cuota (1/${totalCuotas}) como Cuota (Diferido).`}
                  </span>
                </span>
              </label>
            </div>
          )}

          {/* Estado inicial */}
          <div>
            <span className="block text-xs font-medium text-slate-300">Estado inicial</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {ESTADOS_GASTO.map((est) => {
                const active = estado === est;
                const shortLabel =
                  est === 'Cobrado (Por Pagar)' ? 'Por Pagar' : est;
                const activeStyle =
                  est === 'Pagado'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : est === 'Cobrado (Por Pagar)'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-sky-400 bg-sky-500/20 text-sky-200';

                return (
                  <button
                    key={est}
                    type="button"
                    onClick={() => setEstado(est)}
                    className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${
                      active
                        ? activeStyle
                        : 'border-slate-700/80 bg-slate-950 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || valorGasto <= 0 || !concepto.trim()}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-500 px-4 text-sm font-bold text-slate-950 shadow-lg shadow-teal-500/15 transition hover:bg-teal-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? 'Guardando...'
              : !isOnline
                ? 'Guardar Gasto en Cola Offline'
                : totalCuotas > 1 && programarFuturas
                  ? `Registrar ${totalCuotas} Cuotas (${formatCOP(valorGasto)} c/u)`
                  : `Registrar Gasto ${valorGasto > 0 ? formatCOP(valorGasto) : ''}`}
          </button>
        </form>
      ) : (
        /* Formulario Ingreso Detallado (Concepto, Categoría/Plataforma, Cuenta y Disponibilidad) */
        <form
          onSubmit={handleIncomeSubmit}
          className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-4 shadow-lg"
        >
          {/* Monto COP grande */}
          <div>
            <label htmlFor="ingreso-valor" className="block text-xs font-medium uppercase tracking-wider text-slate-400">
              Monto de ingreso (COP)
            </label>
            <div className="mt-1.5 flex items-center rounded-2xl border border-slate-700/80 bg-slate-950 px-3.5 py-2.5 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-500/20">
              <span className="mr-2 text-2xl font-bold text-emerald-400">$</span>
              <input
                id="ingreso-valor"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={formatNumberCO(valorIngreso)}
                onChange={(e) => setValorIngreso(parseCOPInput(e.target.value))}
                className="w-full bg-transparent text-3xl font-bold tracking-tight text-slate-50 placeholder-slate-600 focus:outline-none"
                required
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400">
              <span>Vista previa COP:</span>
              <span className="font-semibold text-emerald-300">{formatCOP(valorIngreso)}</span>
            </div>
          </div>

          {/* Categoría / Plataforma (chips rápidos) */}
          <div>
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Tag className="h-3.5 w-3.5 text-emerald-400" />
              Origen / Plataforma
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORIAS_INGRESO.map((cat) => {
                const active = categoriaIngreso === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleCategoriaIngresoChange(cat)}
                    className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Concepto */}
          <div>
            <label htmlFor="ingreso-concepto" className="block text-xs font-medium text-slate-300">
              Concepto / Detalle
            </label>
            <input
              id="ingreso-concepto"
              type="text"
              placeholder={conceptoIngresoPlaceholder}
              value={conceptoIngreso}
              onChange={(e) => setConceptoIngreso(e.target.value)}
              maxLength={120}
              required
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3.5 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Rubro presupuestal */}
          <div>
            <span className="block text-xs font-medium text-slate-300">Rubro en presupuesto</span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {RUBROS_INGRESO.map((r) => {
                const active = rubroIngreso === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRubroIngreso(r)}
                    className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cuenta / Ubicación: Libres vs Cajitas/Bolsillos */}
          <div className="space-y-2.5">
            <div>
              <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                <Wallet className="h-3.5 w-3.5" />
                ¿Dónde entró / está el dinero? (Cuentas libres)
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {CUENTAS_LIBRES.map((c) => {
                  const active = cuentaIngreso === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => handleCuentaIngresoChange(c)}
                      className={`min-h-[44px] rounded-xl border px-2.5 py-1.5 text-xs font-semibold leading-tight transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="flex items-center gap-1.5 text-xs font-medium text-violet-300">
                <PiggyBank className="h-3.5 w-3.5" />
                O directo a Cajita / Bolsillo (Ahorro)
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {CUENTAS_AHORRO.map((c) => {
                  const active = cuentaIngreso === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => handleCuentaIngresoChange(c)}
                      className={`min-h-[44px] rounded-xl border px-2.5 py-1.5 text-xs font-semibold leading-tight transition ${
                        active
                          ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                          : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Disponibilidad */}
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Disponibilidad para gastar
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {DISPONIBILIDADES_INGRESO.map((disp) => {
                const active = disponibilidadIngreso === disp;
                const isAhorro = disp === 'Ahorro / Cajita / Bolsillo';
                const isTarjeta = disp === 'Apartado para Tarjeta';
                return (
                  <button
                    key={disp}
                    type="button"
                    onClick={() => setDisponibilidadIngreso(disp)}
                    className={`min-h-[44px] rounded-xl border px-2 text-[11px] font-semibold leading-tight transition ${
                      active
                        ? isAhorro
                          ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                          : isTarjeta
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700/80 bg-slate-950 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    {isAhorro ? 'Ahorro / Cajita' : isTarjeta ? 'Pago Tarjeta' : 'Disponible'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fecha + Año y Mes presupuestal */}
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-3 sm:col-span-1">
              <label htmlFor="ingreso-fecha" className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                Fecha
              </label>
              <input
                id="ingreso-fecha"
                type="date"
                value={fechaIngreso}
                onChange={(e) => handleIncomeDateChange(e.target.value)}
                required
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ingreso-anio" className="block text-xs font-medium text-slate-300">
                Año
              </label>
              <select
                id="ingreso-anio"
                value={anioIngreso}
                onChange={(e) => setAnioIngreso(Number(e.target.value))}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
              >
                {ANIOS_DISPONIBLES.map((a) => (
                  <option key={a} value={a} className="bg-slate-900">
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="ingreso-mes" className="block text-xs font-medium text-slate-300">
                Mes presupuesto
              </label>
              <select
                id="ingreso-mes"
                value={mesIngreso}
                onChange={(e) => setMesIngreso(e.target.value as MesNombre)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
              >
                {MESES.map((m) => (
                  <option key={m} value={m} className="bg-slate-900">
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || valorIngreso <= 0 || !conceptoIngreso.trim()}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/15 transition hover:bg-emerald-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? 'Guardando...'
              : !isOnline
                ? 'Guardar Ingreso en Cola Offline'
                : `Registrar Ingreso ${valorIngreso > 0 ? formatCOP(valorIngreso) : ''}`}
          </button>
        </form>
      )}

      {/* Últimos 15 movimientos registrados desde el dispositivo */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-slate-200">
            Últimos registros en este dispositivo
          </h2>
          <span className="text-xs text-slate-400">{localHistory.length} / 15</span>
        </div>

        {localHistory.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
            Aún no has registrado movimientos desde este dispositivo.
          </div>
        ) : (
          <ul className="space-y-2">
            {localHistory.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/75 px-3.5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                        item.kind === 'ingreso' ? 'bg-emerald-400' : 'bg-teal-400'
                      }`}
                    />
                    <p className="truncate text-sm font-medium text-slate-100">
                      {item.concepto}
                    </p>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {item.fecha} · {item.detalle}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={`text-sm font-bold ${
                      item.kind === 'ingreso' ? 'text-emerald-300' : 'text-slate-100'
                    }`}
                  >
                    {item.kind === 'ingreso' ? '+' : '-'}
                    {formatCOP(item.valor)}
                  </p>
                  <span
                    className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.estadoSync === 'synced'
                        ? 'bg-teal-500/15 text-teal-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {item.estadoSync === 'synced' ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        En Sheets
                      </>
                    ) : (
                      <>
                        <Clock className="h-3 w-3" />
                        En cola
                      </>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
