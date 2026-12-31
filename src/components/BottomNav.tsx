import { BarChart3, PlusCircle, Settings } from 'lucide-react';
import type { AppTab } from '../types/budget';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  pendingQueueCount: number;
  isConfigured: boolean;
}

const TABS: ReadonlyArray<{
  id: AppTab;
  label: string;
  Icon: typeof PlusCircle;
}> = [
  { id: 'register', label: 'Registrar', Icon: PlusCircle },
  { id: 'summary', label: 'Resumen', Icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', Icon: Settings },
];

export function BottomNav({
  activeTab,
  onChange,
  pendingQueueCount,
  isConfigured,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/90 bg-slate-950/95 backdrop-blur-md safe-bottom"
    >
      <div className="mx-auto grid max-w-lg grid-cols-3 gap-1 px-2 pt-1.5">
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          const showBadge =
            (id === 'settings' && (!isConfigured || pendingQueueCount > 0));

          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-teal-500/15 text-teal-300'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200 active:bg-slate-800'
              }`}
            >
              <span className="relative">
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                {showBadge && (
                  <span
                    className={`absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-slate-950 ${
                      !isConfigured ? 'bg-rose-400' : 'bg-amber-400'
                    }`}
                  >
                    {!isConfigured ? '!' : pendingQueueCount}
                  </span>
                )}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
