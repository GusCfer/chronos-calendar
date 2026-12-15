export interface ProjectFolder {
  id: string;
  parentProjectId?: string | null;
  name: string;
  description: string;
  color: string;
  x: number;
  y: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectLink {
  id: string;
  sourceProjectId: string;
  targetProjectId: string;
  label?: string;
  createdAt: string;
}

export interface ProjectNote {
  id: string;
  projectId: string;
  folder?: string;
  title: string;
  content: string;
  x: number;
  y: number;
  createdAt: string;
  updatedAt: string;
}

export interface NoteLink {
  id: string;
  projectId: string;
  sourceNoteId: string;
  targetNoteId: string;
  label?: string;
  createdAt: string;
}

export type TodoPriority = 'low' | 'medium' | 'high';

export interface TodoCategory {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  color: string;
  order: number;
  createdAt: string;
}

export interface TodoItem {
  id: string;
  projectId: string;
  categoryId: string;
  title: string;
  description?: string;
  completed: boolean;
  priority: TodoPriority;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectsState {
  projects: ProjectFolder[];
  projectLinks: ProjectLink[];
  notes: ProjectNote[];
  noteLinks: NoteLink[];
  todoCategories: TodoCategory[];
  todoItems: TodoItem[];
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadUrl?: string;
  releaseNotes?: string;
  error?: string;
}
