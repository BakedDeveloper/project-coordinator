import { openQuestionLines } from './close-notes';

/** The columns behind the filter signals that the board does not show otherwise (issue #69). */
export interface SignalRow {
  close_open_questions: string | null;
  last_changed_by: string | null;
  updated_at: string | null;
}

export interface TaskSignals {
  /** The close notes list at least one open question. */
  hasOpenQuestions: boolean;
  /**
   * ISO timestamp of the last change when the Claude accounts (work or personal) made it;
   * null when Simone, GitHub or nobody changed it last.
   */
  changedByProjectAt: string | null;
}

export function readSignals(row: SignalRow): TaskSignals {
  const byProject = row.last_changed_by === 'work' || row.last_changed_by === 'personal';
  return {
    hasOpenQuestions: openQuestionLines(row.close_open_questions ?? null).length > 0,
    changedByProjectAt: byProject ? (row.updated_at ?? null) : null,
  };
}
