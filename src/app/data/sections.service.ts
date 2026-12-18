import { Injectable, inject } from '@angular/core';

import {
  readCounts,
  type GroupCounts,
  type ProgressGroup,
  type RequestTask,
} from './requests.service';
import { SUPABASE } from './supabase.client';

/** One section of a project (`features`) with its counts, from `v_section_progress`. */
export interface SectionSummary {
  /** Null: the tasks without a section. */
  featureId: string | null;
  name: string | null;
  /** `features.color`, light; null for "no section" or a section without one. */
  color: string | null;
  counts: GroupCounts;
  /** How many requests have tasks in the section. */
  requests: number;
}

/** The progress of a project and of each of its sections, as the database counts them. */
export interface ProjectProgress {
  project: GroupCounts;
  sections: SectionSummary[];
}

/** A task of the project for the section map, with its section and its request. */
export interface SectionTask extends RequestTask {
  featureId: string | null;
  requestId: string | null;
  requestTitle: string | null;
  /** The number of the request in its project: the 13 of R13. */
  requestNumber: number | null;
}

/** Raised when the sections cannot be read. It carries no database data. */
export class SectionsError extends Error {
  constructor() {
    super('Sections read failed');
    this.name = 'SectionsError';
  }
}

const COUNTS =
  'total, done, on_hold, blocked, needs_answer, ready, done_with_questions, done_percent';

const GROUPS: readonly ProgressGroup[] = ['done', 'on_hold', 'blocked', 'needs_answer', 'ready'];

/**
 * Reads the section map of a project (issue #88, idea 1): the progress of the whole project and
 * of each section, and its tasks. Groups, counts and percentages come from the database
 * (CLAUDE.md, rule 5).
 */
@Injectable({ providedIn: 'root' })
export class SectionsService {
  private readonly supabase = inject(SUPABASE);

  /** The project and its sections, in their order; "no section" last. */
  async progress(projectId: string): Promise<ProjectProgress> {
    const [project, sections] = await Promise.all([
      this.supabase
        .from('v_project_progress')
        .select(`project_id, ${COUNTS}`)
        .eq('project_id', projectId)
        .maybeSingle()
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_section_progress')
        .select(`feature_id, feature_name, feature_color, requests, position, ${COUNTS}`)
        .eq('project_id', projectId)
        .order('position', { ascending: true, nullsFirst: false })
        .order('feature_name')
        .then(
          (r) => r,
          () => null,
        ),
    ]);
    if (project === null || project.error || sections === null || sections.error) {
      throw new SectionsError();
    }
    const list = sections.data.map((row) => ({
      featureId: row.feature_id,
      name: row.feature_name,
      color: row.feature_color,
      counts: readCounts(row),
      requests: row.requests ?? 0,
    }));
    return {
      project: readCounts(
        project.data ?? {
          total: 0,
          done: 0,
          on_hold: 0,
          blocked: 0,
          needs_answer: 0,
          ready: 0,
          done_with_questions: 0,
          done_percent: null,
        },
      ),
      // "No section" (no feature id) after the sections.
      sections: [
        ...list.filter((s) => s.featureId !== null),
        ...list.filter((s) => s.featureId === null),
      ],
    };
  }

  /** Every task of the project that has a group (not cancelled, not trashed). */
  async tasks(projectId: string): Promise<SectionTask[]> {
    const [groups, tasks, requests] = await Promise.all([
      this.supabase
        .from('v_task_groups')
        .select('id, progress_group, has_open_questions')
        .eq('project_id', projectId)
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_tasks')
        .select(
          'id, title, feature_id, request_id, request_position, next_action, waiting_on, close_solution, close_open_questions, source_quote, completed_at, requested, kind',
        )
        .eq('project_id', projectId)
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('requests')
        .select('id, title, number')
        .eq('project_id', projectId)
        .then(
          (r) => r,
          () => null,
        ),
    ]);
    if (
      groups === null ||
      groups.error ||
      tasks === null ||
      tasks.error ||
      requests === null ||
      requests.error
    ) {
      throw new SectionsError();
    }
    const byId = new Map(groups.data.map((g) => [g.id, g]));
    const titles = new Map(requests.data.map((r) => [r.id, r.title]));
    const numbers = new Map(requests.data.map((r) => [r.id, r.number]));
    return tasks.data.flatMap((t) => {
      const g = t.id ? byId.get(t.id) : undefined;
      const group = g?.progress_group as ProgressGroup | undefined;
      if (!t.id || !g || !group || !GROUPS.includes(group)) {
        return [];
      }
      return [
        {
          id: t.id,
          position: t.request_position,
          title: t.title ?? '',
          group,
          hasOpenQuestions: g.has_open_questions === true,
          sectionName: null,
          nextAction: t.next_action,
          waitingOn: t.waiting_on,
          closeSolution: t.close_solution,
          closeOpenQuestions: t.close_open_questions,
          sourceQuote: t.source_quote,
          completedAt: t.completed_at,
          requested: t.requested ?? true,
          kind: t.kind ?? null,
          featureId: t.feature_id,
          requestId: t.request_id,
          requestTitle: t.request_id ? (titles.get(t.request_id) ?? null) : null,
          requestNumber: t.request_id ? (numbers.get(t.request_id) ?? null) : null,
        },
      ];
    });
  }
}
