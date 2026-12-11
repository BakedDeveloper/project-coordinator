import { isAccount, isBehind, lastAccountChange, lastColumnChange, latest } from './freshness';

describe('freshness', () => {
  it('is behind only when the part is from an earlier day', () => {
    expect(isBehind('2026-12-02T09:00:00', '2026-12-11T10:26:00')).toBe(true);
    // Same day, in the same session of the account: never behind.
    expect(isBehind('2026-12-11T08:00:00', '2026-12-11T10:26:00')).toBe(false);
    expect(isBehind('2026-12-12T08:00:00', '2026-12-11T10:26:00')).toBe(false);
    expect(isBehind('2026-12-04', '2026-12-11T10:26:00')).toBe(true);
  });

  it('is never behind when a moment is unknown', () => {
    expect(isBehind(null, '2026-12-11T10:26:00')).toBe(false);
    expect(isBehind('2026-12-02T09:00:00', null)).toBe(false);
  });

  it('picks the latest moment, ignoring the unknown ones', () => {
    expect(latest(null, '2026-12-02T09:00:00', undefined, '2026-12-04T12:00:00')).toBe(
      '2026-12-04T12:00:00',
    );
    expect(latest(null, undefined)).toBeNull();
  });

  it('knows the account sources', () => {
    expect(isAccount('work')).toBe(true);
    expect(isAccount('personal')).toBe(true);
    expect(isAccount('manual')).toBe(false);
    expect(isAccount(null)).toBe(false);
  });

  it('finds the last account change and the last change of a column', () => {
    const history = [
      {
        at: '2026-12-11T10:00:00',
        source: 'manual',
        operation: 'UPDATE',
        changes: [{ column: 'status' }],
      },
      {
        at: '2026-12-10T10:00:00',
        source: 'work',
        operation: 'UPDATE',
        changes: [{ column: 'description' }],
      },
      { at: '2026-12-01T10:00:00', source: 'work', operation: 'INSERT', changes: [] },
    ];
    expect(lastAccountChange(history)?.at).toBe('2026-12-10T10:00:00');
    expect(lastColumnChange(history, 'description')?.at).toBe('2026-12-10T10:00:00');
    // Never changed since the task was created: the creation.
    expect(lastColumnChange(history, 'next_action')?.at).toBe('2026-12-01T10:00:00');
    expect(lastColumnChange(history.slice(0, 1), 'next_action')).toBeNull();
  });
});
