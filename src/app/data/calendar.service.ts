import { Injectable, inject } from '@angular/core';

import { SUPABASE } from './supabase.client';
import { t } from '../i18n/i18n';

/** What a day of the calendar holds (issue #71). */
export type CalendarKind = 'task' | 'checkpoint' | 'waiting';

/** One item of the calendar: a due date of an open task, a checkpoint or a question to ask. */
export interface CalendarItem {
  /** Unique in the calendar: kind and id. */
  key: string;
  kind: CalendarKind;
  /** The task the item opens; null for a checkpoint. */
  taskId: string | null;
  title: string;
  /** ISO date (`YYYY-MM-DD`). */
  date: string;
  projectId: string;
  projectName: string;
  /** The short name of the badge, or the name. */
  projectShort: string;
  /** `projects.color`; null when the project has none. */
  color: string | null;
}

/** Raised when the calendar cannot be read. It carries no database data. */
export class CalendarError extends Error {
  constructor() {
    super('Calendar read failed');
    this.name = 'CalendarError';
  }
}

const OPEN = ['todo', 'in_progress', 'on_hold'];

/**
 * The due dates of the calendar (issue #71), open tasks only (Simone, 02/12/2026): the
 * effective due date of the open tasks of the active projects, the checkpoints not completed,
 * and the waiting items with a question still to ask, on the day to ask by.
 */
@Injectable({ providedIn: 'root' })
export class CalendarService {
  private readonly supabase = inject(SUPABASE);

  /** The items from `from` (or from the beginning, when null) to `to`, both included. */
  async load(from: string | null, to: string): Promise<CalendarItem[]> {
    const range = <T extends { gte(c: string, v: string): T; lte(c: string, v: string): T }>(
      query: T,
      column: string,
    ): T => (from === null ? query.lte(column, to) : query.gte(column, from).lte(column, to));
    const safe = <R>(p: PromiseLike<R>) =>
      Promise.resolve(p).then(
        (r) => r,
        () => null,
      );

    const [projects, tasks, checkpoints, waiting] = await Promise.all([
      safe(
        this.supabase.from('projects').select('id, name, short_name, color').eq('status', 'active'),
      ),
      safe(
        range(
          this.supabase
            .from('v_tasks')
            .select('id, title, project_id, effective_due_date')
            .in('status', OPEN)
            .eq('project_status', 'active'),
          'effective_due_date',
        ),
      ),
      safe(
        range(
          this.supabase
            .from('checkpoints')
            .select('id, name, due_date, project_id')
            .is('completed_at', null),
          'due_date',
        ),
      ),
      safe(
        range(
          this.supabase
            .from('waiting_items')
            .select('id, description, ask_by, task_id, people(name)')
            .is('received_at', null)
            .is('asked_at', null),
          'ask_by',
        ),
      ),
    ]);
    if (
      projects === null ||
      projects.error ||
      tasks === null ||
      tasks.error ||
      checkpoints === null ||
      checkpoints.error ||
      waiting === null ||
      waiting.error
    ) {
      throw new CalendarError();
    }

    // The tasks of the questions to ask: open, of an active project, not in the trash.
    const askIds = [...new Set(waiting.data.map((w) => w.task_id))];
    const asked =
      askIds.length === 0
        ? { data: [], error: null }
        : await safe(
            this.supabase
              .from('v_tasks')
              .select('id, title, project_id')
              .in('id', askIds)
              .in('status', OPEN)
              .eq('project_status', 'active'),
          );
    if (asked === null || asked.error) {
      throw new CalendarError();
    }

    const byProject = new Map(projects.data.map((p) => [p.id, p]));
    const askTasks = new Map(asked.data.map((t) => [t.id, t]));
    const item = (
      kind: CalendarKind,
      id: string,
      taskId: string | null,
      title: string,
      date: string,
      projectId: string | null,
    ): CalendarItem[] => {
      const project = projectId ? byProject.get(projectId) : undefined;
      if (!project) {
        return [];
      }
      return [
        {
          key: `${kind}:${id}`,
          kind,
          taskId,
          title,
          date: date.slice(0, 10),
          projectId: project.id,
          projectName: project.name,
          projectShort: project.short_name?.trim() || project.name,
          color: project.color,
        },
      ];
    };

    return [
      ...checkpoints.data.flatMap((c) =>
        item('checkpoint', c.id, null, c.name, c.due_date, c.project_id),
      ),
      ...tasks.data.flatMap((t) =>
        t.id && t.effective_due_date
          ? item('task', t.id, t.id, t.title ?? '', t.effective_due_date, t.project_id)
          : [],
      ),
      ...waiting.data.flatMap((w) => {
        const task = askTasks.get(w.task_id);
        if (!task?.id || !w.ask_by) {
          return [];
        }
        const person = (w.people as { name: string } | null)?.name;
        const title = person
          ? t('Chiedere a {person}: {text}', { person, text: w.description })
          : w.description;
        return item('waiting', w.id, task.id, title, w.ask_by, task.project_id);
      }),
    ];
  }
}
