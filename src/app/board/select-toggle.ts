import { Component, input, output } from '@angular/core';
import { LucideSquareCheck } from '@lucide/angular';
import { TranslatePipe } from '../i18n/i18n';

/** The "Seleziona" button of a board: turns the selection mode on and off (issue #82). */
@Component({
  selector: 'app-select-toggle',
  imports: [TranslatePipe, LucideSquareCheck],
  template: `
    <button type="button" class="toggle" [attr.aria-pressed]="pressed()" (click)="toggled.emit()">
      <svg lucideSquareCheck class="toggle__icon" aria-hidden="true"></svg>
      {{ 'Seleziona' | t }}
    </button>
  `,
  styleUrl: './select-toggle.css',
})
export class SelectToggle {
  readonly pressed = input(false);
  readonly toggled = output<void>();
}
