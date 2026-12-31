import { useEffect, useState } from 'react';
import { ArrowRightLeft, Calendar, PiggyBank, Split, Trash2, Wallet, X } from 'lucide-react';
import {
  CUENTAS_AHORRO,
  CUENTAS_LIBRES,
  DISPONIBILIDADES_INGRESO,
  getDefaultDisponibilidadForCuenta,
} from '../constants/budget';
import type {
  CuentaIngreso,
  DisponibilidadIngreso,
  IngresoMovimiento,
} from '../types/budget';
import {
  formatCOP,
  formatNumberCO,
  getTodayISO,
  parseCOPInput,
} from '../utils/format';

export interface MoveIncomeActionOptions {
  cuenta: CuentaIngreso;
  disponibilidad: DisponibilidadIngreso;
  monto?: number;
  nuevoConcepto?: string;
  fechaMovimiento?: string;
}

interface MoveIncomeModalProps {
  income: IngresoMovimiento | null;
  busy: boolean;
  onClose: () => void;
  onMove: (
    income: IngresoMovimiento,
    options: MoveIncomeActionOptions
  ) => Promise<void>;
  onDelete: (income: IngresoMovimiento) => Promise<void>;
}

type MoveMode = 'all' | 'partial';

function suggestSplitConcept(
  originConcept: string,
  targetDisponibilidad: DisponibilidadIngreso,
  originDisponibilidad: DisponibilidadIngreso
): string {
  if (targetDisponibilidad === 'Ahorro / Cajita / Bolsillo') {
    return `Ahorro: ${originConcept}`;
  }
  if (targetDisponibilidad === 'Apartado para Tarjeta') {
    return `Apartado tarjeta: ${originConcept}`;
  }
  if (originDisponibilidad === 'Ahorro / Cajita / Bolsillo') {
    return `Liberado: ${originConcept}`;
  }
  return `Traslado: ${originConcept}`;
}

export function MoveIncomeModal({
  income,
  busy,
  onClose,
  onMove,
  onDelete,
}: MoveIncomeModalProps) {
  const [moveMode, setMoveMode] = useState<MoveMode>('all');
  const [montoParcial, setMontoParcial] = useState<number>(0);
  const [nuevoConcepto, setNuevoConcepto] = useState<string>('');
  const [conceptoEditado, setConceptoEditado] = useState<boolean>(false);
  const [fechaMovimiento, setFechaMovimiento] = useState<string>(() => getTodayISO());
  const [cuenta, setCuenta] = useState<CuentaIngreso>('Cajita de Ahorro Nu');
  const [disponibilidad, setDisponibilidad] = useState<DisponibilidadIngreso>(
    'Ahorro / Cajita / Bolsillo'
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!income) return;
    // Conservar la cuenta y disponibilidad actuales para que cambiar solo la disponibilidad funcione en 1 toque
    const currentCuenta: CuentaIngreso =
      income.cuenta === 'Sin asignar'
        ? 'Bancolombia Ahorros (Disponible)'
        : (income.cuenta as CuentaIngreso);
    const currentDisp: DisponibilidadIngreso =
      income.cuenta === 'Sin asignar'
        ? 'Disponible para gastar'
        : income.disponibilidad;

    setMoveMode('all');
    setMontoParcial(0);
    setCuenta(currentCuenta);
    setDisponibilidad(currentDisp);
    setNuevoConcepto(
      suggestSplitConcept(income.concepto, currentDisp, income.disponibilidad)
    );
    setConceptoEditado(false);
    setFechaMovimiento(getTodayISO());
    setConfirmDelete(false);
  }, [income]);

  if (!income) return null;

  const canSplit = income.valor > 1;
  const remaining = Math.max(0, income.valor - montoParcial);
  const partialInvalid =
    moveMode === 'partial' &&
    (montoParcial <= 0 || montoParcial >= income.valor || !nuevoConcepto.trim());

  const handleSelectCuenta = (next: CuentaIngreso) => {
    setCuenta(next);
    const nextDisp = getDefaultDisponibilidadForCuenta(next);
    setDisponibilidad(nextDisp);
    if (!conceptoEditado) {
      setNuevoConcepto(
        suggestSplitConcept(income.concepto, nextDisp, income.disponibilidad)
      );
    }
  };

  const handleSelectDisponibilidad = (nextDisp: DisponibilidadIngreso) => {
    setDisponibilidad(nextDisp);
    if (!conceptoEditado) {
      setNuevoConcepto(
        suggestSplitConcept(income.concepto, nextDisp, income.disponibilidad)
      );
    }
  };

  const handleSubmit = () => {
    if (partialInvalid || busy) return;
    if (moveMode === 'partial') {
      void onMove(income, {
        cuenta,
        disponibilidad,
        monto: montoParcial,
        nuevoConcepto: nuevoConcepto.trim(),
        fechaMovimiento,
      });
    } else {
      void onMove(income, {
        cuenta,
        disponibilidad,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-income-title"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <ArrowRightLeft className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 id="move-income-title" className="truncate text-base font-semibold text-slate-100">
                Mover ingreso
              </h2>
              <p className="truncate text-xs text-slate-400">
                {income.concepto} · {formatCOP(income.valor)}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
          Actual: <strong className="text-slate-100">{income.cuenta}</strong> ·{' '}
          <span
            className={
              income.disponibilidad === 'Ahorro / Cajita / Bolsillo'
                ? 'text-violet-300'
                : income.disponibilidad === 'Apartado para Tarjeta'
                  ? 'text-amber-300'
                  : 'text-emerald-300'
            }
          >
            {income.disponibilidad}
          </span>
        </div>

        {/* Selector: Mover todo vs Mover una parte */}
        {canSplit && (
          <div className="mt-3.5 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setMoveMode('all')}
              className={`min-h-[42px] rounded-lg px-2 text-xs font-semibold transition ${
                moveMode === 'all'
                  ? 'bg-teal-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Mover todo ({formatCOP(income.valor)})
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMoveMode('partial')}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition ${
                moveMode === 'partial'
                  ? 'bg-violet-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Split className="h-3.5 w-3.5" />
              Mover una parte
            </button>
          </div>
        )}

        {/* Campos extra cuando elige Mover una parte */}
        {moveMode === 'partial' && (
          <div className="mt-3.5 space-y-3 rounded-xl border border-violet-500/30 bg-violet-950/20 p-3">
            <div>
              <label htmlFor="move-partial-amount" className="block text-xs font-medium text-violet-200">
                ¿Cuánto quieres mover? (COP)
              </label>
              <div className="mt-1.5 flex items-center rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 focus-within:border-violet-400">
                <span className="mr-1.5 text-lg font-bold text-violet-300">$</span>
                <input
                  id="move-partial-amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Ej. 200.000"
                  value={formatNumberCO(montoParcial)}
                  onChange={(e) => setMontoParcial(parseCOPInput(e.target.value))}
                  className="w-full bg-transparent text-xl font-bold text-slate-50 placeholder-slate-600 focus:outline-none"
                />
              </div>

              {montoParcial >= income.valor ? (
                <p className="mt-1.5 text-[11px] text-amber-300">
                  Debe ser menor a {formatCOP(income.valor)}. Para mover el total usa &quot;Mover todo&quot;.
                </p>
              ) : montoParcial > 0 ? (
                <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-slate-950/80 p-2 text-[11px]">
                  <div>
                    <span className="block text-slate-400">Quedan en origen:</span>
                    <strong className="text-slate-100">{formatCOP(remaining)}</strong>
                  </div>
                  <div className="text-right">
                    <span className="block text-slate-400">Pasan a destino:</span>
                    <strong className="text-violet-300">{formatCOP(montoParcial)}</strong>
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  El total del mes no se duplica: se resta de este ingreso y se crea la parte movida.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="move-partial-concept" className="block text-xs font-medium text-slate-300">
                Concepto de la parte movida
              </label>
              <input
                id="move-partial-concept"
                type="text"
                maxLength={120}
                value={nuevoConcepto}
                onChange={(e) => {
                  setNuevoConcepto(e.target.value);
                  setConceptoEditado(true);
                }}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 text-xs text-slate-100 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="move-partial-date" className="flex items-center gap-1 text-xs font-medium text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-violet-300" />
                Fecha del movimiento
              </label>
              <input
                id="move-partial-date"
                type="date"
                value={fechaMovimiento}
                onChange={(e) => setFechaMovimiento(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 text-xs text-slate-100 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Cuentas Libres */}
        <div className="mt-4">
          <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <Wallet className="h-3.5 w-3.5" />
            Destino: Cuentas disponibles (para gastar)
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {CUENTAS_LIBRES.map((c) => {
              const active = cuenta === c;
              return (
                <button
                  key={c}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectCuenta(c)}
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

        {/* Cajitas y Bolsillos */}
        <div className="mt-3.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-violet-300">
            <PiggyBank className="h-3.5 w-3.5" />
            Destino: Cajitas y Bolsillos (ahorro / reserva)
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {CUENTAS_AHORRO.map((c) => {
              const active = cuenta === c;
              return (
                <button
                  key={c}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectCuenta(c)}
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

        {/* Disponibilidad */}
        <div className="mt-3.5">
          <span className="block text-xs font-medium text-slate-300">
            ¿Cómo cuenta en tu presupuesto?
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {DISPONIBILIDADES_INGRESO.map((d) => {
              const active = disponibilidad === d;
              const isAhorro = d === 'Ahorro / Cajita / Bolsillo';
              const isTarjeta = d === 'Apartado para Tarjeta';
              return (
                <button
                  key={d}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectDisponibilidad(d)}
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

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[46px] rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy || partialInvalid}
            onClick={handleSubmit}
            className="min-h-[46px] rounded-xl bg-teal-500 px-4 text-sm font-bold text-slate-950 hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? 'Guardando...'
              : moveMode === 'partial' && montoParcial > 0
                ? `Mover ${formatCOP(montoParcial)}`
                : 'Guardar ubicación'}
          </button>
        </div>

        {/* Opción secundaria de eliminar el registro de ingreso */}
        <div className="mt-4 border-t border-slate-800 pt-3">
          {!confirmDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-rose-400 hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Eliminar este ingreso
            </button>
          ) : (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/40 p-3 text-center">
              <p className="text-xs text-rose-200">
                ¿Eliminar <strong>{income.concepto}</strong> ({formatCOP(income.valor)}) y restarlo del total del mes?
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200"
                >
                  No, volver
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDelete(income)}
                  className="min-h-[38px] rounded-lg bg-rose-500 text-xs font-bold text-slate-950 hover:bg-rose-400 disabled:opacity-50"
                >
                  {busy ? 'Eliminando...' : 'Sí, eliminar'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
