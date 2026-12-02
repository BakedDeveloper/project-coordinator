import { Injectable, inject } from '@angular/core';

import type { ActivityRow } from '../project-updates/project-updates.model';
import { SUPABASE } from './supabase.client';

/** Who made an update: one of the two Claude accounts. */
export type UpdateSource = 'work' | 'personal';

/** One update of a project by an account (issue #115), from `v_project_updates`. */
export interface ProjectUpdate {
  projectId: string;
  source: UpdateSource;
  number: number;
  startedAt: string;
  endedAt: string;
  changes: number;
  tasksCreated: number;
  statusChanges: number;
  tasksUpdated: number;
  requestsCreated: number;
  waitsAndBlocks: number;
}

/** What the popup needs to name the tasks and requests of an update, with their references. */
export interface UpdateRefs {
  tasks: Map<
    string,
    { title: string; requestNumber: number | null; position: number | null; last: number | null }
  >;
  requests: Map<string, { number: number | null; last: number | null }>;
}

/** Raised when the updates cannot be read. It carries no database data. */
export class ProjectUpdatesError extends Error {
  constructor() {
    super('Project updates read failed');
    this.name = 'ProjectUpdatesError';
  }
}

const UPDATE_COLUMNS =
  'project_id, source, update_number, started_at, ended_at, changes, tasks_created, status_changes, tasks_updated, requests_created, waits_and_blocks';

/**
 * Reads the updates of the projects by the Claude accounts (issue #115). The grouping into
 * updates is done by the database (`v_project_updates`); the log rows are project data and
 * never go to the console.
 */
@Injectable({ providedIn: 'root' })
export class ProjectUpdatesService {
  private readonly supabase = inject(SUPABASE);

  /** The last update of each project, by project id. */
  async latest(): Promise<Map<string, ProjectUpdate>> {
    const result = await this.supabase
      .from('v_project_updates')
      .select(UPDATE_COLUMNS)
      .order('ended_at', { ascending: false })
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new ProjectUpdatesError();
    }
    const latest = new Map<string, ProjectUpdate>();
    for (const row of result.data.flatMap(toUpdate)) {
      if (!latest.has(row.projectId)) {
        latest.set(row.projectId, row);
      }
    }
    return latest;
  }

  /** The last updates of a project, newest first. */
  async list(projectId: string, limit = 20): Promise<ProjectUpdate[]> {
    const result = await this.supabase
      .from('v_project_updates')
      .select(UPDATE_COLUMNS)
      .eq('project_id', projectId)
      .order('ended_at', { ascending: false })
      .limit(limit)
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new ProjectUpdatesError();
    }
    return result.data.flatMap(toUpdate);
  }

  /** The log rows of one update, with the titles and references of its tasks and requests. */
  async detail(update: ProjectUpdate): Promise<{ rows: ActivityRow[]; refs: UpdateRefs }> {
    const result = await this.supabase
      .from('v_project_activity')
      .select('id, changed_at, table_name, operation, record_id, task_id, old_row, new_row')
      .eq('project_id', update.projectId)
      .eq('source', update.source)
      .gte('changed_at', update.startedAt)
      .lte('changed_at', update.endedAt)
      .order('changed_at')
      .order('id')
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new ProjectUpdatesError();
    }
    const rows = result.data.flatMap((r): ActivityRow[] =>
      r.id === null || r.changed_at === null || r.table_name === null || r.record_id === null
        ? []
        : [
            {
              id: r.id,
              changedAt: r.changed_at,
              tableName: r.table_name,
              operation: isOperation(r.operation) ? r.operation : 'UPDATE',
              recordId: r.record_id,
              taskId: r.task_id,
              oldRow: asRecord(r.old_row),
              newRow: asRecord(r.new_row),
            },
          ],
    );
    return { rows, refs: await this.refs(rows) };
  }

  /** The current titles of the tasks and the numbers of the requests in the rows. */
  private async refs(rows: readonly ActivityRow[]): Promise<UpdateRefs> {
    const taskIds = [...new Set(rows.flatMap((r) => (r.taskId ? [r.taskId] : [])))];
    const requestIds = rows.filter((r) => r.tableName === 'requests').map((r) => r.recordId);
    const [tasks, requests] = await Promise.all([
      taskIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : this.supabase
            .from('v_tasks')
            .select('id, title, request_id, request_number, request_position')
            .in('id', taskIds)
            .then(
              (r) => r,
              () => null,
            ),
      this.supabase
        .from('v_request_progress')
        .select('request_id, number, last_position')
        .then(
          (r) => r,
          () => null,
        ),
    ]);
    if (tasks === null || tasks.error || requests === null || requests.error) {
      throw new ProjectUpdatesError();
    }
    const byRequest = new Map(
      requests.data.flatMap((r) =>
        r.request_id ? [[r.request_id, { number: r.number, last: r.last_position }] as const] : [],
      ),
    );
    return {
      tasks: new Map(
        tasks.data.flatMap((t) =>
          t.id
            ? [
                [
                  t.id,
                  {
                    title: t.title ?? '',
                    requestNumber: t.request_number,
                    position: t.request_position,
                    last: t.request_id ? (byRequest.get(t.request_id)?.last ?? null) : null,
                  },
                ] as const,
              ]
            : [],
        ),
      ),
      requests: new Map([...byRequest].filter(([id]) => requestIds.includes(id))),
    };
  }
}

interface UpdateRow {
  project_id: string | null;
  source: string | null;
  update_number: number | null;
  started_at: string | null;
  ended_at: string | null;
  changes: number | null;
  tasks_created: number | null;
  status_changes: number | null;
  tasks_updated: number | null;
  requests_created: number | null;
  waits_and_blocks: number | null;
}

function toUpdate(row: UpdateRow): ProjectUpdate[] {
  if (
    row.project_id === null ||
    (row.source !== 'work' && row.source !== 'personal') ||
    row.started_at === null ||
    row.ended_at === null
  ) {
    return [];
  }
  return [
    {
      projectId: row.project_id,
      source: row.source,
      number: row.update_number ?? 0,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      changes: row.changes ?? 0,
      tasksCreated: row.tasks_created ?? 0,
      statusChanges: row.status_changes ?? 0,
      tasksUpdated: row.tasks_updated ?? 0,
      requestsCreated: row.requests_created ?? 0,
      waitsAndBlocks: row.waits_and_blocks ?? 0,
    },
  ];
}

function isOperation(value: unknown): value is ActivityRow['operation'] {
  return value === 'INSERT' || value === 'UPDATE' || value === 'DELETE';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
