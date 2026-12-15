import React, { useMemo } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  FolderKanban,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { useCalendar } from '@renderer/context/CalendarContext';
import { moduleRegistry } from '@renderer/core/moduleRegistry';
import {
  addDays,
  addMonths,
  getWeekDays,
  MONTH_NAMES_PT,
  MONTH_SHORT_PT,
} from '@shared/dateUtils';

interface HeaderProps {
  appSection: 'calendar' | 'projects' | 'terminals';
  onChangeAppSection: (section: 'calendar' | 'projects' | 'terminals') => void;
  onToggleSidebar: () => void;
  onOpenSettings: (tab?: 'general' | 'google' | 'notifications' | 'modules') => void;
}

export const Header: React.FC<HeaderProps> = ({
  appSection,
  onChangeAppSection,
  onToggleSidebar,
  onOpenSettings,
}) => {
  const {
    activeView,
    setActiveView,
    anchorDate,
    setAnchorDate,
    goToToday,
    settings,
    resolvedTheme,
    setTheme,
    syncStatus,
    syncNow,
    connectGoogle,
    searchQuery,
    setSearchQuery,
  } = useCalendar();

  const customViews = useMemo(() => {
    const enabled = moduleRegistry.getEnabled(settings.enabledModules);
    return enabled.flatMap((m) => m.customViews ?? []);
  }, [settings.enabledModules]);

  const periodTitle = useMemo(() => {
    if (activeView === 'year') {
      return `${anchorDate.getFullYear()}`;
    }
    if (activeView === 'week') {
      const days = getWeekDays(anchorDate, settings.weekStartsOn);
      const first = days[0];
      const last = days[6];
      if (first.getMonth() === last.getMonth()) {
        return `${MONTH_NAMES_PT[first.getMonth()]} ${first.getFullYear()}`;
      }
      if (first.getFullYear() === last.getFullYear()) {
        return `${MONTH_SHORT_PT[first.getMonth()]} – ${MONTH_SHORT_PT[last.getMonth()]} ${first.getFullYear()}`;
      }
      return `${MONTH_SHORT_PT[first.getMonth()]} ${first.getFullYear()} – ${MONTH_SHORT_PT[last.getMonth()]} ${last.getFullYear()}`;
    }
    return `${MONTH_NAMES_PT[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`;
  }, [activeView, anchorDate, settings.weekStartsOn]);

  const handleNavigate = (dir: -1 | 1) => {
    if (activeView === 'week') {
      setAnchorDate(addDays(anchorDate, dir * 7));
    } else if (activeView === 'month') {
      setAnchorDate(addMonths(anchorDate, dir));
    } else if (activeView === 'year') {
      setAnchorDate(
        new Date(anchorDate.getFullYear() + dir, anchorDate.getMonth(), 1)
      );
    } else {
      setAnchorDate(addMonths(anchorDate, dir));
    }
  };

  const toggleQuickTheme = () => {
    void setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const isSyncing = syncStatus.state === 'syncing';
  const googleConnected = settings.googleAuth.connected;
  const googleConfigured = Boolean(settings.googleAuth.configured);

  const handleHeaderGoogleClick = () => {
    if (googleConfigured) {
      void connectGoogle();
    } else {
      onOpenSettings('google');
    }
  };

  return (
    <header className="h-14 shrink-0 border-b border-line-subtle bg-surface-base px-3.5 flex items-center justify-between gap-3">
      {/* Left: Brand + Section Switcher + Calendar Navigation */}
      <div className="flex items-center gap-2 min-w-0">
        {appSection === 'calendar' && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-2 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
            title="Alternar barra lateral"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-2 mr-1">
          <img
            src="./logo.png"
            alt="Chronos Calendar"
            className="w-8 h-8 rounded-lg shadow-sm select-none"
            draggable={false}
          />
          <span className="font-bold text-sm tracking-tight text-content-primary hidden sm:inline">
            Chronos
          </span>
        </div>

        {/* Main Workspace Switcher: Calendário | Projetos */}
        <div className="inline-flex items-center p-0.5 rounded-xl bg-surface-subtle border border-line-subtle mr-1">
          <button
            type="button"
            onClick={() => onChangeAppSection('calendar')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              appSection === 'calendar'
                ? 'bg-surface-elevated text-accent shadow-sm'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Calendário</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeAppSection('projects')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              appSection === 'projects'
                ? 'bg-surface-elevated text-accent shadow-sm'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Projetos</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeAppSection('terminals')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              appSection === 'terminals'
                ? 'bg-surface-elevated text-accent shadow-sm'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Terminais</span>
          </button>
        </div>

        {appSection === 'calendar' && (
          <>
            <button
              type="button"
              onClick={goToToday}
              className="px-3 py-1.5 rounded-lg border border-line-strong text-xs font-semibold text-content-primary hover:bg-surface-hover transition-colors"
            >
              Hoje
            </button>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => handleNavigate(-1)}
                className="p-1.5 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
                title="Período anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleNavigate(1)}
                className="p-1.5 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
                title="Próximo período"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <h1 className="text-base font-bold text-content-primary truncate ml-1">
              {periodTitle}
            </h1>
          </>
        )}
      </div>

      {/* Center: Search (Calendar mode) */}
      {appSection === 'calendar' ? (
        <div className="hidden md:flex items-center relative w-52 lg:w-60">
          <Search className="w-3.5 h-3.5 text-content-muted absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar eventos..."
            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 text-content-muted hover:text-content-primary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Right: View Switcher + Google Sync + Theme + Settings */}
      <div className="flex items-center gap-2 shrink-0">
        {appSection === 'calendar' && (
          <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-line-subtle">
            {(
              [
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mês' },
                { id: 'year', label: 'Ano' },
                ...customViews.map((v) => ({ id: v.id, label: v.label })),
              ] as Array<{ id: string; label: string }>
            ).map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                    active
                      ? 'bg-surface-elevated text-accent shadow-sm'
                      : 'text-content-secondary hover:text-content-primary'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Google Sync Button */}
        {googleConnected ? (
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={isSyncing}
            title={
              syncStatus.message ||
              (syncStatus.lastSyncAt
                ? `Última sincronização: ${new Date(syncStatus.lastSyncAt).toLocaleTimeString('pt-BR')}`
                : 'Sincronizar com Google Calendar')
            }
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              syncStatus.state === 'error'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                : 'border-line-subtle bg-surface-subtle hover:bg-surface-hover text-content-primary'
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-accent' : 'text-emerald-500'}`}
            />
            <span className="hidden xl:inline">
              {isSyncing ? 'Sincronizando...' : 'Google Sync'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleHeaderGoogleClick}
            title={
              googleConfigured
                ? 'Abrir navegador e entrar com sua conta Google'
                : 'Configurar e conectar ao Google Calendar'
            }
            className="px-2.5 py-1.5 rounded-lg border border-line-subtle bg-surface-subtle hover:bg-surface-hover text-content-primary text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <CloudOff className="w-3.5 h-3.5 text-content-secondary" />
            <span className="hidden xl:inline">Entrar com Google</span>
          </button>
        )}

        {/* Theme Switcher */}
        <button
          type="button"
          onClick={toggleQuickTheme}
          className="p-2 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
          title={
            resolvedTheme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'
          }
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>

        {/* Settings */}
        <button
          type="button"
          onClick={() => onOpenSettings('general')}
          className="p-2 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
          title="Configurações"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
