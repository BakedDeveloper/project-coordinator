import { Injectable, inject, signal } from '@angular/core';

import { SUPABASE } from './supabase.client';

/** The statuses a task keeps in the trash: restored, it goes back to that column. */
export type TrashedStatus = 'todo' | 'in_progress' | 'on_hold' | 'done' | 'cancelled';

/** A task in the trash (`tasks.trashed_at` set), as the Cestino page lists it. */
export interface TrashedTask {
  id: string;
  title: string;
  status: TrashedStatus;
  projectId: string;
  projectName: string;
  /** `projects.color`; null when the project has none. */
  projectColor: string | null;
  /** ISO timestamp: when it went to the trash. */
  trashedAt: string;
}

/** Raised when the trash cannot be read or changed. It carries no database data. */
export class TrashError extends Error {
  constructor() {
    super('Trash operation failed');
    this.name = 'TrashError';
  }
}

/**
 * Raised when a task has logged hours: it never goes to the trash, and the database keeps it
 * (time_entries). The hours stay; the task can only be moved to Annullato.
 */
export class TrashHasHoursError extends TrashError {
  constructor() {
    super();
    this.name = 'TrashHasHoursError';
  }
}

/** Postgres foreign_key_violation: here, hours logged on the task. */
const FOREIGN_KEY_VIOLATION = '23503';

const STATUSES: readonly string[] = ['todo', 'in_progress', 'on_hold', 'done', 'cancelled'];

/**
 * The trash of the tasks (issue #84). "Elimina" on a task sends it here through the
 * database functions `trash_tasks` and `restore_tasks`, which set `trashed_at`: the app never
 * writes it. A task is deleted for good only from the trash, and never a GitHub task or one
 * with logged hours. The database refuses all of these too.
 *
 * `count` is shared: the side menu shows it, and every change here reads it again.
 */
@Injectable({ providedIn: 'root' })
export class TrashService {
  private readonly supabase = inject(SUPABASE);

  /** Tasks in the trash; null until read, or when the read failed. */
  readonly count = signal<number | null>(null);

  /** Reads the number of tasks in the trash. A failure leaves the menu without a number. */
  async refreshCount(): Promise<void> {
    const result = await this.supabase
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .not('trashed_at', 'is', null)
      .then(
        (r) => r,
        () => null,
      );
    this.count.set(result === null || result.error ? null : (result.count ?? 0));
  }

  /** The tasks in the trash, the most recent first. */
  async list(): Promise<TrashedTask[]> {
    const result = await this.supabase
      .from('tasks')
      .select('id, title, status, project_id, trashed_at, projects(name, color)')
      .not('trashed_at', 'is', null)
      .order('trashed_at', { ascending: false })
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new TrashError();
    }
    return result.data.flatMap((row) =>
      row.trashed_at === null || !STATUSES.includes(row.status)
        ? []
        : [
            {
              id: row.id,
              title: row.title,
              status: row.status as TrashedStatus,
              projectId: row.project_id,
              projectName: row.projects?.name ?? '',
              projectColor: row.projects?.color ?? null,
              trashedAt: row.trashed_at,
            },
          ],
    );
  }

  /**
   * Sends one task to the trash. Throws TrashHasHoursError when it has logged hours, and
   * TrashError when nothing moved for any other reason (a GitHub task, already gone).
   */
  async trashOne(id: string): Promise<void> {
    const moved = await this.trash([id]);
    if (moved.length === 1) {
      return;
    }
    throw (await this.hasHours(id)) ? new TrashHasHoursError() : new TrashError();
  }

  /**
   * Sends tasks to the trash and returns the ids that went. GitHub tasks, tasks with logged
   * hours and tasks already there are left out by the database.
   */
  async trash(ids: readonly string[]): Promise<string[]> {
    return this.call('trash_tasks', ids);
  }

  /** Takes tasks out of the trash, back to their column; returns the ids restored. */
  async restore(ids: readonly string[]): Promise<string[]> {
    return this.call('restore_tasks', ids);
  }

  /**
   * Deletes tasks of the trash for good, with their blocks and waiting items; returns the ids
   * deleted. Only tasks already in the trash, never a GitHub task. Throws TrashHasHoursError
   * when one got hours while in the trash: the database then deletes none of them.
   */
  async deleteForever(ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const result = await this.supabase
      .from('tasks')
      .delete()
      .in('id', [...ids])
      .not('trashed_at', 'is', null)
      .neq('origin', 'github')
      .select('id')
      .then(
        (r) => r,
        () => null,
      );
    if (result?.error?.code === FOREIGN_KEY_VIOLATION) {
      throw new TrashHasHoursError();
    }
    if (result === null || result.error) {
      throw new TrashError();
    }
    void this.refreshCount();
    return result.data.map((r) => r.id);
  }

  private async call(
    fn: 'trash_tasks' | 'restore_tasks',
    ids: readonly string[],
  ): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const result = await this.supabase.rpc(fn, { task_ids: [...ids] }).then(
      (r) => r,
      () => null,
    );
    if (result === null || result.error) {
      throw new TrashError();
    }
    void this.refreshCount();
    return result.data ?? [];
  }

  /**
   * The tasks among these with logged hours: they do not go to the trash. Read before asking,
   * so the confirmation can say how many stay (issue #82). Fails without details.
   */
  async withHours(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const result = await this.supabase
      .from('time_entries')
      .select('task_id')
      .in('task_id', [...ids])
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new TrashError();
    }
    return new Set(result.data.flatMap((r) => (r.task_id === null ? [] : [r.task_id])));
  }

  private async hasHours(id: string): Promise<boolean> {
    const result = await this.supabase
      .from('time_entries')
      .select('id', { count: 'exact', head: true })
      .eq('task_id', id)
      .then(
        (r) => r,
        () => null,
      );
    return result !== null && !result.error && (result.count ?? 0) > 0;
  }
}
