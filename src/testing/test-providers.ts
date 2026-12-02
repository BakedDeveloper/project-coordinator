import type { Provider } from '@angular/core';

import { BadgeService } from '../app/data/badge.service';
import { PreferencesService } from '../app/data/preferences.service';
import { ProjectUpdatesService } from '../app/data/project-updates.service';
import { TaskDetailService } from '../app/data/task-detail.service';
import { TaskService } from '../app/data/task.service';
import { setLang } from '../app/i18n/i18n';

// The tests are written with the Italian texts of the interface (issue #73).
setLang('it');

/**
 * Providers for every unit test (angular.json, test target, `providersFile`).
 *
 * Every component that shows a project badge reads the badges: without this stub the tests
 * would call Supabase. The same for the board columns, which write task statuses and read the
 * visible columns from the preferences. The service
 * tests provide the real service, other tests their own fake.
 */
const providers: Provider[] = [
  { provide: BadgeService, useValue: { badges: () => Promise.resolve(new Map()) } },
  { provide: TaskService, useValue: { setStatus: () => Promise.resolve() } },
  // The last update of each project on the board headings (issue #115).
  {
    provide: ProjectUpdatesService,
    useValue: {
      latest: () => Promise.resolve(new Map()),
      list: () => Promise.resolve([]),
      detail: () => Promise.resolve({ rows: [], refs: { tasks: new Map(), requests: new Map() } }),
    },
  },
  {
    provide: TaskDetailService,
    useValue: { load: () => Promise.resolve(null), sourcePeople: () => Promise.resolve([]) },
  },
  {
    provide: PreferencesService,
    useValue: {
      loadTheme: () => Promise.resolve(null),
      saveTheme: () => Promise.resolve(),
      loadBoardColumns: () => Promise.resolve(null),
      saveBoardColumns: () => Promise.resolve(),
      loadColumnGrouping: () => Promise.resolve(null),
      saveColumnGrouping: () => Promise.resolve(),
      loadDoneTodayOnly: () => Promise.resolve(false),
      saveDoneTodayOnly: () => Promise.resolve(),
      loadGroupingAll: () => Promise.resolve(null),
      saveGroupingAll: () => Promise.resolve(),
      loadTaskFilters: () => Promise.resolve({}),
      saveTaskFilters: () => Promise.resolve(),
    },
  },
];

export default providers;
