import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { OverviewService, readSplit, type Overview } from '../data/overview.service';
import { PreferencesService } from '../data/preferences.service';
import { RequestsService, type RequestSummary } from '../data/requests.service';
import { SectionsService } from '../data/sections.service';
import { ProjectOverview, inLevel } from './project-overview';

const counts = (total: number, done: number) => ({
  total,
  done,
  onHold: 0,
  blocked: 0,
  needsAnswer: 0,
  ready: total - done,
  doneWithQuestions: 0,
  donePercent: null,
});

const OVERVIEW: Overview = {
  texts: {
    about: { call: null, simple: 'Un’app per gli acquisti.', tech: 'Flussi e cartelle.' },
    callLine: 'Le firme arrivano da sole.',
    writtenAt: '2026-12-10T10:00:00Z',
  },
  done: [
    {
      requestId: 'r13',
      requestNumber: 13,
      kind: null,
      title: 'Lista attività del 30/11',
      texts: { call: null, simple: 'La cartellina delle firme per tutti.', tech: null },
      writtenAt: '2026-12-01T10:00:00Z',
      behind: true,
      doneRecently: 2,
    },
    {
      requestId: null,
      requestNumber: null,
      kind: 'security',
      title: null,
      texts: { call: null, simple: null, tech: 'Due librerie aggiornate.' },
      writtenAt: null,
      behind: false,
      doneRecently: 1,
    },
  ],
  split: readSplit([
    {
      requested: true,
      kind: null,
      total: 5,
      done: 2,
      on_hold: 0,
      blocked: 0,
      needs_answer: 0,
      ready: 3,
    },
    {
      requested: false,
      kind: 'security',
      total: 2,
      done: 1,
      on_hold: 0,
      blocked: 0,
      needs_answer: 0,
      ready: 1,
    },
    {
      requested: false,
      kind: 'release',
      total: 1,
      done: 0,
      on_hold: 0,
      blocked: 0,
      needs_answer: 0,
      ready: 1,
    },
  ]),
  waiting: [{ id: 'w1', person: 'Marco', what: 'Chi dà l’accesso alle cartelle?' }],
};

const REQUEST: RequestSummary = {
  id: 'r13',
  projectId: 'p1',
  title: 'Lista attività del 30/11',
  channel: 'email',
  person: 'Marco',
  date: '2026-11-30',
  counts: counts(5, 2),
  lastPosition: 5,
  number: 13,
};

async function setup(level: string | null = null) {
  const saveOverviewLevel = vi.fn(() => Promise.resolve());
  await TestBed.configureTestingModule({
    imports: [ProjectOverview],
    providers: [
      provideRouter([]),
      { provide: OverviewService, useValue: { load: vi.fn(() => Promise.resolve(OVERVIEW)) } },
      {
        provide: PreferencesService,
        useValue: { loadOverviewLevel: vi.fn(() => Promise.resolve(level)), saveOverviewLevel },
      },
      {
        provide: RequestsService,
        useValue: { listForProject: vi.fn(() => Promise.resolve([REQUEST])) },
      },
      {
        provide: SectionsService,
        useValue: {
          tasks: vi.fn(() => Promise.resolve([{ id: 't9', requestId: 'r13', requested: false }])),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ProjectOverview);
  fixture.componentRef.setInput('projectId', 'p1');
  fixture.componentRef.setInput('today', '2026-12-18');
  fixture.componentRef.setInput('checkpoints', [
    { id: 'c1', name: 'Prova in Test', dueDate: '2026-12-22' },
  ]);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await settle();
  return { fixture, element: fixture.nativeElement as HTMLElement, saveOverviewLevel, settle };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('ProjectOverview (issue #142)', () => {
  it('shows what was asked apart from our own work, in the chosen level', async () => {
    const { element } = await setup();

    expect(text(element.querySelector('#overview-about'))).toBe('Di cosa parla');
    expect(text(element.querySelector('.box__text'))).toBe('Un’app per gli acquisti.');
    expect(text(element.querySelector('#overview-asked'))).toBe(
      'Chiesto da altri · 1 richiesta aperta',
    );
    const row = text(element.querySelector('.box--asked .row'));
    expect(row).toContain('Lista attività del 30/11');
    expect(row).toContain('Chiesto da Marco');
    expect(row).toContain('+1 nostro');
    expect(text(element.querySelector('#overview-ours'))).toBe('Lavoro nostro · 3 task');
    expect([...element.querySelectorAll('.row__kind')].map((k) => text(k))).toEqual([
      'Sicurezza',
      'Rilascio',
    ]);
    expect(text(element.querySelector('#overview-progress'))).toBe('A che punto siamo · 8 task');
    expect(text(element.querySelector('.box--call .box__text'))).toBe('Le firme arrivano da sole.');
    expect(text(element.querySelector('.waiting__item'))).toBe(
      'Marco: Chi dà l’accesso alle cartelle?',
    );
  });

  it('says when a text is older than its tasks, or not written in this level', async () => {
    const { element } = await setup();

    const [request, ours] = [...element.querySelectorAll('.done__item')];
    expect(text(request.querySelector('.behind'))).toBe(
      'Scritto il 1 dic: i task sono cambiati dopo',
    );
    expect(text(ours.querySelector('.done__title'))).toBe('Sicurezza');
    expect(text(ours.querySelector('.missing'))).toContain('non ha ancora scritto questo testo');
    expect(text(ours.querySelector('.link'))).toBe('C’è in «Tecnico» →');
  });

  it('switches level and remembers it', async () => {
    const { element, fixture, saveOverviewLevel } = await setup('call');

    expect(text(element.querySelector('#overview-about'))).toBe('In una frase');
    const tech = [...element.querySelectorAll<HTMLButtonElement>('.levels__option')].find(
      (b) => text(b) === 'Tecnico',
    )!;
    tech.click();
    await fixture.whenStable();

    expect(saveOverviewLevel).toHaveBeenCalledWith('tech');
    expect(tech.getAttribute('aria-pressed')).toBe('true');
    expect(text(element.querySelector('.box__text'))).toBe('Flussi e cartelle.');
  });

  it('falls back to another level only when asked', () => {
    expect(inLevel({ call: null, simple: null, tech: 'x' }, 'simple')).toEqual({
      text: null,
      elsewhere: 'tech',
    });
    expect(inLevel({ call: ' ', simple: null, tech: null }, 'call')).toEqual({
      text: null,
      elsewhere: null,
    });
  });
});
