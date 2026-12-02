/**
 * Tipos de la base de datos en el formato de `supabase gen types typescript`.
 *
 * Escritos a partir de supabase/migrations. Tras conectar el proyecto Supabase,
 * regenérelos con `npm run db:types` (ver DATABASE.md) y confirme el diff.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string };

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          status: Database["public"]["Enums"]["account_status"];
          status_changed_at: string | null;
          status_changed_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          avatar_url?: string | null;
          status?: Database["public"]["Enums"]["account_status"];
          created_at?: string;
          updated_at?: string;
        };
        // Los usuarios solo pueden actualizar nombre y avatar (privilegios por columna).
        Update: {
          full_name?: string | null;
          avatar_url?: string | null;
        };
        Relationships: [];
      };
      auth_events: {
        Row: {
          id: number;
          user_id: string | null;
          email: string | null;
          event_type: Database["public"]["Enums"]["auth_event_type"];
          success: boolean;
          ip: string | null;
          user_agent: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "auth_events_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_admins: {
        Row: { user_id: string } & Timestamps;
        Insert: { user_id: string; created_at?: string };
        Update: { user_id?: string };
        Relationships: [];
      };
      permissions: {
        Row: {
          key: string;
          description: string;
          module: string;
          action: string;
          assignable: boolean;
          sort_order: number;
        };
        Insert: {
          key: string;
          description: string;
          module: string;
          action: string;
          assignable?: boolean;
          sort_order?: number;
        };
        Update: {
          key?: string;
          description?: string;
          module?: string;
          action?: string;
          assignable?: boolean;
          sort_order?: number;
        };
        Relationships: [];
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          legal_name: string | null;
          tax_id: string | null;
          tax_id_type: string | null;
          logo_path: string | null;
          country: string | null;
          status: Database["public"]["Enums"]["organization_status"];
          max_users: number | null;
          max_storage_mb: number | null;
          primary_admin_id: string | null;
          suspended_at: string | null;
          suspension_reason: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          legal_name?: string | null;
          tax_id?: string | null;
          tax_id_type?: string | null;
          logo_path?: string | null;
          country?: string | null;
          status?: Database["public"]["Enums"]["organization_status"];
          max_users?: number | null;
          max_storage_mb?: number | null;
          created_by?: string | null;
        };
        Update: {
          name?: string;
          slug?: string;
          legal_name?: string | null;
          tax_id?: string | null;
          tax_id_type?: string | null;
          logo_path?: string | null;
          country?: string | null;
          status?: Database["public"]["Enums"]["organization_status"];
          max_users?: number | null;
          max_storage_mb?: number | null;
          primary_admin_id?: string | null;
          suspension_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organizations_primary_admin_id_fkey";
            columns: ["primary_admin_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      business_units: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          code: string | null;
          description: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          code?: string | null;
          description?: string | null;
          is_active?: boolean;
        };
        Update: {
          name?: string;
          code?: string | null;
          description?: string | null;
          is_active?: boolean;
        };
        Relationships: [];
      };
      areas: {
        Row: {
          id: string;
          organization_id: string;
          kind: Database["public"]["Enums"]["area_kind"];
          name: string;
          code: string | null;
          description: string | null;
          business_unit_id: string | null;
          parent_id: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          kind?: Database["public"]["Enums"]["area_kind"];
          name: string;
          code?: string | null;
          description?: string | null;
          business_unit_id?: string | null;
          parent_id?: string | null;
          is_active?: boolean;
        };
        Update: {
          kind?: Database["public"]["Enums"]["area_kind"];
          name?: string;
          code?: string | null;
          description?: string | null;
          business_unit_id?: string | null;
          parent_id?: string | null;
          is_active?: boolean;
        };
        Relationships: [];
      };
      membership_business_units: {
        Row: {
          id: string;
          organization_id: string;
          membership_id: string;
          business_unit_id: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          membership_id: string;
          business_unit_id: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      organization_settings: {
        Row: {
          organization_id: string;
          locale: string;
          timezone: string;
          primary_color: string | null;
          require_mfa: boolean;
          date_format: string;
          currency: string;
          fiscal_year_start_month: number;
          settings: Json;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          locale?: string;
          timezone?: string;
          primary_color?: string | null;
          require_mfa?: boolean;
          date_format?: string;
          currency?: string;
          fiscal_year_start_month?: number;
          settings?: Json;
        };
        Update: {
          locale?: string;
          timezone?: string;
          primary_color?: string | null;
          require_mfa?: boolean;
          date_format?: string;
          currency?: string;
          fiscal_year_start_month?: number;
          settings?: Json;
        };
        Relationships: [];
      };
      modules: {
        Row: {
          key: string;
          name: string;
          description: string;
          is_core: boolean;
          sort_order: number;
          icon: string;
          route: string | null;
          version: string;
          availability: Database["public"]["Enums"]["module_availability"];
          dependencies: string[];
          permissions: string[];
        };
        Insert: {
          key: string;
          name: string;
          description: string;
          is_core?: boolean;
          sort_order?: number;
          icon?: string;
          route?: string | null;
          version?: string;
          availability?: Database["public"]["Enums"]["module_availability"];
          dependencies?: string[];
          permissions?: string[];
        };
        Update: {
          name?: string;
          description?: string;
          is_core?: boolean;
          sort_order?: number;
          icon?: string;
          route?: string | null;
          version?: string;
          availability?: Database["public"]["Enums"]["module_availability"];
          dependencies?: string[];
          permissions?: string[];
        };
        Relationships: [];
      };
      organization_modules: {
        Row: {
          organization_id: string;
          module_key: string;
          enabled: boolean;
          config: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: { organization_id: string; module_key: string; enabled?: boolean; config?: Json };
        Update: { enabled?: boolean; config?: Json };
        Relationships: [
          {
            foreignKeyName: "organization_modules_module_key_fkey";
            columns: ["module_key"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["key"];
          },
        ];
      };
      roles: {
        Row: {
          id: string;
          organization_id: string;
          key: string;
          name: string;
          description: string | null;
          permissions: string[];
          is_system: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          key: string;
          name: string;
          description?: string | null;
          permissions?: string[];
          is_system?: boolean;
        };
        Update: { key?: string; name?: string; description?: string | null; permissions?: string[] };
        Relationships: [];
      };
      memberships: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          role_id: string;
          status: Database["public"]["Enums"]["membership_status"];
          invited_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          user_id: string;
          role_id: string;
          status?: Database["public"]["Enums"]["membership_status"];
          invited_by?: string | null;
        };
        Update: {
          role_id?: string;
          status?: Database["public"]["Enums"]["membership_status"];
        };
        Relationships: [
          {
            foreignKeyName: "memberships_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_role_id_organization_id_fkey";
            columns: ["role_id", "organization_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id", "organization_id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          id: number;
          organization_id: string | null;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_logs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      third_parties: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          tax_id: string | null;
          country: string | null;
          category: string | null;
          contact_email: string | null;
          status: Database["public"]["Enums"]["third_party_status"];
          risk_level: Database["public"]["Enums"]["risk_level"] | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          person_type: Database["public"]["Enums"]["person_type"];
          type_id: string;
          tax_id_type: string | null;
          trade_name: string | null;
          economic_activity: string | null;
          address: string | null;
          city: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          business_unit_id: string | null;
          requesting_area_id: string | null;
          owner_membership_id: string | null;
          last_due_diligence_at: string | null;
          due_diligence_valid_until: string | null;
          tax_id_normalized: string | null;
          name_normalized: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          tax_id?: string | null;
          tax_id_type?: string | null;
          logo_path?: string | null;
          country?: string | null;
          category?: string | null;
          contact_email?: string | null;
          status?: Database["public"]["Enums"]["third_party_status"];
          risk_level?: Database["public"]["Enums"]["risk_level"] | null;
          person_type?: Database["public"]["Enums"]["person_type"];
          type_id?: string;
          trade_name?: string | null;
          economic_activity?: string | null;
          address?: string | null;
          city?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          business_unit_id?: string | null;
          requesting_area_id?: string | null;
          owner_membership_id?: string | null;
        };
        Update: {
          name?: string;
          tax_id?: string | null;
          tax_id_type?: string | null;
          logo_path?: string | null;
          country?: string | null;
          category?: string | null;
          contact_email?: string | null;
          status?: Database["public"]["Enums"]["third_party_status"];
          risk_level?: Database["public"]["Enums"]["risk_level"] | null;
          person_type?: Database["public"]["Enums"]["person_type"];
          type_id?: string;
          trade_name?: string | null;
          economic_activity?: string | null;
          address?: string | null;
          city?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          business_unit_id?: string | null;
          requesting_area_id?: string | null;
          owner_membership_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "third_parties_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      third_party_types: {
        Row: {
          id: string;
          organization_id: string;
          key: string;
          name: string;
          description: string | null;
          is_system: boolean;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          key: string;
          name: string;
          description?: string | null;
          is_active?: boolean;
        };
        Update: { name?: string; description?: string | null; is_active?: boolean };
        Relationships: [];
      };
      third_party_related_people: {
        Row: {
          id: string;
          organization_id: string;
          third_party_id: string;
          role: Database["public"]["Enums"]["related_person_role"];
          person_type: Database["public"]["Enums"]["person_type"];
          full_name: string;
          document_type: string | null;
          document_number: string | null;
          country: string | null;
          position: string | null;
          ownership_percentage: number | null;
          is_pep: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          third_party_id: string;
          role: Database["public"]["Enums"]["related_person_role"];
          person_type?: Database["public"]["Enums"]["person_type"];
          full_name: string;
          document_type?: string | null;
          document_number?: string | null;
          country?: string | null;
          position?: string | null;
          ownership_percentage?: number | null;
          is_pep?: boolean;
        };
        Update: {
          person_type?: Database["public"]["Enums"]["person_type"];
          full_name?: string;
          document_type?: string | null;
          document_number?: string | null;
          country?: string | null;
          position?: string | null;
          ownership_percentage?: number | null;
          is_pep?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "third_party_related_people_third_party_id_organization_id_fkey";
            columns: ["third_party_id", "organization_id"];
            isOneToOne: false;
            referencedRelation: "third_parties";
            referencedColumns: ["id", "organization_id"];
          },
        ];
      };
      third_party_evaluations: {
        Row: {
          id: string;
          organization_id: string;
          third_party_id: string;
          evaluated_at: string;
          risk_level: Database["public"]["Enums"]["risk_level"];
          summary: string | null;
          valid_until: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          third_party_id: string;
          evaluated_at?: string;
          risk_level: Database["public"]["Enums"]["risk_level"];
          summary?: string | null;
          valid_until: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "third_party_evaluations_third_party_id_organization_id_fkey";
            columns: ["third_party_id", "organization_id"];
            isOneToOne: false;
            referencedRelation: "third_parties";
            referencedColumns: ["id", "organization_id"];
          },
        ];
      };
      third_party_action_plans: {
        Row: {
          id: string;
          organization_id: string;
          third_party_id: string;
          evaluation_id: string | null;
          title: string;
          description: string | null;
          owner_membership_id: string | null;
          due_date: string | null;
          status: Database["public"]["Enums"]["action_plan_status"];
          completed_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          third_party_id: string;
          evaluation_id?: string | null;
          title: string;
          description?: string | null;
          owner_membership_id?: string | null;
          due_date?: string | null;
        };
        Update: {
          title?: string;
          description?: string | null;
          owner_membership_id?: string | null;
          due_date?: string | null;
          status?: Database["public"]["Enums"]["action_plan_status"];
        };
        Relationships: [
          {
            foreignKeyName: "third_party_action_plans_third_party_id_organization_id_fkey";
            columns: ["third_party_id", "organization_id"];
            isOneToOne: false;
            referencedRelation: "third_parties";
            referencedColumns: ["id", "organization_id"];
          },
        ];
      };
      questionnaires: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: { id?: string; organization_id: string; name: string; description?: string | null };
        Update: { name?: string; description?: string | null };
        Relationships: [];
      };
      questionnaire_third_party_types: {
        Row: { questionnaire_id: string; type_id: string; organization_id: string };
        Insert: { questionnaire_id: string; type_id: string; organization_id: string };
        Update: never;
        Relationships: [];
      };
      questionnaire_versions: {
        Row: {
          id: string;
          organization_id: string;
          questionnaire_id: string;
          version_number: number;
          status: Database["public"]["Enums"]["questionnaire_version_status"];
          change_notes: string | null;
          published_at: string | null;
          published_by: string | null;
          archived_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          questionnaire_id: string;
          version_number: number;
          change_notes?: string | null;
        };
        Update: {
          status?: Database["public"]["Enums"]["questionnaire_version_status"];
          change_notes?: string | null;
        };
        Relationships: [];
      };
      questionnaire_sections: {
        Row: {
          id: string;
          organization_id: string;
          version_id: string;
          title: string;
          description: string | null;
          position: number;
        };
        Insert: {
          id?: string;
          organization_id: string;
          version_id: string;
          title: string;
          description?: string | null;
          position?: number;
        };
        Update: { title?: string; description?: string | null; position?: number };
        Relationships: [];
      };
      questionnaire_questions: {
        Row: {
          id: string;
          organization_id: string;
          version_id: string;
          section_id: string;
          type: Database["public"]["Enums"]["question_type"];
          title: string;
          description: string | null;
          required: boolean;
          position: number;
          category: string | null;
          is_scored: boolean;
          weight: number;
          validation: Json;
          requires_document: boolean;
          document_hint: string | null;
          visible_if_question_id: string | null;
          visible_if_operator: string | null;
          visible_if_value: Json | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          version_id: string;
          section_id: string;
          type: Database["public"]["Enums"]["question_type"];
          title: string;
          description?: string | null;
          required?: boolean;
          position?: number;
          category?: string | null;
          is_scored?: boolean;
          weight?: number;
          validation?: Json;
          requires_document?: boolean;
          document_hint?: string | null;
          visible_if_question_id?: string | null;
          visible_if_operator?: string | null;
          visible_if_value?: Json | null;
        };
        Update: {
          section_id?: string;
          type?: Database["public"]["Enums"]["question_type"];
          title?: string;
          description?: string | null;
          required?: boolean;
          position?: number;
          category?: string | null;
          is_scored?: boolean;
          weight?: number;
          validation?: Json;
          requires_document?: boolean;
          document_hint?: string | null;
          visible_if_question_id?: string | null;
          visible_if_operator?: string | null;
          visible_if_value?: Json | null;
        };
        Relationships: [];
      };
      questionnaire_options: {
        Row: {
          id: string;
          organization_id: string;
          version_id: string;
          question_id: string;
          label: string;
          value: string;
          position: number;
          risk_score: number;
          is_critical: boolean;
          requires_document: boolean;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      questionnaire_assessments: {
        Row: {
          id: string;
          organization_id: string;
          third_party_id: string;
          questionnaire_id: string;
          version_id: string;
          status: Database["public"]["Enums"]["assessment_status"];
          submitted_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          third_party_id: string;
          questionnaire_id: string;
          version_id: string;
        };
        Update: { status?: Database["public"]["Enums"]["assessment_status"] };
        Relationships: [];
      };
      questionnaire_answers: {
        Row: {
          id: string;
          organization_id: string;
          assessment_id: string;
          version_id: string;
          question_id: string;
          value: Json | null;
          document_id: string | null;
          not_applicable: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          assessment_id: string;
          version_id: string;
          question_id: string;
          value?: Json | null;
          document_id?: string | null;
          not_applicable?: boolean;
        };
        Update: { value?: Json | null; document_id?: string | null; not_applicable?: boolean };
        Relationships: [];
      };
      risk_methodology_versions: {
        Row: {
          id: string;
          organization_id: string;
          version_number: number;
          status: Database["public"]["Enums"]["questionnaire_version_status"];
          config: Json;
          change_notes: string | null;
          published_at: string | null;
          published_by: string | null;
          archived_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          version_number: number;
          config: Json;
          change_notes?: string | null;
        };
        Update: {
          status?: Database["public"]["Enums"]["questionnaire_version_status"];
          config?: Json;
          change_notes?: string | null;
        };
        Relationships: [];
      };
      risk_results: {
        Row: {
          id: string;
          organization_id: string;
          assessment_id: string;
          third_party_id: string;
          methodology_version_id: string;
          questionnaire_version_id: string;
          config_snapshot: Json;
          inputs: Json;
          detail: Json;
          auto_score: number;
          auto_level: string;
          approved_level: string | null;
          adjusted: boolean;
          adjustment_justification: string | null;
          approved_by: string | null;
          approved_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          assessment_id: string;
          third_party_id: string;
          methodology_version_id: string;
          questionnaire_version_id: string;
          config_snapshot: Json;
          inputs: Json;
          detail: Json;
          auto_score: number;
          auto_level: string;
        };
        Update: never;
        Relationships: [];
      };
      third_party_users: {
        Row: { third_party_id: string; organization_id: string; user_id: string } & Timestamps;
        Insert: { third_party_id: string; organization_id: string; user_id: string };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "third_party_users_third_party_id_organization_id_fkey";
            columns: ["third_party_id", "organization_id"];
            isOneToOne: false;
            referencedRelation: "third_parties";
            referencedColumns: ["id", "organization_id"];
          },
        ];
      };
      documents: {
        Row: {
          id: string;
          organization_id: string;
          third_party_id: string | null;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by: string | null;
          created_at: string;
          doc_type: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          third_party_id?: string | null;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by?: string | null;
          doc_type?: string | null;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "documents_third_party_id_organization_id_fkey";
            columns: ["third_party_id", "organization_id"];
            isOneToOne: false;
            referencedRelation: "third_parties";
            referencedColumns: ["id", "organization_id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      questionnaire_version_problems: { Args: { p_version: string }; Returns: string[] };
      risk_level_for_score: { Args: { config: Json; score: number }; Returns: string };
      risk_level_index: { Args: { config: Json; level: string }; Returns: number | null };
      risk_config_problems: { Args: { config: Json }; Returns: string[] };
      approve_risk_result: {
        Args: { p_result: string; p_level: string; p_justification?: string };
        Returns: undefined;
      };
      replace_question_options: {
        Args: { p_question: string; p_options: Json };
        Returns: undefined;
      };
      reorder_questionnaire_items: {
        Args: { p_kind: string; p_ids: string[] };
        Returns: undefined;
      };
      clone_questionnaire_version: {
        Args: { p_source: string; p_target_questionnaire: string; p_notes?: string | null };
        Returns: string;
      };
      find_third_party_duplicates: {
        Args: {
          p_org: string;
          p_name: string;
          p_tax_id: string | null;
          p_country?: string | null;
          p_exclude?: string | null;
        };
        Returns: {
          id: string;
          name: string;
          tax_id: string | null;
          country: string | null;
          status: Database["public"]["Enums"]["third_party_status"];
          match_kind: string;
          similarity: number;
        }[];
      };
      third_party_history: {
        Args: { p_third_party: string };
        Returns: {
          id: number;
          created_at: string;
          actor: string;
          action: string;
          entity_type: string;
          entity_id: string | null;
          changes: Json | null;
        }[];
      };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      modules_allow_in_development: { Args: Record<PropertyKey, never>; Returns: boolean };
      org_enabled_modules: { Args: { org_id: string }; Returns: string[] };
      module_enabled: { Args: { org_id: string; p_module: string }; Returns: boolean };
      is_org_member: { Args: { org_id: string }; Returns: boolean };
      has_org_permission: { Args: { org_id: string; permission: string }; Returns: boolean };
      has_org_role: { Args: { org_id: string; role_key: string }; Returns: boolean };
      my_org_permissions: { Args: { org_id: string }; Returns: string[] };
      accept_pending_invitations: { Args: Record<PropertyKey, never>; Returns: number };
      is_third_party_user: { Args: { tp_id: string }; Returns: boolean };
      is_platform_admin_account: { Args: Record<PropertyKey, never>; Returns: boolean };
      account_is_active: { Args: Record<PropertyKey, never>; Returns: boolean };
      has_verified_mfa: { Args: Record<PropertyKey, never>; Returns: boolean };
      platform_dashboard: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_org_metrics: {
        Args: Record<PropertyKey, never>;
        Returns: {
          organization_id: string;
          members_total: number;
          members_active: number;
          third_parties: number;
          documents: number;
          storage_bytes: number;
          enabled_modules: number;
          last_activity_at: string | null;
        }[];
      };
      account_security_state: { Args: Record<PropertyKey, never>; Returns: Json };
      set_account_status: {
        Args: {
          p_user_id: string;
          p_status: Database["public"]["Enums"]["account_status"];
          p_reason?: string | null;
        };
        Returns: undefined;
      };
      log_auth_event: {
        Args: {
          p_event_type: Database["public"]["Enums"]["auth_event_type"];
          p_success?: boolean;
          p_ip?: string | null;
          p_user_agent?: string | null;
          p_metadata?: Json;
        };
        Returns: number;
      };
      log_auth_event_system: {
        Args: {
          p_user_id: string | null;
          p_email: string | null;
          p_event_type: Database["public"]["Enums"]["auth_event_type"];
          p_success?: boolean;
          p_ip?: string | null;
          p_user_agent?: string | null;
          p_metadata?: Json;
        };
        Returns: number;
      };
      login_lock_status: {
        Args: {
          p_email: string;
          p_fail_event?: Database["public"]["Enums"]["auth_event_type"];
          p_ok_event?: Database["public"]["Enums"]["auth_event_type"];
          p_max_attempts?: number;
          p_window?: string;
        };
        Returns: Json;
      };
      log_audit_event: {
        Args: {
          p_organization_id: string | null;
          p_action: string;
          p_entity_type: string;
          p_entity_id?: string | null;
          p_metadata?: Json;
        };
        Returns: number;
      };
    };
    Enums: {
      account_status: "invited" | "active" | "blocked" | "inactive";
      auth_event_type:
        | "sign_in"
        | "sign_in_failed"
        | "sign_out"
        | "session_expired"
        | "sessions_revoked"
        | "lockout"
        | "password_reset_requested"
        | "password_changed"
        | "email_change_requested"
        | "invitation_sent"
        | "invitation_accepted"
        | "mfa_enrolled"
        | "mfa_unenrolled"
        | "mfa_verified"
        | "mfa_failed"
        | "mfa_reset"
        | "account_status_changed";
      area_kind: "area" | "department";
      module_availability: "available" | "in_development" | "disabled";
      organization_status: "active" | "suspended";
      membership_status: "invited" | "active" | "disabled";
      third_party_status: "draft" | "in_review" | "approved" | "rejected" | "inactive";
      risk_level: "low" | "medium" | "high" | "critical";
      person_type: "natural" | "legal";
      related_person_role: "legal_representative" | "shareholder" | "beneficial_owner";
      action_plan_status: "open" | "in_progress" | "completed" | "cancelled";
      questionnaire_version_status: "draft" | "published" | "archived";
      assessment_status: "in_progress" | "submitted";
      question_type:
        | "short_text"
        | "long_text"
        | "single_choice"
        | "multiple_choice"
        | "dropdown"
        | "yes_no"
        | "number"
        | "date"
        | "email"
        | "file"
        | "shareholders_table"
        | "representatives_table";
    };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];
