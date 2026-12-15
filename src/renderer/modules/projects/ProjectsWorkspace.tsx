import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderKanban,
  FolderPlus,
  Network,
  Pencil,
  Plus,
} from 'lucide-react';
import type {
  ProjectFolder,
  ProjectNote,
  ProjectsState,
  TodoPriority,
} from '@shared/types';
import { InteractiveGraphCanvas, type GraphEdgeItem, type GraphNodeItem } from './InteractiveGraphCanvas';
import { ProjectNotesView } from './ProjectNotesView';
import { ProjectTodoView } from './ProjectTodoView';
import { ProjectModal } from './ProjectModal';

interface ProjectsWorkspaceProps {
  state: ProjectsState;
  onChangeState: (next: ProjectsState) => void;
}

export const ProjectsWorkspace: React.FC<ProjectsWorkspaceProps> = ({
  state,
  onChangeState,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'notes' | 'todo'>('notes');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const p of state.projects) map[p.id] = true;
    return map;
  });
  const [projectModal, setProjectModal] = useState<{
    open: boolean;
    project: ProjectFolder | null;
  }>({ open: false, project: null });

  const selectedProject = useMemo(
    () => state.projects.find((p) => p.id === selectedProjectId) ?? null,
    [state.projects, selectedProjectId]
  );

  // Project CRUD
  const handleSaveProject = (data: {
    name: string;
    description: string;
    color: string;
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
      const idx = state.projects.length;
      const angle = (idx * 2.1) % (Math.PI * 2);
      const radius = idx === 0 ? 0 : 170 + Math.floor(idx / 5) * 90;
      const newProject: ProjectFolder = {
        id: crypto.randomUUID(),
        name: data.name,
        description: data.description,
        color: data.color,
        x: Math.round(420 + Math.cos(angle) * radius),
        y: Math.round(270 + Math.sin(angle) * radius),
        createdAt: now,
        updatedAt: now,
      };
      const defaultCategoryId = crypto.randomUUID();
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
            content: `# ${newProject.name}\n\n${newProject.description || 'Resumo e anotações do projeto.'}\n\nCrie novas notas e conecte-as usando \`[[Nome da Nota]]\` ou arrastando as bolinhas no gráfico!\n`,
            x: 260,
            y: 190,
            createdAt: now,
            updatedAt: now,
          },
        ],
        todoCategories: [
          ...state.todoCategories,
          {
            id: defaultCategoryId,
            projectId: newProject.id,
            name: 'Geral',
            description: 'Tarefas principais do projeto',
            color: data.color,
            order: 0,
            createdAt: now,
          },
        ],
      });
      setExpandedProjects((prev) => ({ ...prev, [newProject.id]: true }));
      setSelectedProjectId(newProject.id);
      setSelectedNoteId(welcomeNoteId);
      setActiveTab('notes');
    }
  };

  const handleDeleteProject = (projectId: string) => {
    onChangeState({
      projects: state.projects.filter((p) => p.id !== projectId),
      projectLinks: state.projectLinks.filter(
        (l) => l.sourceProjectId !== projectId && l.targetProjectId !== projectId
      ),
      notes: state.notes.filter((n) => n.projectId !== projectId),
      noteLinks: state.noteLinks.filter((l) => l.projectId !== projectId),
      todoCategories: state.todoCategories.filter((c) => c.projectId !== projectId),
      todoItems: state.todoItems.filter((i) => i.projectId !== projectId),
    });
    if (selectedProjectId === projectId) {
      setSelectedProjectId(null);
      setSelectedNoteId(null);
    }
  };

  // Global Project Graph interactions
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
    const r = count === 1 ? 0 : Math.min(240, 120 + count * 22);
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

  // Notes CRUD inside selected project
  const projectNotes = useMemo(
    () =>
      selectedProject
        ? state.notes.filter((n) => n.projectId === selectedProject.id)
        : [],
    [state.notes, selectedProject]
  );

  const projectNoteLinks = useMemo(
    () =>
      selectedProject
        ? state.noteLinks.filter((l) => l.projectId === selectedProject.id)
        : [],
    [state.noteLinks, selectedProject]
  );

  const handleCreateNote = (
    title?: string,
    folder?: string,
    overrideProjectId?: string
  ): ProjectNote => {
    const projId = overrideProjectId ?? selectedProject?.id;
    if (!projId) throw new Error('Nenhum projeto selecionado');
    const now = new Date().toISOString();
    const existing = state.notes.filter((n) => n.projectId === projId);
    const angle = (existing.length * 1.9) % (Math.PI * 2);
    const radius = existing.length === 0 ? 0 : 120 + Math.floor(existing.length / 6) * 70;
    const note: ProjectNote = {
      id: crypto.randomUUID(),
      projectId: projId,
      folder: folder ?? '',
      title: title || `Nova Nota ${existing.length + 1}`,
      content: `# ${title || `Nova Nota ${existing.length + 1}`}\n\n`,
      x: Math.round(280 + Math.cos(angle) * radius),
      y: Math.round(210 + Math.sin(angle) * radius),
      createdAt: now,
      updatedAt: now,
    };
    onChangeState({
      ...state,
      notes: [...state.notes, note],
    });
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
    if (selectedNoteId === id) {
      setSelectedNoteId(null);
    }
  };

  const handleConnectNotes = (sourceNoteId: string, targetNoteId: string) => {
    if (!selectedProject || sourceNoteId === targetNoteId) return;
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
          projectId: selectedProject.id,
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

  const handleAutoLayoutNotes = () => {
    if (!selectedProject) return;
    const count = projectNotes.length;
    if (count === 0) return;
    const cx = 280;
    const cy = 220;
    const r = count === 1 ? 0 : Math.min(200, 95 + count * 18);
    const posMap = new Map<string, { x: number; y: number }>();
    projectNotes.forEach((n, idx) => {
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

  // TO-DO CRUD inside selected project
  const projectTodoCategories = useMemo(
    () =>
      selectedProject
        ? state.todoCategories.filter((c) => c.projectId === selectedProject.id)
        : [],
    [state.todoCategories, selectedProject]
  );

  const projectTodoItems = useMemo(
    () =>
      selectedProject
        ? state.todoItems.filter((i) => i.projectId === selectedProject.id)
        : [],
    [state.todoItems, selectedProject]
  );

  const handleCreateTodoCategory = (
    name: string,
    description: string,
    color: string
  ) => {
    if (!selectedProject) return;
    onChangeState({
      ...state,
      todoCategories: [
        ...state.todoCategories,
        {
          id: crypto.randomUUID(),
          projectId: selectedProject.id,
          name,
          description,
          color,
          order: projectTodoCategories.length,
          createdAt: new Date().toISOString(),
        },
      ],
    });
  };

  const handleDeleteTodoCategory = (categoryId: string) => {
    onChangeState({
      ...state,
      todoCategories: state.todoCategories.filter((c) => c.id !== categoryId),
      todoItems: state.todoItems.filter((i) => i.categoryId !== categoryId),
    });
  };

  const handleCreateTodoItem = (
    categoryId: string,
    title: string,
    priority: TodoPriority,
    dueDate?: string
  ) => {
    if (!selectedProject) return;
    const now = new Date().toISOString();
    onChangeState({
      ...state,
      todoItems: [
        ...state.todoItems,
        {
          id: crypto.randomUUID(),
          projectId: selectedProject.id,
          categoryId,
          title,
          completed: false,
          priority,
          dueDate,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });
  };

  const handleUpdateTodoItem = (id: string, patch: Partial<ProjectsState['todoItems'][number]>) => {
    const now = new Date().toISOString();
    onChangeState({
      ...state,
      todoItems: state.todoItems.map((i) =>
        i.id === id ? { ...i, ...patch, updatedAt: now } : i
      ),
    });
  };

  const handleDeleteTodoItem = (id: string) => {
    onChangeState({
      ...state,
      todoItems: state.todoItems.filter((i) => i.id !== id),
    });
  };

  // Global Graph Nodes & Edges
  const globalNodes: GraphNodeItem[] = useMemo(
    () =>
      state.projects.map((p) => {
        const notesCount = state.notes.filter((n) => n.projectId === p.id).length;
        const pendingTodos = state.todoItems.filter(
          (t) => t.projectId === p.id && !t.completed
        ).length;
        return {
          id: p.id,
          label: p.name,
          subtitle: `${notesCount} nota(s) • ${pendingTodos} TO-DO(s)`,
          color: p.color,
          x: p.x,
          y: p.y,
          radius: 26,
          selected: selectedProjectId === p.id,
        };
      }),
    [state.projects, state.notes, state.todoItems, selectedProjectId]
  );

  const globalEdges: GraphEdgeItem[] = useMemo(
    () =>
      state.projectLinks.map((l) => ({
        id: l.id,
        sourceId: l.sourceProjectId,
        targetId: l.targetProjectId,
        label: l.label,
        kind: 'manual',
      })),
    [state.projectLinks]
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-surface-base">
      {/* Left Project Tree Sidebar */}
      <aside className="w-[272px] shrink-0 border-r border-line-subtle bg-surface-base flex flex-col overflow-hidden">
        <div className="p-3.5 border-b border-line-subtle space-y-2">
          <button
            type="button"
            onClick={() => setSelectedProjectId(null)}
            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
              selectedProjectId === null
                ? 'bg-accent-soft text-accent'
                : 'text-content-primary hover:bg-surface-hover'
            }`}
          >
            <Network className="w-4 h-4" />
            Visão Geral (Todos Projetos)
          </button>

          <button
            type="button"
            onClick={() => setProjectModal({ open: true, project: null })}
            className="w-full py-2 px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            Novo Projeto
          </button>
        </div>

        {/* Tree of Projects */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          <div className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-content-muted">
            Árvore de Projetos ({state.projects.length})
          </div>

          {state.projects.length === 0 ? (
            <p className="text-xs text-content-muted px-2 py-4">
              Nenhum projeto criado ainda.
            </p>
          ) : (
            state.projects.map((proj) => {
              const expanded = Boolean(expandedProjects[proj.id]);
              const isSelected = selectedProjectId === proj.id;
              const pNotes = state.notes.filter((n) => n.projectId === proj.id);
              const pPending = state.todoItems.filter(
                (t) => t.projectId === proj.id && !t.completed
              ).length;

              return (
                <div key={proj.id} className="space-y-0.5">
                  <div
                    className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-accent-soft/80 text-accent'
                        : 'hover:bg-surface-hover text-content-primary'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedProjects((prev) => ({
                          ...prev,
                          [proj.id]: !prev[proj.id],
                        }));
                      }}
                      className="p-0.5 text-content-muted hover:text-content-primary"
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
                      onClick={() => {
                        setSelectedProjectId(proj.id);
                        setExpandedProjects((prev) => ({ ...prev, [proj.id]: true }));
                      }}
                      className="flex-1 text-left text-xs font-semibold truncate"
                    >
                      {proj.name}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setProjectModal({ open: true, project: proj });
                      }}
                      title="Editar projeto"
                      className="p-1 rounded text-content-muted opacity-0 group-hover:opacity-100 hover:text-content-primary hover:bg-surface-active"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Expanded Tree Children: TO-DO + Notes */}
                  {expanded && (
                    <div className="pl-5 ml-2.5 border-l border-line-subtle space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(proj.id);
                          setActiveTab('todo');
                        }}
                        className={`w-full flex items-center justify-between px-2 py-1 rounded-md text-xs transition-colors ${
                          isSelected && activeTab === 'todo'
                            ? 'bg-surface-active font-semibold text-content-primary'
                            : 'text-content-secondary hover:bg-surface-hover hover:text-content-primary'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                          TO-DOs
                        </span>
                        {pPending > 0 && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-surface-subtle border border-line-subtle text-content-secondary font-semibold">
                            {pPending}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center justify-between px-2 pt-1 text-[10px] font-semibold uppercase text-content-muted">
                        <span>Notas ({pNotes.length})</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProjectId(proj.id);
                            setActiveTab('notes');
                            const created = handleCreateNote(undefined, '', proj.id);
                            setSelectedNoteId(created.id);
                          }}
                          title="Nova nota neste projeto"
                          className="p-0.5 rounded hover:bg-surface-hover hover:text-accent"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      {pNotes.map((note) => {
                        const activeNote =
                          isSelected &&
                          activeTab === 'notes' &&
                          (selectedNoteId === note.id ||
                            (!selectedNoteId && pNotes[0]?.id === note.id));
                        return (
                          <button
                            key={note.id}
                            type="button"
                            onClick={() => {
                              setSelectedProjectId(proj.id);
                              setActiveTab('notes');
                              setSelectedNoteId(note.id);
                            }}
                            className={`w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-xs truncate transition-colors ${
                              activeNote
                                ? 'bg-surface-active font-semibold text-content-primary'
                                : 'text-content-secondary hover:bg-surface-hover hover:text-content-primary'
                            }`}
                          >
                            <FileText className="w-3 h-3 shrink-0 opacity-70" />
                            <span className="truncate">{note.title || 'Sem título'}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {!selectedProject ? (
          /* GLOBAL PROJECTS OVERVIEW GRAPH */
          <InteractiveGraphCanvas
            title="Espaço Geral de Projetos"
            hint="Arraste as bolinhas para posicionar • Arraste o pontinho lateral de um projeto até outro para conectá-los • Clique duplo para abrir"
            nodes={globalNodes}
            edges={globalEdges}
            emptyMessage="Crie seu primeiro projeto no botão acima para começar a mapear suas pastas, conexões, notas e TO-DOs."
            onMoveNode={handleMoveProjectNode}
            onConnectNodes={handleConnectProjects}
            onDeleteEdge={handleDeleteProjectLink}
            onDoubleClickNode={(id) => {
              setSelectedProjectId(id);
              setExpandedProjects((prev) => ({ ...prev, [id]: true }));
            }}
            onAutoLayout={handleAutoLayoutProjects}
            onCreateAction={{
              label: 'Novo Projeto',
              onClick: () => setProjectModal({ open: true, project: null }),
            }}
          />
        ) : (
          /* SELECTED PROJECT WORKSPACE (Notes + Graph | Categorized TO-DO) */
          <>
            <div className="h-13 shrink-0 px-5 py-2.5 border-b border-line-subtle bg-surface-base flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
                  style={{ backgroundColor: selectedProject.color }}
                >
                  <FolderKanban className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-content-primary truncate">
                      {selectedProject.name}
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setProjectModal({ open: true, project: selectedProject })
                      }
                      className="p-1 rounded-md text-content-muted hover:text-content-primary hover:bg-surface-hover"
                      title="Editar projeto"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                  {selectedProject.description && (
                    <p className="text-[11px] text-content-muted truncate">
                      {selectedProject.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Project Tabs: Notes & Graph | TO-DO */}
              <div className="inline-flex items-center p-0.5 rounded-xl bg-surface-subtle border border-line-subtle shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('notes')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                    activeTab === 'notes'
                      ? 'bg-surface-elevated text-accent shadow-sm'
                      : 'text-content-secondary hover:text-content-primary'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Notas & Grafo ({projectNotes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('todo')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                    activeTab === 'todo'
                      ? 'bg-surface-elevated text-accent shadow-sm'
                      : 'text-content-secondary hover:text-content-primary'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  TO-DO ({projectTodoItems.filter((t) => !t.completed).length})
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {activeTab === 'notes' ? (
                <ProjectNotesView
                  project={selectedProject}
                  notes={projectNotes}
                  noteLinks={projectNoteLinks}
                  selectedNoteId={selectedNoteId}
                  onSelectNote={setSelectedNoteId}
                  onCreateNote={(title, folder) => handleCreateNote(title, folder)}
                  onUpdateNote={handleUpdateNote}
                  onDeleteNote={handleDeleteNote}
                  onConnectNotes={handleConnectNotes}
                  onDeleteNoteLink={handleDeleteNoteLink}
                  onAutoLayoutNotes={handleAutoLayoutNotes}
                />
              ) : (
                <ProjectTodoView
                  project={selectedProject}
                  categories={projectTodoCategories}
                  items={projectTodoItems}
                  onCreateCategory={handleCreateTodoCategory}
                  onDeleteCategory={handleDeleteTodoCategory}
                  onCreateItem={handleCreateTodoItem}
                  onUpdateItem={handleUpdateTodoItem}
                  onDeleteItem={handleDeleteTodoItem}
                />
              )}
            </div>
          </>
        )}
      </div>

      {projectModal.open && (
        <ProjectModal
          project={projectModal.project}
          onSave={handleSaveProject}
          onDelete={handleDeleteProject}
          onClose={() => setProjectModal({ open: false, project: null })}
        />
      )}
    </div>
  );
};
