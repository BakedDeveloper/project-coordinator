import { Component, inject } from '@angular/core';

import { isThemeChoice, type ThemeChoice } from '../data/preferences.service';
import { LocalSettings, type CardStyle, type StatusStyle } from '../shared/local-settings';
import { StatusLabel, type StatusKey } from '../shared/status-label';
import { ThemeService } from '../theme/theme.service';
import { TranslatePipe, type Lang } from '../i18n/i18n';
import { LanguageService } from '../i18n/language.service';

const THEMES: readonly { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Come il sistema' },
  { value: 'light', label: 'Chiaro' },
  { value: 'dark', label: 'Scuro (Grafite)' },
];

const CARD_STYLES: readonly { value: CardStyle; label: string; hint: string }[] = [
  {
    value: 'project',
    label: 'Bordo del progetto',
    hint: 'Il bordo e il nome del progetto nel suo colore.',
  },
  { value: 'clean', label: 'Pulita', hint: 'Bordo neutro: il colore solo nel riquadro del logo.' },
];

/** The languages, each in its own words (issue #73). */
const LANGUAGES: readonly { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'it', label: 'Italiano' },
];

/** The eight looks of the status labels (issue #116, canvas «Etichette degli stati»). */
const STATUS_STYLES: readonly { value: StatusStyle; label: string; hint: string }[] = [
  { value: 'icon', label: 'Icona e parola', hint: 'Il colore solo nell’icona: il più pulito.' },
  { value: 'soft', label: 'Pillola tenue', hint: 'Icona e parola colorate su un fondo chiaro.' },
  {
    value: 'dot',
    label: 'Pallino',
    hint: 'Un pallino colorato davanti alla parola: il più discreto.',
  },
  {
    value: 'ring',
    label: 'Anello di avanzamento',
    hint: 'L’icona si riempie man mano che il lavoro va avanti.',
  },
  {
    value: 'solid',
    label: 'Badge pieno',
    hint: 'Fondo pieno nel colore dello stato: il più forte.',
  },
  {
    value: 'steps',
    label: 'Percorso a tappe',
    hint: 'Tre trattini accesi fino al punto raggiunto.',
  },
  { value: 'tag', label: 'Cartellino', hint: 'Un’etichetta con il filo di colore e la punta.' },
  { value: 'tile', label: 'Tessera', hint: 'L’icona dentro un quadratino tenue.' },
];

const STATUSES: readonly StatusKey[] = [
  'todo',
  'in_progress',
  'blocked',
  'on_hold',
  'done',
  'cancelled',
];

/**
 * The Personalizzazione page (issue #66): theme, look of the board cards and the priority
 * number, and the look of the status labels (issue #116). The theme is saved in the database;
 * the other choices on this device.
 */
@Component({
  selector: 'app-personalization-page',
  imports: [TranslatePipe, StatusLabel],
  templateUrl: './personalization.page.html',
  styleUrl: './personalization.page.css',
})
export class PersonalizationPage {
  protected readonly theme = inject(ThemeService);
  protected readonly settings = inject(LocalSettings);

  protected readonly themes = THEMES;
  protected readonly cardStyles = CARD_STYLES;
  protected readonly statusStyles = STATUS_STYLES;
  protected readonly languages = LANGUAGES;
  protected readonly language = inject(LanguageService);
  protected readonly statuses = STATUSES;

  /** The language of the interface (issue #73): it changes at once, then is saved. */
  protected chooseLanguage(value: Lang): void {
    void this.language.choose(value);
  }

  protected chooseTheme(value: string): void {
    if (isThemeChoice(value)) {
      void this.theme.choose(value);
    }
  }
}
