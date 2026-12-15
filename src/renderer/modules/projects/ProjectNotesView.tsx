import React, { useMemo, useState } from 'react';
import {
  Columns2,
  Eye,
  FileText,
  Folder,
  Link2,
  Network,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { NoteLink, ProjectFolder, ProjectNote } from '@shared/types';
import { extractWikiLinks, MarkdownPreview } from './markdownUtils';
import {
  InteractiveGraphCanvas,
  type GraphEdgeItem,
  type GraphNodeItem,
} from './InteractiveGraphCanvas';

interface ProjectNotesViewProps {
  project: ProjectFolder;
  notes: ProjectNote[];
  noteLinks: NoteLink[];
  selectedNoteId: string | null;
  onSelectNote: (noteId: string) => void;
  onCreateNote: (title?: string, folder?: string) => ProjectNote;
  onUpdateNote: (id: string, patch: Partial<ProjectNote>) => void;
  onDeleteNote: (id: string) => void;
  onConnectNotes: (sourceNoteId: string, targetNoteId: string) => void;
  onDeleteNoteLink: (linkId: string) => void;
  onAutoLayoutNotes: () => void;
}

export const ProjectNotesView: React.FC<ProjectNotesViewProps> = ({
  project,
  notes,
  noteLinks,
  selectedNoteId,
  onSelectNote,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onConnectNotes,
  onDeleteNoteLink,
  onAutoLayoutNotes,
}) => {
  const [paneMode, setPaneMode] = useState<'split' | 'editor' | 'graph'>('split');
  const [editorMode, setEditorMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [linkInsertOpen, setLinkInsertOpen] = useState(false);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null,
    [notes, selectedNoteId]
  );

  const titleToNoteMap = useMemo(() => {
    const map = new Map<string, ProjectNote>();
    for (const n of notes) {
      map.set(n.title.trim().toLowerCase(), n);
    }
    return map;
  }, [notes]);

  const existingNoteTitles = useMemo(
    () => new Set(notes.map((n) => n.title.trim().toLowerCase())),
    [notes]
  );

  // Build Obsidian graph nodes & edges (combining [[wikilinks]] + manual drag links)
  const { graphNodes, graphEdges, backlinks } = useMemo(() => {
    const edges: GraphEdgeItem[] = [];
    const seenPairs = new Set<string>();

    // 1. Auto edges from [[Wiki-Links]] inside Markdown
    for (const note of notes) {
      const targets = extractWikiLinks(note.content);
      for (const rawTitle of targets) {
        const targetNote = titleToNoteMap.get(rawTitle.toLowerCase());
        if (!targetNote || targetNote.id === note.id) continue;
        const pairKey = [note.id, targetNote.id].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        edges.push({
          id: `wl-${note.id}-${targetNote.id}`,
          sourceId: note.id,
          targetId: targetNote.id,
          kind: 'wikilink',
        });
      }
    }

    // 2. Manual drag-to-connect edges
    for (const link of noteLinks) {
      const pairKey = [link.sourceNoteId, link.targetNoteId].sort().join('::');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      edges.push({
        id: link.id,
        sourceId: link.sourceNoteId,
        targetId: link.targetNoteId,
        label: link.label,
        kind: 'manual',
      });
    }

    // Degree count so heavily connected hub notes have slightly larger bubbles (like Obsidian!)
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.sourceId, (degree.get(e.sourceId) ?? 0) + 1);
      degree.set(e.targetId, (degree.get(e.targetId) ?? 0) + 1);
    }

    const gNodes: GraphNodeItem[] = notes.map((n) => {
      const d = degree.get(n.id) ?? 0;
      return {
        id: n.id,
        label: n.title || 'Sem título',
        subtitle: n.folder ? `📁 ${n.folder}` : undefined,
        color: project.color,
        x: n.x,
        y: n.y,
        radius: Math.min(28, 15 + d * 2.2),
        selected: selectedNote?.id === n.id,
      };
    });

    // Backlinks for the currently open note
    const incoming: ProjectNote[] = [];
    if (selectedNote) {
      const selTitleLower = selectedNote.title.trim().toLowerCase();
      for (const n of notes) {
        if (n.id === selectedNote.id) continue;
        const hasWiki = extractWikiLinks(n.content).some(
          (t) => t.toLowerCase() === selTitleLower
        );
        const hasManual = noteLinks.some(
          (l) =>
            (l.sourceNoteId === n.id && l.targetNoteId === selectedNote.id) ||
            (l.targetNoteId === n.id && l.sourceNoteId === selectedNote.id)
        );
        if (hasWiki || hasManual) incoming.push(n);
      }
    }

    return { graphNodes: gNodes, graphEdges: edges, backlinks: incoming };
  }, [notes, noteLinks, project.color, selectedNote, titleToNoteMap]);

  const handleWikiLinkClick = (targetTitle: string) => {
    const existing = titleToNoteMap.get(targetTitle.toLowerCase());
    if (existing) {
      onSelectNote(existing.id);
      return;
    }
    const created = onCreateNote(targetTitle, selectedNote?.folder || '');
    onSelectNote(created.id);
  };

  const insertWikiLinkIntoCurrent = (targetTitle: string) => {
    if (!selectedNote) return;
    const spacer =
      selectedNote.content.endsWith(' ') ||
      selectedNote.content.endsWith('\n') ||
      selectedNote.content.length === 0
        ? ''
        : ' ';
    onUpdateNote(selectedNote.id, {
      content: `${selectedNote.content}${spacer}[[${targetTitle}]]`,
    });
    setLinkInsertOpen(false);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Sub-toolbar */}
      <div className="h-11 shrink-0 px-4 border-b border-line-subtle bg-surface-subtle/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const created = onCreateNote();
              onSelectNote(created.id);
            }}
            className="px-2.5 py-1 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Nota
          </button>

          {selectedNote && paneMode !== 'graph' && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-elevated border border-line-subtle">
              {(
                [
                  { id: 'edit', label: 'Editar', icon: Pencil },
                  { id: 'split', label: 'MD + Preview', icon: Columns2 },
                  { id: 'preview', label: 'Ler', icon: Eye },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setEditorMode(m.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      editorMode === m.id
                        ? 'bg-accent-soft text-accent'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Layout Switcher: Editor / Split (Editor + Graph) / Graph */}
        <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-elevated border border-line-subtle">
          {(
            [
              { id: 'editor', label: 'Editor', icon: FileText },
              { id: 'split', label: 'Editor + Grafo', icon: Columns2 },
              { id: 'graph', label: 'Grafo', icon: Network },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setPaneMode(mode.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  paneMode === mode.id
                    ? 'bg-accent-soft text-accent'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                <Icon className="w-3 h-3" />
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left/Main Markdown Editor Pane */}
        {paneMode !== 'graph' && (
          <div
            className={`flex flex-col min-w-0 min-h-0 bg-surface-base ${
              paneMode === 'split'
                ? 'w-[58%] border-r border-line-subtle'
                : 'flex-1'
            }`}
          >
            {!selectedNote ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <FileText className="w-10 h-10 text-content-muted/50 mb-3" />
                <p className="text-sm font-medium text-content-secondary">
                  Este projeto ainda não tem notas em Markdown.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const created = onCreateNote('Visão Geral');
                    onSelectNote(created.id);
                  }}
                  className="mt-3 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Criar primeira nota
                </button>
              </div>
            ) : (
              <>
                {/* Note Metadata Header */}
                <div className="px-5 py-3 border-b border-line-subtle flex items-center justify-between gap-3 shrink-0">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <input
                      type="text"
                      value={selectedNote.title}
                      onChange={(e) =>
                        onUpdateNote(selectedNote.id, { title: e.target.value })
                      }
                      placeholder="Título da nota..."
                      className="w-full bg-transparent text-lg font-bold text-content-primary focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <Folder className="w-3.5 h-3.5 text-content-muted shrink-0" />
                      <input
                        type="text"
                        value={selectedNote.folder ?? ''}
                        onChange={(e) =>
                          onUpdateNote(selectedNote.id, { folder: e.target.value })
                        }
                        placeholder="Subpasta opcional (ex: Documentação, Reuniões)"
                        className="flex-1 bg-transparent text-xs text-content-secondary placeholder:text-content-muted focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setLinkInsertOpen((v) => !v)}
                      title="Inserir link [[Outra Nota]]"
                      className="px-2.5 py-1.5 rounded-lg border border-line-subtle bg-surface-subtle hover:bg-surface-hover text-xs font-medium text-content-primary inline-flex items-center gap-1.5"
                    >
                      <Link2 className="w-3.5 h-3.5 text-accent" />
                      Vincular nota
                    </button>

                    {linkInsertOpen && (
                      <div className="absolute right-0 top-10 z-30 w-56 rounded-xl bg-surface-elevated border border-line-strong shadow-2xl p-1.5 max-h-60 overflow-y-auto">
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase text-content-muted">
                          Inserir [[Wiki-Link]]
                        </div>
                        {notes
                          .filter((n) => n.id !== selectedNote.id)
                          .map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => insertWikiLinkIntoCurrent(n.title)}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-content-primary hover:bg-surface-hover truncate"
                            >
                              {n.title || 'Sem título'}
                            </button>
                          ))}
                        {notes.length <= 1 && (
                          <div className="px-2.5 py-2 text-xs text-content-muted">
                            Crie outra nota para vincular.
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Excluir a nota "${selectedNote.title || 'Sem título'}"?`
                          )
                        ) {
                          onDeleteNote(selectedNote.id);
                        }
                      }}
                      title="Excluir nota"
                      className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Editor & Markdown Preview */}
                <div className="flex-1 flex min-h-0 overflow-hidden">
                  {(editorMode === 'edit' || editorMode === 'split') && (
                    <textarea
                      value={selectedNote.content}
                      onChange={(e) =>
                        onUpdateNote(selectedNote.id, { content: e.target.value })
                      }
                      placeholder="Escreva em Markdown... Use [[Nome da Nota]] para criar conexões automáticas no gráfico."
                      className={`h-full p-5 bg-surface-base text-sm font-mono text-content-primary placeholder:text-content-muted focus:outline-none resize-none leading-relaxed ${
                        editorMode === 'split'
                          ? 'w-1/2 border-r border-line-subtle'
                          : 'w-full'
                      }`}
                    />
                  )}

                  {(editorMode === 'preview' || editorMode === 'split') && (
                    <div
                      className={`h-full overflow-y-auto p-5 bg-surface-subtle/30 ${
                        editorMode === 'split' ? 'w-1/2' : 'w-full'
                      }`}
                    >
                      <MarkdownPreview
                        content={selectedNote.content}
                        existingNoteTitles={existingNoteTitles}
                        onWikiLinkClick={handleWikiLinkClick}
                      />
                    </div>
                  )}
                </div>

                {/* Backlinks Bar */}
                <div className="px-5 py-2 border-t border-line-subtle bg-surface-subtle/50 flex items-center gap-2 flex-wrap shrink-0">
                  <span className="text-[11px] font-semibold text-content-muted">
                    Conexões ({backlinks.length}):
                  </span>
                  {backlinks.length === 0 ? (
                    <span className="text-[11px] text-content-muted">
                      Use <code className="px-1 rounded bg-surface-hover">[[Título]]</code> ou
                      arraste a bolinha no grafo para conectar notas.
                    </span>
                  ) : (
                    backlinks.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => onSelectNote(b.id)}
                        className="px-2 py-0.5 rounded-md bg-accent-soft text-accent text-[11px] font-semibold hover:brightness-95 dark:hover:brightness-110"
                      >
                        {b.title}
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Right / Full Obsidian-Style Note Graph */}
        {paneMode !== 'editor' && (
          <div className={paneMode === 'split' ? 'w-[42%] h-full' : 'flex-1 h-full'}>
            <InteractiveGraphCanvas
              title={`Grafo de Notas — ${project.name}`}
              hint="Arraste as bolinhas para organizar • Arraste o pontinho lateral de uma nota até outra para conectar • Clique para abrir"
              nodes={graphNodes}
              edges={graphEdges}
              emptyMessage="Crie notas neste projeto para visualizar o grafo de conexões."
              onMoveNode={(id, x, y) => onUpdateNote(id, { x, y })}
              onConnectNodes={onConnectNotes}
              onDeleteEdge={onDeleteNoteLink}
              onSelectNode={(id) => onSelectNote(id)}
              onDoubleClickNode={(id) => {
                onSelectNote(id);
                if (paneMode === 'graph') setPaneMode('split');
              }}
              onAutoLayout={onAutoLayoutNotes}
              onCreateAction={{
                label: 'Nota',
                onClick: () => {
                  const created = onCreateNote();
                  onSelectNote(created.id);
                },
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
