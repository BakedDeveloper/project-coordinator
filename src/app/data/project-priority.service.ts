import { Injectable, inject } from '@angular/core';

import { SUPABASE } from './supabase.client';

/** An active project in the "Ordine progetti" panel (issue #70). */
export interface PriorityProject {
  id: string;
  name: string;
  /** `projects.color`; null when the project has none. */
  color: string | null;
  /** The fixed order (1 = first); null when never ordered. */
  position: number | null;
  /** In focus today, Italian time, as the database says. */
  focusToday: boolean;
}

/** Raised when the order or the focus cannot be read or saved. It carries no database data. */
export class ProjectPriorityError extends Error {
  constructor() {
    super('Project priority failed');
    this.name = 'ProjectPriorityError';
  }
}

/**
 * The priority of the projects (issue #70): their fixed order and the focus of the day. The
 * app never writes the two columns: it calls `set_project_order` and `set_project_focus`, and
 * the database writes the date of today in Rome (so the focus ends at midnight, Italian time).
 */
@Injectable({ providedIn: 'root' })
export class ProjectPriorityService {
  private readonly supabase = inject(SUPABASE);

  /** The active projects: the ordered ones by their number, then the others by name. */
  async list(): Promise<PriorityProject[]> {
    const [projects, today] = await Promise.all([
      this.supabase
        .from('projects')
        .select('id, name, color, priority_position, focus_on')
        .eq('status', 'active')
        .order('priority_position', { ascending: true, nullsFirst: false })
        .order('name')
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase.rpc('today_rome').then(
        (r) => r,
        () => null,
      ),
    ]);
    if (projects === null || projects.error || today === null || today.error) {
      throw new ProjectPriorityError();
    }
    return projects.data.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      position: p.priority_position,
      focusToday: p.focus_on !== null && p.focus_on === today.data,
    }));
  }

  /** The fixed order: the first id gets 1, and so on; the others go back to no order. */
  async setOrder(ids: readonly string[]): Promise<void> {
    const result = await this.supabase.rpc('set_project_order', { project_ids: [...ids] }).then(
      (r) => r,
      () => null,
    );
    if (result === null || result.error) {
      throw new ProjectPriorityError();
    }
  }

  /** Puts a project in focus for today, or takes the focus away. */
  async setFocus(id: string, focused: boolean): Promise<void> {
    const result = await this.supabase.rpc('set_project_focus', { project_id: id, focused }).then(
      (r) => r,
      () => null,
    );
    if (result === null || result.error) {
      throw new ProjectPriorityError();
    }
  }
}
