import { Injectable, inject } from '@angular/core';

import { isLang, type Lang } from '../i18n/i18n';
import { SUPABASE } from './supabase.client';
import { taskFiltersColumn, toTaskFilters, type TaskFilters } from './task-filters';

/** Theme choice, as `user_preferences.theme` stores it. */
export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return THEME_CHOICES.includes(value as ThemeChoice);
}

/** A column of the boards, as `user_preferences.board_columns` stores it. */
export type BoardColumnKey = 'todo' | 'in_progress' | 'blocked' | 'on_hold' | 'done' | 'cancelled';

/** Every board column, in board order. */
export const BOARD_COLUMN_KEYS: readonly BoardColumnKey[] = [
  'todo',
  'in_progress',
  'blocked',
  'on_hold',
  'done',
  'cancelled',
];

/** Raised when the preferences cannot be read or saved. It carries no database data. */
export class PreferencesUnavailableError extends Error {
  constructor() {
    super('Preferences unavailable');
    this.name = 'PreferencesUnavailableError';
  }
}

/**
 * Reads and writes `user_preferences`, one row for the signed-in user (RLS shows no other).
 * `user_id` and `updated_at` are set by the database: the app writes only the preferences.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly supabase = inject(SUPABASE);

  /** The saved theme, or null when the user has never saved one. */
  async loadTheme(): Promise<ThemeChoice | null> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('theme').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    if (result.data === null) {
      return null;
    }
    if (!isThemeChoice(result.data.theme)) {
      throw new PreferencesUnavailableError();
    }
    return result.data.theme;
  }

  async saveTheme(theme: ThemeChoice): Promise<void> {
    // user_id defaults to auth.uid(): on the first save the row is inserted, later the
    // conflict on the primary key turns the insert into an update of the theme only.
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ theme }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  /** The saved language of the interface (issue #73), or null when never chosen (English). */
  async loadLanguage(): Promise<Lang | null> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('language').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    const saved = result.data?.language ?? null;
    return isLang(saved) ? saved : null;
  }

  /** Saves the language of the interface: only `language` is written. */
  async saveLanguage(language: Lang): Promise<void> {
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ language }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  /** The board columns to show, in board order; null when never chosen (the default applies). */
  async loadBoardColumns(): Promise<BoardColumnKey[] | null> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('board_columns').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    const saved = result.data?.board_columns ?? null;
    if (saved === null) {
      return null;
    }
    const keys = BOARD_COLUMN_KEYS.filter((key) => saved.includes(key));
    return keys.length > 0 ? keys : null;
  }

  /** Saves the board columns to show (at least one), in board order. */
  async saveBoardColumns(columns: readonly BoardColumnKey[]): Promise<void> {
    const keys = BOARD_COLUMN_KEYS.filter((key) => columns.includes(key));
    if (keys.length === 0) {
      throw new PreferencesUnavailableError();
    }
    // Same upsert as the theme: only board_columns is written.
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ board_columns: keys }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  /**
   * How each board column is grouped (issue #67): the levels in order. A column left out is a
   * plain list. Null when never chosen (the default applies).
   */
  async loadColumnGrouping(): Promise<ColumnGrouping | null> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('column_grouping').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    const saved = result.data?.column_grouping ?? null;
    return saved === null ? null : toColumnGrouping(saved);
  }

  /** Saves how every column is grouped; columns without levels are left out. */
  async saveColumnGrouping(grouping: ColumnGrouping): Promise<void> {
    const clean = toColumnGrouping(grouping);
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ column_grouping: clean }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  /**
   * The grouping shared by every column (issue #103): the levels in order, [] for a plain list
   * in every column. Null when each column has its own (`column_grouping`).
   */
  async loadGroupingAll(): Promise<GroupLevel[] | null> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('grouping_all').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    const saved = result.data?.grouping_all ?? null;
    return saved === null ? null : toGroupLevels(saved);
  }

  /** Saves the shared grouping; null turns it off and each column has its own again. */
  async saveGroupingAll(levels: readonly GroupLevel[] | null): Promise<void> {
    const clean = levels === null ? null : toGroupLevels(levels);
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ grouping_all: clean }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  /** Whether Fatto shows only the tasks closed today (issue #68); false when never chosen. */
  async loadDoneTodayOnly(): Promise<boolean> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('done_today_only').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    return result.data?.done_today_only ?? false;
  }

  /** The reading level of the Panoramica (issue #142); null when never chosen. */
  async loadOverviewLevel(): Promise<OverviewLevel | null> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('overview_level').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    const level = result.data?.overview_level;
    return isOverviewLevel(level) ? level : null;
  }

  async saveOverviewLevel(level: OverviewLevel): Promise<void> {
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ overview_level: level }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  /** The saved task filters (issue #69); none when never chosen. */
  async loadTaskFilters(): Promise<TaskFilters> {
    let result;
    try {
      result = await this.supabase.from('user_preferences').select('task_filters').maybeSingle();
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
    return toTaskFilters(result.data?.task_filters ?? null);
  }

  /** Saves the task filters; with none on, the column goes back to null. */
  async saveTaskFilters(filters: TaskFilters): Promise<void> {
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ task_filters: taskFiltersColumn(filters) }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }

  async saveDoneTodayOnly(value: boolean): Promise<void> {
    let result;
    try {
      result = await this.supabase
        .from('user_preferences')
        .upsert({ done_today_only: value }, { onConflict: 'user_id' });
    } catch {
      throw new PreferencesUnavailableError();
    }
    if (result.error) {
      throw new PreferencesUnavailableError();
    }
  }
}

/** A grouping level of a board column (issue #67). `source`: channel + date + person. */
/** The reading levels of the Panoramica (issue #142): for a call, simple, technical. */
export type OverviewLevel = 'call' | 'simple' | 'tech';

export const OVERVIEW_LEVELS: readonly OverviewLevel[] = ['call', 'simple', 'tech'];

export function isOverviewLevel(value: unknown): value is OverviewLevel {
  return OVERVIEW_LEVELS.includes(value as OverviewLevel);
}

export type GroupLevel = 'project' | 'channel' | 'source';

export const GROUP_LEVELS: readonly GroupLevel[] = ['project', 'channel', 'source'];

/** Per column, the grouping levels in order. */
export type ColumnGrouping = Partial<Record<BoardColumnKey, GroupLevel[]>>;

/** Keeps only known levels, each once, in their order: what the database check accepts. */
export function toGroupLevels(value: unknown): GroupLevel[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value)].filter((l): l is GroupLevel => GROUP_LEVELS.includes(l as GroupLevel));
}

/**
 * Keeps only known columns and levels, each level once, and drops columns without levels:
 * what the database check accepts.
 */
export function toColumnGrouping(value: unknown): ColumnGrouping {
  const grouping: ColumnGrouping = {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return grouping;
  }
  const saved = value as Record<string, unknown>;
  for (const key of BOARD_COLUMN_KEYS) {
    const levels = saved[key];
    if (!Array.isArray(levels)) {
      continue;
    }
    const known = [...new Set(levels)].filter((l): l is GroupLevel =>
      GROUP_LEVELS.includes(l as GroupLevel),
    );
    if (known.length > 0) {
      grouping[key] = known;
    }
  }
  return grouping;
}
