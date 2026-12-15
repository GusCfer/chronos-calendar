import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  FolderPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  ProjectFolder,
  TodoCategory,
  TodoItem,
  TodoPriority,
} from '@shared/types';
import { AGENDA_COLOR_PRESETS, hexToRgba } from '@shared/colors';

interface ProjectTodoViewProps {
  project: ProjectFolder;
  categories: TodoCategory[];
  items: TodoItem[];
  onCreateCategory: (name: string, description: string, color: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onCreateItem: (
    categoryId: string,
    title: string,
    priority: TodoPriority,
    dueDate?: string
  ) => void;
  onUpdateItem: (id: string, patch: Partial<TodoItem>) => void;
  onDeleteItem: (id: string) => void;
}

const PRIORITY_META: Record<
  TodoPriority,
  { label: string; className: string }
> = {
  high: {
    label: 'Alta',
    className: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  },
  medium: {
    label: 'Média',
    className: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  },
  low: {
    label: 'Baixa',
    className: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  },
};

export const ProjectTodoView: React.FC<ProjectTodoViewProps> = ({
  project,
  categories,
  items,
  onCreateCategory,
  onDeleteCategory,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatColor, setNewCatColor] = useState(AGENDA_COLOR_PRESETS[7].hex);

  // Per-category quick task draft inputs
  const [drafts, setDrafts] = useState<
    Record<string, { title: string; priority: TodoPriority; dueDate: string }>
  >({});

  const totalCount = items.length;
  const doneCount = items.filter((i) => i.completed).length;
  const overallPct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  );

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    onCreateCategory(newCatName.trim(), newCatDesc.trim(), newCatColor);
    setNewCatName('');
    setNewCatDesc('');
    setNewCatOpen(false);
  };

  const getDraft = (catId: string) =>
    drafts[catId] ?? { title: '', priority: 'medium' as TodoPriority, dueDate: '' };

  const setDraft = (
    catId: string,
    patch: Partial<{ title: string; priority: TodoPriority; dueDate: string }>
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [catId]: { ...getDraft(catId), ...patch },
    }));
  };

  const handleAddTask = (catId: string, e: React.FormEvent) => {
    e.preventDefault();
    const d = getDraft(catId);
    if (!d.title.trim()) return;
    onCreateItem(catId, d.title.trim(), d.priority, d.dueDate || undefined);
    setDraft(catId, { title: '', dueDate: '' });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-surface-base">
      {/* Top Summary & Controls */}
      <div className="px-6 py-3.5 border-b border-line-subtle bg-surface-subtle/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-4">
          <div>
            <div className="text-xs font-bold text-content-primary">
              Progresso Geral — {project.name}
            </div>
            <div className="text-[11px] text-content-muted">
              {doneCount} de {totalCount} tarefas concluídas ({overallPct}%)
            </div>
          </div>
          <div className="w-36 h-2 rounded-full bg-surface-active overflow-hidden hidden sm:block">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${overallPct}%`, backgroundColor: project.color }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-elevated border border-line-subtle">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'pending', label: 'Pendentes' },
                { id: 'done', label: 'Concluídas' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                  filter === f.id
                    ? 'bg-accent-soft text-accent'
                    : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setNewCatOpen((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Nova Categoria / Módulo
          </button>
        </div>
      </div>

      {/* Inline New Category Creator */}
      {newCatOpen && (
        <form
          onSubmit={handleAddCategory}
          className="px-6 py-4 border-b border-line-subtle bg-surface-elevated flex flex-wrap items-end gap-3 shrink-0"
        >
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-semibold text-content-secondary mb-1">
              Nome da Categoria / Módulo *
            </label>
            <input
              type="text"
              autoFocus
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Ex: Módulo de Relatórios, Backend, Correções..."
              className="w-full px-3 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
            />
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-semibold text-content-secondary mb-1">
              Descrição (opcional)
            </label>
            <input
              type="text"
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              placeholder="Escopo desta lista de tarefas..."
              className="w-full px-3 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-content-secondary mb-1">
              Cor
            </label>
            <div className="flex items-center gap-1">
              {AGENDA_COLOR_PRESETS.slice(0, 8).map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setNewCatColor(c.hex)}
                  className={`w-6 h-6 rounded-full flex items-center justify-center ${
                    newCatColor === c.hex ? 'ring-2 ring-offset-2 ring-accent' : ''
                  }`}
                  style={{ backgroundColor: c.hex }}
                >
                  {newCatColor === c.hex && (
                    <Check className="w-3 h-3 text-white stroke-[3]" />
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNewCatOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-content-secondary hover:bg-surface-hover"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
            >
              Criar Categoria
            </button>
          </div>
        </form>
      )}

      {/* Categories Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {sortedCategories.length === 0 ? (
          <div className="max-w-md mx-auto text-center py-16">
            <p className="text-sm text-content-muted">
              Crie uma categoria (ex: <strong>Geral</strong> ou{' '}
              <strong>Novo Módulo</strong>) para organizar os TO-DOs deste projeto.
            </p>
            <button
              type="button"
              onClick={() => setNewCatOpen(true)}
              className="mt-4 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Criar primeira categoria
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-[1400px] mx-auto">
            {sortedCategories.map((cat) => {
              const catAllItems = items.filter((i) => i.categoryId === cat.id);
              const catDone = catAllItems.filter((i) => i.completed).length;
              const catPct =
                catAllItems.length === 0
                  ? 0
                  : Math.round((catDone / catAllItems.length) * 100);

              const visibleItems = catAllItems
                .filter((i) => {
                  if (filter === 'pending') return !i.completed;
                  if (filter === 'done') return i.completed;
                  return true;
                })
                .sort((a, b) => Number(a.completed) - Number(b.completed));

              const draft = getDraft(cat.id);

              return (
                <div
                  key={cat.id}
                  className="rounded-2xl bg-surface-elevated border border-line-subtle shadow-sm flex flex-col overflow-hidden"
                >
                  {/* Category Header */}
                  <div
                    className="px-4 py-3 border-b border-line-subtle flex items-start justify-between gap-2"
                    style={{ backgroundColor: hexToRgba(cat.color, 0.08) }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <h3 className="text-sm font-bold text-content-primary truncate">
                          {cat.name}
                        </h3>
                        <span className="text-[11px] font-semibold text-content-secondary px-1.5 py-0.5 rounded-full bg-surface-elevated border border-line-subtle">
                          {catDone}/{catAllItems.length}
                        </span>
                      </div>
                      {cat.description && (
                        <p className="text-[11px] text-content-secondary mt-0.5 truncate">
                          {cat.description}
                        </p>
                      )}
                      <div className="mt-2 h-1.5 w-full rounded-full bg-surface-active overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${catPct}%`, backgroundColor: cat.color }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Excluir a categoria "${cat.name}" e todas as suas tarefas?`
                          )
                        ) {
                          onDeleteCategory(cat.id);
                        }
                      }}
                      title="Excluir categoria"
                      className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Task List */}
                  <div className="p-3 space-y-1.5 flex-1">
                    {visibleItems.length === 0 ? (
                      <p className="text-xs text-content-muted text-center py-4">
                        Nenhuma tarefa nesta visualização.
                      </p>
                    ) : (
                      visibleItems.map((item) => {
                        const prio = PRIORITY_META[item.priority];
                        return (
                          <div
                            key={item.id}
                            className="group flex items-start gap-2.5 p-2.5 rounded-xl bg-surface-subtle/60 hover:bg-surface-hover/70 border border-transparent hover:border-line-subtle transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateItem(item.id, { completed: !item.completed })
                              }
                              className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                item.completed
                                  ? 'bg-emerald-500 border-emerald-500 text-white'
                                  : 'border-line-strong hover:border-accent bg-surface-elevated'
                              }`}
                            >
                              {item.completed && (
                                <Check className="w-3 h-3 stroke-[3]" />
                              )}
                            </button>

                            <div className="flex-1 min-w-0">
                              <div
                                className={`text-xs font-medium leading-snug ${
                                  item.completed
                                    ? 'line-through text-content-muted'
                                    : 'text-content-primary'
                                }`}
                              >
                                {item.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${prio.className}`}
                                >
                                  {prio.label}
                                </span>
                                {item.dueDate && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-content-muted">
                                    <Calendar className="w-2.5 h-2.5" />
                                    {item.dueDate}
                                  </span>
                                )}
                                {sortedCategories.length > 1 && (
                                  <select
                                    value={item.categoryId}
                                    onChange={(e) =>
                                      onUpdateItem(item.id, {
                                        categoryId: e.target.value,
                                      })
                                    }
                                    title="Mover para outra categoria"
                                    className="opacity-0 group-hover:opacity-100 transition-opacity bg-surface-elevated border border-line-subtle rounded px-1 py-0.5 text-[10px] text-content-secondary"
                                  >
                                    {sortedCategories.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        → {c.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onDeleteItem(item.id)}
                              className="p-1 rounded-md text-content-muted opacity-0 group-hover:opacity-100 hover:text-rose-500 hover:bg-rose-500/10 transition-all"
                              title="Excluir tarefa"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Quick Add Task Form */}
                  <form
                    onSubmit={(e) => handleAddTask(cat.id, e)}
                    className="p-3 border-t border-line-subtle bg-surface-subtle/40 space-y-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => setDraft(cat.id, { title: e.target.value })}
                        placeholder={`Adicionar tarefa em "${cat.name}"...`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-elevated border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
                      />
                      <select
                        value={draft.priority}
                        onChange={(e) =>
                          setDraft(cat.id, {
                            priority: e.target.value as TodoPriority,
                          })
                        }
                        className="px-2 py-1.5 rounded-lg bg-surface-elevated border border-line-subtle text-[11px] text-content-primary"
                      >
                        <option value="high">Alta</option>
                        <option value="medium">Média</option>
                        <option value="low">Baixa</option>
                      </select>
                      <input
                        type="date"
                        value={draft.dueDate}
                        onChange={(e) => setDraft(cat.id, { dueDate: e.target.value })}
                        title="Prazo opcional"
                        className="w-[112px] px-1.5 py-1.5 rounded-lg bg-surface-elevated border border-line-subtle text-[11px] text-content-primary hidden sm:block"
                      />
                      <button
                        type="submit"
                        className="p-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white shrink-0"
                        title="Adicionar tarefa"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
