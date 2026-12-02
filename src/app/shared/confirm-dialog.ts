import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { LucideTrash2 } from '@lucide/angular';
import { TranslatePipe } from '../i18n/i18n';

/**
 * A confirmation popup: a modal `<dialog>` with a question, a text, Annulla and the action.
 * The focus starts on Annulla; Escape closes it. Whoever opens it does the work (issue #84):
 * sending a task to the trash, deleting it for good, emptying the trash.
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [TranslatePipe, LucideTrash2],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.css',
})
export class ConfirmDialog {
  readonly heading = input('');
  readonly text = input('');
  readonly confirmLabel = input('');
  /** The label while the action runs, e.g. «Elimino…». */
  readonly busyLabel = input('');
  /** Red for what cannot be undone; blue otherwise. */
  readonly danger = input(false);
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly confirm = output<void>();
  /** The dialog closed, by a button or Escape. */
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Opens the dialog as a modal; where showModal is missing (jsdom in tests), just opens it. */
  open(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) {
      return;
    }
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  close(): void {
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) {
      return;
    }
    if (typeof dialog.close === 'function') {
      dialog.close(); // fires close, which emits closed
    } else {
      dialog.removeAttribute('open');
      this.closed.emit();
    }
  }
}
