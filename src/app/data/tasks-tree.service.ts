import { Injectable, inject } from '@angular/core';

import type { ProjectScope } from './priorities.service';
import {
  isSourceChannel,
  readSource,
  type RequestSource,
  type SourceChannel,
} from './request-source';
import { SUPABASE } from './supabase.client';
import { readSignals, type TaskSignals } from './task-signals';

export type TreeTaskStatus = 'todo' | 'in_progress' | 'on_hold' | 'done' | 'cancelled';

/** An active project of the tree, in the order Simone gave the projects (issue #70). */
export interface TreeProject {
  id: string;
  name: string;
  shortName: string;
  scope: ProjectScope;
  color: string | null;
}

/** A section of a project (`features`), in its position. */
export interface TreeSection {
  id: string;
  projectId: string;
  name: string;
  /** Light colour, dark text on top; null when the section has none. */
  color: string | null;
}

/** A task of the tree, with what the shared filters look at. */
export interface TreeTask extends TaskSignals {
  id: string;
  title: string;
  status: TreeTaskStatus;
  projectId: string;
  projectScope: ProjectScope;
  /** Null: no section. */
  featureId: string | null;
  /** ISO date (`YYYY-MM-DD`). */
  effectiveDueDate: string | null;
  isBlocked: boolean;
  isWaiting: boolean;
  hasQuestionToAsk: boolean;
  source: RequestSource;
  /** The number of the request of the task in its project (issue #110); null: none. */
  requestNumber: number | null;
}

/** A request of a project (issue #87), the most recent first. */
export interface TreeRequest {
  id: string;
  projectId: string;
  title: string;
  /** Who asked and how, as written: shown under the title. */
  channel: SourceChannel | null;
  person: string | null;
  /** ISO date (`YYYY-MM-DD`). */
  date: string | null;
  /** The number of the request in its project (issue #110), the 3 of «fonte 3». */
  number: number | null;
  /** The highest number among its tasks: the 10 of «8/10». */
  lastPosition: number | null;
}

export interface TasksTree {
  projects: TreeProject[];
  sections: TreeSection[];
  requests: TreeRequest[];
  tasks: TreeTask[];
}

/** Raised when the tree cannot be read. It carries no database data. */
export class TasksTreeError extends Error {
  constructor() {
    super('Tasks tree read failed');
    this.name = 'TasksTreeError';
  }
}

const OPEN: TreeTaskStatus[] = ['todo', 'in_progress', 'on_hold'];
const ALL: TreeTaskStatus[] = [...OPEN, 'done', 'cancelled'];

// Literal string: supabase-js derives the row type from it.
const TASK_COLUMNS =
  'id, title, status, project_id, project_scope, feature_id, effective_due_date, is_blocked, is_waiting, has_question_to_ask, source_channel, source_person, source_date, source_note, close_open_questions, last_changed_by, updated_at, request_id, request_position, request_number, project_focus_today, requested, kind';

/**
 * Reads the Tasks section (issue #72): the active projects, their sections, their requests and
 * their tasks
 * (open ones, or every one with `withClosed`). Tasks in the trash are left out by `v_tasks`.
 */
@Injectable({ providedIn: 'root' })
export class TasksTreeService {
  private readonly supabase = inject(SUPABASE);

  async load(withClosed: boolean): Promise<TasksTree> {
    const [projects, sections, requests, tasks] = await Promise.all([
      this.supabase
        .from('projects')
        .select('id, name, short_name, scope, color')
        .eq('status', 'active')
        .order('priority_position', { ascending: true, nullsFirst: false })
        .order('name'),
      this.supabase
        .from('features')
        .select('id, project_id, name, color')
        .order('position', { ascending: true, nullsFirst: false })
        .order('name'),
      this.supabase
        .from('v_request_progress')
        .select(
          'request_id, project_id, number, title, channel, person, request_date, last_position',
        )
        .order('request_date', { ascending: false, nullsFirst: false })
        .order('title'),
      this.supabase
        .from('v_tasks')
        .select(TASK_COLUMNS)
        .eq('project_status', 'active')
        .in('status', withClosed ? ALL : OPEN)
        .order('position', { ascending: true, nullsFirst: false })
        .order('title'),
    ]).catch(() => {
      throw new TasksTreeError();
    });
    if (projects.error || sections.error || requests.error || tasks.error) {
      throw new TasksTreeError();
    }

    return {
      projects: projects.data.flatMap((p) =>
        isScope(p.scope)
          ? [
              {
                id: p.id,
                name: p.name,
                shortName: p.short_name?.trim() || p.name,
                scope: p.scope,
                color: p.color,
              },
            ]
          : [],
      ),
      sections: sections.data.map((s) => ({
        id: s.id,
        projectId: s.project_id,
        name: s.name,
        color: s.color,
      })),
      // A view: its columns can be null for the type checker, never in practice.
      requests: requests.data.flatMap((r) =>
        r.request_id === null || r.project_id === null
          ? []
          : [
              {
                id: r.request_id,
                projectId: r.project_id,
                title: r.title ?? '',
                channel: isSourceChannel(r.channel) ? r.channel : null,
                person: r.person,
                date: r.request_date,
                number: r.number,
                lastPosition: r.last_position,
              },
            ],
      ),
      tasks: tasks.data.flatMap((row) => {
        const status = row.status as TreeTaskStatus | null;
        if (
          row.id === null ||
          row.project_id === null ||
          status === null ||
          !ALL.includes(status) ||
          !isScope(row.project_scope)
        ) {
          return [];
        }
        return [
          {
            id: row.id,
            title: row.title ?? '',
            status,
            projectId: row.project_id,
            projectScope: row.project_scope,
            featureId: row.feature_id,
            effectiveDueDate: row.effective_due_date,
            isBlocked: row.is_blocked ?? false,
            isWaiting: row.is_waiting ?? false,
            hasQuestionToAsk: row.has_question_to_ask ?? false,
            source: readSource(row),
            requestNumber: row.request_number,
            ...readSignals(row),
          },
        ];
      }),
    };
  }
}

function isScope(value: string | null): value is ProjectScope {
  return value === 'work' || value === 'personal';
}
