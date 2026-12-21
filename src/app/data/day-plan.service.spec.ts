import { TestBed } from '@angular/core/testing';

import { CLOCK } from '../shared/clock';
import { DayPlanError, DayPlanService } from './day-plan.service';
import { SUPABASE } from './supabase.client';

interface Call {
  table: string;
  steps: [string, unknown[]][];
}

/**
 * A fake Supabase: every chain is recorded, and awaiting it gives the rows of its table. The
 * plan lives in `plan`, so what a write does is seen by the next load, as after a reload.
 */
function fakeSupabase(tables: Record<string, unknown[]>, failOn?: string) {
  const calls: Call[] = [];
  let plan = [...((tables['v_day_plan_today'] ?? []) as { task_id: string; position: number }[])];
  const from = (table: string) => {
    const call: Call = { table, steps: [] };
    calls.push(call);
    const builder: Record<string, unknown> = {};
    for (const name of [
      'select',
      'in',
      'is',
      'eq',
      'neq',
      'not',
      'order',
      'insert',
      'update',
      'delete',
    ]) {
      builder[name] = (...args: unknown[]) => {
        call.steps.push([name, args]);
        return builder;
      };
    }
    builder['then'] = (resolve: (r: unknown) => void) => {
      if (table === failOn) {
        return resolve({ data: null, error: { message: 'x' } });
      }
      if (table === 'v_day_plan_today') {
        const step = (name: string) => call.steps.find(([n]) => n === name)?.[1];
        const insert = step('insert');
        const update = step('update');
        const eq = step('eq');
        const inIds = step('in');
        if (insert) {
          plan.push(...(insert[0] as { task_id: string; position: number }[]));
        } else if (update && eq) {
          plan = plan.map((r) =>
            r.task_id === eq[1] ? { ...r, ...(update[0] as { position: number }) } : r,
          );
        } else if (step('delete') && inIds) {
          plan = plan.filter((r) => !(inIds[1] as string[]).includes(r.task_id));
        } else {
          return resolve({ data: [...plan].sort((a, b) => a.position - b.position), error: null });
        }
        return resolve({ data: null, error: null });
      }
      const ids = call.steps.find(([n, a]) => n === 'in' && a[0] === 'id')?.[1]?.[1] as
        string[] | undefined;
      const rows = (tables[table] ?? []) as { id?: string }[];
      return resolve({ data: ids ? rows.filter((r) => ids.includes(r.id!)) : rows, error: null });
    };
    return builder;
  };
  return { client: { from }, calls, plan: () => plan };
}

function task(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: `Task ${id}`,
    status: 'todo',
    project_id: 'p1',
    project_name: 'Alfa',
    project_scope: 'work',
    request_id: null,
    request_number: null,
    request_position: null,
    ...overrides,
  };
}

const BASE = {
  v_priorities: [
    {
      id: 'a',
      priority_rank: 4,
      project_focus_today: true,
      effective_due_date: '2026-12-24',
      blocks_others: false,
      is_blocked: false,
      has_question_to_ask: true,
      waiting_on: 'Marco',
    },
  ],
  projects: [
    { id: 'p1', name: 'Alfa', color: '#1c656d', status: 'active', focus_on: '2026-12-21' },
  ],
  checkpoints: [{ id: 'c1', name: 'Prova in Test', due_date: '2026-12-23', project_id: 'p1' }],
  waiting_items: [{ person_id: 'u1', task_id: 'a', asked_at: null }],
  people: [{ id: 'u1', name: 'Marco' }],
  requests: [],
  v_tasks: [task('a'), task('b'), task('c')],
};

function setup(tables: Record<string, unknown[]>, failOn?: string) {
  const fake = fakeSupabase(tables, failOn);
  TestBed.configureTestingModule({
    providers: [
      { provide: SUPABASE, useValue: fake.client },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 21, 9) },
    ],
  });
  return { service: TestBed.inject(DayPlanService), ...fake };
}

describe('DayPlanService', () => {
  it('reads levels 1 and 2 of v_priorities in priority_rank order, and the plan of today', async () => {
    const { service, calls } = setup({
      ...BASE,
      v_day_plan_today: [
        { task_id: 'c', position: 1 },
        { task_id: 'b', position: 0 },
      ],
    });

    const data = await service.load();

    const priorities = calls.find((c) => c.table === 'v_priorities')!;
    expect(priorities.steps).toContainEqual(['in', ['priority_level', [1, 2]]]);
    expect(priorities.steps).toContainEqual(['order', ['priority_rank']]);
    expect(data.plan).toEqual(['b', 'c']);
    expect(data.suggestions).toEqual([
      {
        taskId: 'a',
        rank: 1,
        reason: {
          focus: true,
          dueDate: '2026-12-24',
          blocksOthers: false,
          isBlocked: false,
          askWho: 'Marco',
        },
      },
    ]);
    expect(data.focus).toEqual(['Alfa']);
    expect(data.toAsk).toEqual([
      { personId: 'u1', name: 'Marco', toAsk: 1, waiting: 0, projects: ['Alfa'] },
    ]);
    expect(data.checkpoints[0]).toMatchObject({ id: 'c1', projectName: 'Alfa' });
  });

  it('keeps the order of the plan of the day after a reload', async () => {
    const { service, plan } = setup({ ...BASE, v_day_plan_today: [] });

    await service.add(['a', 'b'], 0);
    await service.add(['c'], 2);
    await service.reorder(['c', 'a', 'b']);
    const reloaded = await service.load();

    expect(reloaded.plan).toEqual(['c', 'a', 'b']);
    expect(plan().map((r) => r.position)).toEqual([1, 2, 0]);
  });

  it('writes only through v_day_plan_today and never sets the date', async () => {
    const { service, calls } = setup({ ...BASE, v_day_plan_today: [] });

    await service.add(['a'], 3);

    const insert = calls.at(-1)!;
    expect(insert.table).toBe('v_day_plan_today');
    expect(insert.steps).toEqual([['insert', [[{ task_id: 'a', position: 3 }]]]]);
  });

  it('takes tasks out of the plan without touching them', async () => {
    const { service, calls } = setup({
      ...BASE,
      v_day_plan_today: [{ task_id: 'a', position: 0 }],
    });

    await service.remove(['a']);

    expect(calls.map((c) => c.table)).toEqual(['v_day_plan_today']);
    expect((await service.load()).plan).toEqual([]);
  });

  it('raises an error without database data when a read fails', async () => {
    const { service } = setup({ ...BASE, v_day_plan_today: [] }, 'v_priorities');

    await expect(service.load()).rejects.toBeInstanceOf(DayPlanError);
  });
});
