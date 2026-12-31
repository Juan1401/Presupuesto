import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Link2,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppSettings, PingResponse } from '../types/budget';

interface SettingsTabProps {
  settings: AppSettings;
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  onSaveSettings: (next: AppSettings) => void;
  onTestConnection: (candidate: AppSettings) => Promise<PingResponse | null>;
  onSyncQueue: () => Promise<void>;
  onExportCsv: () => void;
}

export function SettingsTab({
  settings,
  isOnline,
  pendingCount,
  isSyncing,
  onSaveSettings,
  onTestConnection,
  onSyncQueue,
  onExportCsv,
}: SettingsTabProps) {
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [apiToken, setApiToken] = useState(settings.apiToken);
  const [showPin, setShowPin] = useState(false);
  const [testing, setTesting] = useState(false);
  const [pingResult, setPingResult] = useState<PingResponse | null>(null);

  useEffect(() => {
    setApiUrl(settings.apiUrl);
    setApiToken(settings.apiToken);
  }, [settings]);

  const urlLooksValid =
    !apiUrl.trim() ||
    (/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec(\?.*)?$/i.test(apiUrl.trim()));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      apiUrl: apiUrl.trim(),
      apiToken: apiToken.trim(),
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setPingResult(null);
    try {
      const candidate: AppSettings = {
        apiUrl: apiUrl.trim(),
        apiToken: apiToken.trim(),
      };
      onSaveSettings(candidate);
      const res = await onTestConnection(candidate);
      if (res) {
        setPingResult(res);
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Configuración de conexión */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-4 shadow-lg"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Conexión con Google Sheets
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            Configura la URL publicada de tu Google Apps Script (terminada en <code className="text-teal-300">/exec</code>) y tu PIN secreto.
          </p>
        </div>

        <div>
          <label htmlFor="settings-url" className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Link2 className="h-3.5 w-3.5 text-teal-400" />
            URL del Web App (/exec)
          </label>
          <input
            id="settings-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://script.google.com/macros/s/.../exec"
            value={apiUrl}
            onChange={(e) => setApiUrl(e.target.value)}
            className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3.5 text-sm text-slate-100 placeholder-slate-500 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          {!urlLooksValid && (
            <p className="mt-1.5 text-[11px] text-amber-300">
              Verifica que la URL sea una implementación de Google Apps Script terminada en <code>/exec</code>.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="settings-pin" className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Lock className="h-3.5 w-3.5 text-teal-400" />
            PIN secreto (API_TOKEN)
          </label>
          <div className="mt-1.5 flex items-center rounded-xl border border-slate-700/80 bg-slate-950 pr-1.5 focus-within:border-teal-400 focus-within:ring-2 focus-within:ring-teal-500/20">
            <input
              id="settings-pin"
              type={showPin ? 'text' : 'password'}
              autoComplete="off"
              placeholder="Ingresa tu PIN configurado en Apps Script"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              className="min-h-[46px] w-full bg-transparent px-3.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPin((prev) => !prev)}
              aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
          <p>
            La URL y el PIN se almacenan únicamente en <code className="text-slate-300">localStorage</code> de este navegador y nunca se guardan en el repositorio.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="submit"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-teal-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-teal-400"
          >
            <Save className="h-4 w-4" />
            Guardar
          </button>

          <button
            type="button"
            disabled={testing || !isOnline || !apiUrl.trim() || !apiToken.trim()}
            onClick={handleTest}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-teal-500/40 bg-teal-500/15 px-4 text-sm font-semibold text-teal-200 transition hover:bg-teal-500/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} />
            {testing ? 'Probando...' : 'Probar conexión'}
          </button>
        </div>

        {pingResult && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-950/40 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-semibold">Libro conectado: {pingResult.sheetTitle}</p>
              <p className="mt-0.5 text-emerald-300/90">{pingResult.message}</p>
            </div>
          </div>
        )}
      </form>

      {/* Sincronización y respaldo */}
      <section className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-4 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">
            Offline y Respaldo Local
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              isOnline
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {isOnline ? 'En línea' : 'Sin conexión'}
          </span>
        </div>

        <p className="text-xs text-slate-400">
          Operaciones pendientes en cola local:{' '}
          <strong className={pendingCount > 0 ? 'text-amber-300' : 'text-slate-200'}>
            {pendingCount}
          </strong>
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={!isOnline || isSyncing || pendingCount === 0}
            onClick={onSyncQueue}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 text-sm font-semibold text-amber-200 transition hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing
              ? 'Sincronizando cola...'
              : `Sincronizar cola offline (${pendingCount})`}
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
          >
            <Download className="h-4 w-4 text-teal-400" />
            Exportar respaldo local (.csv)
          </button>
        </div>
      </section>
    </div>
  );
}
