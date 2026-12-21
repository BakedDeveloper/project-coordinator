import { Component, computed, input } from '@angular/core';

/** Length of the circle (r = 7) drawn by the ring. */
const CIRCLE = 2 * Math.PI * 7;

/**
 * A ring of the Oggi page (canvas board Oggi, «A compatta»): it fills with `a` (and then `b`,
 * in a second colour) of `total`, with the numbers beside it and a word: «8/10 da fare»,
 * «2/8 da fare oggi 1+1», «0/2 fatti oggi». Colours: grey for the request, blue for the
 * suggested, violet for the additional, green for done today; the words always say it too.
 */
@Component({
  selector: 'app-today-ring',
  host: { '[attr.data-kind]': 'kind()' },
  template: `
    <span class="ring" aria-hidden="true"
      ><svg viewBox="0 0 18 18">
        <circle class="track" cx="9" cy="9" r="7" />
        <circle class="a" cx="9" cy="9" r="7" [attr.stroke-dasharray]="dashA()" />
        @if (b() > 0) {
          <circle
            class="b"
            cx="9"
            cy="9"
            r="7"
            [attr.stroke-dasharray]="dashB()"
            [attr.stroke-dashoffset]="offsetB()"
          />
        }
      </svg>
      <strong>{{ a() + b() }}/{{ total() }}</strong> {{ label() }}
      @if (split()) {
        <span class="split"
          ><span class="split__a">{{ a() }}</span
          >+<span class="split__b">{{ b() }}</span></span
        >
      }
    </span>
    <span class="visually-hidden">{{ spoken() }}</span>
  `,
  styles: `
    :host {
      --a: var(--color-text-secondary);
      --b: var(--color-ours-line);
      display: inline-flex;
      font-size: 0.8125rem;
      line-height: 1.2;
      white-space: nowrap;
    }
    :host([data-kind='plan']) {
      --a: var(--color-ref-line);
    }
    :host([data-kind='done']) {
      --a: var(--color-status-done);
      color: var(--color-status-done);
    }
    .ring {
      display: inline-flex;
      align-items: center;
      gap: 0.3125rem;
      font-variant-numeric: tabular-nums;
    }
    svg {
      flex: none;
      width: 1.125rem;
      height: 1.125rem;
      transform: rotate(-90deg);
    }
    circle {
      fill: none;
      stroke-width: 3;
    }
    .track {
      stroke: var(--color-status-track);
    }
    .a {
      stroke: var(--a);
    }
    .b {
      stroke: var(--b);
    }
    .split {
      font-weight: 700;
    }
    .split__a {
      color: var(--color-ref-text);
    }
    .split__b {
      color: var(--color-ours-text);
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class TodayRing {
  /** `left`: the request (grey); `plan`: picked for today (blue, then violet); `done`: green. */
  readonly kind = input.required<'left' | 'plan' | 'done'>();
  readonly a = input.required<number>();
  readonly b = input(0);
  readonly total = input.required<number>();
  readonly label = input.required<string>();
  /** The whole sentence for screen readers. */
  readonly spoken = input.required<string>();
  /** Shows «a+b» after the label (suggested + additional). */
  readonly split = input(false);

  protected readonly dashA = computed(() => this.dash(this.a()));
  protected readonly dashB = computed(() => this.dash(this.b()));
  protected readonly offsetB = computed(() => -this.part(this.a()));

  private part(n: number): number {
    return this.total() > 0 ? (Math.min(n, this.total()) / this.total()) * CIRCLE : 0;
  }

  private dash(n: number): string {
    return `${this.part(n)} ${CIRCLE}`;
  }
}
