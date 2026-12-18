import { Injectable, inject } from '@angular/core';

import { latest } from '../shared/freshness';
import { readCloseNotes, type CloseNotes } from './close-notes';
import { readSource, type RequestSource } from './request-source';
import { SUPABASE } from './supabase.client';
import type { TaskImpact } from './task.service';

export type TaskStatus = 'todo' | 'in_progress' | 'on_hold' | 'done' | 'cancelled';

/** An open waiting item of the task: something asked to, or still to ask, a person. */
export interface TaskWaiting {
  person: string;
  description: string;
  /** `question` or `material`. */
  kind: string;
  /** False: the question is still to ask (`asked_at` empty). */
  asked: boolean;
  /** ISO date (`YYYY-MM-DD`) by which to ask; null when none. */
  askBy: string | null;
  /** ISO timestamp it was asked; null when still to ask. */
  askedAt: string | null;
  /**
   * The last time someone looked at it (issue #140): its own last change, or the last review of
   * the request's waiting items by an account, whichever is newer.
   */
  lookedAt: string;
}

/**
 * A task or a person linked to this one by a block (issue #138): a task carries its id, its
 * reference and its status, so the detail can open it; a person is only a name.
 */
export interface LinkedItem {
  /** The task's id; null for a person. */
  id: string | null;
  title: string;
  status: TaskStatus | null;
  /** The number of the task's request, the 13 of R13.3; null when none. */
  requestNumber: number | null;
  requestPosition: number | null;
}

/** Everything the detail popup shows about a task. */
export interface TaskDetail {
  id: string;
  title: string;
  status: TaskStatus;
  projectId: string;
  projectName: string;
  fromGithub: boolean;
  nextAction: string | null;
  description: string | null;
  impact: TaskImpact;
  /** The task's own due date (`YYYY-MM-DD`), the editable one. */
  dueDate: string | null;
  /** The due date that counts: the task's, or its open checkpoint's. */
  effectiveDueDate: string | null;
  checkpointName: string | null;
  /** Open tasks this task waits for. */
  blockedBy: LinkedItem[];
  /** Tasks and people this task blocks. */
  blocks: LinkedItem[];
  /** Open waiting items (`received_at` empty). */
  waiting: TaskWaiting[];
  /** Hours logged on the task. */
  hours: number;
  /** Where the request came from (issue #67). */
  source: RequestSource;
  /** Someone explicitly asked for it; false when we added it ourselves (issue #142). */
  requested: boolean;
  /** The nature of the task (feature, security…); null when none. */
  kind: string | null;
  /** The close notes (issue #68). */
  closeNotes: CloseNotes;
  /** The request the task comes from (issue #87); null when none. */
  requestId: string | null;
  /** The number of the task within its request: the 8 of «8/10» (issue #110). */
  requestPosition: number | null;
  /** The exact sentence of the source the task comes from, word for word. */
  sourceQuote: string | null;
  /** Hours estimated in the plan; null when none. */
  estimatedHours: number | null;
  /** The section of the project (`features`); null when none. */
  featureName: string | null;
  /** ISO date of the checkpoint the task serves; null when none. */
  checkpointDueDate: string | null;
  blocksOthers: boolean;
  isBlocked: boolean;
  hasQuestionToAsk: boolean;
  /** Simone's order by hand; null for the automatic one. */
  manualRank: number | null;
  /** From `v_priorities` (open tasks of active projects only); null otherwise. */
  priorityRank: number | null;
  /** 1, 2 or 3, the level of the rule (CLAUDE.md, rule 5); null when no priority. */
  priorityLevel: number | null;
  /** `projects.color`; null when the project has none. */
  projectColor: string | null;
  /** ISO timestamps of the task (issue #140). */
  createdAt: string;
  updatedAt: string;
  /** `work`, `personal`, `manual` or `github`: who made the last change. */
  lastChangedBy: string;
}

/** One change of the task, from `activity_log` (issue #106). */
export interface TaskChange {
  /** ISO timestamp. */
  at: string;
  /** `work`, `personal`, `manual` or `github`. */
  source: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  /** The columns that changed, with their old and new value; empty for an insert. */
  changes: { column: string; before: unknown; after: unknown }[];
}

/** Raised when the details cannot be read. It carries no database data. */
export class TaskDetailUnavailableError extends Error {
  constructor() {
    super('Task detail unavailable');
    this.name = 'TaskDetailUnavailableError';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DETAIL_COLUMNS =
  'id, title, status, project_id, project_name, origin, next_action, description, impact, due_date, effective_due_date, checkpoint_name, source_channel, source_person, source_date, source_note, close_request, close_solution, close_open_questions, request_id, request_position, source_quote, estimated_hours, feature_id, checkpoint_due_date, blocks_others, is_blocked, has_question_to_ask, manual_rank, created_at, updated_at, last_changed_by, requested, kind';

/** Reads the details of one task for the popup. Read only; writes go through TaskService. */
@Injectable({ providedIn: 'root' })
export class TaskDetailService {
  private readonly supabase = inject(SUPABASE);

  /** The task with its blocks, open waiting items and logged hours; null when it is gone. */
  async load(id: string): Promise<TaskDetail | null> {
    // The id goes into an or() filter: only a uuid, never free text.
    if (!UUID.test(id)) {
      return null;
    }
    const [task, blocks, waiting, hours, priority] = await Promise.all([
      this.supabase.from('v_tasks').select(DETAIL_COLUMNS).eq('id', id).maybeSingle(),
      this.supabase
        .from('blocks')
        .select('blocking_task_id, blocked_task_id, blocked_person_id')
        .or(`blocking_task_id.eq.${id},blocked_task_id.eq.${id}`),
      this.supabase
        .from('waiting_items')
        .select('person_id, description, kind, asked_at, ask_by, updated_at')
        .eq('task_id', id)
        .is('received_at', null)
        .order('created_at'),
      this.supabase.from('time_entries').select('hours').eq('task_id', id),
      this.supabase
        .from('v_priorities')
        .select('priority_rank, priority_level')
        .eq('id', id)
        .maybeSingle(),
    ]).catch(() => {
      throw new TaskDetailUnavailableError();
    });
    if (task.error || blocks.error || waiting.error || hours.error || priority.error) {
      throw new TaskDetailUnavailableError();
    }
    const row = task.data;
    if (row === null || row.id === null || row.project_id === null || !isStatus(row.status)) {
      return null;
    }

    // Names of the other tasks and of the people, read in one go each.
    const taskIds = new Set<string>();
    const personIds = new Set<string>();
    for (const b of blocks.data) {
      taskIds.add(b.blocking_task_id === id ? (b.blocked_task_id ?? '') : b.blocking_task_id);
      if (b.blocked_person_id !== null) {
        personIds.add(b.blocked_person_id);
      }
    }
    taskIds.delete('');
    for (const w of waiting.data) {
      personIds.add(w.person_id);
    }
    const featureId = row.feature_id;
    const [tasks, people, feature, project, request] = await Promise.all([
      taskIds.size === 0
        ? Promise.resolve({ data: [], error: null })
        : this.supabase
            .from('tasks')
            .select('id, title, status, request_position, requests(number)')
            .in('id', [...taskIds]),
      personIds.size === 0
        ? Promise.resolve({ data: [], error: null })
        : this.supabase
            .from('people')
            .select('id, name')
            .in('id', [...personIds]),
      featureId === null
        ? Promise.resolve({ data: null, error: null })
        : this.supabase.from('features').select('name').eq('id', featureId).maybeSingle(),
      this.supabase.from('projects').select('color').eq('id', row.project_id).maybeSingle(),
      row.request_id === null
        ? Promise.resolve({ data: null, error: null })
        : this.supabase
            .from('requests')
            .select('reviewed_at')
            .eq('id', row.request_id)
            .maybeSingle(),
    ]).catch(() => {
      throw new TaskDetailUnavailableError();
    });
    if (tasks.error || people.error || feature.error || project.error || request.error) {
      throw new TaskDetailUnavailableError();
    }
    const taskById = new Map(tasks.data.map((t) => [t.id, t]));
    const personName = new Map(people.data.map((p) => [p.id, p.name]));

    const linked = (other: (typeof tasks.data)[number]): LinkedItem => ({
      id: other.id,
      title: other.title,
      status: isStatus(other.status) ? other.status : null,
      requestNumber: requestNumber(other.requests),
      requestPosition: other.request_position,
    });
    const blockedBy: LinkedItem[] = [];
    const blocksOthers: LinkedItem[] = [];
    for (const b of blocks.data) {
      if (b.blocked_task_id === id) {
        const other = taskById.get(b.blocking_task_id);
        // Only open blockers still block.
        if (other && other.status !== 'done' && other.status !== 'cancelled') {
          blockedBy.push(linked(other));
        }
      } else if (b.blocked_task_id !== null) {
        const other = taskById.get(b.blocked_task_id);
        if (other) {
          blocksOthers.push(linked(other));
        }
      } else if (b.blocked_person_id !== null) {
        const name = personName.get(b.blocked_person_id) ?? '';
        if (name !== '') {
          blocksOthers.push({
            id: null,
            title: name,
            status: null,
            requestNumber: null,
            requestPosition: null,
          });
        }
      }
    }

    return {
      id: row.id,
      title: row.title ?? '',
      status: row.status,
      projectId: row.project_id,
      projectName: row.project_name ?? '',
      fromGithub: row.origin === 'github',
      nextAction: row.next_action,
      description: row.description,
      impact: isImpact(row.impact) ? row.impact : 'medium',
      dueDate: row.due_date,
      effectiveDueDate: row.effective_due_date,
      checkpointName: row.checkpoint_name,
      blockedBy,
      blocks: blocksOthers,
      waiting: waiting.data.map((w) => ({
        person: personName.get(w.person_id) ?? '',
        description: w.description,
        kind: w.kind,
        asked: w.asked_at !== null,
        askBy: w.ask_by,
        askedAt: w.asked_at,
        lookedAt: latest(w.updated_at, request.data?.reviewed_at) ?? w.updated_at,
      })),
      hours: hours.data.reduce((sum, h) => sum + Number(h.hours), 0),
      source: readSource(row),
      closeNotes: readCloseNotes(row),
      requestId: row.request_id,
      requestPosition: row.request_position,
      sourceQuote: row.source_quote,
      estimatedHours: row.estimated_hours,
      featureName: feature.data?.name ?? null,
      checkpointDueDate: row.checkpoint_due_date,
      blocksOthers: row.blocks_others ?? false,
      isBlocked: row.is_blocked ?? false,
      hasQuestionToAsk: row.has_question_to_ask ?? false,
      manualRank: row.manual_rank,
      priorityRank: priority.data?.priority_rank ?? null,
      priorityLevel: priority.data?.priority_level ?? null,
      projectColor: project.data?.color ?? null,
      createdAt: row.created_at ?? '',
      updatedAt: row.updated_at ?? '',
      lastChangedBy: row.last_changed_by ?? '',
      requested: row.requested ?? false,
      kind: row.kind ?? null,
    };
  }

  /**
   * The last changes of the task, newest first (issue #106): who changed what and when, from
   * `activity_log`. Only the columns that changed are kept. Fails without details.
   */
  async history(id: string, limit = 20): Promise<TaskChange[]> {
    const result = await this.supabase
      .from('activity_log')
      .select('changed_at, source, operation, old_row, new_row')
      .eq('table_name', 'tasks')
      .eq('record_id', id)
      .order('changed_at', { ascending: false })
      .limit(limit)
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new TaskDetailUnavailableError();
    }
    return result.data.flatMap((r) => {
      if (r.operation !== 'INSERT' && r.operation !== 'UPDATE' && r.operation !== 'DELETE') {
        return [];
      }
      return [
        {
          at: r.changed_at,
          source: r.source,
          operation: r.operation,
          changes: changedColumns(r.old_row, r.new_row),
        },
      ];
    });
  }

  /**
   * The people already named as a source, by name, for the suggestions of the "Chi l'ha
   * chiesto" field. Empty when they cannot be read: the field still works without.
   */
  async sourcePeople(): Promise<string[]> {
    const result = await this.supabase
      .from('tasks')
      .select('source_person')
      .not('source_person', 'is', null)
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      return [];
    }
    const names = new Map<string, string>();
    for (const row of result.data) {
      const name = row.source_person?.trim();
      if (name) {
        names.set(name.toLocaleLowerCase('it'), name);
      }
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'it'));
  }
}

function isStatus(value: string | null): value is TaskStatus {
  return (
    value === 'todo' ||
    value === 'in_progress' ||
    value === 'on_hold' ||
    value === 'done' ||
    value === 'cancelled'
  );
}

/** The request number of an embedded `requests(number)`: an object, or a list of one. */
function requestNumber(embedded: unknown): number | null {
  const request = Array.isArray(embedded) ? (embedded[0] as unknown) : embedded;
  return isRecord(request) && typeof request['number'] === 'number' ? request['number'] : null;
}

function isImpact(value: string | null): value is TaskImpact {
  return value === 'high' || value === 'medium' || value === 'low';
}

/** The columns that differ between the two rows, without the ones the triggers write. */
function changedColumns(
  before: unknown,
  after: unknown,
): { column: string; before: unknown; after: unknown }[] {
  if (!isRecord(before) || !isRecord(after)) {
    return [];
  }
  return Object.keys(after)
    .filter((column) => !['updated_at', 'last_changed_by', 'completed_at'].includes(column))
    .filter((column) => JSON.stringify(before[column]) !== JSON.stringify(after[column]))
    .map((column) => ({ column, before: before[column], after: after[column] }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
