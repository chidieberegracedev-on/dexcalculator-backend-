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
      agent_messages: {
        Row: {
          client_message_id: string | null
          content: Json
          created_at: string
          edited_at: string | null
          id: string
          parent_id: string | null
          provider_response_id: string | null
          role: string
          run_id: string | null
          thread_id: string
          user_id: string
        }
        Insert: {
          client_message_id?: string | null
          content?: Json
          created_at?: string
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          provider_response_id?: string | null
          role: string
          run_id?: string | null
          thread_id: string
          user_id: string
        }
        Update: {
          client_message_id?: string | null
          content?: Json
          created_at?: string
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          provider_response_id?: string | null
          role?: string
          run_id?: string | null
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "agent_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_run_events: {
        Row: {
          created_at: string
          event_type: string
          id: number
          payload: Json
          run_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_type: string
          id?: never
          payload?: Json
          run_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: never
          payload?: Json
          run_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_run_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_run_state: {
        Row: {
          pending_approval: Json | null
          pending_tool_calls: Json
          provider: string
          provider_interaction_id: string | null
          provider_state: Json
          run_id: string
          updated_at: string
        }
        Insert: {
          pending_approval?: Json | null
          pending_tool_calls?: Json
          provider?: string
          provider_interaction_id?: string | null
          provider_state?: Json
          run_id: string
          updated_at?: string
        }
        Update: {
          pending_approval?: Json | null
          pending_tool_calls?: Json
          provider?: string
          provider_interaction_id?: string | null
          provider_state?: Json
          run_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_run_state_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "agent_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_runs: {
        Row: {
          completed_at: string | null
          error: Json | null
          id: string
          model: string | null
          response: Json | null
          route: string | null
          skills: string[]
          started_at: string
          status: string
          thread_id: string
          tools: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          error?: Json | null
          id?: string
          model?: string | null
          response?: Json | null
          route?: string | null
          skills?: string[]
          started_at?: string
          status?: string
          thread_id: string
          tools?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          error?: Json | null
          id?: string
          model?: string | null
          response?: Json | null
          route?: string | null
          skills?: string[]
          started_at?: string
          status?: string
          thread_id?: string
          tools?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_runs_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "agent_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_summaries: {
        Row: {
          content: Json
          covers_to_message: string | null
          created_at: string
          id: string
          invalidated: boolean
          kind: string
          thread_id: string | null
          token_count: number | null
          user_id: string
          version: number
        }
        Insert: {
          content: Json
          covers_to_message?: string | null
          created_at?: string
          id?: string
          invalidated?: boolean
          kind: string
          thread_id?: string | null
          token_count?: number | null
          user_id: string
          version: number
        }
        Update: {
          content?: Json
          covers_to_message?: string | null
          created_at?: string
          id?: string
          invalidated?: boolean
          kind?: string
          thread_id?: string | null
          token_count?: number | null
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      agent_threads: {
        Row: {
          created_at: string
          id: string
          incognito: boolean
          summary: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          incognito?: boolean
          summary?: string | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          incognito?: boolean
          summary?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_usage_events: {
        Row: {
          cached_input_tokens: number
          component: string
          created_at: string
          id: string
          input_tokens: number
          model: string | null
          output_tokens: number
          provider_response_id: string | null
          response_status: string
          run_id: string
          total_tokens: number
          user_id: string
        }
        Insert: {
          cached_input_tokens?: number
          component: string
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string | null
          output_tokens?: number
          provider_response_id?: string | null
          response_status?: string
          run_id: string
          total_tokens?: number
          user_id: string
        }
        Update: {
          cached_input_tokens?: number
          component?: string
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string | null
          output_tokens?: number
          provider_response_id?: string | null
          response_status?: string
          run_id?: string
          total_tokens?: number
          user_id?: string
        }
        Relationships: []
      }
      agent_usage: {
        Row: {
          estimated_cost_usd: number
          id: string
          input_tokens: number
          output_tokens: number
          period_start: string
          request_count: number
          updated_at: string
          user_id: string
        }
        Insert: {
          estimated_cost_usd?: number
          id?: string
          input_tokens?: number
          output_tokens?: number
          period_start?: string
          request_count?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          estimated_cost_usd?: number
          id?: string
          input_tokens?: number
          output_tokens?: number
          period_start?: string
          request_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
      agent_memory_settings: {
        Row: {
          consent_version: string | null
          consented_at: string | null
          enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          consent_version?: string | null
          consented_at?: string | null
          enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          consent_version?: string | null
          consented_at?: string | null
          enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_memories: {
        Row: {
          confidence: number
          created_at: string
          deleted_at: string | null
          evidence_message_id: string | null
          id: string
          key: string
          kind: string
          last_used_at: string | null
          pinned: boolean
          search_vector: string
          source_type: string
          updated_at: string
          user_id: string
          value: string
        }
        Insert: {
          confidence?: number
          created_at?: string
          deleted_at?: string | null
          evidence_message_id?: string | null
          id?: string
          key: string
          kind: string
          last_used_at?: string | null
          pinned?: boolean
          source_type?: string
          updated_at?: string
          user_id: string
          value: string
        }
        Update: {
          confidence?: number
          created_at?: string
          deleted_at?: string | null
          evidence_message_id?: string | null
          id?: string
          key?: string
          kind?: string
          last_used_at?: string | null
          pinned?: boolean
          source_type?: string
          updated_at?: string
          user_id?: string
          value?: string
        }
        Relationships: []
      }
      agent_memory_history: {
        Row: {
          action: string
          changed_at: string
          id: string
          memory_id: string
          new_value: string | null
          old_value: string | null
          user_id: string
        }
        Insert: {
          action: string
          changed_at?: string
          id?: string
          memory_id: string
          new_value?: string | null
          old_value?: string | null
          user_id: string
        }
        Update: {
          action?: string
          changed_at?: string
          id?: string
          memory_id?: string
          new_value?: string | null
          old_value?: string | null
          user_id?: string
        }
        Relationships: []
      }
      agent_memory_jobs: {
        Row: {
          attempts: number
          created_at: string
          error_code: string | null
          finished_at: string | null
          operations_count: number
          run_id: string
          started_at: string | null
          status: string
          thread_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          error_code?: string | null
          finished_at?: string | null
          operations_count?: number
          run_id: string
          started_at?: string | null
          status?: string
          thread_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error_code?: string | null
          finished_at?: string | null
          operations_count?: number
          run_id?: string
          started_at?: string | null
          status?: string
          thread_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
