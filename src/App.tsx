import { useCallback, useEffect, useRef, useState } from 'react';
import { Wallet } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import type { MoveIncomeActionOptions } from './components/MoveIncomeModal';
import { OfflineBanner } from './components/OfflineBanner';
import { RegisterTab } from './components/RegisterTab';
import { SettingsTab } from './components/SettingsTab';
import { SummaryTab } from './components/SummaryTab';
import { Toast } from './components/Toast';
import {
  ApiNetworkError,
  addExpense,
  addIncomeEntry,
  deleteIncomeEntry,
  fetchSummary,
  importLegacyIncomes,
  loadFixedExpenses,
  markCardPaid,
  moveIncomeEntry,
  pingServer,
  saveIncome,
  updateExpenseStatus,
} from './services/api';
import {
  createOperationId,
  isConfigured,
  loadCachedSummary,
  loadLocalHistory,
  loadOfflineQueue,
  loadSettings,
  markLocalHistorySynced,
  prependLocalHistory,
  saveCachedSummary,
  saveOfflineQueue,
  saveSettings,
} from './services/storage';
import type {
  AddExpensePayload,
  AddIncomePayload,
  AppSettings,
  AppTab,
  EstadoGasto,
  IngresoMovimiento,
  LocalMovementItem,
  MedioPago,
  MesNombre,
  Movimiento,
  OfflineOperation,
  PingResponse,
  QuincenaFilter,
  SummaryResponse,
  ToastMessage,
} from './types/budget';
import { exportBackupCSV } from './utils/csv';
import { getDefaultMonth, getDefaultYear } from './utils/format';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('register');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queue, setQueue] = useState<OfflineOperation[]>(() => loadOfflineQueue());
  const [localHistory, setLocalHistory] = useState<LocalMovementItem[]>(() => loadLocalHistory());
  const [isSyncing, setIsSyncing] = useState(false);

  // Estado Resumen
  const [summaryAnio, setSummaryAnio] = useState<number>(() => getDefaultYear());
  const [summaryMes, setSummaryMes] = useState<MesNombre>(() => getDefaultMonth());
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [summaryCachedAt, setSummaryCachedAt] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);

  const configured = isConfigured(settings);

  const showToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: createOperationId(), tone, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  // Cargar resumen (con fallback a caché local)
  const loadSummaryData = useCallback(
    async (anio: number, mes: MesNombre, silent = false) => {
      const cached = loadCachedSummary(anio, mes);
      if (cached) {
        setSummary(cached.data);
        setSummaryCachedAt(cached.cachedAt);
      } else {
        setSummary(null);
        setSummaryCachedAt(null);
      }

      if (!isConfigured(settings)) return;
      if (!navigator.onLine) {
        if (!silent && !cached) {
          showToast('warning', 'Sin conexión y sin caché local para este mes.');
        }
        return;
      }

      setSummaryLoading(true);
      try {
        const fresh = await fetchSummary(settings, anio, mes);
        setSummary(fresh);
        setSummaryCachedAt(null);
        saveCachedSummary(fresh);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo consultar el resumen.';
        if (!silent) {
          showToast('error', msg);
        }
      } finally {
        setSummaryLoading(false);
      }
    },
    [settings, showToast]
  );

  // Sincronización de cola offline
  const syncOfflineQueue = useCallback(
    async (silentIfEmpty = false) => {
      if (syncingRef.current) return;
      const currentQueue = loadOfflineQueue();
      if (currentQueue.length === 0) {
        if (!silentIfEmpty) {
          showToast('info', 'No hay registros pendientes en la cola offline.');
        }
        return;
      }
      if (!navigator.onLine) {
        showToast('warning', 'Sigues sin conexión. Intenta sincronizar cuando vuelva internet.');
        return;
      }
      if (!isConfigured(settings)) {
        showToast('warning', 'Configura URL y PIN en Ajustes para sincronizar la cola.');
        return;
      }

      syncingRef.current = true;
      setIsSyncing(true);

      const remaining: OfflineOperation[] = [];
      const syncedIds: string[] = [];
      let stoppedByNetwork = false;
      let lastError = '';

      try {
        for (let i = 0; i < currentQueue.length; i++) {
          const op = currentQueue[i];
          if (stoppedByNetwork) {
            remaining.push(op);
            continue;
          }
          try {
            if (op.type === 'add') {
              await addExpense(settings, op.payload);
            } else if (op.type === 'addIncome') {
              await addIncomeEntry(settings, op.payload);
            } else {
              await saveIncome(settings, op.payload);
            }
            syncedIds.push(op.id);
          } catch (err) {
            remaining.push(op);
            if (err instanceof ApiNetworkError) {
              stoppedByNetwork = true;
              lastError = err.message;
            } else {
              lastError = err instanceof Error ? err.message : 'Error al sincronizar un registro.';
            }
          }
        }

        saveOfflineQueue(remaining);
        setQueue(remaining);

        if (syncedIds.length > 0) {
          setLocalHistory((prev) => markLocalHistorySynced(prev, syncedIds));
        }

        if (syncedIds.length > 0 && remaining.length === 0) {
          showToast(
            'success',
            `Sincronización completa: ${syncedIds.length} ${
              syncedIds.length === 1 ? 'registro enviado' : 'registros enviados'
            } a Google Sheets.`
          );
          if (activeTab === 'summary') {
            void loadSummaryData(summaryAnio, summaryMes, true);
          }
        } else if (syncedIds.length > 0 && remaining.length > 0) {
          showToast(
            'warning',
            `Se sincronizaron ${syncedIds.length}, pero quedan ${remaining.length} en cola. ${lastError}`
          );
        } else if (lastError) {
          showToast('error', `No se pudo sincronizar la cola: ${lastError}`);
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [activeTab, loadSummaryData, settings, showToast, summaryAnio, summaryMes]
  );

  // Listeners de conectividad (auto-reintento al recuperar online)
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueue(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueue]);

  // Al iniciar la app en línea con cola pendiente, sincronizar automáticamente
  useEffect(() => {
    if (isOnline && configured && queue.length > 0) {
      void syncOfflineQueue(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);

  // Cargar resumen al entrar en la pestaña Resumen o cambiar mes/año
  useEffect(() => {
    if (activeTab === 'summary') {
      void loadSummaryData(summaryAnio, summaryMes, false);
    }
  }, [activeTab, summaryAnio, summaryMes, loadSummaryData]);

  // Registrar Gasto (online con fallback automático a cola offline)
  const handleSubmitExpense = async (payload: AddExpensePayload): Promise<boolean> => {
    if (!configured) {
      showToast('warning', 'Configura primero la URL y el PIN en la pestaña Ajustes.');
      setActiveTab('settings');
      return false;
    }

    const opId = createOperationId();
    const nowIso = new Date().toISOString();
    const cuotasBadge = payload.totalCuotas > 1 ? `1/${payload.totalCuotas}` : '1/1';
    const detalle =
      payload.totalCuotas > 1 && payload.programarFuturas
        ? `${payload.medio} · ${payload.totalCuotas} cuotas`
        : `${payload.medio} · ${payload.quincena}`;

    const enqueueLocal = (reasonMsg: string) => {
      const nextOp: OfflineOperation = {
        id: opId,
        type: 'add',
        createdAt: nowIso,
        payload,
      };
      const nextQueue = [...loadOfflineQueue(), nextOp];
      saveOfflineQueue(nextQueue);
      setQueue(nextQueue);

      setLocalHistory((prev) =>
        prependLocalHistory(prev, {
          id: opId,
          kind: 'gasto',
          fecha: payload.fecha,
          concepto: payload.concepto,
          valor: payload.valor,
          detalle,
          estadoSync: 'queued',
          createdAt: nowIso,
          quincena: payload.quincena,
          medio: payload.medio,
          categoria: payload.categoria,
          cuotas: cuotasBadge,
          estado: payload.estado,
        })
      );
      showToast('warning', reasonMsg);
      return true;
    };

    if (!navigator.onLine) {
      return enqueueLocal('Sin conexión: gasto guardado en cola local para sincronizar luego.');
    }

    try {
      const res = await addExpense(settings, payload);
      setLocalHistory((prev) =>
        prependLocalHistory(prev, {
          id: opId,
          kind: 'gasto',
          fecha: payload.fecha,
          concepto: payload.concepto,
          valor: payload.valor,
          detalle,
          estadoSync: 'synced',
          createdAt: nowIso,
          quincena: payload.quincena,
          medio: payload.medio,
          categoria: payload.categoria,
          cuotas: cuotasBadge,
          estado: payload.estado,
        })
      );
      showToast('success', res.message || 'Gasto registrado en Google Sheets.');
      return true;
    } catch (err) {
      if (err instanceof ApiNetworkError) {
        return enqueueLocal('Error de red: gasto encolado localmente para reintentar automáticamente.');
      }
      showToast('error', err instanceof Error ? err.message : 'No se pudo registrar el gasto.');
      return false;
    }
  };

  // Registrar Ingreso Detallado (online con fallback automático a cola offline)
  const handleSubmitIncome = async (payload: AddIncomePayload): Promise<boolean> => {
    if (!configured) {
      showToast('warning', 'Configura primero la URL y el PIN en la pestaña Ajustes.');
      setActiveTab('settings');
      return false;
    }

    const opId = createOperationId();
    const nowIso = new Date().toISOString();
    const dispShort =
      payload.disponibilidad === 'Ahorro / Cajita / Bolsillo'
        ? 'Cajita/Bolsillo'
        : payload.disponibilidad === 'Apartado para Tarjeta'
          ? 'Pago Tarjeta'
          : 'Disponible';
    const detalle = `${payload.cuenta} · ${payload.categoria} · ${dispShort}`;

    const enqueueLocal = (reasonMsg: string) => {
      const nextOp: OfflineOperation = {
        id: opId,
        type: 'addIncome',
        createdAt: nowIso,
        payload,
      };
      const nextQueue = [...loadOfflineQueue(), nextOp];
      saveOfflineQueue(nextQueue);
      setQueue(nextQueue);

      setLocalHistory((prev) =>
        prependLocalHistory(prev, {
          id: opId,
          kind: 'ingreso',
          fecha: payload.fecha,
          concepto: payload.concepto,
          valor: payload.valor,
          detalle,
          estadoSync: 'queued',
          createdAt: nowIso,
          quincena: payload.rubro,
          medio: payload.cuenta,
          categoria: payload.categoria,
          estado: payload.disponibilidad,
        })
      );
      showToast('warning', reasonMsg);
      return true;
    };

    if (!navigator.onLine) {
      return enqueueLocal('Sin conexión: ingreso guardado en cola local.');
    }

    try {
      const res = await addIncomeEntry(settings, payload);
      setLocalHistory((prev) =>
        prependLocalHistory(prev, {
          id: opId,
          kind: 'ingreso',
          fecha: payload.fecha,
          concepto: payload.concepto,
          valor: payload.valor,
          detalle,
          estadoSync: 'synced',
          createdAt: nowIso,
          quincena: payload.rubro,
          medio: payload.cuenta,
          categoria: payload.categoria,
          estado: payload.disponibilidad,
        })
      );
      showToast('success', res.message || `Ingreso registrado en ${payload.cuenta}.`);
      return true;
    } catch (err) {
      if (err instanceof ApiNetworkError) {
        return enqueueLocal('Error de red: ingreso encolado localmente para sincronizar luego.');
      }
      showToast('error', err instanceof Error ? err.message : 'No se pudo guardar el ingreso.');
      return false;
    }
  };

  // Acciones de Resumen
  const handleLoadFixedExpenses = async () => {
    try {
      const res = await loadFixedExpenses(settings, {
        anio: summaryAnio,
        mes: summaryMes,
      });
      showToast('success', res.message);
      await loadSummaryData(summaryAnio, summaryMes, true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error al cargar gastos fijos.');
    }
  };

  const handleMarkCardPaid = async (medio: MedioPago, quincena: QuincenaFilter) => {
    try {
      const res = await markCardPaid(settings, {
        anio: summaryAnio,
        mes: summaryMes,
        medio,
        quincena,
      });
      showToast('success', res.message);
      await loadSummaryData(summaryAnio, summaryMes, true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error al marcar tarjeta como pagada.');
    }
  };

  const handleUpdateStatus = async (mov: Movimiento, nextEstado: EstadoGasto) => {
    try {
      await updateExpenseStatus(settings, {
        rowNumber: mov.rowNumber,
        concepto: mov.concepto,
        estado: nextEstado,
      });
      showToast('success', `"${mov.concepto}" actualizado a ${nextEstado}.`);
      await loadSummaryData(summaryAnio, summaryMes, true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  };

  const handleMoveIncome = async (
    income: IngresoMovimiento,
    options: MoveIncomeActionOptions
  ) => {
    try {
      const res = await moveIncomeEntry(settings, {
        rowNumber: income.rowNumber,
        concepto: income.concepto,
        cuenta: options.cuenta,
        disponibilidad: options.disponibilidad,
        monto: options.monto,
        nuevoConcepto: options.nuevoConcepto,
        fechaMovimiento: options.fechaMovimiento,
      });
      showToast('success', res.message);
      await loadSummaryData(summaryAnio, summaryMes, true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo mover el ingreso.');
    }
  };

  const handleDeleteIncome = async (income: IngresoMovimiento) => {
    try {
      const res = await deleteIncomeEntry(settings, {
        rowNumber: income.rowNumber,
        concepto: income.concepto,
      });
      showToast('success', res.message);
      await loadSummaryData(summaryAnio, summaryMes, true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudo eliminar el ingreso.');
    }
  };

  const handleImportLegacyIncomes = async () => {
    try {
      const res = await importLegacyIncomes(settings, {
        anio: summaryAnio,
        mes: summaryMes,
      });
      showToast('success', res.message);
      await loadSummaryData(summaryAnio, summaryMes, true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'No se pudieron importar los saldos previos.');
    }
  };

  // Acciones de Ajustes
  const handleSaveSettings = (next: AppSettings) => {
    saveSettings(next);
    setSettings(next);
    showToast('success', 'Ajustes guardados en este dispositivo.');
  };

  const handleTestConnection = async (candidate: AppSettings): Promise<PingResponse | null> => {
    try {
      const res = await pingServer(candidate);
      showToast('success', `Conexión verificada: ${res.sheetTitle}`);
      return res;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Fallo al probar conexión.');
      return null;
    }
  };

  const handleExportCsv = () => {
    exportBackupCSV({
      localHistory,
      queue,
      cachedMovements: summary?.movimientos,
      cachedIncomes: summary?.ingresosDetalle,
    });
    showToast('info', 'Respaldo local exportado en formato CSV.');
  };

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      {/* Header compacto sticky */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md safe-top">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-50">
                Presupuesto COP
              </h1>
              <p className="text-[11px] text-slate-400">
                {activeTab === 'register'
                  ? 'Registro rápido quincenal'
                  : activeTab === 'summary'
                    ? `Control mensual · ${summaryMes} ${summaryAnio}`
                    : 'Conexión y respaldo local'}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              isOnline
                ? 'border-teal-500/30 bg-teal-500/10 text-teal-300'
                : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOnline ? 'bg-teal-400' : 'bg-amber-400'
              }`}
            />
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>

        <OfflineBanner
          isOnline={isOnline}
          pendingCount={queue.length}
          isSyncing={isSyncing}
          onSync={() => void syncOfflineQueue(false)}
        />
      </header>

      {/* Contenido principal */}
      <main className="mx-auto max-w-lg px-4 pb-24 pt-4">
        {activeTab === 'register' && (
          <RegisterTab
            isOnline={isOnline}
            isConfigured={configured}
            localHistory={localHistory}
            onSubmitExpense={handleSubmitExpense}
            onSubmitIncome={handleSubmitIncome}
            onGoToSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'summary' && (
          <SummaryTab
            anio={summaryAnio}
            mes={summaryMes}
            summary={summary}
            cachedAt={summaryCachedAt}
            loading={summaryLoading}
            isConfigured={configured}
            isOnline={isOnline}
            onChangeAnio={setSummaryAnio}
            onChangeMes={setSummaryMes}
            onRefresh={() => void loadSummaryData(summaryAnio, summaryMes, false)}
            onLoadFixedExpenses={handleLoadFixedExpenses}
            onMarkCardPaid={handleMarkCardPaid}
            onUpdateStatus={handleUpdateStatus}
            onMoveIncome={handleMoveIncome}
            onDeleteIncome={handleDeleteIncome}
            onImportLegacyIncomes={handleImportLegacyIncomes}
            onGoToSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={settings}
            isOnline={isOnline}
            pendingCount={queue.length}
            isSyncing={isSyncing}
            onSaveSettings={handleSaveSettings}
            onTestConnection={handleTestConnection}
            onSyncQueue={() => syncOfflineQueue(false)}
            onExportCsv={handleExportCsv}
          />
        )}
      </main>

      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <BottomNav
        activeTab={activeTab}
        onChange={setActiveTab}
        pendingQueueCount={queue.length}
        isConfigured={configured}
      />
    </div>
  );
}
