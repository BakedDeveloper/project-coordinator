import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { TitleStrategy, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { TranslatedTitleStrategy } from './i18n/title-strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // The page titles in the language on screen (issue #73).
    { provide: TitleStrategy, useClass: TranslatedTitleStrategy },
  ],
};
