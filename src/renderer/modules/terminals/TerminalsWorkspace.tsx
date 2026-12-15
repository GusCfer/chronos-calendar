import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CornerDownLeft,
  Eraser,
  FolderOpen,
  Plus,
  RotateCw,
  Square,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { chronosClient } from '@renderer/services/chronosClient';

interface OutputSegment {
  text: string;
  color?: string;
  bold?: boolean;
  stream: 'stdout' | 'stderr' | 'system' | 'input';
}

interface TerminalTab {
  id: string;
  title: string;
  shell: 'powershell' | 'cmd';
  cwd: string;
  alive: boolean;
  exitCode?: number | null;
  segments: OutputSegment[];
  history: string[];
}

const ANSI_COLORS: Record<number, string> = {
  30: '#64748b',
  31: '#f87171',
  32: '#4ade80',
  33: '#facc15',
  34: '#60a5fa',
  35: '#c084fc',
  36: '#22d3ee',
  37: '#e2e8f0',
  90: '#94a3b8',
  91: '#fca5a5',
  92: '#86efac',
  93: '#fde047',
  94: '#93c5fd',
  95: '#d8b4fe',
  96: '#67e8f9',
  97: '#ffffff',
};

function parseAnsiText(
  raw: string,
  stream: 'stdout' | 'stderr' | 'system'
): OutputSegment[] {
  // Strip non-SGR escape sequences (cursor movement, window title OSC, etc.)
  const cleaned = raw
    .replace(/\x1b\][^\x07]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[A-LN-Za-ln-z]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '');

  const regex = /\x1b\[([0-9;]*)m/g;
  const out: OutputSegment[] = [];
  let last = 0;
  let currentColor: string | undefined;
  let bold = false;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(cleaned)) !== null) {
    if (m.index > last) {
      out.push({
        text: cleaned.slice(last, m.index),
        color: currentColor,
        bold,
        stream,
      });
    }
    const codes = m[1]
      .split(';')
      .filter(Boolean)
      .map((n) => parseInt(n, 10));
    if (codes.length === 0) {
      currentColor = undefined;
      bold = false;
    } else {
      for (const code of codes) {
        if (code === 0) {
          currentColor = undefined;
          bold = false;
        } else if (code === 1) {
          bold = true;
        } else if (code === 22) {
          bold = false;
        } else if (code === 39) {
          currentColor = undefined;
        } else if (ANSI_COLORS[code]) {
          currentColor = ANSI_COLORS[code];
        }
      }
    }
    last = m.index + m[0].length;
  }

  if (last < cleaned.length) {
    out.push({
      text: cleaned.slice(last),
      color: currentColor,
      bold,
      stream,
    });
  }
  return out;
}

export const TerminalsWorkspace: React.FC = () => {
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [nextIndex, setNextIndex] = useState(1);

  const outputEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const initializedRef = useRef(false);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );

  const createNewTab = useCallback(
    async (shell: 'powershell' | 'cmd' = 'powershell', cwd?: string) => {
      const info = await chronosClient.terminals.create({ shell, cwd });
      const tabNumber = nextIndex;
      setNextIndex((n) => n + 1);
      const newTab: TerminalTab = {
        id: info.id,
        title: `${shell === 'powershell' ? 'PowerShell' : 'CMD'} #${tabNumber}`,
        shell: info.shell,
        cwd: info.cwd,
        alive: true,
        segments: [],
        history: [],
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(info.id);
      setTimeout(() => inputRef.current?.focus(), 50);
    },
    [nextIndex]
  );

  // Auto-open one PowerShell tab on first visit
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    void createNewTab('powershell');
  }, [createNewTab]);

  // Listen for streaming terminal output & exit events
  useEffect(() => {
    const unsubOutput = chronosClient.terminals.onOutput((ev) => {
      const parsed = parseAnsiText(ev.data, ev.stream);
      if (parsed.length === 0) return;
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== ev.id) return tab;
          const merged = [...tab.segments, ...parsed];
          // Keep buffer bounded for smooth performance on long logs
          const trimmed = merged.length > 2500 ? merged.slice(-2000) : merged;
          return { ...tab, segments: trimmed };
        })
      );
    });

    const unsubExit = chronosClient.terminals.onExit((ev) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === ev.id
            ? {
                ...tab,
                alive: false,
                exitCode: ev.code,
                segments: [
                  ...tab.segments,
                  {
                    text: `\n[Sessão encerrada com código ${ev.code ?? 0}]\n`,
                    stream: 'system',
                  },
                ],
              }
            : tab
        )
      );
    });

    return () => {
      unsubOutput();
      unsubExit();
    };
  }, []);

  // Auto-scroll active terminal to bottom
  useEffect(() => {
    outputEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [activeTab?.segments.length, activeTab?.id]);

  const handleCloseTab = async (tabId: string) => {
    await chronosClient.terminals.kill(tabId);
    setTabs((prev) => {
      const remaining = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(remaining[remaining.length - 1]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleRestartTab = async (tab: TerminalTab) => {
    await chronosClient.terminals.kill(tab.id);
    const info = await chronosClient.terminals.create({
      shell: tab.shell,
      cwd: tab.cwd,
    });
    setTabs((prev) =>
      prev.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              id: info.id,
              alive: true,
              exitCode: undefined,
              segments: [
                { text: `[Terminal reiniciado em ${info.cwd}]\n`, stream: 'system' },
              ],
            }
          : t
      )
    );
    setActiveTabId(info.id);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleOpenInFolder = async (shell: 'powershell' | 'cmd') => {
    const res = await chronosClient.terminals.pickDirectory();
    if (res.canceled || !res.path) return;
    await createNewTab(shell, res.path);
  };

  const handleClearActive = () => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, segments: [] } : t))
    );
  };

  const handleSendCommand = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeTab || !activeTab.alive) return;
    const cmd = commandInput;

    if (cmd.trim() === 'clear' || cmd.trim() === 'cls') {
      handleClearActive();
      setCommandInput('');
      setHistoryIndex(-1);
      return;
    }

    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              history: cmd.trim()
                ? [cmd, ...t.history.filter((h) => h !== cmd)].slice(0, 100)
                : t.history,
              segments: [
                ...t.segments,
                { text: `\n❯ ${cmd}\n`, stream: 'input', bold: true },
              ],
            }
          : t
      )
    );

    await chronosClient.terminals.write(activeTab.id, `${cmd}\r\n`);
    setCommandInput('');
    setHistoryIndex(-1);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!activeTab) return;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (activeTab.history.length === 0) return;
      const next = Math.min(historyIndex + 1, activeTab.history.length - 1);
      setHistoryIndex(next);
      setCommandInput(activeTab.history[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setCommandInput('');
      } else {
        const next = historyIndex - 1;
        setHistoryIndex(next);
        setCommandInput(activeTab.history[next]);
      }
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      handleClearActive();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !commandInput) {
      e.preventDefault();
      void chronosClient.terminals.interrupt(activeTab.id);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-surface-base">
      {/* Terminal Tabs Strip */}
      <div className="h-11 shrink-0 px-3 border-b border-line-subtle bg-surface-subtle/60 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab?.id === tab.id;
            const isRenaming = renamingTabId === tab.id;

            return (
              <div
                key={tab.id}
                onClick={() => {
                  setActiveTabId(tab.id);
                  setHistoryIndex(-1);
                  setTimeout(() => inputRef.current?.focus(), 30);
                }}
                onDoubleClick={() => {
                  setRenamingTabId(tab.id);
                  setRenameDraft(tab.title);
                }}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all shrink-0 border ${
                  active
                    ? 'bg-surface-elevated border-line-strong text-content-primary shadow-sm'
                    : 'bg-transparent border-transparent text-content-secondary hover:bg-surface-hover'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    tab.alive ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                <span className="text-[10px] font-bold uppercase px-1 py-0.2 rounded bg-accent-soft text-accent">
                  {tab.shell === 'powershell' ? 'PS' : 'CMD'}
                </span>

                {isRenaming ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => {
                      if (renameDraft.trim()) {
                        setTabs((prev) =>
                          prev.map((t) =>
                            t.id === tab.id ? { ...t, title: renameDraft.trim() } : t
                          )
                        );
                      }
                      setRenamingTabId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-28 px-1 bg-surface-subtle rounded text-xs text-content-primary focus:outline-none"
                  />
                ) : (
                  <span className="max-w-[140px] truncate">{tab.title}</span>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCloseTab(tab.id);
                  }}
                  className="p-0.5 rounded text-content-muted hover:text-rose-500 hover:bg-rose-500/10"
                  title="Fechar aba"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* New Terminal Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void createNewTab('powershell')}
            className="px-2.5 py-1 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
            title="Nova aba PowerShell"
          >
            <Plus className="w-3.5 h-3.5" />
            PowerShell
          </button>
          <button
            type="button"
            onClick={() => void createNewTab('cmd')}
            className="px-2.5 py-1 rounded-lg border border-line-strong bg-surface-elevated hover:bg-surface-hover text-content-primary text-xs font-semibold inline-flex items-center gap-1 transition-colors"
            title="Nova aba CMD"
          >
            <Plus className="w-3.5 h-3.5" />
            CMD
          </button>
          <button
            type="button"
            onClick={() => void handleOpenInFolder('powershell')}
            className="px-2.5 py-1 rounded-lg border border-line-subtle bg-surface-elevated hover:bg-surface-hover text-content-secondary hover:text-content-primary text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            title="Abrir novo terminal em uma pasta específica"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Abrir em pasta...</span>
          </button>
        </div>
      </div>

      {/* Active Terminal Pane */}
      {!activeTab ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <TerminalIcon className="w-10 h-10 text-content-muted/50 mb-3" />
          <p className="text-sm text-content-secondary">
            Nenhuma aba de terminal aberta.
          </p>
          <button
            type="button"
            onClick={() => void createNewTab('powershell')}
            className="mt-3 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Abrir PowerShell
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#0c111d] text-slate-100">
          {/* Sub-bar: cwd + controls */}
          <div className="px-4 py-1.5 border-b border-slate-800 bg-[#101726] flex items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-2 min-w-0 text-slate-400">
              <TerminalIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-mono truncate">{activeTab.cwd}</span>
              <span className="text-slate-600">•</span>
              <span className={activeTab.alive ? 'text-emerald-400' : 'text-rose-400'}>
                {activeTab.alive ? 'Ativo' : 'Encerrado'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleClearActive}
                className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 inline-flex items-center gap-1"
                title="Limpar saída (Ctrl+L)"
              >
                <Eraser className="w-3 h-3" />
                Limpar
              </button>
              <button
                type="button"
                onClick={() => void chronosClient.terminals.interrupt(activeTab.id)}
                disabled={!activeTab.alive}
                className="px-2 py-1 rounded hover:bg-rose-500/20 text-rose-400 disabled:opacity-40 inline-flex items-center gap-1"
                title="Enviar Ctrl+C para interromper processo"
              >
                <Square className="w-3 h-3" />
                Ctrl+C
              </button>
              <button
                type="button"
                onClick={() => void handleRestartTab(activeTab)}
                className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 inline-flex items-center gap-1"
                title="Reiniciar sessão do terminal"
              >
                <RotateCw className="w-3 h-3" />
                Reiniciar
              </button>
            </div>
          </div>

          {/* Streaming Terminal Output */}
          <div
            className="flex-1 overflow-y-auto p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words select-text"
            onClick={() => inputRef.current?.focus()}
          >
            {activeTab.segments.map((seg, i) => {
              const color =
                seg.color ??
                (seg.stream === 'stderr'
                  ? '#f87171'
                  : seg.stream === 'system'
                    ? '#38bdf8'
                    : seg.stream === 'input'
                      ? '#a5b4fc'
                      : '#e2e8f0');
              return (
                <span
                  key={i}
                  style={{
                    color,
                    fontWeight: seg.bold ? 700 : 400,
                  }}
                >
                  {seg.text}
                </span>
              );
            })}
            <div ref={outputEndRef} />
          </div>

          {/* Interactive Command Input */}
          <form
            onSubmit={handleSendCommand}
            className="px-4 py-2.5 border-t border-slate-800 bg-[#101726] flex items-center gap-2 shrink-0"
          >
            <span className="font-mono text-sm font-bold text-sky-400 select-none">
              ❯
            </span>
            <input
              ref={inputRef}
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={handleInputKeyDown}
              disabled={!activeTab.alive}
              placeholder={
                activeTab.alive
                  ? 'Digite um comando e pressione Enter (↑/↓ histórico, Ctrl+L limpar)...'
                  : 'Sessão encerrada — clique em Reiniciar acima'
              }
              className="flex-1 bg-transparent font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!activeTab.alive}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              Executar
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
