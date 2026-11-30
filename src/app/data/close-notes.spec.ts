import {
  closeNotesColumns,
  hasCloseNotes,
  NO_CLOSE_NOTES,
  openQuestionLines,
  readCloseNotes,
  sameCloseNotes,
} from './close-notes';

describe('close notes (issue #68)', () => {
  it('reads the three columns of a row', () => {
    expect(
      readCloseNotes({ close_request: 'R', close_solution: null, close_open_questions: 'Q' }),
    ).toEqual({ request: 'R', solution: null, openQuestions: 'Q' });
  });

  it('counts one open question per non-empty line', () => {
    expect(openQuestionLines(' Prima?\r\n\n  Seconda? \n   ')).toEqual(['Prima?', 'Seconda?']);
    expect(openQuestionLines(null)).toEqual([]);
  });

  it('writes blanks as null and drops the blank lines among the questions', () => {
    expect(
      closeNotesColumns({ request: '  ', solution: ' Fatto ', openQuestions: '\nA?\n\n B? \n' }),
    ).toEqual({ close_request: null, close_solution: 'Fatto', close_open_questions: 'A?\nB?' });
  });

  it('tells whether a task has notes and whether they changed', () => {
    expect(hasCloseNotes(NO_CLOSE_NOTES)).toBe(false);
    expect(hasCloseNotes({ ...NO_CLOSE_NOTES, openQuestions: ' \n ' })).toBe(false);
    expect(hasCloseNotes({ ...NO_CLOSE_NOTES, solution: 'Fatto' })).toBe(true);
    expect(sameCloseNotes({ ...NO_CLOSE_NOTES, request: '' }, NO_CLOSE_NOTES)).toBe(true);
    expect(
      sameCloseNotes({ ...NO_CLOSE_NOTES, request: 'R ' }, { ...NO_CLOSE_NOTES, request: 'R' }),
    ).toBe(true);
    expect(sameCloseNotes({ ...NO_CLOSE_NOTES, request: 'R' }, NO_CLOSE_NOTES)).toBe(false);
  });
});
