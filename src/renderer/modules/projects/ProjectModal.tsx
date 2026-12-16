import React, { useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import type { ProjectFolder } from '@shared/types';
import { AGENDA_COLOR_PRESETS } from '@shared/colors';
import { ConfirmDialog } from '@renderer/components/ConfirmDialog';

interface ProjectModalProps {
  project: ProjectFolder | null;
  parentProjectId?: string | null;
  allProjects: ProjectFolder[];
  onSave: (data: {
    name: string;
    description: string;
    color: string;
    parentProjectId: string | null;
  }) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  project,
  parentProjectId = null,
  allProjects,
  onSave,
  onDelete,
  onClose,
}) => {
  const isEditing = Boolean(project);
  const initialParentId = project ? (project.parentProjectId ?? null) : parentProjectId;
  const parentObj = allProjects.find((p) => p.id === initialParentId) ?? null;

  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [color, setColor] = useState(
    project?.color ?? parentObj?.color ?? AGENDA_COLOR_PRESETS[1].hex
  );
  const [selectedParentId, setSelectedParentId] = useState<string>(initialParentId ?? '');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Prevent selecting self as parent when editing
  const parentOptions = allProjects.filter((p) => p.id !== project?.id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      description: description.trim(),
      color,
      parentProjectId: selectedParentId || null,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line-subtle">
          <div className="flex items-center gap-2.5">
            <span
              className="w-3.5 h-3.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            <h2 className="font-bold text-sm text-content-primary">
              {isEditing
                ? 'Editar Projeto'
                : parentObj
                  ? `Novo Subprojeto em "${parentObj.name}"`
                  : 'Novo Projeto'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-1.5">
              {selectedParentId ? 'Nome do Subprojeto *' : 'Nome do Projeto *'}
            </label>
            <input
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                selectedParentId
                  ? 'Ex: Backend, Módulo Financeiro, Design...'
                  : 'Ex: App Mobile, TCC, Sistema ERP...'
              }
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
            />
          </div>

          {parentOptions.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-content-secondary mb-1.5">
                Projeto Pai (opcional — deixe vazio para projeto principal)
              </label>
              <select
                value={selectedParentId}
                onChange={(e) => setSelectedParentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
              >
                <option value="">Nenhum (Projeto principal)</option>
                {parentOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-1.5">
              Descrição
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Objetivo ou resumo..."
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-2">
              Cor
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {AGENDA_COLOR_PRESETS.map((preset) => {
                const selected = color.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setColor(preset.hex)}
                    title={preset.name}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                      selected ? 'scale-110 ring-2 ring-offset-2 ring-accent' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-line-subtle">
            {isEditing && project && onDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-content-secondary hover:bg-surface-hover"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
              >
                {isEditing ? 'Salvar' : selectedParentId ? 'Criar Subprojeto' : 'Criar Projeto'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Excluir Projeto"
        message={`Excluir "${project?.name ?? ''}", seus subprojetos e todas as folhas dele?`}
        confirmLabel="Excluir"
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          if (project && onDelete) {
            onDelete(project.id);
            onClose();
          }
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
};
