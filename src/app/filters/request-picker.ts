import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { LucidePlus } from '@lucide/angular';

import { SourceRef } from '../shared/source-ref';
import { TranslatePipe } from '../i18n/i18n';

/** A request «+ Richiesta» offers. */
export interface RequestOption {
  id: string;
  number: number | null;
  title: string;
  projectName: string;
}

/**
 * «+ Richiesta» of the filters (issue #134): a button and, over the page, the list of the
 * requests of the tasks in view. Choosing one emits it; Esc or a click elsewhere closes the list.
 */
@Component({
  selector: 'app-request-picker',
  imports: [TranslatePipe, LucidePlus, SourceRef],
  templateUrl: './request-picker.html',
  styleUrl: './request-picker.css',
  host: {
    '(document:keydown.escape)': 'close(true)',
    '(focusout)': 'focusOut($event)',
  },
})
export class RequestPicker {
  readonly options = input<readonly RequestOption[]>([]);
  readonly chosen = output<string>();

  protected readonly open = signal(false);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected choose(id: string): void {
    this.open.set(false);
    this.chosen.emit(id);
  }

  protected close(focusButton = false): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (focusButton) {
      this.button().nativeElement.focus();
    }
  }

  /** The focus left the button and its list: the list closes. */
  protected focusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next === null || !(event.currentTarget as HTMLElement).contains(next)) {
      this.open.set(false);
    }
  }
}
