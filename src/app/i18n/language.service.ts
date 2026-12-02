import { Injectable, inject, signal } from '@angular/core';

import { PreferencesService } from '../data/preferences.service';
import { DEFAULT_LANG, lang, setLang, type Lang } from './i18n';

/**
 * The language of the interface in the account (issue #73), like the theme: the copy on this
 * device paints first, then the one saved in the database wins once loaded.
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly preferences = inject(PreferencesService);

  private readonly failedSave = signal(false);
  private chosenSinceSync = false;

  readonly choice = lang;
  /** True when the last choice was applied here but could not be saved. */
  readonly saveFailed = this.failedSave.asReadonly();

  /** Loads the saved language. A choice made while it loads wins; a failed load keeps the copy. */
  async syncFromDatabase(): Promise<void> {
    this.chosenSinceSync = false;
    let saved: Lang | null;
    try {
      saved = await this.preferences.loadLanguage();
    } catch {
      return;
    }
    if (!this.chosenSinceSync) {
      setLang(saved ?? DEFAULT_LANG);
    }
  }

  /** Applies the choice at once, then saves it. */
  async choose(value: Lang): Promise<void> {
    this.chosenSinceSync = true;
    this.failedSave.set(false);
    setLang(value);
    try {
      await this.preferences.saveLanguage(value);
    } catch {
      // Only the latest choice matters: an older save failing later says nothing about it.
      if (lang() === value) {
        this.failedSave.set(true);
      }
    }
  }
}
