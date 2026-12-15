import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus2,
  FileText,
  FolderKanban,
  FolderPlus,
  GitBranch,
  Network,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectFolder, ProjectNote, ProjectsState } from '@shared/types';
import {
  InteractiveGraphCanvas,
  type GraphEdgeItem,
  type GraphNodeItem,
} from './InteractiveGraphCanvas';
import { ObsidianMarkdownEditor } from './ObsidianMarkdownEditor';
import { ProjectModal } from './ProjectModal';
import { extractWikiLinks } from './markdownUtils';

interface ProjectsWorkspaceProps {
  state: ProjectsState;
  onChangeState: (next: ProjectsState) => void;
}

type ActiveStage =
  | { type: 'projects-graph' }
  | { type: 'notes-graph'; filterProjectId: string | 'all' }
  | { type: 'note-editor'; noteId: string };

export const ProjectsWorkspace: React.FC<ProjectsWorkspaceProps> = ({
  state,
  onChangeState,
}) => {
  const [stage, setStage] = useState<ActiveStage>({ type: 'projects-graph' });
  const [treeSearch, setTreeSearch] = useState('');
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const p of state.projects) map[p.id] = true;
    return map;
  });
  const [projectModal, setProjectModal] = useState<{
    open: boolean;
    project: ProjectFolder | null;
    parentProjectId: string | null;
  }>({ open: false, project: null, parentProjectId: null });

  const projectMap = useMemo(
    () => new Map(state.projects.map((p) => [p.id, p])),
    [state.projects]
  );

  // Collect a project and all its descendant subproject IDs
  const collectSubtreeIds = (rootId: string): Set<string> => {
    const ids = new Set<string>([rootId]);
    let added = true;
    while (added) {
      added = false;
      for (const p of state.projects) {
        if (p.parentProjectId && ids.has(p.parentProjectId) && !ids.has(p.id)) {
          ids.add(p.id);
          added = true;
        }
      }
    }
    return ids;
  };

  // Breadcrumb path for a project (e.g. "Projeto Pai / Subprojeto")
  const getProjectBreadcrumb = (projectId: string): string => {
    const parts: string[] = [];
    let cur = projectMap.get(projectId);
    let guard = 0;
    while (cur && guard < 10) {
      parts.unshift(cur.name);
      cur = cur.parentProjectId ? projectMap.get(cur.parentProjectId) : undefined;
      guard++;
    }
    return parts.join(' / ');
  };

  // Project / Subproject CRUD
  const handleSaveProject = (data: {
    name: string;
    description: string;
    color: string;
    parentProjectId: string | null;
  }) => {
    const now = new Date().toISOString();
    if (projectModal.project) {
      const targetId = projectModal.project.id;
      onChangeState({
        ...state,
        projects: state.projects.map((p) =>
          p.id === targetId ? { ...p, ...data, updatedAt: now } : p
        ),
      });
    } else {
      const parent = data.parentProjectId ? projectMap.get(data.parentProjectId) : null;
      const idx = state.projects.length;
      const angle = (idx * 2.1) % (Math.PI * 2);
      const radius = parent ? 130 : idx === 0 ? 0 : 170 + Math.floor(idx / 5) * 90;
      const baseX = parent ? parent.x : 420;
      const baseY = parent ? parent.y : 270;

      const newProject: ProjectFolder = {
        id: crypto.randomUUID(),
        parentProjectId: data.parentProjectId,
        name: data.name,
        description: data.description,
        color: data.color,
        x: Math.round(baseX + Math.cos(angle) * radius),
        y: Math.round(baseY + Math.sin(angle) * radius),
        createdAt: now,
        updatedAt: now,
      };
      const welcomeNoteId = crypto.randomUUID();
      onChangeState({
        ...state,
        projects: [...state.projects, newProject],
        notes: [
          ...state.notes,
          {
            id: welcomeNoteId,
            projectId: newProject.id,
            folder: '',
            title: 'Início',
            content: `# ${newProject.name}\n\n${newProject.description || 'Escreva suas anotações aqui.'}\n`,
            x: 280 + ((state.notes.length * 45) % 240),
            y: 190 + ((state.notes.length * 35) % 180),
            createdAt: now,
            updatedAt: now,
          },
        ],
      });
      setExpandedProjects((prev) => ({
        ...prev,
        [newProject.id]: true,
        ...(data.parentProjectId ? { [data.parentProjectId]: true } : {}),
      }));
      setStage({ type: 'note-editor', noteId: welcomeNoteId });
    }
  };

  const handleDeleteProject = (projectId: string) => {
    const doomedIds = collectSubtreeIds(projectId);
    const remainingNotes = state.notes.filter((n) => !doomedIds.has(n.projectId));
    const remainingNoteIds = new Set(remainingNotes.map((n) => n.id));

    onChangeState({
      ...state,
      projects: state.projects.filter((p) => !doomedIds.has(p.id)),
      projectLinks: state.projectLinks.filter(
        (l) => !doomedIds.has(l.sourceProjectId) && !doomedIds.has(l.targetProjectId)
      ),
      notes: remainingNotes,
      noteLinks: state.noteLinks.filter(
        (l) =>
          !doomedIds.has(l.projectId) &&
          remainingNoteIds.has(l.sourceNoteId) &&
          remainingNoteIds.has(l.targetNoteId)
      ),
    });

    if (stage.type === 'note-editor' && !remainingNoteIds.has(stage.noteId)) {
      setStage({ type: 'projects-graph' });
    }
  };

  // Notes ("Folhas") CRUD
  const handleCreateNote = (projectId: string, title?: string): ProjectNote => {
    const now = new Date().toISOString();
    const projectNotes = state.notes.filter((n) => n.projectId === projectId);
    const angle = (projectNotes.length * 1.9) % (Math.PI * 2);
    const radius = projectNotes.length === 0 ? 0 : 120 + Math.floor(projectNotes.length / 6) * 70;
    const noteTitle = title || `Nova Folha ${projectNotes.length + 1}`;
    const note: ProjectNote = {
      id: crypto.randomUUID(),
      projectId,
      folder: '',
      title: noteTitle,
      content: `# ${noteTitle}\n\n`,
      x: Math.round(340 + Math.cos(angle) * radius),
      y: Math.round(230 + Math.sin(angle) * radius),
      createdAt: now,
      updatedAt: now,
    };
    onChangeState({
      ...state,
      notes: [...state.notes, note],
    });
    setExpandedProjects((prev) => ({ ...prev, [projectId]: true }));
    return note;
  };

  const handleUpdateNote = (id: string, patch: Partial<ProjectNote>) => {
    const now = new Date().toISOString();
    onChangeState({
      ...state,
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: now } : n
      ),
    });
  };

  const handleDeleteNote = (id: string) => {
    onChangeState({
      ...state,
      notes: state.notes.filter((n) => n.id !== id),
      noteLinks: state.noteLinks.filter(
        (l) => l.sourceNoteId !== id && l.targetNoteId !== id
      ),
    });
    if (stage.type === 'note-editor' && stage.noteId === id) {
      setStage({ type: 'notes-graph', filterProjectId: 'all' });
    }
  };

  // Global Projects Graph handlers
  const handleMoveProjectNode = (id: string, x: number, y: number) => {
    onChangeState({
      ...state,
      projects: state.projects.map((p) => (p.id === id ? { ...p, x, y } : p)),
    });
  };

  const handleConnectProjects = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const exists = state.projectLinks.some(
      (l) =>
        (l.sourceProjectId === sourceId && l.targetProjectId === targetId) ||
        (l.sourceProjectId === targetId && l.targetProjectId === sourceId)
    );
    if (exists) return;
    onChangeState({
      ...state,
      projectLinks: [
        ...state.projectLinks,
        {
          id: crypto.randomUUID(),
          sourceProjectId: sourceId,
          targetProjectId: targetId,
          createdAt: new Date().toISOString(),
        },
      ],
    });
  };

  const handleDeleteProjectLink = (linkId: string) => {
    onChangeState({
      ...state,
      projectLinks: state.projectLinks.filter((l) => l.id !== linkId),
    });
  };

  const handleAutoLayoutProjects = () => {
    const count = state.projects.length;
    if (count === 0) return;
    const cx = 440;
    const cy = 280;
    const r = count === 1 ? 0 : Math.min(250, 120 + count * 22);
    onChangeState({
      ...state,
      projects: state.projects.map((p, idx) => {
        const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
        return {
          ...p,
          x: Math.round(cx + Math.cos(angle) * r),
          y: Math.round(cy + Math.sin(angle) * r),
        };
      }),
    });
  };

  // Separate Notes Graph handlers
  const handleConnectNotes = (sourceNoteId: string, targetNoteId: string) => {
    if (sourceNoteId === targetNoteId) return;
    const sourceNote = state.notes.find((n) => n.id === sourceNoteId);
    if (!sourceNote) return;
    const exists = state.noteLinks.some(
      (l) =>
        (l.sourceNoteId === sourceNoteId && l.targetNoteId === targetNoteId) ||
        (l.sourceNoteId === targetNoteId && l.targetNoteId === sourceNoteId)
    );
    if (exists) return;
    onChangeState({
      ...state,
      noteLinks: [
        ...state.noteLinks,
        {
          id: crypto.randomUUID(),
          projectId: sourceNote.projectId,
          sourceNoteId,
          targetNoteId,
          createdAt: new Date().toISOString(),
        },
      ],
    });
  };

  const handleDeleteNoteLink = (linkId: string) => {
    onChangeState({
      ...state,
      noteLinks: state.noteLinks.filter((l) => l.id !== linkId),
    });
  };

  // Global Projects Graph Data (includes automatic parent->subproject edges + manual links)
  const { globalNodes, globalEdges } = useMemo(() => {
    const nodes: GraphNodeItem[] = state.projects.map((p) => {
      const notesCount = state.notes.filter((n) => n.projectId === p.id).length;
      const subCount = state.projects.filter((c) => c.parentProjectId === p.id).length;
      return {
        id: p.id,
        label: p.name,
        subtitle:
          subCount > 0
            ? `${subCount} sub • ${notesCount} folha(s)`
            : `${notesCount} folha(s)`,
        badge: p.parentProjectId ? 'Subprojeto' : undefined,
        color: p.color,
        x: p.x,
        y: p.y,
        radius: p.parentProjectId ? 20 : 27,
      };
    });

    const edges: GraphEdgeItem[] = [];
    const seen = new Set<string>();

    // Parent -> Subproject hierarchy edges
    for (const p of state.projects) {
      if (p.parentProjectId && projectMap.has(p.parentProjectId)) {
        const pair = [p.parentProjectId, p.id].sort().join('::');
        seen.add(pair);
        edges.push({
          id: `hier-${p.parentProjectId}-${p.id}`,
          sourceId: p.parentProjectId,
          targetId: p.id,
          kind: 'wikilink',
        });
      }
    }

    // Manual drag-to-connect edges
    for (const l of state.projectLinks) {
      const pair = [l.sourceProjectId, l.targetProjectId].sort().join('::');
      if (seen.has(pair)) continue;
      seen.add(pair);
      edges.push({
        id: l.id,
        sourceId: l.sourceProjectId,
        targetId: l.targetProjectId,
        label: l.label,
        kind: 'manual',
      });
    }

    return { globalNodes: nodes, globalEdges: edges };
  }, [state.projects, state.notes, state.projectLinks, projectMap]);

  // Separate Notes Node Graph Data
  const notesGraphFilter =
    stage.type === 'notes-graph' ? stage.filterProjectId : 'all';

  const { noteGraphNodes, noteGraphEdges, filteredNotesForGraph } = useMemo(() => {
    const allowedProjectIds =
      notesGraphFilter === 'all' ? null : collectSubtreeIds(notesGraphFilter);

    const visibleNotes = allowedProjectIds
      ? state.notes.filter((n) => allowedProjectIds.has(n.projectId))
      : state.notes;

    const visibleIds = new Set(visibleNotes.map((n) => n.id));
    const titleToNote = new Map<string, ProjectNote>();
    for (const n of visibleNotes) {
      titleToNote.set(n.title.trim().toLowerCase(), n);
    }

    const edges: GraphEdgeItem[] = [];
    const seen = new Set<string>();

    for (const n of visibleNotes) {
      for (const targetTitle of extractWikiLinks(n.content)) {
        const target = titleToNote.get(targetTitle.toLowerCase());
        if (!target || target.id === n.id) continue;
        const pair = [n.id, target.id].sort().join('::');
        if (seen.has(pair)) continue;
        seen.add(pair);
        edges.push({
          id: `wl-${n.id}-${target.id}`,
          sourceId: n.id,
          targetId: target.id,
          kind: 'wikilink',
        });
      }
    }

    for (const l of state.noteLinks) {
      if (!visibleIds.has(l.sourceNoteId) || !visibleIds.has(l.targetNoteId)) continue;
      const pair = [l.sourceNoteId, l.targetNoteId].sort().join('::');
      if (seen.has(pair)) continue;
      seen.add(pair);
      edges.push({
        id: l.id,
        sourceId: l.sourceNoteId,
        targetId: l.targetNoteId,
        label: l.label,
        kind: 'manual',
      });
    }

    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.sourceId, (degree.get(e.sourceId) ?? 0) + 1);
      degree.set(e.targetId, (degree.get(e.targetId) ?? 0) + 1);
    }

    const nodes: GraphNodeItem[] = visibleNotes.map((n) => {
      const proj = projectMap.get(n.projectId);
      const deg = degree.get(n.id) ?? 0;
      return {
        id: n.id,
        label: n.title || 'Sem título',
        subtitle: proj?.name,
        color: proj?.color ?? '#4F46E5',
        x: n.x,
        y: n.y,
        radius: Math.min(28, 16 + deg * 2.2),
      };
    });

    return {
      noteGraphNodes: nodes,
      noteGraphEdges: edges,
      filteredNotesForGraph: visibleNotes,
    };
  }, [notesGraphFilter, state.notes, state.noteLinks, state.projects, projectMap]);

  const handleAutoLayoutNotesGraph = () => {
    const count = filteredNotesForGraph.length;
    if (count === 0) return;
    const cx = 420;
    const cy = 270;
    const r = count === 1 ? 0 : Math.min(240, 110 + count * 18);
    const posMap = new Map<string, { x: number; y: number }>();
    filteredNotesForGraph.forEach((n, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      posMap.set(n.id, {
        x: Math.round(cx + Math.cos(angle) * r),
        y: Math.round(cy + Math.sin(angle) * r),
      });
    });
    onChangeState({
      ...state,
      notes: state.notes.map((n) => {
        const pos = posMap.get(n.id);
        return pos ? { ...n, x: pos.x, y: pos.y } : n;
      }),
    });
  };

  // Active Note for Single-Screen Editor
  const activeNote =
    stage.type === 'note-editor'
      ? state.notes.find((n) => n.id === stage.noteId) ?? null
      : null;
  const activeNoteProject = activeNote ? projectMap.get(activeNote.projectId) ?? null : null;

  const activeNoteBacklinks = useMemo(() => {
    if (!activeNote) return [];
    const targetLower = activeNote.title.trim().toLowerCase();
    return state.notes.filter((n) => {
      if (n.id === activeNote.id) return false;
      const byWiki = extractWikiLinks(n.content).some(
        (t) => t.toLowerCase() === targetLower
      );
      const byManual = state.noteLinks.some(
        (l) =>
          (l.sourceNoteId === n.id && l.targetNoteId === activeNote.id) ||
          (l.targetNoteId === n.id && l.sourceNoteId === activeNote.id)
      );
      return byWiki || byManual;
    });
  }, [activeNote, state.notes, state.noteLinks]);

  const handleWikiLinkClickInEditor = (targetTitle: string) => {
    if (!activeNote) return;
    const existing = state.notes.find(
      (n) => n.title.trim().toLowerCase() === targetTitle.trim().toLowerCase()
    );
    if (existing) {
      setStage({ type: 'note-editor', noteId: existing.id });
      return;
    }
    const created = handleCreateNote(activeNote.projectId, targetTitle.trim());
    setStage({ type: 'note-editor', noteId: created.id });
  };

  const collapseAllProjects = () => {
    setExpandedProjects({});
  };

  const expandAllProjects = () => {
    const map: Record<string, boolean> = {};
    for (const p of state.projects) map[p.id] = true;
    setExpandedProjects(map);
  };

  // Search filtering for projects, subprojects, and notes (ignoring base64 image payloads)
  const searchFilter = useMemo(() => {
    const q = treeSearch.trim().toLowerCase();
    if (!q) return null;

    const matchedNotes = new Set<string>();
    const directMatchedProjects = new Set<string>();
    const visibleProjects = new Set<string>();

    const markAncestors = (projectId: string) => {
      let curId: string | null | undefined = projectId;
      let guard = 0;
      while (curId && guard < 12) {
        visibleProjects.add(curId);
        curId = projectMap.get(curId)?.parentProjectId;
        guard++;
      }
    };

    for (const p of state.projects) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      ) {
        directMatchedProjects.add(p.id);
        markAncestors(p.id);
      }
    }

    for (const n of state.notes) {
      const textWithoutBase64 = n.content.replace(/\(data:image\/[^)]+\)/g, '');
      if (
        n.title.toLowerCase().includes(q) ||
        textWithoutBase64.toLowerCase().includes(q)
      ) {
        matchedNotes.add(n.id);
        markAncestors(n.projectId);
      }
    }

    return { q, matchedNotes, directMatchedProjects, visibleProjects };
  }, [treeSearch, state.projects, state.notes, projectMap]);

  // Recursive Tree Renderer for Projects & Subprojects
  const renderProjectBranch = (proj: ProjectFolder, depth = 0): React.ReactNode => {
    if (searchFilter && !searchFilter.visibleProjects.has(proj.id)) {
      return null;
    }

    const expanded = searchFilter ? true : Boolean(expandedProjects[proj.id]);
    const childrenProjects = state.projects.filter(
      (p) => (p.parentProjectId ?? null) === proj.id
    );
    const allProjNotes = state.notes.filter((n) => n.projectId === proj.id);
    const projNotes =
      searchFilter && !searchFilter.directMatchedProjects.has(proj.id)
        ? allProjNotes.filter((n) => searchFilter.matchedNotes.has(n.id))
        : allProjNotes;

    return (
      <div key={proj.id} className="space-y-0.5">
        <div
          className="group flex items-center gap-1 px-1.5 py-1.5 rounded-lg hover:bg-surface-hover transition-colors"
          style={{ paddingLeft: `${6 + depth * 14}px` }}
        >
          <button
            type="button"
            onClick={() =>
              setExpandedProjects((prev) => ({ ...prev, [proj.id]: !prev[proj.id] }))
            }
            className="p-0.5 text-content-muted hover:text-content-primary shrink-0"
          >
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: proj.color }}
          />

          <button
            type="button"
            onClick={() =>
              setExpandedProjects((prev) => ({ ...prev, [proj.id]: !prev[proj.id] }))
            }
            className="flex-1 text-left text-xs font-semibold text-content-primary truncate ml-1"
            title={proj.description || proj.name}
          >
            {proj.name}
          </button>

          {/* Quick Hover Actions: + Folha, + Subprojeto, Editar */}
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={() => {
                const created = handleCreateNote(proj.id);
                setStage({ type: 'note-editor', noteId: created.id });
              }}
              title="Nova folha (nota) neste projeto"
              className="p-1 rounded text-content-muted hover:text-accent hover:bg-accent-soft"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setProjectModal({
                  open: true,
                  project: null,
                  parentProjectId: proj.id,
                })
              }
              title="Adicionar subprojeto dentro deste projeto"
              className="p-1 rounded text-content-muted hover:text-accent hover:bg-accent-soft"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setProjectModal({
                  open: true,
                  project: proj,
                  parentProjectId: proj.parentProjectId ?? null,
                })
              }
              title="Editar projeto"
              className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface-active"
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        </div>

        {expanded && (
          <div className="space-y-0.5">
            {/* Nested Subprojects */}
            {childrenProjects.map((child) => renderProjectBranch(child, depth + 1))}

            {/* Notes ("Folhas") directly inside this project */}
            {projNotes.map((note) => {
              const isOpen =
                stage.type === 'note-editor' && stage.noteId === note.id;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => setStage({ type: 'note-editor', noteId: note.id })}
                  style={{ paddingLeft: `${26 + depth * 14}px` }}
                  className={`w-full flex items-center gap-1.5 pr-2 py-1 rounded-md text-xs truncate transition-colors ${
                    isOpen
                      ? 'bg-accent-soft text-accent font-semibold'
                      : 'text-content-secondary hover:bg-surface-hover hover:text-content-primary'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{note.title || 'Sem título'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const rootProjects = useMemo(
    () => state.projects.filter((p) => !p.parentProjectId || !projectMap.has(p.parentProjectId)),
    [state.projects, projectMap]
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-surface-base">
      {/* Left Sidebar: Separate Node Views + Project/Subproject Tree */}
      <aside className="w-[280px] shrink-0 border-r border-line-subtle bg-surface-base flex flex-col overflow-hidden">
        <div className="p-3 border-b border-line-subtle space-y-1.5">
          <button
            type="button"
            onClick={() => setStage({ type: 'projects-graph' })}
            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
              stage.type === 'projects-graph'
                ? 'bg-accent-soft text-accent'
                : 'text-content-primary hover:bg-surface-hover'
            }`}
          >
            <FolderKanban className="w-4 h-4" />
            Grafo de Projetos
          </button>

          <button
            type="button"
            onClick={() =>
              setStage({ type: 'notes-graph', filterProjectId: 'all' })
            }
            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
              stage.type === 'notes-graph'
                ? 'bg-accent-soft text-accent'
                : 'text-content-primary hover:bg-surface-hover'
            }`}
          >
            <Network className="w-4 h-4" />
            Grafo de Nodos (Folhas)
          </button>

          <button
            type="button"
            onClick={() =>
              setProjectModal({ open: true, project: null, parentProjectId: null })
            }
            className="w-full mt-1 py-2 px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            Novo Projeto
          </button>

          {/* Search Projects & Notes */}
          <div className="relative pt-1">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-[13px] pointer-events-none" />
            <input
              type="text"
              value={treeSearch}
              onChange={(e) => setTreeSearch(e.target.value)}
              placeholder="Pesquisar projeto ou folha..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
            />
            {treeSearch && (
              <button
                type="button"
                onClick={() => setTreeSearch('')}
                title="Limpar pesquisa"
                className="absolute right-2 top-[11px] text-content-muted hover:text-content-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Recursive Tree of Projects, Subprojects & Folhas */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-content-muted flex items-center justify-between">
            <span>Árvore de Projetos ({state.projects.length})</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={collapseAllProjects}
                title="Minimizar (recolher) todos os projetos abertos"
                className="p-1 rounded hover:bg-surface-hover hover:text-content-primary transition-colors"
              >
                <ChevronsDownUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={expandAllProjects}
                title="Expandir todos os projetos"
                className="p-1 rounded hover:bg-surface-hover hover:text-content-primary transition-colors"
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {rootProjects.length === 0 ? (
            <p className="text-xs text-content-muted px-2 py-4">
              Crie um projeto para começar a organizar subprojetos e folhas.
            </p>
          ) : searchFilter && searchFilter.visibleProjects.size === 0 ? (
            <p className="text-xs text-content-muted px-2 py-4">
              Nenhum projeto ou folha encontrado para "{treeSearch}".
            </p>
          ) : (
            rootProjects.map((proj) => renderProjectBranch(proj, 0))
          )}
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {stage.type === 'projects-graph' && (
          <InteractiveGraphCanvas
            title="Grafo Geral de Projetos e Subprojetos"
            hint="Arraste as bolinhas para organizar • Arraste o pontinho lateral de um projeto até outro para conectar • Clique duplo para abrir as folhas"
            nodes={globalNodes}
            edges={globalEdges}
            emptyMessage="Crie seu primeiro projeto para visualizar o grafo."
            onMoveNode={handleMoveProjectNode}
            onConnectNodes={handleConnectProjects}
            onDeleteEdge={handleDeleteProjectLink}
            onDoubleClickNode={(projId) => {
              const firstNote = state.notes.find((n) => n.projectId === projId);
              if (firstNote) {
                setStage({ type: 'note-editor', noteId: firstNote.id });
              } else {
                const created = handleCreateNote(projId, 'Início');
                setStage({ type: 'note-editor', noteId: created.id });
              }
            }}
            onAutoLayout={handleAutoLayoutProjects}
            onCreateAction={{
              label: 'Novo Projeto',
              onClick: () =>
                setProjectModal({ open: true, project: null, parentProjectId: null }),
            }}
          />
        )}

        {stage.type === 'notes-graph' && (
          <div className="flex flex-col h-full overflow-hidden">
            {/* Project filter bar for the separated Nodes view */}
            <div className="h-11 shrink-0 px-4 border-b border-line-subtle bg-surface-subtle/50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-content-secondary">
                <GitBranch className="w-4 h-4 text-accent" />
                <span className="font-semibold text-content-primary">
                  Visualização de Nodos
                </span>
                <select
                  value={stage.filterProjectId}
                  onChange={(e) =>
                    setStage({
                      type: 'notes-graph',
                      filterProjectId: e.target.value,
                    })
                  }
                  className="ml-2 px-2.5 py-1 rounded-lg bg-surface-elevated border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
                >
                  <option value="all">Todos os projetos ({state.notes.length} folhas)</option>
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {getProjectBreadcrumb(p.id)}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-[11px] text-content-muted hidden md:inline">
                Clique duplo em qualquer bolinha para abrir a folha no editor
              </span>
            </div>

            <div className="flex-1 min-h-0">
              <InteractiveGraphCanvas
                title="Grafo de Conexões entre Folhas"
                hint="Arraste as bolinhas para posicionar • Arraste o pontinho lateral para conectar folhas • Clique duplo para editar"
                nodes={noteGraphNodes}
                edges={noteGraphEdges}
                emptyMessage="Crie folhas nos seus projetos para ver as conexões aqui."
                onMoveNode={(id, x, y) => handleUpdateNote(id, { x, y })}
                onConnectNodes={handleConnectNotes}
                onDeleteEdge={handleDeleteNoteLink}
                onDoubleClickNode={(noteId) =>
                  setStage({ type: 'note-editor', noteId })
                }
                onAutoLayout={handleAutoLayoutNotesGraph}
              />
            </div>
          </div>
        )}

        {stage.type === 'note-editor' && activeNote && activeNoteProject && (
          /* FULL-WIDTH DEDICATED LEAF EDITOR ONLY (No split graph!) */
          <div className="flex flex-col h-full overflow-hidden bg-surface-base">
            <div className="px-6 py-3.5 border-b border-line-subtle flex items-center justify-between gap-4 shrink-0">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[11px] text-content-muted mb-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeNoteProject.color }}
                  />
                  <span className="truncate font-medium">
                    {getProjectBreadcrumb(activeNoteProject.id)}
                  </span>
                </div>
                <input
                  type="text"
                  value={activeNote.title}
                  onChange={(e) =>
                    handleUpdateNote(activeNote.id, { title: e.target.value })
                  }
                  placeholder="Título da folha..."
                  className="w-full bg-transparent text-xl font-bold text-content-primary focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setStage({
                      type: 'notes-graph',
                      filterProjectId: activeNoteProject.id,
                    })
                  }
                  title="Ver esta folha no Grafo de Nodos"
                  className="px-2.5 py-1.5 rounded-lg border border-line-subtle bg-surface-subtle hover:bg-surface-hover text-xs font-medium text-content-secondary hover:text-content-primary inline-flex items-center gap-1.5"
                >
                  <Network className="w-3.5 h-3.5 text-accent" />
                  Ver nos Nodos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Excluir a folha "${activeNote.title || 'Sem título'}"?`
                      )
                    ) {
                      handleDeleteNote(activeNote.id);
                    }
                  }}
                  title="Excluir folha"
                  className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              <ObsidianMarkdownEditor
                content={activeNote.content}
                notes={state.notes}
                currentNoteId={activeNote.id}
                onChange={(nextContent) =>
                  handleUpdateNote(activeNote.id, { content: nextContent })
                }
                onWikiLinkClick={handleWikiLinkClickInEditor}
              />
            </div>

            {/* Subtle Backlinks Footer */}
            <div className="px-6 py-2 border-t border-line-subtle bg-surface-subtle/40 flex items-center gap-2 flex-wrap shrink-0">
              <span className="text-[11px] font-semibold text-content-muted">
                Conexões ({activeNoteBacklinks.length}):
              </span>
              {activeNoteBacklinks.length === 0 ? (
                <span className="text-[11px] text-content-muted">
                  Use <strong>Vincular folha</strong> ou conecte no <strong>Grafo de Nodos</strong>.
                </span>
              ) : (
                activeNoteBacklinks.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setStage({ type: 'note-editor', noteId: b.id })}
                    className="px-2 py-0.5 rounded-md bg-accent-soft text-accent text-[11px] font-semibold hover:brightness-95 dark:hover:brightness-110"
                  >
                    {b.title}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {projectModal.open && (
        <ProjectModal
          project={projectModal.project}
          parentProjectId={projectModal.parentProjectId}
          allProjects={state.projects}
          onSave={handleSaveProject}
          onDelete={handleDeleteProject}
          onClose={() =>
            setProjectModal({ open: false, project: null, parentProjectId: null })
          }
        />
      )}
    </div>
  );
};
