export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          changed_at: string
          id: number
          new_row: Json | null
          old_row: Json | null
          operation: string
          record_id: string
          source: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          operation: string
          record_id: string
          source: string
          table_name: string
        }
        Update: {
          changed_at?: string
          id?: never
          new_row?: Json | null
          old_row?: Json | null
          operation?: string
          record_id?: string
          source?: string
          table_name?: string
        }
        Relationships: []
      }
      agent_instructions: {
        Row: {
          active: boolean
          body: string
          created_at: string
          id: string
          key: string
          last_changed_by: string
          position: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body: string
          created_at?: string
          id?: string
          key: string
          last_changed_by?: string
          position?: number
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          body?: string
          created_at?: string
          id?: string
          key?: string
          last_changed_by?: string
          position?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      blocks: {
        Row: {
          blocked_person_id: string | null
          blocked_task_id: string | null
          blocking_task_id: string
          created_at: string
          id: string
          last_changed_by: string
          note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_person_id?: string | null
          blocked_task_id?: string | null
          blocking_task_id: string
          created_at?: string
          id?: string
          last_changed_by?: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          blocked_person_id?: string | null
          blocked_task_id?: string | null
          blocking_task_id?: string
          created_at?: string
          id?: string
          last_changed_by?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_person_id_fkey"
            columns: ["blocked_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_task_id_fkey"
            columns: ["blocked_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_task_id_fkey"
            columns: ["blocked_task_id"]
            isOneToOne: false
            referencedRelation: "v_priorities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_task_id_fkey"
            columns: ["blocked_task_id"]
            isOneToOne: false
            referencedRelation: "v_task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_task_id_fkey"
            columns: ["blocked_task_id"]
            isOneToOne: false
            referencedRelation: "v_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocking_task_id_fkey"
            columns: ["blocking_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocking_task_id_fkey"
            columns: ["blocking_task_id"]
            isOneToOne: false
            referencedRelation: "v_priorities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocking_task_id_fkey"
            columns: ["blocking_task_id"]
            isOneToOne: false
            referencedRelation: "v_task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocking_task_id_fkey"
            columns: ["blocking_task_id"]
            isOneToOne: false
            referencedRelation: "v_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      checkpoints: {
        Row: {
          completed_at: string | null
          created_at: string
          due_date: string
          id: string
          kind: string
          last_changed_by: string
          name: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          due_date: string
          id?: string
          kind: string
          last_changed_by?: string
          name: string
          project_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          due_date?: string
          id?: string
          kind?: string
          last_changed_by?: string
          name?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "checkpoints_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkpoints_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      clients: {
        Row: {
          created_at: string
          id: string
          last_changed_by: string
          logo: string | null
          logo_path: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_changed_by?: string
          logo?: string | null
          logo_path?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_changed_by?: string
          logo?: string | null
          logo_path?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      day_plan: {
        Row: {
          created_at: string
          plan_date: string
          position: number
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          plan_date?: string
          position: number
          task_id: string
        }
        Update: {
          created_at?: string
          plan_date?: string
          position?: number
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_priorities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      features: {
        Row: {
          color: string | null
          created_at: string
          id: string
          last_changed_by: string
          name: string
          position: number | null
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          last_changed_by?: string
          name: string
          position?: number | null
          project_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          last_changed_by?: string
          name?: string
          position?: number | null
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "features_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "features_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      inbox_items: {
        Row: {
          body: string
          created_at: string
          id: string
          last_changed_by: string
          triaged_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          last_changed_by?: string
          triaged_at?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          last_changed_by?: string
          triaged_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      people: {
        Row: {
          created_at: string
          id: string
          last_changed_by: string
          name: string
          role: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_changed_by?: string
          name: string
          role?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_changed_by?: string
          name?: string
          role?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_people: {
        Row: {
          created_at: string
          id: string
          last_changed_by: string
          person_id: string
          project_id: string
          role: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_changed_by?: string
          person_id: string
          project_id: string
          role?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_changed_by?: string
          person_id?: string
          project_id?: string
          role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_people_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_people_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_people_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      projects: {
        Row: {
          about_call: string | null
          about_simple: string | null
          about_tech: string | null
          about_written_at: string | null
          call_line: string | null
          client: string | null
          closed_at: string | null
          color: string | null
          created_at: string
          focus_on: string | null
          github_repo: string | null
          icon: string | null
          id: string
          last_changed_by: string
          logo: string | null
          logo_path: string | null
          name: string
          priority_position: number | null
          scope: string
          short_name: string | null
          start_date: string | null
          status: string
          updated_at: string
          weekly_hours: number | null
        }
        ComputedFields: never
        Insert: {
          about_call?: string | null
          about_simple?: string | null
          about_tech?: string | null
          about_written_at?: string | null
          call_line?: string | null
          client?: string | null
          closed_at?: string | null
          color?: string | null
          created_at?: string
          focus_on?: string | null
          github_repo?: string | null
          icon?: string | null
          id?: string
          last_changed_by?: string
          logo?: string | null
          logo_path?: string | null
          name: string
          priority_position?: number | null
          scope: string
          short_name?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          weekly_hours?: number | null
        }
        Update: {
          about_call?: string | null
          about_simple?: string | null
          about_tech?: string | null
          about_written_at?: string | null
          call_line?: string | null
          client?: string | null
          closed_at?: string | null
          color?: string | null
          created_at?: string
          focus_on?: string | null
          github_repo?: string | null
          icon?: string | null
          id?: string
          last_changed_by?: string
          logo?: string | null
          logo_path?: string | null
          name?: string
          priority_position?: number | null
          scope?: string
          short_name?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          weekly_hours?: number | null
        }
        Relationships: []
      }
      request_messages: {
        Row: {
          author: string | null
          body: string
          channel: string | null
          created_at: string
          from_me: boolean
          id: string
          kind: string
          last_changed_by: string
          recipients: string[] | null
          request_id: string
          sent_at: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          body: string
          channel?: string | null
          created_at?: string
          from_me?: boolean
          id?: string
          kind?: string
          last_changed_by?: string
          recipients?: string[] | null
          request_id: string
          sent_at: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          author?: string | null
          body?: string
          channel?: string | null
          created_at?: string
          from_me?: boolean
          id?: string
          kind?: string
          last_changed_by?: string
          recipients?: string[] | null
          request_id?: string
          sent_at?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_open_followups"
            referencedColumns: ["request_id"]
          },
          {
            foreignKeyName: "request_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "v_request_progress"
            referencedColumns: ["request_id"]
          },
        ]
      }
      requests: {
        Row: {
          channel: string | null
          created_at: string
          done_call: string | null
          done_simple: string | null
          done_tech: string | null
          done_written_at: string | null
          id: string
          last_changed_by: string
          note: string | null
          number: number
          person: string | null
          project_id: string
          request_date: string | null
          reviewed_at: string | null
          source_text: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          created_at?: string
          done_call?: string | null
          done_simple?: string | null
          done_tech?: string | null
          done_written_at?: string | null
          id?: string
          last_changed_by?: string
          note?: string | null
          number: number
          person?: string | null
          project_id: string
          request_date?: string | null
          reviewed_at?: string | null
          source_text?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          channel?: string | null
          created_at?: string
          done_call?: string | null
          done_simple?: string | null
          done_tech?: string | null
          done_written_at?: string | null
          id?: string
          last_changed_by?: string
          note?: string | null
          number?: number
          person?: string | null
          project_id?: string
          request_date?: string | null
          reviewed_at?: string | null
          source_text?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      tasks: {
        Row: {
          checkpoint_id: string | null
          close_open_questions: string | null
          close_request: string | null
          close_solution: string | null
          completed_at: string | null
          created_at: string
          description: string | null
          due_date: string | null
          estimated_hours: number | null
          feature_id: string | null
          github_issue_number: number | null
          id: string
          impact: string
          kind: string | null
          last_changed_by: string
          manual_rank: number | null
          next_action: string | null
          origin: string
          position: number | null
          project_id: string
          request_id: string | null
          request_position: number | null
          requested: boolean
          source_channel: string | null
          source_date: string | null
          source_note: string | null
          source_person: string | null
          source_quote: string | null
          status: string
          title: string
          trashed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checkpoint_id?: string | null
          close_open_questions?: string | null
          close_request?: string | null
          close_solution?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          estimated_hours?: number | null
          feature_id?: string | null
          github_issue_number?: number | null
          id?: string
          impact?: string
          kind?: string | null
          last_changed_by?: string
          manual_rank?: number | null
          next_action?: string | null
          origin?: string
          position?: number | null
          project_id: string
          request_id?: string | null
          request_position?: number | null
          requested?: boolean
          source_channel?: string | null
          source_date?: string | null
          source_note?: string | null
          source_person?: string | null
          source_quote?: string | null
          status?: string
          title: string
          trashed_at?: string | null
          updated_at?: string
        }
        Update: {
          checkpoint_id?: string | null
          close_open_questions?: string | null
          close_request?: string | null
          close_solution?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          estimated_hours?: number | null
          feature_id?: string | null
          github_issue_number?: number | null
          id?: string
          impact?: string
          kind?: string | null
          last_changed_by?: string
          manual_rank?: number | null
          next_action?: string | null
          origin?: string
          position?: number | null
          project_id?: string
          request_id?: string | null
          request_position?: number | null
          requested?: boolean
          source_channel?: string | null
          source_date?: string | null
          source_note?: string | null
          source_person?: string | null
          source_quote?: string | null
          status?: string
          title?: string
          trashed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_checkpoint_id_project_id_fkey"
            columns: ["checkpoint_id", "project_id"]
            isOneToOne: false
            referencedRelation: "checkpoints"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_feature_id_project_id_fkey"
            columns: ["feature_id", "project_id"]
            isOneToOne: false
            referencedRelation: "features"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_request_progress"
            referencedColumns: ["request_id", "project_id"]
          },
        ]
      }
      time_entries: {
        Row: {
          created_at: string
          entry_date: string
          hours: number
          id: string
          last_changed_by: string
          note: string | null
          project_id: string
          task_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_date: string
          hours: number
          id?: string
          last_changed_by?: string
          note?: string | null
          project_id: string
          task_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entry_date?: string
          hours?: number
          id?: string
          last_changed_by?: string
          note?: string | null
          project_id?: string
          task_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "time_entries_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "time_entries_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_priorities"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "time_entries_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_task_groups"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "time_entries_task_id_project_id_fkey"
            columns: ["task_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_tasks"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          board_columns: string[] | null
          column_grouping: Json | null
          done_today_only: boolean
          grouping_all: Json | null
          language: string | null
          overview_level: string | null
          task_filters: Json | null
          theme: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          board_columns?: string[] | null
          column_grouping?: Json | null
          done_today_only?: boolean
          grouping_all?: Json | null
          language?: string | null
          overview_level?: string | null
          task_filters?: Json | null
          theme?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          board_columns?: string[] | null
          column_grouping?: Json | null
          done_today_only?: boolean
          grouping_all?: Json | null
          language?: string | null
          overview_level?: string | null
          task_filters?: Json | null
          theme?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      waiting_items: {
        Row: {
          answer: string | null
          answered_in_message_id: string | null
          ask_by: string | null
          asked_at: string | null
          asked_in_message_id: string | null
          created_at: string
          description: string
          id: string
          kind: string
          last_changed_by: string
          person_id: string
          received_at: string | null
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          answered_in_message_id?: string | null
          ask_by?: string | null
          asked_at?: string | null
          asked_in_message_id?: string | null
          created_at?: string
          description: string
          id?: string
          kind: string
          last_changed_by?: string
          person_id: string
          received_at?: string | null
          task_id: string
          updated_at?: string
        }
        Update: {
          answer?: string | null
          answered_in_message_id?: string | null
          ask_by?: string | null
          asked_at?: string | null
          asked_in_message_id?: string | null
          created_at?: string
          description?: string
          id?: string
          kind?: string
          last_changed_by?: string
          person_id?: string
          received_at?: string | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiting_items_answered_in_message_id_fkey"
            columns: ["answered_in_message_id"]
            isOneToOne: false
            referencedRelation: "request_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiting_items_asked_in_message_id_fkey"
            columns: ["asked_in_message_id"]
            isOneToOne: false
            referencedRelation: "request_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiting_items_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiting_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiting_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_priorities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiting_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiting_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      work_notes: {
        Row: {
          created_at: string
          done_call: string | null
          done_simple: string | null
          done_tech: string | null
          id: string
          kind: string
          last_changed_by: string
          project_id: string
          title: string
          updated_at: string
          written_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done_call?: string | null
          done_simple?: string | null
          done_tech?: string | null
          id?: string
          kind: string
          last_changed_by?: string
          project_id: string
          title: string
          updated_at?: string
          written_at?: string | null
        }
        Update: {
          created_at?: string
          done_call?: string | null
          done_simple?: string | null
          done_tech?: string | null
          id?: string
          kind?: string
          last_changed_by?: string
          project_id?: string
          title?: string
          updated_at?: string
          written_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "work_notes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_notes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
    }
    Views: {
      v_day_plan_today: {
        Row: {
          created_at: string | null
          position: number | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          position?: number | null
          task_id?: string | null
        }
        Update: {
          created_at?: string | null
          position?: number | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_priorities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_task_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_plan_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "v_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      v_open_followups: {
        Row: {
          asked_on: string | null
          kind: string | null
          person: string | null
          project_id: string | null
          request_id: string | null
          request_number: number | null
          request_position: number | null
          reviewed_on: string | null
          waiting_id: string | null
          what: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      v_overview_done: {
        Row: {
          done_call: string | null
          done_recently: number | null
          done_simple: string | null
          done_tech: string | null
          kind: string | null
          last_done_at: string | null
          last_task_change: string | null
          project_id: string | null
          request_id: string | null
          request_number: number | null
          text_behind: boolean | null
          title: string | null
          written_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      v_priorities: {
        Row: {
          blocks_others: boolean | null
          checkpoint_due_date: string | null
          checkpoint_id: string | null
          checkpoint_name: string | null
          close_open_questions: string | null
          close_request: string | null
          close_solution: string | null
          completed_at: string | null
          created_at: string | null
          description: string | null
          due_date: string | null
          effective_due_date: string | null
          estimated_hours: number | null
          feature_id: string | null
          github_issue_number: number | null
          has_question_to_ask: boolean | null
          id: string | null
          impact: string | null
          is_blocked: boolean | null
          is_waiting: boolean | null
          kind: string | null
          last_activity: string | null
          last_changed_by: string | null
          manual_rank: number | null
          next_action: string | null
          origin: string | null
          position: number | null
          priority_level: number | null
          priority_rank: number | null
          project_focus_today: boolean | null
          project_id: string | null
          project_name: string | null
          project_priority_position: number | null
          project_scope: string | null
          project_status: string | null
          request_id: string | null
          request_number: number | null
          request_position: number | null
          requested: boolean | null
          source_channel: string | null
          source_date: string | null
          source_note: string | null
          source_person: string | null
          source_quote: string | null
          status: string | null
          title: string | null
          trashed_at: string | null
          updated_at: string | null
          waiting_on: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_checkpoint_id_project_id_fkey"
            columns: ["checkpoint_id", "project_id"]
            isOneToOne: false
            referencedRelation: "checkpoints"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_feature_id_project_id_fkey"
            columns: ["feature_id", "project_id"]
            isOneToOne: false
            referencedRelation: "features"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_request_progress"
            referencedColumns: ["request_id", "project_id"]
          },
        ]
      }
      v_project_activity: {
        Row: {
          changed_at: string | null
          id: number | null
          new_row: Json | null
          old_row: Json | null
          operation: string | null
          project_id: string | null
          record_id: string | null
          source: string | null
          table_name: string | null
          task_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_project_progress: {
        Row: {
          blocked: number | null
          done: number | null
          done_percent: number | null
          done_with_questions: number | null
          estimated_hours: number | null
          estimated_hours_done: number | null
          needs_answer: number | null
          on_hold: number | null
          project_id: string | null
          ready: number | null
          total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_project_updates: {
        Row: {
          changes: number | null
          ended_at: string | null
          project_id: string | null
          requests_created: number | null
          source: string | null
          started_at: string | null
          status_changes: number | null
          tasks_created: number | null
          tasks_updated: number | null
          update_number: number | null
          waits_and_blocks: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_request_progress: {
        Row: {
          blocked: number | null
          channel: string | null
          done: number | null
          done_percent: number | null
          done_with_questions: number | null
          estimated_hours: number | null
          estimated_hours_done: number | null
          last_position: number | null
          needs_answer: number | null
          number: number | null
          on_hold: number | null
          person: string | null
          project_id: string | null
          ready: number | null
          request_date: string | null
          request_id: string | null
          title: string | null
          total: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
      v_section_progress: {
        Row: {
          blocked: number | null
          done: number | null
          done_percent: number | null
          done_with_questions: number | null
          estimated_hours: number | null
          estimated_hours_done: number | null
          feature_color: string | null
          feature_id: string | null
          feature_name: string | null
          needs_answer: number | null
          on_hold: number | null
          position: number | null
          project_id: string | null
          ready: number | null
          requests: number | null
          total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_task_groups: {
        Row: {
          estimated_hours: number | null
          feature_id: string | null
          has_open_questions: boolean | null
          id: string | null
          kind: string | null
          progress_group: string | null
          project_id: string | null
          request_id: string | null
          request_position: number | null
          requested: boolean | null
          status: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_feature_id_project_id_fkey"
            columns: ["feature_id", "project_id"]
            isOneToOne: false
            referencedRelation: "features"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_request_progress"
            referencedColumns: ["request_id", "project_id"]
          },
        ]
      }
      v_tasks: {
        Row: {
          blocks_others: boolean | null
          checkpoint_due_date: string | null
          checkpoint_id: string | null
          checkpoint_name: string | null
          close_open_questions: string | null
          close_request: string | null
          close_solution: string | null
          completed_at: string | null
          created_at: string | null
          description: string | null
          due_date: string | null
          effective_due_date: string | null
          estimated_hours: number | null
          feature_id: string | null
          github_issue_number: number | null
          has_question_to_ask: boolean | null
          id: string | null
          impact: string | null
          is_blocked: boolean | null
          is_waiting: boolean | null
          kind: string | null
          last_activity: string | null
          last_changed_by: string | null
          manual_rank: number | null
          next_action: string | null
          origin: string | null
          position: number | null
          project_focus_today: boolean | null
          project_id: string | null
          project_name: string | null
          project_priority_position: number | null
          project_scope: string | null
          project_status: string | null
          request_id: string | null
          request_number: number | null
          request_position: number | null
          requested: boolean | null
          source_channel: string | null
          source_date: string | null
          source_note: string | null
          source_person: string | null
          source_quote: string | null
          status: string | null
          title: string | null
          trashed_at: string | null
          updated_at: string | null
          waiting_on: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_checkpoint_id_project_id_fkey"
            columns: ["checkpoint_id", "project_id"]
            isOneToOne: false
            referencedRelation: "checkpoints"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_feature_id_project_id_fkey"
            columns: ["feature_id", "project_id"]
            isOneToOne: false
            referencedRelation: "features"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "tasks_request_same_project"
            columns: ["request_id", "project_id"]
            isOneToOne: false
            referencedRelation: "v_request_progress"
            referencedColumns: ["request_id", "project_id"]
          },
        ]
      }
      v_work_split: {
        Row: {
          blocked: number | null
          done: number | null
          kind: string | null
          needs_answer: number | null
          on_hold: number | null
          project_id: string | null
          ready: number | null
          requested: boolean | null
          total: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "v_project_progress"
            referencedColumns: ["project_id"]
          },
        ]
      }
    }
    Functions: {
      app_source: { Args: Record<PropertyKey, never>; Returns: string }
      is_coordinator_owner: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_valid_column_grouping: {
        Args: { levels_by_column: Json }
        Returns: boolean
      }
      is_valid_task_filters: { Args: { filters: Json }; Returns: boolean }
      restore_tasks: { Args: { task_ids: string[] }; Returns: string[] }
      set_project_focus: {
        Args: { focused: boolean; project_id: string }
        Returns: string
      }
      set_project_order: { Args: { project_ids: string[] }; Returns: undefined }
      today_rome: { Args: Record<PropertyKey, never>; Returns: string }
      trash_tasks: { Args: { task_ids: string[] }; Returns: string[] }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
