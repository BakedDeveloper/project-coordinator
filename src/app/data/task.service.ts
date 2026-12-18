import { Injectable, inject } from '@angular/core';

import { closeNotesColumns, type CloseNotes } from './close-notes';
import { sourceColumns, type RequestSource } from './request-source';
import { SUPABASE } from './supabase.client';

/** The statuses a task can be moved to on the board. */
export type MovableStatus = 'todo' | 'in_progress' | 'on_hold' | 'done' | 'cancelled';

/** The statuses a new task can start in. */
export type StartStatus = 'todo' | 'in_progress' | 'on_hold';

export type TaskImpact = 'high' | 'medium' | 'low';

/** A task created from the app: only what Simone fills in. */
export interface NewTask {
  projectId: string;
  title: string;
  status: StartStatus;
  impact: TaskImpact;
  nextAction: string | null;
  /** ISO date (`YYYY-MM-DD`). */
  dueDate: string | null;
  /** Where the request came from; left out when Simone did not fill it in. */
  source?: RequestSource;
}

/** The fields the detail popup edits. Only the ones present are written. */
export interface TaskEdit {
  title?: string;
  nextAction?: string | null;
  description?: string | null;
  /** ISO date (`YYYY-MM-DD`) or null. */
  dueDate?: string | null;
  impact?: TaskImpact;
  /** The whole source: its four columns are written together. */
  source?: RequestSource;
  /** The close notes (issue #68): the three columns are written together. */
  closeNotes?: CloseNotes;
  /** Asked for by someone, or added by us (issue #142). */
  requested?: boolean;
}

/** One field that undo and redo write back (issue #85). */
export type TaskPatch = { status: MovableStatus } | { manualRank: number | null };

/** Raised when a task cannot be updated. It carries no database data. */
export class TaskUpdateError extends Error {
  constructor() {
    super('Task update failed');
    this.name = 'TaskUpdateError';
  }
}

/** Raised when a task cannot be created. It carries no database data. */
export class TaskCreateError extends Error {
  constructor() {
    super('Task create failed');
    this.name = 'TaskCreateError';
  }
}

/**
 * Writes to tasks: the status of a task, new tasks and their edits. The trash is in
 * TrashService. The database fills the rest:
 * `id`, `origin = 'coordinator'`, `created_at`, `updated_at`, `completed_at` and
 * `last_changed_by = 'manual'` (CLAUDE.md, "Regole sui dati").
 */
@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly supabase = inject(SUPABASE);

  /**
   * Sets the status of a task. GitHub tasks are left alone, even if asked: GitHub decides
   * whether they are open or closed. Fails when no task was changed.
   */
  async setStatus(id: string, status: MovableStatus): Promise<void> {
    const result = await this.supabase
      .from('tasks')
      .update({ status })
      .eq('id', id)
      .neq('origin', 'github')
      .select('id')
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error || result.data.length !== 1) {
      throw new TaskUpdateError();
    }
  }

  /**
   * Writes the edited fields of a task, and only those. The title of a GitHub task is
   * GitHub's (CLAUDE.md, rule 8): it is never sent. Fails when no task was changed.
   */
  async update(id: string, edit: TaskEdit, fromGithub: boolean): Promise<void> {
    const changes: {
      title?: string;
      next_action?: string | null;
      description?: string | null;
      due_date?: string | null;
      impact?: TaskImpact;
      source_channel?: RequestSource['channel'];
      source_person?: string | null;
      source_date?: string | null;
      source_note?: string | null;
      close_request?: string | null;
      close_solution?: string | null;
      close_open_questions?: string | null;
      requested?: boolean;
    } = {};
    if (edit.title !== undefined && !fromGithub) {
      const title = edit.title.trim();
      if (title === '') {
        throw new TaskUpdateError();
      }
      changes.title = title;
    }
    if (edit.nextAction !== undefined) {
      changes.next_action = emptyToNull(edit.nextAction);
    }
    if (edit.description !== undefined) {
      changes.description = emptyToNull(edit.description);
    }
    if (edit.dueDate !== undefined) {
      changes.due_date = edit.dueDate === '' ? null : edit.dueDate;
    }
    if (edit.impact !== undefined) {
      changes.impact = edit.impact;
    }
    if (edit.source !== undefined) {
      Object.assign(changes, sourceColumns(edit.source));
    }
    if (edit.closeNotes !== undefined) {
      Object.assign(changes, closeNotesColumns(edit.closeNotes));
    }
    if (edit.requested !== undefined) {
      changes.requested = edit.requested;
    }
    if (Object.keys(changes).length === 0) {
      return;
    }
    const result = await this.supabase
      .from('tasks')
      .update(changes)
      .eq('id', id)
      .select('id')
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error || result.data.length !== 1) {
      throw new TaskUpdateError();
    }
  }

  /**
   * Orders tasks by hand: the first gets manual_rank 1, the next 2, and so on. v_priorities
   * puts them first, in this order (issue #55). Fails if any of them was not changed.
   */
  async setManualRanks(ids: readonly string[]): Promise<void> {
    const results = await Promise.all(
      ids.map((id, index) =>
        this.supabase
          .from('tasks')
          .update({ manual_rank: index + 1 })
          .eq('id', id)
          .select('id')
          .then(
            (r) => r,
            () => null,
          ),
      ),
    );
    if (results.some((r) => r === null || r.error || r.data.length !== 1)) {
      throw new TaskUpdateError();
    }
  }

  /**
   * The last change of each task (`updated_at`), by id: undo compares it with the one left by
   * the operation (issue #85). Tasks deleted for good are missing. Fails without details.
   */
  async versions(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }
    const result = await this.supabase
      .from('tasks')
      .select('id, updated_at')
      .in('id', [...ids])
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new TaskUpdateError();
    }
    return new Map(result.data.map((r) => [r.id, r.updated_at]));
  }

  /**
   * Writes the status or the manual rank of a task only if it has not changed since `version`
   * (its `updated_at`). Returns false when it has, or when it is gone. The status of a GitHub
   * task is never written (CLAUDE.md, rule 8).
   */
  async patchIfUnchanged(id: string, patch: TaskPatch, version: string): Promise<boolean> {
    const base = this.supabase.from('tasks');
    const query =
      'status' in patch
        ? base.update({ status: patch.status }).neq('origin', 'github')
        : base.update({ manual_rank: patch.manualRank });
    const result = await query
      .eq('id', id)
      .eq('updated_at', version)
      .select('id')
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new TaskUpdateError();
    }
    return result.data.length === 1;
  }

  /** Gives a task back to the automatic order. */
  async clearManualRank(id: string): Promise<void> {
    const result = await this.supabase
      .from('tasks')
      .update({ manual_rank: null })
      .eq('id', id)
      .select('id')
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error || result.data.length !== 1) {
      throw new TaskUpdateError();
    }
  }

  /** Creates a task with the fields Simone filled in; returns its id. */
  async create(task: NewTask): Promise<string> {
    const title = task.title.trim();
    if (title === '') {
      throw new TaskCreateError();
    }
    const result = await this.supabase
      .from('tasks')
      .insert({
        project_id: task.projectId,
        title,
        status: task.status,
        impact: task.impact,
        next_action: emptyToNull(task.nextAction),
        due_date: task.dueDate,
        ...(task.source ? sourceColumns(task.source) : {}),
      })
      .select('id')
      .single()
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new TaskCreateError();
    }
    return result.data.id;
  }
}

function emptyToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
