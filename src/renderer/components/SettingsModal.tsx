import React, { useEffect, useState } from 'react';
import {
  Bell,
  Blocks,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  FileUp,
  FolderOpen,
  FolderSync,
  Keyboard,
  LogIn,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sun,
  Unplug,
  X,
} from 'lucide-react';
import type { ThemeMode, UpdateCheckResult } from '@shared/types';
import { useCalendar } from '@renderer/context/CalendarContext';
import { moduleRegistry } from '@renderer/core/moduleRegistry';
import { chronosClient } from '@renderer/services/chronosClient';

export type SettingsTab = 'general' | 'google' | 'notifications' | 'modules';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'general',
  onClose,
}) => {
  const {
    settings,
    syncStatus,
    updateSettings,
    setProjectsStateDirect,
    applySettingsDirect,
    saveGoogleCredentials,
    importGoogleCredentialsFile,
    importGoogleCredentialsText,
    connectGoogle,
    disconnectGoogle,
    syncNow,
    sendTestNotification,
  } = useCalendar();

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showManualGoogle, setShowManualGoogle] = useState(false);
  const [pastedJson, setPastedJson] = useState('');
  const [manualClientId, setManualClientId] = useState(settings.googleAuth.clientId || '');
  const [manualClientSecret, setManualClientSecret] = useState(
    settings.googleAuth.clientSecret || ''
  );
  const [appVersion, setAppVersion] = useState('1.2.0');
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [shortcutStatus, setShortcutStatus] = useState<{
    registered: boolean;
    accelerator: string;
  } | null>(null);
  const [notesDirFeedback, setNotesDirFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [pendingNotesDirConflict, setPendingNotesDirConflict] = useState<{
    dirPath: string;
    existingProjectsCount: number;
    existingNotesCount: number;
  } | null>(null);

  useEffect(() => {
    void chronosClient.system.getAppVersion().then(setAppVersion).catch(() => {});
    void chronosClient.system
      .getTrayShortcutStatus()
      .then(setShortcutStatus)
      .catch(() => {});
  }, [settings.trayShortcut, settings.trayShortcutEnabled]);

  useEffect(() => {
    if (!recordingShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingShortcut(false);
        return;
      }

      const ignoreOnlyModifiers = ['Control', 'Shift', 'Alt', 'Meta'];
      if (ignoreOnlyModifiers.includes(e.key)) return;

      const parts: string[] = [];
      if (e.ctrlKey) parts.push('Control');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      if (e.metaKey) parts.push('Super');

      let keyName = e.key;
      if (keyName === ' ') keyName = 'Space';
      else if (keyName.length === 1) keyName = keyName.toUpperCase();
      else if (keyName.startsWith('Arrow')) keyName = keyName.replace('Arrow', '');

      parts.push(keyName);
      const accelerator = parts.join('+');
      setRecordingShortcut(false);
      void updateSettings({ trayShortcut: accelerator, trayShortcutEnabled: true }).then(
        () => chronosClient.system.getTrayShortcutStatus().then(setShortcutStatus)
      );
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingShortcut, updateSettings]);

  const handlePickNotesDirectory = async () => {
    setNotesDirFeedback(null);
    setPendingNotesDirConflict(null);
    const picked = await chronosClient.projects.pickNotesDirectory();
    if (picked.canceled || !picked.dirPath) return;

    if (picked.hasExistingFile) {
      setPendingNotesDirConflict({
        dirPath: picked.dirPath,
        existingProjectsCount: picked.existingProjectsCount ?? 0,
        existingNotesCount: picked.existingNotesCount ?? 0,
      });
      return;
    }

    const res = await chronosClient.projects.setNotesDirectory(picked.dirPath, 'migrate');
    if (res.ok && res.settings && res.projectsState) {
      applySettingsDirect(res.settings);
      setProjectsStateDirect(res.projectsState);
      setNotesDirFeedback({
        type: 'success',
        text: 'Pasta configurada! Todas as suas notas e projetos atuais foram copiados para lá.',
      });
    } else {
      setNotesDirFeedback({
        type: 'error',
        text: res.error || 'Não foi possível salvar na pasta selecionada.',
      });
    }
  };

  const handleResolveNotesDirConflict = async (mode: 'migrate' | 'load') => {
    if (!pendingNotesDirConflict) return;
    const targetDir = pendingNotesDirConflict.dirPath;
    setPendingNotesDirConflict(null);
    const res = await chronosClient.projects.setNotesDirectory(targetDir, mode);
    if (res.ok && res.settings && res.projectsState) {
      applySettingsDirect(res.settings);
      setProjectsStateDirect(res.projectsState);
      setNotesDirFeedback({
        type: 'success',
        text:
          mode === 'load'
            ? 'Notas e projetos carregados diretamente da pasta selecionada!'
            : 'Suas notas atuais foram enviadas e salvas na pasta selecionada!',
      });
    } else {
      setNotesDirFeedback({
        type: 'error',
        text: res.error || 'Falha ao configurar a pasta selecionada.',
      });
    }
  };

  const handleResetNotesDirectory = async () => {
    setNotesDirFeedback(null);
    setPendingNotesDirConflict(null);
    const res = await chronosClient.projects.resetNotesDirectory();
    if (res.ok) {
      applySettingsDirect(res.settings);
      setProjectsStateDirect(res.projectsState);
      setNotesDirFeedback({
        type: 'success',
        text: 'Diretório restaurado para a pasta padrão do aplicativo.',
      });
    }
  };

  const handleReloadNotesDirectory = async () => {
    setNotesDirFeedback(null);
    const res = await chronosClient.projects.reloadNotesFromDirectory();
    if (res.ok && res.projectsState) {
      setProjectsStateDirect(res.projectsState);
      setNotesDirFeedback({
        type: 'success',
        text: 'Notas recarregadas da pasta sincronizada com sucesso!',
      });
    } else {
      setNotesDirFeedback({
        type: 'error',
        text: res.error || 'Não foi possível recarregar as notas da pasta.',
      });
    }
  };

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    try {
      const res = await chronosClient.system.checkForUpdates();
      setUpdateInfo(res);
    } finally {
      setUpdateChecking(false);
    }
  };

  const allModules = moduleRegistry.getAll();
  const googleConfigured = Boolean(settings.googleAuth.configured);

  const handleOneClickConnect = async () => {
    setAuthFeedback(null);
    setAuthBusy(true);
    try {
      const result = await connectGoogle();
      if (result.ok) {
        setAuthFeedback({
          type: 'success',
          text: `Conectado como ${result.email || 'sua conta Google'}! Agendas sincronizadas.`,
        });
      } else {
        setAuthFeedback({
          type: 'error',
          text: result.error || 'Não foi possível concluir o login no navegador.',
        });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleImportJson = async () => {
    setAuthFeedback(null);
    const res = await importGoogleCredentialsFile();
    if (res.cancelled) return;
    if (res.ok) {
      setShowManualGoogle(false);
      setAuthFeedback({
        type: 'success',
        text: 'Credencial do app importada! Agora clique em "Entrar com o Google" para abrir o navegador.',
      });
    } else {
      setAuthFeedback({
        type: 'error',
        text: res.error || 'Não foi possível importar o arquivo JSON.',
      });
    }
  };

  const handleSavePastedJson = async () => {
    setAuthFeedback(null);
    if (!pastedJson.trim()) return;
    const res = await importGoogleCredentialsText(pastedJson.trim());
    if (res.ok) {
      setPastedJson('');
      setShowManualGoogle(false);
      setAuthFeedback({
        type: 'success',
        text: 'JSON salvo com sucesso! Agora clique em "Entrar com o Google" para conectar.',
      });
    } else {
      setAuthFeedback({
        type: 'error',
        text: res.error || 'JSON inválido. Verifique o conteúdo colado.',
      });
    }
  };

  const handleSaveManualCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthFeedback(null);
    if (!manualClientId.trim()) {
      setAuthFeedback({ type: 'error', text: 'Informe o Client ID.' });
      return;
    }
    await saveGoogleCredentials(manualClientId.trim(), manualClientSecret.trim());
    setShowManualGoogle(false);
    setAuthFeedback({
      type: 'success',
      text: 'Credenciais salvas! Agora clique em "Entrar com o Google" para conectar.',
    });
  };

  const handleDisconnect = async () => {
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      await disconnectGoogle();
      setAuthFeedback({
        type: 'success',
        text: 'Conta Google desconectada. Seus dados locais continuam disponíveis.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-[560px] max-h-[90vh] rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line-subtle shrink-0">
          <h2 className="font-bold text-base text-content-primary">Configurações</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* Tabs Navigation */}
          <nav className="w-48 shrink-0 border-r border-line-subtle bg-surface-subtle/50 p-3 space-y-1">
            {(
              [
                { id: 'general', label: 'Geral & Tema', icon: Sliders },
                { id: 'google', label: 'Google Calendar', icon: Cloud },
                { id: 'notifications', label: 'Notificações', icon: Bell },
                { id: 'modules', label: 'Módulos', icon: Blocks },
              ] as Array<{ id: SettingsTab; label: string; icon: React.FC<{ className?: string }> }>
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-accent-soft text-accent'
                      : 'text-content-secondary hover:bg-surface-hover hover:text-content-primary'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Content Panel */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {tab === 'general' && (
              <>
                <div>
                  <h3 className="text-sm font-bold text-content-primary mb-1">Aparência</h3>
                  <p className="text-xs text-content-muted mb-3">
                    Alterne entre modo claro, escuro ou automático conforme o Windows.
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'light', label: 'Claro', icon: Sun },
                        { id: 'dark', label: 'Escuro', icon: Moon },
                        { id: 'system', label: 'Sistema', icon: Monitor },
                      ] as Array<{
                        id: ThemeMode;
                        label: string;
                        icon: React.FC<{ className?: string }>;
                      }>
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = settings.theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void updateSettings({ theme: opt.id })}
                          className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-2 transition-all ${
                            active
                              ? 'border-accent bg-accent-soft text-accent'
                              : 'border-line-subtle bg-surface-subtle text-content-secondary hover:border-line-strong'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-line-subtle">
                  <div>
                    <label className="block text-xs font-semibold text-content-secondary mb-1.5">
                      Primeiro dia da semana
                    </label>
                    <select
                      value={settings.weekStartsOn}
                      onChange={(e) =>
                        void updateSettings({
                          weekStartsOn: Number(e.target.value) as 0 | 1,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary"
                    >
                      <option value={0}>Domingo</option>
                      <option value={1}>Segunda-feira</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-content-secondary mb-1.5">
                      Visualização inicial
                    </label>
                    <select
                      value={settings.defaultView}
                      onChange={(e) =>
                        void updateSettings({
                          defaultView: e.target.value as 'week' | 'month' | 'year',
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary"
                    >
                      <option value="week">Semanal</option>
                      <option value="month">Mensal</option>
                      <option value="year">Anual</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-subtle border border-line-subtle cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-content-primary">
                      Manter na bandeja do sistema ao fechar
                    </div>
                    <div className="text-[11px] text-content-muted mt-0.5">
                      Permite continuar recebendo notificações de eventos em segundo plano.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.minimizeToTray}
                    onChange={(e) =>
                      void updateSettings({ minimizeToTray: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>

                {/* Global Tray Shortcut Configurator */}
                <div className="p-3.5 rounded-xl bg-surface-subtle border border-line-subtle space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Keyboard className="w-4 h-4 text-accent shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-content-primary">
                          Atalho global (Minimizar na bandeja / Voltar)
                        </div>
                        <div className="text-[11px] text-content-muted">
                          Funciona de qualquer janela do Windows para esconder ou trazer o Chronos à frente.
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.trayShortcutEnabled}
                      onChange={(e) =>
                        void updateSettings({
                          trayShortcutEnabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-blue-600 shrink-0"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setRecordingShortcut((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        recordingShortcut
                          ? 'bg-accent text-white border-accent animate-pulse'
                          : 'bg-surface-elevated text-content-primary border-line-strong hover:bg-surface-hover'
                      }`}
                    >
                      {recordingShortcut
                        ? 'Pressione a combinação desejada... (Esc cancela)'
                        : `Atalho atual: ${settings.trayShortcut || 'Nenhum'} — Clique para alterar`}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings({
                          trayShortcut: 'Alt+Shift+C',
                          trayShortcutEnabled: true,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-content-secondary hover:bg-surface-hover"
                    >
                      Padrão (Alt+Shift+C)
                    </button>

                    {settings.trayShortcutEnabled && shortcutStatus && (
                      <span
                        className={`text-[11px] font-semibold ${
                          shortcutStatus.registered
                            ? 'text-emerald-500'
                            : 'text-amber-500'
                        }`}
                      >
                        {shortcutStatus.registered
                          ? '✓ Ativo no Windows'
                          : '⚠ Atalho em uso por outro app'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Custom Cloud-Synced Notes Storage Directory */}
                <div className="p-3.5 rounded-xl bg-surface-subtle border border-line-subtle space-y-2.5">
                  <div className="flex items-start gap-2">
                    <FolderSync className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-content-primary">
                        Pasta de salvamento das Notas & Projetos (Nuvem)
                      </div>
                      <div className="text-[11px] text-content-muted mt-0.5">
                        Aponte para uma pasta do OneDrive, Google Drive ou Dropbox para
                        manter suas notas em backup e sincronizadas entre computadores.
                      </div>
                    </div>
                  </div>

                  <div className="px-3 py-2 rounded-lg bg-surface-elevated border border-line-subtle text-[11px] font-mono text-content-secondary break-all">
                    {settings.notesStorageDir
                      ? settings.notesStorageDir
                      : 'Padrão do aplicativo (local)'}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePickNotesDirectory()}
                      className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Alterar pasta...
                    </button>
                    <button
                      type="button"
                      onClick={() => void chronosClient.projects.openNotesDirectory()}
                      className="px-2.5 py-1.5 rounded-lg border border-line-strong text-content-primary hover:bg-surface-hover text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      Abrir pasta
                    </button>
                    {settings.notesStorageDir && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleReloadNotesDirectory()}
                          title="Recarregar notas da pasta sincronizada"
                          className="px-2.5 py-1.5 rounded-lg border border-line-subtle text-content-secondary hover:bg-surface-hover hover:text-content-primary text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Recarregar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResetNotesDirectory()}
                          className="px-2.5 py-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Voltar ao padrão
                        </button>
                      </>
                    )}
                  </div>

                  {pendingNotesDirConflict && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                      <div className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        Esta pasta já possui notas salvas ({pendingNotesDirConflict.existingProjectsCount} projeto(s),{' '}
                        {pendingNotesDirConflict.existingNotesCount} folha(s))
                      </div>
                      <p className="text-[11px] text-content-secondary">
                        Como deseja prosseguir com{' '}
                        <code className="text-[10px]">{pendingNotesDirConflict.dirPath}</code>?
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleResolveNotesDirConflict('load')}
                          className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                        >
                          Carregar notas da pasta
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveNotesDirConflict('migrate')}
                          className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface-elevated hover:bg-surface-hover text-content-primary text-xs font-semibold"
                        >
                          Enviar minhas notas atuais (sobrescrever)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingNotesDirConflict(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs text-content-muted hover:text-content-primary"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {notesDirFeedback && (
                    <div
                      className={`p-2.5 rounded-lg text-[11px] border ${
                        notesDirFeedback.type === 'success'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                      }`}
                    >
                      {notesDirFeedback.text}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-surface-subtle border border-line-subtle space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-content-primary">
                        Versão do Aplicativo: v{appVersion}
                      </div>
                      <div className="text-[11px] text-content-muted">
                        O instalador atualiza automaticamente qualquer versão anterior sem perder seus dados.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCheckUpdates}
                      disabled={updateChecking}
                      className="px-3 py-1.5 rounded-lg border border-line-strong hover:bg-surface-hover text-xs font-semibold text-content-primary inline-flex items-center gap-1.5 shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${updateChecking ? 'animate-spin' : ''}`}
                      />
                      {updateChecking ? 'Verificando...' : 'Verificar atualização'}
                    </button>
                  </div>

                  {updateInfo && (
                    <div className="text-xs pt-2 border-t border-line-subtle flex items-center justify-between gap-2">
                      {updateInfo.updateAvailable ? (
                        <>
                          <span className="text-emerald-500 font-semibold">
                            Nova versão v{updateInfo.latestVersion} disponível!
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void chronosClient.system.openExternal(
                                updateInfo.downloadUrl || updateInfo.releaseUrl
                              )
                            }
                            className="px-3 py-1 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Baixar v{updateInfo.latestVersion}
                          </button>
                        </>
                      ) : (
                        <span className="text-content-secondary">
                          {updateInfo.error
                            ? `Aviso: ${updateInfo.error}`
                            : `Você já está na versão mais recente (v${updateInfo.currentVersion}).`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'google' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-content-primary">
                      Sincronização Google Calendar
                    </h3>
                    <p className="text-xs text-content-muted mt-0.5">
                      Sincronização bidirecional de agendas, cores, descrições e eventos via
                      OAuth 2.0 (PKCE).
                    </p>
                  </div>
                  {settings.googleAuth.connected && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 text-[11px] font-semibold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Conectado
                    </span>
                  )}
                </div>

                {settings.googleAuth.connected && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-content-primary truncate">
                        {settings.googleAuth.userName || 'Conta Google conectada'}
                      </div>
                      <div className="text-[11px] text-content-secondary truncate">
                        {settings.googleAuth.userEmail}
                      </div>
                      {syncStatus.lastSyncAt && (
                        <div className="text-[10px] text-content-muted mt-0.5">
                          Última sincronização:{' '}
                          {new Date(syncStatus.lastSyncAt).toLocaleString('pt-BR')}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void syncNow()}
                        disabled={syncStatus.state === 'syncing'}
                        className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            syncStatus.state === 'syncing' ? 'animate-spin' : ''
                          }`}
                        />
                        Sincronizar
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={authBusy}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Unplug className="w-3.5 h-3.5" />
                        Sair
                      </button>
                    </div>
                  </div>
                )}

                {googleConfigured ? (
                  <div className="p-4 rounded-xl bg-surface-subtle border border-line-subtle space-y-3">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Credenciais do app já embutidas — não precisa baixar nenhum JSON!
                    </div>
                    <p className="text-xs text-content-secondary">
                      Clique abaixo para abrir o navegador, escolher sua conta Google e
                      sincronizar automaticamente suas agendas e atividades.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleOneClickConnect}
                        disabled={authBusy}
                        className="px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
                      >
                        <LogIn className="w-4 h-4" />
                        {authBusy
                          ? 'Aguardando login no navegador...'
                          : settings.googleAuth.connected
                            ? 'Trocar conta Google'
                            : 'Entrar com o Google'}
                      </button>

                      <select
                        value={settings.autoSyncIntervalMinutes}
                        onChange={(e) =>
                          void updateSettings({
                            autoSyncIntervalMinutes: Number(e.target.value),
                          })
                        }
                        className="px-3 py-2.5 rounded-xl bg-surface-elevated border border-line-subtle text-xs text-content-primary"
                      >
                        <option value={0}>Sync automático: Desligado</option>
                        <option value={2}>A cada 2 min</option>
                        <option value={5}>A cada 5 min</option>
                        <option value={15}>A cada 15 min</option>
                        <option value={30}>A cada 30 min</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-surface-subtle border border-line-subtle space-y-3">
                    <div className="text-xs font-bold text-content-primary">
                      Configuração rápida do Google Calendar
                    </div>
                    <p className="text-xs text-content-secondary leading-relaxed">
                      Importe o arquivo{' '}
                      <code className="px-1 py-0.5 rounded bg-surface-elevated text-[11px]">
                        google-oauth.json
                      </code>
                      , ou — se a rede do trabalho bloqueia o Google Cloud — cole o texto do
                      JSON ou informe o Client ID/Secret manualmente abaixo.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleImportJson}
                        className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                      >
                        <FileUp className="w-4 h-4" />
                        Importar arquivo JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowManualGoogle((v) => !v)}
                        className="px-3 py-2 rounded-xl border border-line-strong text-content-primary hover:bg-surface-hover text-xs font-semibold"
                      >
                        {showManualGoogle ? 'Ocultar configuração manual' : 'Colar JSON / Client ID'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void chronosClient.system.openExternal(
                            'https://console.cloud.google.com/apis/credentials'
                          )
                        }
                        className="px-3 py-2 rounded-xl border border-line-subtle text-content-secondary hover:bg-surface-hover text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        Google Cloud
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {(!googleConfigured || showManualGoogle) && showManualGoogle && (
                  <div className="p-4 rounded-xl bg-surface-subtle border border-line-subtle space-y-4">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-content-primary">
                        Opção A — Colar conteúdo do JSON diretamente
                      </label>
                      <textarea
                        rows={3}
                        value={pastedJson}
                        onChange={(e) => setPastedJson(e.target.value)}
                        placeholder='Cole aqui o texto do arquivo google-oauth.json (ex: {"installed":{"client_id":"...","client_secret":"..."}})'
                        className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-line-subtle font-mono text-[11px] text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent resize-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSavePastedJson()}
                        disabled={!pastedJson.trim()}
                        className="px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-45 text-white text-xs font-semibold"
                      >
                        Salvar JSON colado
                      </button>
                    </div>

                    <div className="border-t border-line-subtle pt-3">
                      <form onSubmit={handleSaveManualCredentials} className="space-y-2.5">
                        <div className="text-xs font-bold text-content-primary">
                          Opção B — Informar Client ID e Client Secret manualmente
                        </div>
                        <input
                          type="text"
                          value={manualClientId}
                          onChange={(e) => setManualClientId(e.target.value)}
                          placeholder="Client ID (ex: 123456-xxxx.apps.googleusercontent.com)"
                          className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
                        />
                        <input
                          type="password"
                          value={manualClientSecret}
                          onChange={(e) => setManualClientSecret(e.target.value)}
                          placeholder="Client Secret (ex: GOCSPX-...)"
                          className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
                        />
                        <button
                          type="submit"
                          disabled={!manualClientId.trim()}
                          className="px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-45 text-white text-xs font-semibold"
                        >
                          Salvar credenciais
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                {authFeedback && (
                  <div
                    className={`p-3 rounded-xl text-xs border ${
                      authFeedback.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                    }`}
                  >
                    {authFeedback.text}
                  </div>
                )}

                {googleConfigured && (
                  <div className="flex items-center justify-end gap-4">
                    <button
                      type="button"
                      onClick={() => setShowManualGoogle((v) => !v)}
                      className="text-[11px] text-content-muted hover:text-content-primary underline"
                    >
                      {showManualGoogle ? 'Ocultar opções avançadas' : 'Colar JSON / Client ID manualmente'}
                    </button>
                    <button
                      type="button"
                      onClick={handleImportJson}
                      className="text-[11px] text-content-muted hover:text-content-primary underline"
                    >
                      Atualizar arquivo google-oauth.json
                    </button>
                  </div>
                )}
              </>
            )}

            {tab === 'notifications' && (
              <>
                <div>
                  <h3 className="text-sm font-bold text-content-primary">
                    Notificações de Atividades
                  </h3>
                  <p className="text-xs text-content-muted mt-0.5">
                    Receba alertas nativos do Windows antes do início de cada compromisso.
                  </p>
                </div>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-subtle border border-line-subtle cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-content-primary">
                      Ativar notificações no desktop
                    </div>
                    <div className="text-[11px] text-content-muted">
                      Monitora automaticamente suas agendas em segundo plano.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.notificationsEnabled}
                    onChange={(e) =>
                      void updateSettings({ notificationsEnabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-subtle border border-line-subtle cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-content-primary">
                      Som de notificação
                    </div>
                    <div className="text-[11px] text-content-muted">
                      Reproduz o som padrão do sistema ao disparar o lembrete.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.notificationSound}
                    onChange={(e) =>
                      void updateSettings({ notificationSound: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-content-secondary mb-1.5">
                    Antecedência padrão para novas atividades
                  </label>
                  <select
                    value={settings.defaultReminderMinutes}
                    onChange={(e) =>
                      void updateSettings({
                        defaultReminderMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary"
                  >
                    <option value={0}>No horário do evento</option>
                    <option value={5}>5 minutos antes</option>
                    <option value={10}>10 minutos antes</option>
                    <option value={15}>15 minutos antes</option>
                    <option value={30}>30 minutos antes</option>
                    <option value={60}>1 hora antes</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => void sendTestNotification()}
                  className="px-4 py-2 rounded-xl border border-accent text-accent hover:bg-accent-soft text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Enviar notificação de teste agora
                </button>
              </>
            )}

            {tab === 'modules' && (
              <>
                <div>
                  <h3 className="text-sm font-bold text-content-primary">
                    Arquitetura Modular & Extensões
                  </h3>
                  <p className="text-xs text-content-muted mt-0.5">
                    Ative ou desative recursos extras sem alterar o núcleo do calendário.
                    Novas funcionalidades podem ser registradas em{' '}
                    <code className="px-1 py-0.5 rounded bg-surface-subtle text-[11px]">
                      src/renderer/modules/
                    </code>
                    .
                  </p>
                </div>

                <div className="space-y-2.5">
                  {allModules.map((mod) => {
                    const enabled =
                      settings.enabledModules[mod.id] !== undefined
                        ? settings.enabledModules[mod.id]
                        : mod.defaultEnabled;
                    return (
                      <label
                        key={mod.id}
                        className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-surface-subtle border border-line-subtle cursor-pointer"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-content-primary">
                              {mod.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-elevated text-content-muted border border-line-subtle">
                              v{mod.version}
                            </span>
                          </div>
                          <p className="text-[11px] text-content-secondary mt-1">
                            {mod.description}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            void updateSettings({
                              enabledModules: {
                                ...settings.enabledModules,
                                [mod.id]: e.target.checked,
                              },
                            })
                          }
                          className="w-4 h-4 mt-0.5 accent-blue-600 shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
