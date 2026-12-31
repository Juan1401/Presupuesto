import { CloudOff, RefreshCw } from 'lucide-react';

interface OfflineBannerProps {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  onSync: () => void;
}

export function OfflineBanner({
  isOnline,
  pendingCount,
  isSyncing,
  onSync,
}: OfflineBannerProps) {
  if (isOnline && pendingCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      className={`border-b px-4 py-2.5 text-sm ${
        !isOnline
          ? 'border-amber-500/30 bg-amber-950/70 text-amber-200'
          : 'border-teal-500/30 bg-teal-950/70 text-teal-100'
      }`}
    >
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <CloudOff className="h-4 w-4 shrink-0 text-amber-400" />
          <p className="truncate text-xs sm:text-sm font-medium">
            {!isOnline ? (
              <>
                Sin conexión
                {pendingCount > 0
                  ? ` · ${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'} en cola`
                  : ' · Los registros se guardarán en cola'}
              </>
            ) : (
              <>
                {pendingCount} {pendingCount === 1 ? 'registro pendiente' : 'registros pendientes'} por sincronizar
              </>
            )}
          </p>
        </div>

        {pendingCount > 0 && (
          <button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={onSync}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Sincronizando...' : 'Sincronizar'}
          </button>
        )}
      </div>
    </div>
  );
}
