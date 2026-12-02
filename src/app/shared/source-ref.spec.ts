import { TestBed } from '@angular/core/testing';

import { SourceRef } from './source-ref';

async function render(inputs: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [SourceRef] }).compileComponents();
  const fixture = TestBed.createComponent(SourceRef);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('SourceRef (issue #110)', () => {
  it('joins the source and the task part, and reads them out', async () => {
    const element = await render({ source: 3, position: 8, last: 10 });

    expect(element.querySelector('.ref__source')!.textContent!.trim()).toBe('3');
    expect(element.querySelector('.ref__task')!.textContent).toBe('8/10');
    expect(element.querySelector('.ref')!.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.visually-hidden')!.textContent).toBe('Fonte 3, task 8 di 10: ');
  });

  it('shows only the part it is given, and nothing without both', async () => {
    const source = await render({ source: 3 });
    expect(source.querySelector('.ref__task')).toBeNull();
    expect(source.querySelector('.visually-hidden')!.textContent).toBe('Fonte 3: ');

    TestBed.resetTestingModule();
    const task = await render({ position: 8 });
    expect(task.querySelector('.ref__source')).toBeNull();
    expect(task.querySelector('.ref__task')!.textContent).toBe('8');

    TestBed.resetTestingModule();
    const none = await render({ last: 10 });
    expect(none.querySelector('.ref')).toBeNull();
  });
});
