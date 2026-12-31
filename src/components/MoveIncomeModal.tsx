import { useEffect, useState } from 'react';
import { ArrowRightLeft, PiggyBank, Trash2, Wallet, X } from 'lucide-react';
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
import { formatCOP } from '../utils/format';

interface MoveIncomeModalProps {
  income: IngresoMovimiento | null;
  busy: boolean;
  onClose: () => void;
  onMove: (
    income: IngresoMovimiento,
    cuenta: CuentaIngreso,
    disponibilidad: DisponibilidadIngreso
  ) => Promise<void>;
  onDelete: (income: IngresoMovimiento) => Promise<void>;
}

export function MoveIncomeModal({
  income,
  busy,
  onClose,
  onMove,
  onDelete,
}: MoveIncomeModalProps) {
  const [cuenta, setCuenta] = useState<CuentaIngreso>('Cajita de Ahorro Nu');
  const [disponibilidad, setDisponibilidad] = useState<DisponibilidadIngreso>(
    'Ahorro / Cajita / Bolsillo'
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!income) return;
    const initialCuenta = (income.cuenta as CuentaIngreso) || 'Nequi';
    setCuenta(initialCuenta === 'Sin asignar' ? 'Nequi' : initialCuenta);
    setDisponibilidad(
      initialCuenta === 'Sin asignar'
        ? 'Disponible para gastar'
        : income.disponibilidad
    );
    setConfirmDelete(false);
  }, [income]);

  if (!income) return null;

  const handleSelectCuenta = (next: CuentaIngreso) => {
    setCuenta(next);
    setDisponibilidad(getDefaultDisponibilidadForCuenta(next));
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
          Ubicación actual:{' '}
          <strong className="text-slate-100">{income.cuenta}</strong> ·{' '}
          <span
            className={
              income.disponibilidad === 'Ahorro / Cajita / Bolsillo'
                ? 'text-violet-300'
                : 'text-emerald-300'
            }
          >
            {income.disponibilidad}
          </span>
        </div>

        {/* Cuentas Libres */}
        <div className="mt-4">
          <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <Wallet className="h-3.5 w-3.5" />
            Cuentas disponibles (para gastar)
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
            Cajitas y Bolsillos (ahorro / reserva)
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
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {DISPONIBILIDADES_INGRESO.map((d) => {
              const active = disponibilidad === d;
              const isAhorro = d === 'Ahorro / Cajita / Bolsillo';
              return (
                <button
                  key={d}
                  type="button"
                  disabled={busy}
                  onClick={() => setDisponibilidad(d)}
                  className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold transition ${
                    active
                      ? isAhorro
                        ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                        : 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700/80 bg-slate-950 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  {isAhorro ? 'Ahorro / Cajita' : 'Disponible'}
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
            disabled={busy}
            onClick={() => void onMove(income, cuenta, disponibilidad)}
            className="min-h-[46px] rounded-xl bg-teal-500 px-4 text-sm font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
          >
            {busy ? 'Guardando...' : 'Guardar ubicación'}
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
