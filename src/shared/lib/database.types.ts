export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          business_id: string | null;
          created_at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          record_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          business_id?: string | null;
          created_at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          record_id?: string | null;
          table_name: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          business_id?: string | null;
          created_at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          record_id?: string | null;
          table_name?: string;
        };
        Relationships: [];
      };
      businesses: {
        Row: {
          city: string | null;
          country_code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          industry: Database['public']['Enums']['business_industry'] | null;
          name: string;
          postal_code: string | null;
          street_address: string | null;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          city?: string | null;
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: Database['public']['Enums']['business_industry'] | null;
          name: string;
          postal_code?: string | null;
          street_address?: string | null;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          city?: string | null;
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: Database['public']['Enums']['business_industry'] | null;
          name?: string;
          postal_code?: string | null;
          street_address?: string | null;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'businesses_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      departments: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'departments_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_details: {
        Row: {
          business_id: string;
          contracted_weekly_minutes: number | null;
          created_at: string;
          default_position_id: string | null;
          department_id: string | null;
          employee_number: string | null;
          employment_type: Database['public']['Enums']['employment_type'] | null;
          end_date: string | null;
          membership_id: string;
          phone: string | null;
          start_date: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          contracted_weekly_minutes?: number | null;
          created_at?: string;
          default_position_id?: string | null;
          department_id?: string | null;
          employee_number?: string | null;
          employment_type?: Database['public']['Enums']['employment_type'] | null;
          end_date?: string | null;
          membership_id: string;
          phone?: string | null;
          start_date?: string | null;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          contracted_weekly_minutes?: number | null;
          created_at?: string;
          default_position_id?: string | null;
          department_id?: string | null;
          employee_number?: string | null;
          employment_type?: Database['public']['Enums']['employment_type'] | null;
          end_date?: string | null;
          membership_id?: string;
          phone?: string | null;
          start_date?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'employee_details_department_fkey';
            columns: ['business_id', 'department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'employee_details_membership_fkey';
            columns: ['business_id', 'membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'employee_details_position_fkey';
            columns: ['business_id', 'default_position_id'];
            isOneToOne: false;
            referencedRelation: 'positions';
            referencedColumns: ['business_id', 'id'];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          business_id: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          location_id: string | null;
          revoked_at: string | null;
          role: Database['public']['Enums']['membership_role'];
          status: Database['public']['Enums']['invitation_status'];
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          business_id: string;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          location_id?: string | null;
          revoked_at?: string | null;
          role: Database['public']['Enums']['membership_role'];
          status?: Database['public']['Enums']['invitation_status'];
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          business_id?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          location_id?: string | null;
          revoked_at?: string | null;
          role?: Database['public']['Enums']['membership_role'];
          status?: Database['public']['Enums']['invitation_status'];
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invitations_accepted_by_fkey';
            columns: ['accepted_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitations_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitations_invited_by_fkey';
            columns: ['invited_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitations_location_fkey';
            columns: ['business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'locations';
            referencedColumns: ['business_id', 'id'];
          },
        ];
      };
      locations: {
        Row: {
          address: string | null;
          business_id: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          timezone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          business_id: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          timezone?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          business_id?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          timezone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'locations_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      memberships: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          location_id: string | null;
          role: Database['public']['Enums']['membership_role'];
          status: Database['public']['Enums']['membership_status'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          location_id?: string | null;
          role: Database['public']['Enums']['membership_role'];
          status?: Database['public']['Enums']['membership_status'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          location_id?: string | null;
          role?: Database['public']['Enums']['membership_role'];
          status?: Database['public']['Enums']['membership_status'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'memberships_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'memberships_location_fkey';
            columns: ['business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'locations';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'memberships_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          body: string | null;
          business_id: string;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          read_at: string | null;
          recipient_id: string;
          title: string;
          type: Database['public']['Enums']['notification_type'];
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          business_id: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          read_at?: string | null;
          recipient_id: string;
          title: string;
          type: Database['public']['Enums']['notification_type'];
        };
        Update: {
          body?: string | null;
          business_id?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          read_at?: string | null;
          recipient_id?: string;
          title?: string;
          type?: Database['public']['Enums']['notification_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_recipient_fkey';
            columns: ['business_id', 'recipient_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['business_id', 'user_id'];
          },
        ];
      };
      pdf_imports: {
        Row: {
          business_id: string;
          created_at: string;
          error_details: Json | null;
          extraction_method: string | null;
          extraction_result: Json | null;
          file_size_bytes: number | null;
          id: string;
          imported_at: string | null;
          location_id: string;
          original_filename: string | null;
          schedule_id: string | null;
          status: Database['public']['Enums']['pdf_import_status'];
          storage_path: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          error_details?: Json | null;
          extraction_method?: string | null;
          extraction_result?: Json | null;
          file_size_bytes?: number | null;
          id?: string;
          imported_at?: string | null;
          location_id: string;
          original_filename?: string | null;
          schedule_id?: string | null;
          status?: Database['public']['Enums']['pdf_import_status'];
          storage_path: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          error_details?: Json | null;
          extraction_method?: string | null;
          extraction_result?: Json | null;
          file_size_bytes?: number | null;
          id?: string;
          imported_at?: string | null;
          location_id?: string;
          original_filename?: string | null;
          schedule_id?: string | null;
          status?: Database['public']['Enums']['pdf_import_status'];
          storage_path?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'pdf_imports_location_fkey';
            columns: ['business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'locations';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'pdf_imports_schedule_fkey';
            columns: ['schedule_id', 'business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'schedules';
            referencedColumns: ['id', 'business_id', 'location_id'];
          },
          {
            foreignKeyName: 'pdf_imports_uploaded_by_fkey';
            columns: ['uploaded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      positions: {
        Row: {
          business_id: string;
          color: string | null;
          created_at: string;
          department_id: string | null;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          color?: string | null;
          created_at?: string;
          department_id?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          color?: string | null;
          created_at?: string;
          department_id?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'positions_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'positions_department_fkey';
            columns: ['business_id', 'department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['business_id', 'id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          preferred_locale: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id: string;
          preferred_locale?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          preferred_locale?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      schedules: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          location_id: string;
          published_at: string | null;
          published_by: string | null;
          status: Database['public']['Enums']['schedule_status'];
          updated_at: string;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          location_id: string;
          published_at?: string | null;
          published_by?: string | null;
          status?: Database['public']['Enums']['schedule_status'];
          updated_at?: string;
          week_start: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          location_id?: string;
          published_at?: string | null;
          published_by?: string | null;
          status?: Database['public']['Enums']['schedule_status'];
          updated_at?: string;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'schedules_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedules_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedules_location_fkey';
            columns: ['business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'locations';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'schedules_published_by_fkey';
            columns: ['published_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      shift_breaks: {
        Row: {
          business_id: string;
          created_at: string;
          ends_at: string;
          id: string;
          is_paid: boolean;
          shift_id: string;
          starts_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          ends_at: string;
          id?: string;
          is_paid?: boolean;
          shift_id: string;
          starts_at: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          ends_at?: string;
          id?: string;
          is_paid?: boolean;
          shift_id?: string;
          starts_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shift_breaks_shift_fkey';
            columns: ['shift_id', 'business_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['id', 'business_id'];
          },
        ];
      };
      shifts: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string | null;
          ends_at: string;
          id: string;
          location_id: string;
          membership_id: string | null;
          notes: string | null;
          position_id: string | null;
          schedule_id: string;
          starts_at: string;
          status: Database['public']['Enums']['shift_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          ends_at: string;
          id?: string;
          location_id: string;
          membership_id?: string | null;
          notes?: string | null;
          position_id?: string | null;
          schedule_id: string;
          starts_at: string;
          status?: Database['public']['Enums']['shift_status'];
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          ends_at?: string;
          id?: string;
          location_id?: string;
          membership_id?: string | null;
          notes?: string | null;
          position_id?: string | null;
          schedule_id?: string;
          starts_at?: string;
          status?: Database['public']['Enums']['shift_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shifts_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shifts_membership_fkey';
            columns: ['business_id', 'membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'shifts_position_fkey';
            columns: ['business_id', 'position_id'];
            isOneToOne: false;
            referencedRelation: 'positions';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'shifts_schedule_fkey';
            columns: ['schedule_id', 'business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'schedules';
            referencedColumns: ['id', 'business_id', 'location_id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string };
      create_business: {
        Args: {
          p_city: string;
          p_country_code?: string;
          p_industry: Database['public']['Enums']['business_industry'];
          p_name: string;
          p_postal_code: string;
          p_street_address: string;
          p_timezone?: string;
        };
        Returns: string;
      };
      create_invitation: {
        Args: {
          p_business_id: string;
          p_email: string;
          p_location_id?: string;
          p_role: Database['public']['Enums']['membership_role'];
        };
        Returns: {
          expires_at: string;
          invitation_id: string;
          token: string;
        }[];
      };
      get_invitation: {
        Args: { p_token: string };
        Returns: {
          business_name: string;
          email: string;
          expires_at: string;
          location_name: string;
          role: Database['public']['Enums']['membership_role'];
        }[];
      };
      publish_schedule: { Args: { p_schedule_id: string }; Returns: string };
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: undefined };
      save_shift: {
        Args: {
          p_breaks?: Json;
          p_ends_at: string;
          p_membership_id: string;
          p_notes: string;
          p_position_id: string;
          p_schedule_id: string;
          p_shift_id: string;
          p_starts_at: string;
        };
        Returns: string;
      };
    };
    Enums: {
      business_industry:
        | 'hospitality'
        | 'retail'
        | 'healthcare'
        | 'cleaning'
        | 'logistics'
        | 'manufacturing'
        | 'services'
        | 'other';
      employment_type: 'full_time' | 'part_time' | 'marginal' | 'apprentice' | 'other';
      invitation_status: 'pending' | 'accepted' | 'revoked';
      membership_role: 'owner' | 'manager' | 'employee';
      membership_status: 'active' | 'inactive';
      notification_type:
        | 'schedule_published'
        | 'shift_updated'
        | 'invitation'
        | 'import_completed'
        | 'import_failed'
        | 'general';
      pdf_import_status: 'uploaded' | 'processing' | 'needs_review' | 'completed' | 'failed';
      schedule_status: 'draft' | 'published' | 'archived';
      shift_status: 'scheduled' | 'cancelled';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      business_industry: [
        'hospitality',
        'retail',
        'healthcare',
        'cleaning',
        'logistics',
        'manufacturing',
        'services',
        'other',
      ],
      employment_type: ['full_time', 'part_time', 'marginal', 'apprentice', 'other'],
      invitation_status: ['pending', 'accepted', 'revoked'],
      membership_role: ['owner', 'manager', 'employee'],
      membership_status: ['active', 'inactive'],
      notification_type: [
        'schedule_published',
        'shift_updated',
        'invitation',
        'import_completed',
        'import_failed',
        'general',
      ],
      pdf_import_status: ['uploaded', 'processing', 'needs_review', 'completed', 'failed'],
      schedule_status: ['draft', 'published', 'archived'],
      shift_status: ['scheduled', 'cancelled'],
    },
  },
} as const;
