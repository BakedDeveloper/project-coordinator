import { Component, OnInit, inject, input, model, signal } from '@angular/core';

import { SOURCE_CHANNELS, type RequestSource, type SourceChannel } from '../data/request-source';
import { TaskDetailService } from '../data/task-detail.service';
import { ChannelIcon } from '../shared/channel-icon';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { TranslatePipe } from '../i18n/i18n';

/**
 * The fields of a request source (issue #67): the channel as a row of choices, who asked
 * (suggesting the names already used), when, and a note. Used by the task popup and by the
 * new-task form; the parent saves.
 */
@Component({
  selector: 'app-source-fields',
  imports: [TranslatePipe, ChannelIcon],
  templateUrl: './source-fields.html',
  styleUrl: './source-fields.css',
})
export class SourceFields implements OnInit {
  private readonly details = inject(TaskDetailService);

  /** Makes the ids unique when the form is on the page twice. */
  readonly idPrefix = input.required<string>();
  readonly source = model.required<RequestSource>();

  protected readonly channels = SOURCE_CHANNELS.map((key) => ({ key, label: CHANNEL_LABELS[key] }));
  protected readonly people = signal<string[]>([]);

  ngOnInit(): void {
    void this.details.sourcePeople().then((names) => this.people.set(names));
  }

  /** Clicking the chosen channel again clears it: no channel is a valid answer. */
  protected pickChannel(channel: SourceChannel): void {
    this.source.update((s) => ({ ...s, channel: s.channel === channel ? null : channel }));
  }

  protected set(field: 'person' | 'date' | 'note', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.source.update((s) => ({ ...s, [field]: value === '' ? null : value }));
  }
}
