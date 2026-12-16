import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus2,
  FileText,
  FolderKanban,
  FolderPlus,
  FolderSync,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectFolder, ProjectNote, ProjectsState } from '@shared/types';
import { ConfirmDialog } from '@renderer/components/ConfirmDialog';
import {
  InteractiveGraphCanvas,
  type GraphEdgeItem,
  type GraphNodeItem,
} from './InteractiveGraphCanvas';
import { ObsidianMarkdownEditor } from './ObsidianMarkdownEditor';
import { ProjectModal } from './ProjectModal';
import { extractWikiLinks } from './markdownUtils';
import { computeOrganicLayout } from './graphLayout';

interface ProjectsWorkspaceProps {
  state: ProjectsState;
  notesStorageDir?: string;
  onOpenStorageSettings?: () => void;
  onChangeState: (next: ProjectsState) => void;
}

type ActiveStage =
  | { type: 'global-graph' }
  | { type: 'note-editor'; noteId: string };

type TreeContextMenu =
  | { kind: 'project'; projectId: string; x: number; y: number }
  | { kind: 'note'; noteId: string; x: number; y: number };

type PendingDeleteAction =
  | { kind: 'project'; project: ProjectFolder }
  | { kind: 'note'; note: ProjectNote };

export const ProjectsWorkspace: React.FC<ProjectsWorkspaceProps> = ({
  state,
  notesStorageDir,
  onOpenStorageSettings,
  onChangeState,
}) => {
  const [stage, setStage] = useState<ActiveStage>({ type: 'global-graph' });
  const [treeSearch, setTreeSearch] = useState('');
  // All projects & notes start collapsed/minimized by default
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [projectModal, setProjectModal] = useState<{
    open: boolean;
    project: ProjectFolder | null;
    parentProjectId: string | null;
  }>({ open: false, project: null, parentProjectId: null });
  const [contextMenu, setContextMenu] = useState<TreeContextMenu | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);
  const [renameNoteModal, setRenameNoteModal] = useState<{
    open: boolean;
    noteId: string;
    title: string;
  }>({ open: false, noteId: '', title: '' });

  // Close right-click context menu on outside click, blur, or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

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

  // Build unified graph (projects + subprojects + connected notes) for either ALL or a specific project subtree
  const buildUnifiedGraph = (scopeProjectId: string | null) => {
    const allowedProjIds = scopeProjectId ? collectSubtreeIds(scopeProjectId) : null;
    const scopedProjects = allowedProjIds
      ? state.projects.filter((p) => allowedProjIds.has(p.id))
      : state.projects;
    const scopedProjSet = new Set(scopedProjects.map((p) => p.id));

    const scopedNotes = state.notes.filter((n) => scopedProjSet.has(n.projectId));
    const scopedNoteSet = new Set(scopedNotes.map((n) => n.id));
    const titleToNote = new Map<string, ProjectNote>();
    for (const n of scopedNotes) {
      titleToNote.set(n.title.trim().toLowerCase(), n);
    }

    const edges: GraphEdgeItem[] = [];
    const seen = new Set<string>();

    // 1. Parent Project -> Subproject hierarchy edges
    for (const p of scopedProjects) {
      if (p.parentProjectId && scopedProjSet.has(p.parentProjectId)) {
        const s = `proj:${p.parentProjectId}`;
        const t = `proj:${p.id}`;
        const key = [s, t].sort().join('::');
        seen.add(key);
        edges.push({
          id: `hier-${p.parentProjectId}-${p.id}`,
          sourceId: s,
          targetId: t,
          kind: 'wikilink',
        });
      }
    }

    // 2. Manual Project <-> Project links
    for (const l of state.projectLinks) {
      if (!scopedProjSet.has(l.sourceProjectId) || !scopedProjSet.has(l.targetProjectId)) {
        continue;
      }
      const s = `proj:${l.sourceProjectId}`;
      const t = `proj:${l.targetProjectId}`;
      const key = [s, t].sort().join('::');
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        id: `plink:${l.id}`,
        sourceId: s,
        targetId: t,
        label: l.label,
        kind: 'manual',
      });
    }

    // 3. Project/Subproject -> Note ownership edges (forms the clean branching tree!)
    for (const n of scopedNotes) {
      const s = `proj:${n.projectId}`;
      const t = `note:${n.id}`;
      const key = [s, t].sort().join('::');
      seen.add(key);
      edges.push({
        id: `own-${n.projectId}-${n.id}`,
        sourceId: s,
        targetId: t,
        kind: 'wikilink',
      });
    }

    // 4. Note <-> Note [[Wiki-Links]]
    for (const n of scopedNotes) {
      for (const targetTitle of extractWikiLinks(n.content)) {
        const target = titleToNote.get(targetTitle.toLowerCase());
        if (!target || target.id === n.id) continue;
        const s = `note:${n.id}`;
        const t = `note:${target.id}`;
        const key = [s, t].sort().join('::');
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({
          id: `wl-${n.id}-${target.id}`,
          sourceId: s,
          targetId: t,
          kind: 'wikilink',
        });
      }
    }

    // 5. Manual Note <-> Note drag links
    for (const l of state.noteLinks) {
      if (!scopedNoteSet.has(l.sourceNoteId) || !scopedNoteSet.has(l.targetNoteId)) {
        continue;
      }
      const s = `note:${l.sourceNoteId}`;
      const t = `note:${l.targetNoteId}`;
      const key = [s, t].sort().join('::');
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        id: `nlink:${l.id}`,
        sourceId: s,
        targetId: t,
        label: l.label,
        kind: 'manual',
      });
    }

    // Degree count for subtle Obsidian node sizing
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.sourceId, (degree.get(e.sourceId) ?? 0) + 1);
      degree.set(e.targetId, (degree.get(e.targetId) ?? 0) + 1);
    }

    const nodes: GraphNodeItem[] = [
      ...scopedProjects.map((p) => {
        const isRoot = !p.parentProjectId || !scopedProjSet.has(p.parentProjectId);
        const notesCount = scopedNotes.filter((n) => n.projectId === p.id).length;
        const subCount = scopedProjects.filter((c) => c.parentProjectId === p.id).length;
        return {
          id: `proj:${p.id}`,
          label: p.name,
          subtitle:
            subCount > 0
              ? `${subCount} sub • ${notesCount} folha(s)`
              : `${notesCount} folha(s)`,
          badge: isRoot ? 'Projeto' : 'Subprojeto',
          color: p.color,
          x: p.x,
          y: p.y,
          radius: isRoot ? 26 : 20,
        };
      }),
      ...scopedNotes.map((n) => {
        const proj = projectMap.get(n.projectId);
        const deg = degree.get(`note:${n.id}`) ?? 1;
        return {
          id: `note:${n.id}`,
          label: n.title || 'Sem título',
          color: proj?.color ?? '#4F46E5',
          x: n.x,
          y: n.y,
          radius: Math.min(18, 11 + deg * 1.4),
        };
      }),
    ];

    return { nodes, edges, scopedProjects, scopedNotes, scopedProjSet };
  };

  // Apply Obsidian organic tree layout to all nodes in scope
  const runOrganicAutoLayout = (
    targetState: ProjectsState,
    scopeProjectId: string | null
  ): ProjectsState => {
    const allowedProjIds = scopeProjectId ? collectSubtreeIds(scopeProjectId) : null;
    const scopedProjects = allowedProjIds
      ? targetState.projects.filter((p) => allowedProjIds.has(p.id))
      : targetState.projects;
    const scopedProjSet = new Set(scopedProjects.map((p) => p.id));
    const scopedNotes = targetState.notes.filter((n) => scopedProjSet.has(n.projectId));

    const titleToNote = new Map<string, ProjectNote>();
    for (const n of scopedNotes) {
      titleToNote.set(n.title.trim().toLowerCase(), n);
    }

    const layoutNodes = [
      ...scopedProjects.map((p) => ({
        id: `proj:${p.id}`,
        radius: p.parentProjectId && scopedProjSet.has(p.parentProjectId) ? 20 : 26,
        parentId:
          p.parentProjectId && scopedProjSet.has(p.parentProjectId)
            ? `proj:${p.parentProjectId}`
            : null,
      })),
      ...scopedNotes.map((n) => ({
        id: `note:${n.id}`,
        radius: 13,
        parentId: `proj:${n.projectId}`,
      })),
    ];

    const layoutEdges: Array<{ sourceId: string; targetId: string }> = [];
    for (const p of scopedProjects) {
      if (p.parentProjectId && scopedProjSet.has(p.parentProjectId)) {
        layoutEdges.push({ sourceId: `proj:${p.parentProjectId}`, targetId: `proj:${p.id}` });
      }
    }
    for (const l of targetState.projectLinks) {
      if (scopedProjSet.has(l.sourceProjectId) && scopedProjSet.has(l.targetProjectId)) {
        layoutEdges.push({
          sourceId: `proj:${l.sourceProjectId}`,
          targetId: `proj:${l.targetProjectId}`,
        });
      }
    }
    for (const n of scopedNotes) {
      layoutEdges.push({ sourceId: `proj:${n.projectId}`, targetId: `note:${n.id}` });
      for (const targetTitle of extractWikiLinks(n.content)) {
        const target = titleToNote.get(targetTitle.toLowerCase());
        if (target && target.id !== n.id) {
          layoutEdges.push({ sourceId: `note:${n.id}`, targetId: `note:${target.id}` });
        }
      }
    }
    for (const l of targetState.noteLinks) {
      layoutEdges.push({ sourceId: `note:${l.sourceNoteId}`, targetId: `note:${l.targetNoteId}` });
    }

    const positions = computeOrganicLayout(layoutNodes, layoutEdges, 470, 310);

    return {
      ...targetState,
      projects: targetState.projects.map((p) => {
        const pos = positions.get(`proj:${p.id}`);
        return pos ? { ...p, x: pos.x, y: pos.y } : p;
      }),
      notes: targetState.notes.map((n) => {
        const pos = positions.get(`note:${n.id}`);
        return pos ? { ...n, x: pos.x, y: pos.y } : n;
      }),
    };
  };

  // Project / Subproject CRUD (NO auto-created "Início" note!)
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
      const newProject: ProjectFolder = {
        id: crypto.randomUUID(),
        parentProjectId: data.parentProjectId,
        name: data.name,
        description: data.description,
        color: data.color,
        x: 460,
        y: 300,
        createdAt: now,
        updatedAt: now,
      };
      const nextState: ProjectsState = {
        ...state,
        projects: [...state.projects, newProject],
      };
      // Organically position the new node in the tree
      const laidOut = runOrganicAutoLayout(nextState, null);
      onChangeState(laidOut);

      setExpandedProjects((prev) => ({
        ...prev,
        ...(data.parentProjectId ? { [data.parentProjectId]: true } : {}),
      }));
      setStage({ type: 'global-graph' });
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
      setStage({ type: 'global-graph' });
    }
  };

  // Notes ("Folhas") CRUD
  const handleCreateNote = (projectId: string, title?: string): ProjectNote => {
    const now = new Date().toISOString();
    const projectNotes = state.notes.filter((n) => n.projectId === projectId);
    const noteTitle = title || `Nova Folha ${projectNotes.length + 1}`;
    const parentProj = projectMap.get(projectId);
    const angle = (projectNotes.length * 1.45) % (Math.PI * 2);
    const note: ProjectNote = {
      id: crypto.randomUUID(),
      projectId,
      folder: '',
      title: noteTitle,
      content: `# ${noteTitle}\n\n`,
      x: Math.round((parentProj?.x ?? 460) + Math.cos(angle) * 115),
      y: Math.round((parentProj?.y ?? 300) + Math.sin(angle) * 115),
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
      setStage({ type: 'global-graph' });
    }
  };

  // Unified Graph Interaction Handlers
  const handleMoveUnifiedNode = (prefixedId: string, x: number, y: number) => {
    if (prefixedId.startsWith('proj:')) {
      const id = prefixedId.slice(5);
      onChangeState({
        ...state,
        projects: state.projects.map((p) => (p.id === id ? { ...p, x, y } : p)),
      });
    } else if (prefixedId.startsWith('note:')) {
      const id = prefixedId.slice(5);
      onChangeState({
        ...state,
        notes: state.notes.map((n) => (n.id === id ? { ...n, x, y } : n)),
      });
    }
  };

  const handleConnectUnifiedNodes = (sourcePrefixed: string, targetPrefixed: string) => {
    if (sourcePrefixed === targetPrefixed) return;
    if (sourcePrefixed.startsWith('proj:') && targetPrefixed.startsWith('proj:')) {
      const sId = sourcePrefixed.slice(5);
      const tId = targetPrefixed.slice(5);
      const exists = state.projectLinks.some(
        (l) =>
          (l.sourceProjectId === sId && l.targetProjectId === tId) ||
          (l.sourceProjectId === tId && l.targetProjectId === sId)
      );
      if (exists) return;
      onChangeState({
        ...state,
        projectLinks: [
          ...state.projectLinks,
          {
            id: crypto.randomUUID(),
            sourceProjectId: sId,
            targetProjectId: tId,
            createdAt: new Date().toISOString(),
          },
        ],
      });
    } else if (sourcePrefixed.startsWith('note:') && targetPrefixed.startsWith('note:')) {
      const sId = sourcePrefixed.slice(5);
      const tId = targetPrefixed.slice(5);
      const sNote = state.notes.find((n) => n.id === sId);
      if (!sNote) return;
      const exists = state.noteLinks.some(
        (l) =>
          (l.sourceNoteId === sId && l.targetNoteId === tId) ||
          (l.sourceNoteId === tId && l.targetNoteId === sId)
      );
      if (exists) return;
      onChangeState({
        ...state,
        noteLinks: [
          ...state.noteLinks,
          {
            id: crypto.randomUUID(),
            projectId: sNote.projectId,
            sourceNoteId: sId,
            targetNoteId: tId,
            createdAt: new Date().toISOString(),
          },
        ],
      });
    }
  };

  const handleDeleteUnifiedEdge = (prefixedEdgeId: string) => {
    if (prefixedEdgeId.startsWith('plink:')) {
      const id = prefixedEdgeId.slice(6);
      onChangeState({
        ...state,
        projectLinks: state.projectLinks.filter((l) => l.id !== id),
      });
    } else if (prefixedEdgeId.startsWith('nlink:')) {
      const id = prefixedEdgeId.slice(6);
      onChangeState({
        ...state,
        noteLinks: state.noteLinks.filter((l) => l.id !== id),
      });
    }
  };

  const handleDoubleClickUnifiedNode = (prefixedId: string) => {
    if (prefixedId.startsWith('note:')) {
      setStage({ type: 'note-editor', noteId: prefixedId.slice(5) });
    } else if (prefixedId.startsWith('proj:')) {
      const proj = projectMap.get(prefixedId.slice(5));
      if (proj) {
        setProjectModal({
          open: true,
          project: proj,
          parentProjectId: proj.parentProjectId ?? null,
        });
      }
    }
  };

  const handleContextMenuUnifiedNode = (prefixedId: string, e: React.MouseEvent) => {
    const x = Math.min(e.clientX, window.innerWidth - 210);
    const y = Math.min(e.clientY, window.innerHeight - 190);
    if (prefixedId.startsWith('proj:')) {
      setContextMenu({ kind: 'project', projectId: prefixedId.slice(5), x, y });
    } else if (prefixedId.startsWith('note:')) {
      setContextMenu({ kind: 'note', noteId: prefixedId.slice(5), x, y });
    }
  };

  const collapseAllProjects = () => setExpandedProjects({});
  const expandAllProjects = () => {
    const map: Record<string, boolean> = {};
    for (const p of state.projects) map[p.id] = true;
    setExpandedProjects(map);
  };

  // Search filtering for projects, subprojects, and notes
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

  // Global unified graph data (all projects, subprojects, and notes)
  const activeGraphData = useMemo(
    () => buildUnifiedGraph(null),
    [state.projects, state.notes, state.projectLinks, state.noteLinks, projectMap]
  );

  // Active Note for Full-Width Editor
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

  // Recursive Tree Renderer (Project -> Subprojetos + Folhas)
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
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({
              kind: 'project',
              projectId: proj.id,
              x: Math.min(e.clientX, window.innerWidth - 210),
              y: Math.min(e.clientY, window.innerHeight - 190),
            });
          }}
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

          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={() => {
                const created = handleCreateNote(proj.id);
                setStage({ type: 'note-editor', noteId: created.id });
              }}
              title="Nova folha neste projeto"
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
              title="Adicionar subprojeto"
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
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({
                      kind: 'note',
                      noteId: note.id,
                      x: Math.min(e.clientX, window.innerWidth - 210),
                      y: Math.min(e.clientY, window.innerHeight - 160),
                    });
                  }}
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

  const contextMenuProject =
    contextMenu?.kind === 'project'
      ? projectMap.get(contextMenu.projectId) ?? null
      : null;
  const contextMenuNote =
    contextMenu?.kind === 'note'
      ? state.notes.find((n) => n.id === contextMenu.noteId) ?? null
      : null;

  return (
    <div className="flex h-full w-full overflow-hidden bg-surface-base">
      {/* Left Sidebar: Global Graph + New Project + Search + Project Tree */}
      <aside className="w-[280px] shrink-0 border-r border-line-subtle bg-surface-base flex flex-col overflow-hidden">
        <div className="p-3 border-b border-line-subtle space-y-2">
          <button
            type="button"
            onClick={() => setStage({ type: 'global-graph' })}
            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
              stage.type === 'global-graph'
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
              setProjectModal({ open: true, project: null, parentProjectId: null })
            }
            className="w-full py-2 px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            Novo Projeto
          </button>

          {/* Search Projects & Notes */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-[9px] pointer-events-none" />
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
                className="absolute right-2 top-[7px] text-content-muted hover:text-content-primary"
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

        {/* Bottom Storage Directory Indicator */}
        {onOpenStorageSettings && (
          <div className="p-2.5 border-t border-line-subtle bg-surface-subtle/40 shrink-0">
            <button
              type="button"
              onClick={onOpenStorageSettings}
              title={
                notesStorageDir
                  ? `Salvando notas em: ${notesStorageDir} (clique para alterar)`
                  : 'Salvando notas na pasta padrão local (clique para apontar para nuvem)'
              }
              className="w-full px-2.5 py-2 rounded-xl bg-surface-elevated border border-line-subtle hover:border-line-strong text-left flex items-center gap-2 transition-colors"
            >
              <FolderSync
                className={`w-3.5 h-3.5 shrink-0 ${
                  notesStorageDir ? 'text-emerald-500' : 'text-content-muted'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold text-content-primary truncate">
                  {notesStorageDir ? 'Pasta na nuvem ativa' : 'Pasta de notas (Local)'}
                </div>
                <div className="text-[10px] text-content-muted truncate">
                  {notesStorageDir || 'Clique para direcionar pasta...'}
                </div>
              </div>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Stage */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {stage.type === 'global-graph' && (
          <InteractiveGraphCanvas
            title="Grafo Geral — Projetos, Subprojetos e Folhas"
            hint="Arraste bolinhas para posicionar • Arraste o pontinho lateral para conectar • Clique duplo para abrir • Botão direito para editar ou excluir"
            nodes={activeGraphData.nodes}
            edges={activeGraphData.edges}
            emptyMessage="Crie seu primeiro projeto para visualizar a árvore de nodos."
            onMoveNode={handleMoveUnifiedNode}
            onConnectNodes={handleConnectUnifiedNodes}
            onDeleteEdge={handleDeleteUnifiedEdge}
            onDoubleClickNode={handleDoubleClickUnifiedNode}
            onContextMenuNode={handleContextMenuUnifiedNode}
            onAutoLayout={() => onChangeState(runOrganicAutoLayout(state, null))}
            onCreateAction={{
              label: 'Novo Projeto',
              onClick: () =>
                setProjectModal({
                  open: true,
                  project: null,
                  parentProjectId: null,
                }),
            }}
          />
        )}

        {stage.type === 'note-editor' && activeNote && activeNoteProject && (
          /* FULL-WIDTH DEDICATED LEAF EDITOR ONLY */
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
                  onClick={() => setStage({ type: 'global-graph' })}
                  title="Voltar ao Grafo Geral"
                  className="px-2.5 py-1.5 rounded-lg border border-line-subtle bg-surface-subtle hover:bg-surface-hover text-xs font-medium text-content-secondary hover:text-content-primary inline-flex items-center gap-1.5"
                >
                  <FolderKanban className="w-3.5 h-3.5 text-accent" />
                  Grafo Geral
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({ kind: 'note', note: activeNote })
                  }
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
                  Use <strong>Vincular folha</strong> ou arraste bolinhas no <strong>Grafo Geral</strong>.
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

      {/* Right-Click Context Menu for Projects & Notes */}
      {contextMenu && (contextMenuProject || contextMenuNote) && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[80] w-48 rounded-xl bg-surface-elevated border border-line-strong shadow-2xl p-1.5 text-xs"
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenuProject && (
            <>
              <div className="px-2 py-1 text-[10px] font-semibold uppercase text-content-muted truncate">
                {contextMenuProject.name}
              </div>
              <button
                type="button"
                onClick={() => {
                  const created = handleCreateNote(contextMenuProject.id);
                  setStage({ type: 'note-editor', noteId: created.id });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover inline-flex items-center gap-2"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-accent" />
                Nova folha
              </button>
              <button
                type="button"
                onClick={() => {
                  setProjectModal({
                    open: true,
                    project: null,
                    parentProjectId: contextMenuProject.id,
                  });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover inline-flex items-center gap-2"
              >
                <FolderPlus className="w-3.5 h-3.5 text-accent" />
                Novo subprojeto
              </button>
              <button
                type="button"
                onClick={() => {
                  setProjectModal({
                    open: true,
                    project: contextMenuProject,
                    parentProjectId: contextMenuProject.parentProjectId ?? null,
                  });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover inline-flex items-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-content-secondary" />
                Editar projeto
              </button>
              <div className="my-1 border-t border-line-subtle" />
              <button
                type="button"
                onClick={() => {
                  setPendingDelete({ kind: 'project', project: contextMenuProject });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 font-semibold inline-flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir projeto
              </button>
            </>
          )}

          {contextMenuNote && (
            <>
              <div className="px-2 py-1 text-[10px] font-semibold uppercase text-content-muted truncate">
                {contextMenuNote.title || 'Sem título'}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStage({ type: 'note-editor', noteId: contextMenuNote.id });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover inline-flex items-center gap-2"
              >
                <FileText className="w-3.5 h-3.5 text-accent" />
                Abrir / Editar nota
              </button>
              <button
                type="button"
                onClick={() => {
                  setRenameNoteModal({
                    open: true,
                    noteId: contextMenuNote.id,
                    title: contextMenuNote.title,
                  });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover inline-flex items-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-content-secondary" />
                Renomear nota
              </button>
              <div className="my-1 border-t border-line-subtle" />
              <button
                type="button"
                onClick={() => {
                  setPendingDelete({ kind: 'note', note: contextMenuNote });
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 font-semibold inline-flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir nota
              </button>
            </>
          )}
        </div>
      )}

      {/* Quick Rename Note Modal */}
      {renameNoteModal.open && (
        <div
          className="fixed inset-0 z-[85] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setRenameNoteModal({ open: false, noteId: '', title: '' })}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-line-subtle">
              <h3 className="font-bold text-sm text-content-primary">Renomear Nota</h3>
              <button
                type="button"
                onClick={() => setRenameNoteModal({ open: false, noteId: '', title: '' })}
                className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!renameNoteModal.title.trim()) return;
                handleUpdateNote(renameNoteModal.noteId, {
                  title: renameNoteModal.title.trim(),
                });
                setRenameNoteModal({ open: false, noteId: '', title: '' });
              }}
              className="p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-content-secondary mb-1.5">
                  Título da nota *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={renameNoteModal.title}
                  onChange={(e) =>
                    setRenameNoteModal((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="Nome da nota..."
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line-subtle">
                <button
                  type="button"
                  onClick={() => setRenameNoteModal({ open: false, noteId: '', title: '' })}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-content-secondary hover:bg-surface-hover"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Non-Blocking Confirm Dialog (prevents Electron focus lock!) */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete?.kind === 'project' ? 'Excluir Projeto' : 'Excluir Nota'}
        message={
          pendingDelete?.kind === 'project'
            ? `Excluir "${pendingDelete.project.name}", seus subprojetos e todas as folhas dele?`
            : `Excluir a folha "${pendingDelete?.note.title || 'Sem título'}"?`
        }
        confirmLabel="Excluir"
        onConfirm={() => {
          if (pendingDelete?.kind === 'project') {
            handleDeleteProject(pendingDelete.project.id);
          } else if (pendingDelete?.kind === 'note') {
            handleDeleteNote(pendingDelete.note.id);
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />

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
