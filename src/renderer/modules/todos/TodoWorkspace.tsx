import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  GripVertical,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { GlobalTodoTask } from '@shared/types';
import {
  addDays,
  getWeekDays,
  MONTH_SHORT_PT,
  startOfWeek,
} from '@shared/dateUtils';
import { ConfirmDialog } from '@renderer/components/ConfirmDialog';

interface TodoWorkspaceProps {
  todos: GlobalTodoTask[];
  weekStartsOn: 0 | 1;
  onChangeTodos: (next: GlobalTodoTask[]) => void;
}

type TodoTab = 'pending' | 'done';
type DoneViewMode = 'list' | 'week';

const PRIORITY_STYLES: Record<
  GlobalTodoTask['priority'],
  { label: string; badge: string; dot: string }
> = {
  low: {
    label: 'Baixa',
    badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  medium: {
    label: 'Média',
    badge: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  high: {
    label: 'Alta',
    badge: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    dot: 'bg-rose-500',
  },
};

function formatDateTimePt(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dateStr = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${dateStr} às ${timeStr}`;
}

function formatWeekRangeLabel(anchor: Date, weekStartsOn: 0 | 1): string {
  const days = getWeekDays(anchor, weekStartsOn);
  const first = days[0];
  const last = days[6];
  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()} – ${last.getDate()} ${MONTH_SHORT_PT[first.getMonth()]} ${first.getFullYear()}`;
  }
  if (first.getFullYear() === last.getFullYear()) {
    return `${first.getDate()} ${MONTH_SHORT_PT[first.getMonth()]} – ${last.getDate()} ${MONTH_SHORT_PT[last.getMonth()]} ${first.getFullYear()}`;
  }
  return `${first.getDate()} ${MONTH_SHORT_PT[first.getMonth()]} ${first.getFullYear()} – ${last.getDate()} ${MONTH_SHORT_PT[last.getMonth()]} ${last.getFullYear()}`;
}

function getWeekKey(date: Date, weekStartsOn: 0 | 1): string {
  const start = startOfWeek(date, weekStartsOn);
  const y = start.getFullYear();
  const m = String(start.getMonth() + 1).padStart(2, '0');
  const d = String(start.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const TodoWorkspace: React.FC<TodoWorkspaceProps> = ({
  todos,
  weekStartsOn,
  onChangeTodos,
}) => {
  const [activeTab, setActiveTab] = useState<TodoTab>('pending');
  const [doneViewMode, setDoneViewMode] = useState<DoneViewMode>('week');
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => new Date());

  // New task form
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPriority, setNewPriority] = useState<GlobalTodoTask['priority']>('medium');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriority, setEditPriority] = useState<GlobalTodoTask['priority']>('medium');

  // Drag & Drop reordering state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Confirm delete state
  const [pendingDelete, setPendingDelete] = useState<GlobalTodoTask | null>(null);

  const pendingTasks = useMemo(
    () =>
      todos
        .filter((t) => !t.completed)
        .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    [todos]
  );

  const completedTasks = useMemo(
    () =>
      todos
        .filter((t) => t.completed)
        .sort((a, b) =>
          (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt)
        ),
    [todos]
  );

  const currentWeekKey = useMemo(
    () => getWeekKey(weekAnchor, weekStartsOn),
    [weekAnchor, weekStartsOn]
  );

  const selectedWeekTasks = useMemo(() => {
    return completedTasks.filter((t) => {
      const dt = new Date(t.completedAt || t.updatedAt);
      if (Number.isNaN(dt.getTime())) return false;
      return getWeekKey(dt, weekStartsOn) === currentWeekKey;
    });
  }, [completedTasks, currentWeekKey, weekStartsOn]);

  // All weeks that have at least one completed task (for quick jump chips)
  const completedWeeksSummary = useMemo(() => {
    const map = new Map<string, { start: Date; count: number }>();
    for (const t of completedTasks) {
      const dt = new Date(t.completedAt || t.updatedAt);
      if (Number.isNaN(dt.getTime())) continue;
      const start = startOfWeek(dt, weekStartsOn);
      const key = getWeekKey(dt, weekStartsOn);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { start, count: 1 });
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, info]) => ({
        key,
        start: info.start,
        count: info.count,
        label: formatWeekRangeLabel(info.start, weekStartsOn),
      }));
  }, [completedTasks, weekStartsOn]);

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const maxOrder = pendingTasks.reduce((max, t) => Math.max(max, t.order), -1);
    const created: GlobalTodoTask = {
      id: crypto.randomUUID(),
      title: trimmed,
      description: newDescription.trim() || undefined,
      priority: newPriority,
      completed: false,
      order: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    };
    onChangeTodos([...todos, created]);
    setNewTitle('');
    setNewDescription('');
    setNewPriority('medium');
  };

  const handleCompleteTask = (task: GlobalTodoTask) => {
    const now = new Date().toISOString();
    onChangeTodos(
      todos.map((t) =>
        t.id === task.id
          ? { ...t, completed: true, completedAt: now, updatedAt: now }
          : t
      )
    );
  };

  const handleRestoreTask = (task: GlobalTodoTask) => {
    const now = new Date().toISOString();
    const maxOrder = pendingTasks.reduce((max, t) => Math.max(max, t.order), -1);
    onChangeTodos(
      todos.map((t) =>
        t.id === task.id
          ? {
              ...t,
              completed: false,
              completedAt: undefined,
              order: maxOrder + 1,
              updatedAt: now,
            }
          : t
      )
    );
  };

  const handleDeleteTask = (id: string) => {
    onChangeTodos(todos.filter((t) => t.id !== id));
  };

  const startEditing = (task: GlobalTodoTask) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description ?? '');
    setEditPriority(task.priority);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim()) return;
    const now = new Date().toISOString();
    onChangeTodos(
      todos.map((t) =>
        t.id === editingId
          ? {
              ...t,
              title: editTitle.trim(),
              description: editDescription.trim() || undefined,
              priority: editPriority,
              updatedAt: now,
            }
          : t
      )
    );
    setEditingId(null);
  };

  // Drag & Drop handlers for pending tasks
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedId && draggedId !== targetId && dragOverId !== targetId) {
      setDragOverId(targetId);
    }
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;

    const ordered = [...pendingTasks];
    const fromIndex = ordered.findIndex((t) => t.id === sourceId);
    const toIndex = ordered.findIndex((t) => t.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = ordered.splice(fromIndex, 1);
    ordered.splice(toIndex, 0, moved);

    const orderMap = new Map<string, number>();
    ordered.forEach((t, idx) => orderMap.set(t.id, idx));

    const now = new Date().toISOString();
    onChangeTodos(
      todos.map((t) => {
        const nextOrder = orderMap.get(t.id);
        return nextOrder !== undefined ? { ...t, order: nextOrder, updatedAt: now } : t;
      })
    );
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const isThisWeek = currentWeekKey === getWeekKey(new Date(), weekStartsOn);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-surface-base">
      {/* Top Bar: Title & Tabs (Pendentes | Concluídas) */}
      <div className="px-6 py-4 border-b border-line-subtle bg-surface-base flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
            <ListChecks className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-content-primary">Tarefas (TO-DO)</h2>
            <p className="text-[11px] text-content-muted">
              Organize prioridades, arraste para reordenar e acompanhe suas entregas semanais.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-line-subtle">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all ${
              activeTab === 'pending'
                ? 'bg-surface-elevated text-accent shadow-sm'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <Circle className="w-3.5 h-3.5" />
            <span>Pendentes</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-surface-subtle text-content-secondary">
              {pendingTasks.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('done')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all ${
              activeTab === 'done'
                ? 'bg-surface-elevated text-emerald-500 shadow-sm'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Feito</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-surface-subtle text-content-secondary">
              {completedTasks.length}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-5">
          {activeTab === 'pending' && (
            <>
              {/* Add Task Card */}
              <form
                onSubmit={handleAddTask}
                className="p-4 rounded-2xl bg-surface-elevated border border-line-subtle shadow-sm space-y-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Nova tarefa... (pressione Enter para adicionar)"
                    className="flex-1 px-3.5 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
                  />
                  <select
                    value={newPriority}
                    onChange={(e) =>
                      setNewPriority(e.target.value as GlobalTodoTask['priority'])
                    }
                    className="px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs font-semibold text-content-primary focus:outline-none focus:border-accent"
                    title="Prioridade"
                  >
                    <option value="low">Baixa</option>
                    <option value="medium">Média</option>
                    <option value="high">Alta</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!newTitle.trim()}
                    className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar
                  </button>
                </div>

                <input
                  type="text"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Detalhes ou observações (opcional)..."
                  className="w-full px-3.5 py-1.5 rounded-lg bg-surface-subtle/60 border border-line-subtle text-xs text-content-secondary placeholder:text-content-muted focus:outline-none focus:border-accent"
                />
              </form>

              {/* Pending Tasks List (Drag-and-Drop Reorderable) */}
              {pendingTasks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line-strong p-12 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mx-auto" />
                  <div className="text-sm font-semibold text-content-primary">
                    Tudo em dia!
                  </div>
                  <p className="text-xs text-content-muted">
                    Adicione uma nova tarefa acima para começar sua lista de pendências.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-[11px] text-content-muted">
                    <span>Arraste pelo ícone lateral para reordenar suas tarefas</span>
                    <span>{pendingTasks.length} pendente(s)</span>
                  </div>

                  {pendingTasks.map((task) => {
                    const isDragging = draggedId === task.id;
                    const isDragOver = dragOverId === task.id;
                    const prio = PRIORITY_STYLES[task.priority];

                    if (editingId === task.id) {
                      return (
                        <form
                          key={task.id}
                          onSubmit={handleSaveEdit}
                          className="p-3.5 rounded-xl bg-surface-elevated border border-accent shadow-sm space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              autoFocus
                              required
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="flex-1 px-3 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-sm text-content-primary focus:outline-none focus:border-accent"
                            />
                            <select
                              value={editPriority}
                              onChange={(e) =>
                                setEditPriority(
                                  e.target.value as GlobalTodoTask['priority']
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary"
                            >
                              <option value="low">Baixa</option>
                              <option value="medium">Média</option>
                              <option value="high">Alta</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            placeholder="Detalhes (opcional)..."
                            className="w-full px-3 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-secondary focus:outline-none focus:border-accent"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1 rounded-lg text-xs font-medium text-content-secondary hover:bg-surface-hover inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              className="px-3 py-1 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Salvar
                            </button>
                          </div>
                        </form>
                      );
                    }

                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, task.id)}
                        onDragOver={(e) => handleDragOver(e, task.id)}
                        onDrop={(e) => handleDrop(e, task.id)}
                        onDragEnd={handleDragEnd}
                        className={`group flex items-start gap-2.5 p-3.5 rounded-xl bg-surface-elevated border transition-all ${
                          isDragging
                            ? 'opacity-45 scale-[0.99] border-accent'
                            : isDragOver
                              ? 'border-accent ring-2 ring-accent/25 bg-accent-soft/20'
                              : 'border-line-subtle hover:border-line-strong shadow-sm'
                        }`}
                      >
                        <div
                          className="pt-0.5 text-content-muted hover:text-content-primary cursor-grab active:cursor-grabbing shrink-0"
                          title="Arraste para reordenar"
                        >
                          <GripVertical className="w-4 h-4" />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCompleteTask(task)}
                          title="Marcar como concluída"
                          className="mt-0.5 w-5 h-5 rounded-full border-2 border-line-strong hover:border-emerald-500 hover:bg-emerald-500/10 flex items-center justify-center text-transparent hover:text-emerald-500 transition-colors shrink-0"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-content-primary break-words">
                              {task.title}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${prio.badge}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${prio.dot}`} />
                              {prio.label}
                            </span>
                          </div>
                          {task.description && (
                            <p className="text-xs text-content-secondary mt-1 break-words">
                              {task.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditing(task)}
                            title="Editar tarefa"
                            className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(task)}
                            title="Excluir tarefa"
                            className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'done' && (
            <>
              {/* Completed Tasks Controls: Por Semana vs Lista Completa */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-surface-elevated border border-line-subtle">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-line-subtle">
                  <button
                    type="button"
                    onClick={() => setDoneViewMode('week')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                      doneViewMode === 'week'
                        ? 'bg-surface-elevated text-accent shadow-sm'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    Por Semana
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoneViewMode('list')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                      doneViewMode === 'list'
                        ? 'bg-surface-elevated text-accent shadow-sm'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    Todas ({completedTasks.length})
                  </button>
                </div>

                {doneViewMode === 'week' && (
                  <div className="flex items-center gap-1.5">
                    {!isThisWeek && (
                      <button
                        type="button"
                        onClick={() => setWeekAnchor(new Date())}
                        className="px-2.5 py-1 rounded-lg border border-line-strong text-[11px] font-semibold text-content-primary hover:bg-surface-hover"
                      >
                        Esta semana
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setWeekAnchor((d) => addDays(d, -7))}
                      className="p-1.5 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary"
                      title="Semana anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-bold text-content-primary min-w-[165px] text-center">
                      {formatWeekRangeLabel(weekAnchor, weekStartsOn)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWeekAnchor((d) => addDays(d, 7))}
                      className="p-1.5 rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content-primary"
                      title="Próxima semana"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Quick Week Jump Pills when in Week Mode */}
              {doneViewMode === 'week' && completedWeeksSummary.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-semibold text-content-muted mr-1">
                    Semanas com entregas:
                  </span>
                  {completedWeeksSummary.slice(0, 8).map((wk) => {
                    const active = wk.key === currentWeekKey;
                    return (
                      <button
                        key={wk.key}
                        type="button"
                        onClick={() => setWeekAnchor(wk.start)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-accent-soft border-accent text-accent font-semibold'
                            : 'bg-surface-subtle border-line-subtle text-content-secondary hover:bg-surface-hover'
                        }`}
                      >
                        {wk.label} ({wk.count})
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Completed List */}
              {(() => {
                const displayList =
                  doneViewMode === 'week' ? selectedWeekTasks : completedTasks;

                if (displayList.length === 0) {
                  return (
                    <div className="rounded-2xl border border-dashed border-line-strong p-12 text-center space-y-2">
                      <CalendarDays className="w-8 h-8 text-content-muted/60 mx-auto" />
                      <div className="text-sm font-semibold text-content-primary">
                        {doneViewMode === 'week'
                          ? 'Nenhuma tarefa concluída nesta semana'
                          : 'Nenhuma tarefa concluída ainda'}
                      </div>
                      <p className="text-xs text-content-muted">
                        {doneViewMode === 'week'
                          ? 'Navegue pelas setas acima ou selecione outra semana com entregas.'
                          : 'Quando você concluir tarefas na aba Pendentes, elas aparecerão aqui com data e hora.'}
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-2">
                    {doneViewMode === 'week' && (
                      <div className="px-1 text-[11px] font-semibold text-emerald-500">
                        {displayList.length} tarefa(s) concluída(s) nesta semana
                      </div>
                    )}

                    {displayList.map((task) => {
                      const prio = PRIORITY_STYLES[task.priority];
                      return (
                        <div
                          key={task.id}
                          className="group flex items-start gap-3 p-3.5 rounded-xl bg-surface-elevated border border-line-subtle hover:border-line-strong transition-colors"
                        >
                          <div className="mt-0.5 w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-content-primary line-through opacity-80 break-words">
                                {task.title}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${prio.badge}`}
                              >
                                {prio.label}
                              </span>
                            </div>

                            {task.description && (
                              <p className="text-xs text-content-secondary mt-1 break-words">
                                {task.description}
                              </p>
                            )}

                            <div className="flex items-center gap-1.5 mt-2 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                              <Clock className="w-3 h-3" />
                              <span>
                                Concluída em {formatDateTimePt(task.completedAt || task.updatedAt)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => handleRestoreTask(task)}
                              title="Mover de volta para Pendentes"
                              className="p-1.5 rounded-lg text-content-muted hover:text-accent hover:bg-accent-soft"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(task)}
                              title="Excluir tarefa"
                              className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Excluir Tarefa"
        message={`Excluir a tarefa "${pendingDelete?.title ?? ''}"?`}
        confirmLabel="Excluir"
        onConfirm={() => {
          if (pendingDelete) {
            handleDeleteTask(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
