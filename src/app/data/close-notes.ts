/** The notes written when a task is closed, to read before a call (issue #68). */
export interface CloseNotes {
  /** What was asked. */
  request: string | null;
  /** What was done. */
  solution: string | null;
  /** What is still open, one question per line. */
  openQuestions: string | null;
}

export const NO_CLOSE_NOTES: CloseNotes = { request: null, solution: null, openQuestions: null };

/** The close-note columns of a `tasks` / `v_tasks` row. */
export interface CloseNotesRow {
  close_request: string | null;
  close_solution: string | null;
  close_open_questions: string | null;
}

export function readCloseNotes(row: CloseNotesRow): CloseNotes {
  return {
    request: row.close_request ?? null,
    solution: row.close_solution ?? null,
    openQuestions: row.close_open_questions ?? null,
  };
}

/** The columns to write: blanks become null, and so do blank lines among the questions. */
export function closeNotesColumns(notes: CloseNotes): CloseNotesRow {
  const questions = openQuestionLines(notes.openQuestions).join('\n');
  return {
    close_request: blankToNull(notes.request),
    close_solution: blankToNull(notes.solution),
    close_open_questions: questions === '' ? null : questions,
  };
}

/** The open questions, one per non-empty line, trimmed. */
export function openQuestionLines(text: string | null): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

export function hasCloseNotes(notes: CloseNotes): boolean {
  return (
    !!notes.request?.trim() ||
    !!notes.solution?.trim() ||
    openQuestionLines(notes.openQuestions).length > 0
  );
}

/** Same notes, ignoring spaces around the text, blank lines and blank versus empty. */
export function sameCloseNotes(a: CloseNotes, b: CloseNotes): boolean {
  const x = closeNotesColumns(a);
  const y = closeNotesColumns(b);
  return (
    x.close_request === y.close_request &&
    x.close_solution === y.close_solution &&
    x.close_open_questions === y.close_open_questions
  );
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
