import { Injectable, inject } from '@angular/core';

import { toIsoDate } from '../all-projects/all-projects.model';
import { CLOCK } from '../shared/clock';
import type { StatusKey } from '../shared/status-label';
import type { ProjectScope } from './priorities.service';
import { SUPABASE } from './supabase.client';

/** A task as the Oggi page shows it, in a suggestion or in the plan. */
export interface TodayTask {
  id: string;
  title: string;
  status: StatusKey;
  projectId: string;
  projectName: string;
  projectScope: ProjectScope;
  /** `projects.color`; null when the project has none. */
  projectColor: string | null;
  requestId: string | null;
  requestNumber: number | null;
  requestPosition: number | null;
}

/** Why `v_priorities` puts a task in levels 1 and 2. The database decides; the page only says it. */
export interface SuggestionReason {
  focus: boolean;
  /** ISO date, the task's or its checkpoint's. */
  dueDate: string | null;
  blocksOthers: boolean;
  isBlocked: boolean;
  /** Who there is something to ask, when there is a question to ask. */
  askWho: string | null;
}

/** A suggested task, in `priority_rank` order. */
export interface Suggestion {
  taskId: string;
  /** 1 for the first suggestion, then 2, 3… (the order of `priority_rank`). */
  rank: number;
  reason: SuggestionReason;
}

export interface TodayRequest {
  id: string;
  number: number;
  title: string;
  projectId: string;
  /** Every task of the request that is not cancelled, in the request's order. */
  taskIds: string[];
}

/** An open checkpoint and how many open tasks are tied to it. */
export interface TodayCheckpoint {
  id: string;
  name: string;
  /** ISO date. */
  dueDate: string;
  projectId: string;
  projectName: string;
  projectColor: string | null;
  openTasks: number;
}

/** A person with something to ask (asked_at empty) or to wait for (asked, not received). */
export interface PersonToAsk {
  personId: string;
  name: string;
  toAsk: number;
  waiting: number;
  projects: string[];
}

export interface TodayData {
  tasks: ReadonlyMap<string, TodayTask>;
  suggestions: Suggestion[];
  /** The plan of today, in the order chosen by hand. */
  plan: string[];
  requests: ReadonlyMap<string, TodayRequest>;
  checkpoints: TodayCheckpoint[];
  toAsk: PersonToAsk[];
  /** Projects with the focus on today. */
  focus: string[];
}

/** Raised when the page cannot be read or a change cannot be saved. No database data inside. */
export class DayPlanError extends Error {
  constructor() {
    super('Day plan unavailable');
    this.name = 'DayPlanError';
  }
}

// One literal string each: supabase-js derives the row type from it.
const TASK_COLUMNS =
  'id, title, status, project_id, project_name, project_scope, request_id, request_number, request_position';
const SUGGESTION_COLUMNS =
  'id, priority_rank, project_focus_today, effective_due_date, blocks_others, is_blocked, has_question_to_ask, waiting_on';

const STATUSES: readonly string[] = [
  'todo',
  'in_progress',
  'blocked',
  'on_hold',
  'done',
  'cancelled',
];

/**
 * The Oggi page (issue #31): the suggestions are levels 1 and 2 of `v_priorities` (the app
 * recomputes nothing), the plan is `v_day_plan_today`. All the writes go through that view: the
 * database sets the date, in Rome time.
 */
@Injectable({ providedIn: 'root' })
export class DayPlanService {
  private readonly supabase = inject(SUPABASE);
  private readonly clock = inject(CLOCK);

  async load(): Promise<TodayData> {
    const [suggestions, plan, projects, checkpoints, waiting, people] = await Promise.all([
      this.supabase
        .from('v_priorities')
        .select(SUGGESTION_COLUMNS)
        .in('priority_level', [1, 2])
        .order('priority_rank'),
      this.supabase.from('v_day_plan_today').select('task_id, position').order('position'),
      this.supabase.from('projects').select('id, name, short_name, color, status, focus_on'),
      this.supabase
        .from('checkpoints')
        .select('id, name, due_date, project_id')
        .is('completed_at', null)
        .order('due_date'),
      this.supabase
        .from('waiting_items')
        .select('person_id, task_id, asked_at')
        .is('received_at', null),
      this.supabase.from('people').select('id, name'),
    ]).catch(() => {
      throw new DayPlanError();
    });
    if (
      suggestions.error ||
      plan.error ||
      projects.error ||
      checkpoints.error ||
      waiting.error ||
      people.error
    ) {
      throw new DayPlanError();
    }

    const planIds = plan.data.flatMap((row) => (row.task_id ? [row.task_id] : []));
    const suggestedIds = suggestions.data.flatMap((row) => (row.id ? [row.id] : []));
    const active = projects.data.filter((p) => p.status === 'active');
    const activeIds = new Set(active.map((p) => p.id));
    const openCheckpoints = checkpoints.data.filter((c) => activeIds.has(c.project_id));

    // The tasks on screen, the tasks behind a waiting item and those tied to a checkpoint.
    const projectById = new Map(projects.data.map((p) => [p.id, p]));
    const first = await this.tasks(
      [...planIds, ...suggestedIds, ...waiting.data.map((w) => w.task_id)],
      projectById,
    );
    const requestIds = [
      ...new Set([...first.values()].flatMap((t) => (t.requestId ? [t.requestId] : []))),
    ];
    const [requests, requestTasks, checkpointTasks] = await Promise.all([
      requestIds.length
        ? this.supabase
            .from('requests')
            .select('id, number, title, project_id')
            .in('id', requestIds)
        : Promise.resolve({ data: [], error: null }),
      requestIds.length
        ? this.supabase
            .from('v_tasks')
            .select(TASK_COLUMNS)
            .in('request_id', requestIds)
            .neq('status', 'cancelled')
            .order('request_position')
        : Promise.resolve({ data: [], error: null }),
      openCheckpoints.length
        ? this.supabase
            .from('v_tasks')
            .select('checkpoint_id')
            .in(
              'checkpoint_id',
              openCheckpoints.map((c) => c.id),
            )
            .not('status', 'in', '(done,cancelled)')
        : Promise.resolve({ data: [], error: null }),
    ]).catch(() => {
      throw new DayPlanError();
    });
    if (requests.error || requestTasks.error || checkpointTasks.error) {
      throw new DayPlanError();
    }

    const tasks = new Map(first);
    for (const row of requestTasks.data) {
      const task = readTask(row, projectById);
      if (task) {
        tasks.set(task.id, task);
      }
    }

    const byRequest = new Map<string, string[]>();
    for (const task of [...tasks.values()].sort(byRequestPosition)) {
      if (task.requestId && task.status !== 'cancelled') {
        byRequest.set(task.requestId, [...(byRequest.get(task.requestId) ?? []), task.id]);
      }
    }

    const perCheckpoint = new Map<string, number>();
    for (const row of checkpointTasks.data) {
      if (row.checkpoint_id) {
        perCheckpoint.set(row.checkpoint_id, (perCheckpoint.get(row.checkpoint_id) ?? 0) + 1);
      }
    }

    const today = toIsoDate(this.clock());
    return {
      tasks,
      suggestions: suggestions.data.flatMap((row, index) =>
        row.id && tasks.has(row.id)
          ? [
              {
                taskId: row.id,
                rank: index + 1,
                reason: {
                  focus: row.project_focus_today ?? false,
                  dueDate: row.effective_due_date,
                  blocksOthers: row.blocks_others ?? false,
                  isBlocked: row.is_blocked ?? false,
                  askWho: row.has_question_to_ask ? row.waiting_on : null,
                },
              },
            ]
          : [],
      ),
      plan: planIds.filter((id) => tasks.has(id)),
      requests: new Map(
        requests.data.map((r) => [
          r.id,
          {
            id: r.id,
            number: r.number,
            title: r.title,
            projectId: r.project_id,
            taskIds: byRequest.get(r.id) ?? [],
          },
        ]),
      ),
      checkpoints: openCheckpoints.map((c) => {
        const project = projectById.get(c.project_id);
        return {
          id: c.id,
          name: c.name,
          dueDate: c.due_date,
          projectId: c.project_id,
          projectName: project?.short_name ?? project?.name ?? '',
          projectColor: project?.color ?? null,
          openTasks: perCheckpoint.get(c.id) ?? 0,
        };
      }),
      toAsk: readToAsk(waiting.data, people.data, tasks),
      focus: active.filter((p) => p.focus_on === today).map((p) => p.short_name ?? p.name),
    };
  }

  /** Adds the tasks at the end of today's plan, in the order given. */
  async add(taskIds: readonly string[], from: number): Promise<void> {
    if (!taskIds.length) {
      return;
    }
    const { error } = await this.supabase
      .from('v_day_plan_today')
      .insert(taskIds.map((id, index) => ({ task_id: id, position: from + index })));
    if (error) {
      throw new DayPlanError();
    }
  }

  /** Takes the tasks out of today's plan. The tasks themselves do not change. */
  async remove(taskIds: readonly string[]): Promise<void> {
    if (!taskIds.length) {
      return;
    }
    const { error } = await this.supabase
      .from('v_day_plan_today')
      .delete()
      .in('task_id', [...taskIds]);
    if (error) {
      throw new DayPlanError();
    }
  }

  /**
   * Saves the order of the plan: each task gets its place in `taskIds`. Every row is written,
   * so the order on screen is the one saved, whatever the positions were.
   */
  async reorder(taskIds: readonly string[]): Promise<void> {
    const results = await Promise.all(
      taskIds.map((id, index) =>
        this.supabase.from('v_day_plan_today').update({ position: index }).eq('task_id', id),
      ),
    ).catch(() => {
      throw new DayPlanError();
    });
    if (results.some((r) => r.error)) {
      throw new DayPlanError();
    }
  }

  private async tasks(
    ids: readonly string[],
    projectById: ReadonlyMap<string, ProjectNames>,
  ): Promise<Map<string, TodayTask>> {
    const unique = [...new Set(ids)];
    if (!unique.length) {
      return new Map();
    }
    const rows = await this.supabase
      .from('v_tasks')
      .select(TASK_COLUMNS)
      .in('id', unique)
      .then(
        (r) => r,
        () => {
          throw new DayPlanError();
        },
      );
    if (rows.error) {
      throw new DayPlanError();
    }
    const tasks = new Map<string, TodayTask>();
    for (const row of rows.data) {
      const task = readTask(row, projectById);
      if (task) {
        tasks.set(task.id, task);
      }
    }
    return tasks;
  }
}

interface ProjectNames {
  short_name: string | null;
  color: string | null;
}

interface TaskRow {
  id: string | null;
  title: string | null;
  status: string | null;
  project_id: string | null;
  project_name: string | null;
  project_scope: string | null;
  request_id: string | null;
  request_number: number | null;
  request_position: number | null;
}

function readTask(row: TaskRow, projects: ReadonlyMap<string, ProjectNames>): TodayTask | null {
  if (!row.id || !row.project_id || !row.status || !STATUSES.includes(row.status)) {
    return null;
  }
  return {
    id: row.id,
    title: row.title ?? '',
    status: row.status as StatusKey,
    projectId: row.project_id,
    projectName: projects.get(row.project_id)?.short_name ?? row.project_name ?? '',
    projectScope: row.project_scope === 'personal' ? 'personal' : 'work',
    projectColor: projects.get(row.project_id)?.color ?? null,
    requestId: row.request_id,
    requestNumber: row.request_number,
    requestPosition: row.request_position,
  };
}

function byRequestPosition(a: TodayTask, b: TodayTask): number {
  return (
    (a.requestPosition ?? Number.MAX_SAFE_INTEGER) - (b.requestPosition ?? Number.MAX_SAFE_INTEGER)
  );
}

function readToAsk(
  waiting: readonly { person_id: string; task_id: string; asked_at: string | null }[],
  people: readonly { id: string; name: string }[],
  tasks: ReadonlyMap<string, TodayTask>,
): PersonToAsk[] {
  const names = new Map(people.map((p) => [p.id, p.name]));
  const byPerson = new Map<string, PersonToAsk>();
  for (const item of waiting) {
    const task = tasks.get(item.task_id);
    // Only open tasks: a done task's waiting item is left over.
    if (!task || task.status === 'done' || task.status === 'cancelled') {
      continue;
    }
    const person = byPerson.get(item.person_id) ?? {
      personId: item.person_id,
      name: names.get(item.person_id) ?? '',
      toAsk: 0,
      waiting: 0,
      projects: [],
    };
    if (item.asked_at) {
      person.waiting++;
    } else {
      person.toAsk++;
    }
    if (!person.projects.includes(task.projectName)) {
      person.projects.push(task.projectName);
    }
    byPerson.set(item.person_id, person);
  }
  return [...byPerson.values()].sort((a, b) => b.toAsk - a.toAsk || a.name.localeCompare(b.name));
}
