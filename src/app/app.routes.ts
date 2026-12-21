import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './auth/auth.guards';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Accesso · Coordinatore',
    canActivate: [guestGuard],
    loadComponent: () => import('./auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Tutti i progetti · Coordinatore',
        loadComponent: () => import('./board/board.page').then((m) => m.BoardPage),
      },
      {
        // Board, Elenco and Calendario in one page (issue #134): `?modo=elenco`.
        path: 'lavoro',
        title: 'Lavoro · Coordinatore',
        loadComponent: () => import('./work/work.page').then((m) => m.WorkPage),
      },
      {
        // Suggestions and the plan of the day (issue #31). It replaces the priority list.
        path: 'oggi',
        title: 'Oggi · Coordinatore',
        loadComponent: () => import('./today/today.page').then((m) => m.TodayPage),
      },
      { path: 'priorita', redirectTo: 'oggi' },
      {
        // Every task as a tree, by section or by request (issue #72).
        path: 'task',
        title: 'Task · Coordinatore',
        loadComponent: () => import('./tasks/tasks.page').then((m) => m.TasksPage),
      },
      {
        // Every due date (issue #71).
        path: 'calendario',
        title: 'Calendario · Coordinatore',
        loadComponent: () => import('./calendar/calendar.page').then((m) => m.CalendarPage),
      },
      {
        path: 'cestino',
        title: 'Cestino · Coordinatore',
        loadComponent: () => import('./trash/trash.page').then((m) => m.TrashPage),
      },
      {
        path: 'personalizzazione',
        title: 'Personalizzazione · Coordinatore',
        loadComponent: () =>
          import('./settings/personalization.page').then((m) => m.PersonalizationPage),
      },
      {
        path: 'progetti/:id',
        // The page replaces it with the project name once loaded.
        title: 'Progetto · Coordinatore',
        loadComponent: () => import('./project/project.page').then((m) => m.ProjectPage),
      },
    ],
  },
  // Unknown pages go through the guard of the home page: login first if needed.
  { path: '**', redirectTo: '' },
];
