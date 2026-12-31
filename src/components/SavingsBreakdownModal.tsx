import { useMemo } from 'react';
import { ArrowRightLeft, CreditCard, PiggyBank, Wallet, X } from 'lucide-react';
import type {
  AhorroCajitasResumen,
  IngresoMovimiento,
  MesNombre,
} from '../types/budget';
import { formatCOP, formatShortDateCO } from '../utils/format';

interface SavingsBreakdownModalProps {
  open: boolean;
  mes: MesNombre;
  anio: number;
  ingresosDetalle: IngresoMovimiento[];
  ahorroCajitas: AhorroCajitasResumen;
  apartadoTarjetaTotal: number;
  isOnline: boolean;
  onClose: () => void;
  onMoveClick: (income: IngresoMovimiento) => void;
}

export function SavingsBreakdownModal({
  open,
  mes,
  anio,
  ingresosDetalle,
  ahorroCajitas,
  apartadoTarjetaTotal,
  isOnline,
  onClose,
  onMoveClick,
}: SavingsBreakdownModalProps) {
  const groups = useMemo(() => {
    const cajitaNu: IngresoMovimiento[] = [];
    const bolsillosAhorro: IngresoMovimiento[] = [];
    const apartadoTarjeta: IngresoMovimiento[] = [];

    for (const inc of ingresosDetalle) {
      if (inc.disponibilidad === 'Apartado para Tarjeta') {
        apartadoTarjeta.push(inc);
      } else if (inc.disponibilidad === 'Ahorro / Cajita / Bolsillo') {
        if (inc.cuenta === 'Cajita de Ahorro Nu') {
          cajitaNu.push(inc);
        } else {
          bolsillosAhorro.push(inc);
        }
      }
    }

    const sum = (items: IngresoMovimiento[]) =>
      items.reduce((acc, item) => acc + item.valor, 0);

    return {
      cajitaNu,
      cajitaNuTotal: sum(cajitaNu),
      bolsillosAhorro,
      bolsillosAhorroTotal: sum(bolsillosAhorro),
      apartadoTarjeta,
      apartadoTarjetaItemsTotal: sum(apartadoTarjeta),
    };
  }, [ingresosDetalle]);

  if (!open) return null;

  const totalGuardado =
    groups.cajitaNuTotal + groups.bolsillosAhorroTotal + groups.apartadoTarjetaItemsTotal;

  const renderSection = (params: {
    title: string;
    subtitle: string;
    total: number;
    items: IngresoMovimiento[];
    accent: 'violet' | 'amber';
    icon: typeof PiggyBank;
  }) => {
    const { title, subtitle, total, items, accent, icon: Icon } = params;
    const isAmber = accent === 'amber';

    return (
      <section
        className={`rounded-2xl border p-3.5 ${
          isAmber
            ? 'border-amber-500/30 bg-amber-950/20'
            : 'border-violet-500/30 bg-violet-950/20'
        }`}
      >
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800/70">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                isAmber
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-violet-500/15 text-violet-300'
              }`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-xs font-semibold text-slate-100">
                {title}
              </h3>
              <p className="truncate text-[10px] text-slate-400">{subtitle}</p>
            </div>
          </div>
          <p
            className={`shrink-0 text-sm font-bold ${
              isAmber ? 'text-amber-300' : 'text-violet-200'
            }`}
          >
            {formatCOP(total)}
          </p>
        </div>

        {items.length === 0 ? (
          <p className="pt-2.5 text-[11px] text-slate-400">
            Sin movimientos en este grupo en {mes}.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-800/60">
            {items.map((inc) => (
              <li
                key={`${inc.rowNumber}-${inc.concepto}`}
                className="flex items-center justify-between gap-2.5 py-2.5 first:pt-1 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-100">
                    {inc.concepto}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    {inc.categoria} · {formatShortDateCO(inc.fecha)}
                    {inc.cuenta && inc.cuenta !== 'Cajita de Ahorro Nu' && inc.cuenta !== 'Bolsillo Bancolombia'
                      ? ` · ${inc.cuenta}`
                      : ''}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`text-xs font-bold ${
                      isAmber ? 'text-amber-200' : 'text-violet-200'
                    }`}
                  >
                    {formatCOP(inc.valor)}
                  </span>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => onMoveClick(inc)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2 text-[10px] font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                    title={`Mover ${inc.concepto}`}
                  >
                    <ArrowRightLeft className="h-3 w-3" />
                    Mover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="savings-breakdown-title"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <PiggyBank className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="savings-breakdown-title"
                className="truncate text-base font-semibold text-slate-100"
              >
                Desglose Cajitas y Bolsillos
              </h2>
              <p className="truncate text-xs text-slate-400">
                {mes} {anio} · Total apartado: {formatCOP(totalGuardado || apartadoTarjetaTotal + ahorroCajitas.total)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar desglose"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {renderSection({
            title: 'Cajita de Ahorro Nu',
            subtitle: 'Ahorro y metas guardadas',
            total: groups.cajitaNuTotal,
            items: groups.cajitaNu,
            accent: 'violet',
            icon: PiggyBank,
          })}

          {renderSection({
            title: 'Bolsillos Bancolombia (Ahorro)',
            subtitle: 'Metas y reservas no gastables',
            total: groups.bolsillosAhorroTotal,
            items: groups.bolsillosAhorro,
            accent: 'violet',
            icon: Wallet,
          })}

          {renderSection({
            title: 'Apartado para Tarjetas',
            subtitle: 'Bolsillo Pago Tarjeta (comprometido)',
            total: groups.apartadoTarjetaItemsTotal,
            items: groups.apartadoTarjeta,
            accent: 'amber',
            icon: CreditCard,
          })}
        </div>

        {ahorroCajitas.acumuladoPorCuenta.length > 0 && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Acumulado histórico en ahorro (todos los meses)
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

        <button
          type="button"
          onClick={onClose}
          className="mt-4 min-h-[46px] w-full rounded-xl bg-slate-800 px-4 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
        >
          Listo
        </button>
      </div>
    </div>
  );
}
