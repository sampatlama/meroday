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
          audit_log_retention_days: number;
          city: string | null;
          country_code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          industry: Database['public']['Enums']['business_industry'] | null;
          name: string;
          notification_retention_days: number;
          pdf_retention_days: number;
          postal_code: string | null;
          street_address: string | null;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          audit_log_retention_days?: number;
          city?: string | null;
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: Database['public']['Enums']['business_industry'] | null;
          name: string;
          notification_retention_days?: number;
          pdf_retention_days?: number;
          postal_code?: string | null;
          street_address?: string | null;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          audit_log_retention_days?: number;
          city?: string | null;
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: Database['public']['Enums']['business_industry'] | null;
          name?: string;
          notification_retention_days?: number;
          pdf_retention_days?: number;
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
      calendar_feeds: {
        Row: {
          created_at: string;
          last_used_at: string | null;
          token_hash: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          last_used_at?: string | null;
          token_hash: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          last_used_at?: string | null;
          token_hash?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calendar_feeds_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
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
          email: string | null;
          expires_at: string;
          id: string;
          invited_by: string | null;
          kind: Database['public']['Enums']['invitation_kind'];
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
          email?: string | null;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          kind?: Database['public']['Enums']['invitation_kind'];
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
          email?: string | null;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          kind?: Database['public']['Enums']['invitation_kind'];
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
      notification_preferences: {
        Row: {
          created_at: string;
          invitation: boolean;
          push_enabled: boolean;
          reminder_minutes_before: number;
          schedule_published: boolean;
          shift_cancelled: boolean;
          shift_reminder: boolean;
          shift_updated: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          invitation?: boolean;
          push_enabled?: boolean;
          reminder_minutes_before?: number;
          schedule_published?: boolean;
          shift_cancelled?: boolean;
          shift_reminder?: boolean;
          shift_updated?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          invitation?: boolean;
          push_enabled?: boolean;
          reminder_minutes_before?: number;
          schedule_published?: boolean;
          shift_cancelled?: boolean;
          shift_reminder?: boolean;
          shift_updated?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notification_preferences_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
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
          dedupe_key: string | null;
          id: string;
          push_claimed_at: string | null;
          push_status: string;
          read_at: string | null;
          recipient_id: string;
          seq: number;
          title: string;
          type: Database['public']['Enums']['notification_type'];
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          business_id: string;
          created_at?: string;
          data?: NonNullable<Json>;
          dedupe_key?: string | null;
          id?: string;
          push_claimed_at?: string | null;
          push_status?: string;
          read_at?: string | null;
          recipient_id: string;
          seq?: never;
          title: string;
          type: Database['public']['Enums']['notification_type'];
        };
        Update: {
          body?: string | null;
          business_id?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          dedupe_key?: string | null;
          id?: string;
          push_claimed_at?: string | null;
          push_status?: string;
          read_at?: string | null;
          recipient_id?: string;
          seq?: never;
          title?: string;
          type?: Database['public']['Enums']['notification_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_business_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_recipient_profile_fkey';
            columns: ['recipient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      pdf_import_rows: {
        Row: {
          break_end: string | null;
          break_minutes: number | null;
          break_start: string | null;
          business_id: string;
          confidence: number;
          created_at: string;
          created_shift_id: string | null;
          edited_at: string | null;
          edited_by: string | null;
          end_time: string | null;
          extracted_name: string | null;
          id: string;
          import_id: string;
          location_id: string;
          match_candidates: NonNullable<Json>;
          matched_membership_id: string | null;
          metadata: NonNullable<Json>;
          page: number;
          review_status: Database['public']['Enums']['import_row_status'];
          row_index: number;
          shift_date: string | null;
          source_text: string | null;
          start_time: string | null;
          updated_at: string;
          validation_errors: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          break_end?: string | null;
          break_minutes?: number | null;
          break_start?: string | null;
          business_id: string;
          confidence: number;
          created_at?: string;
          created_shift_id?: string | null;
          edited_at?: string | null;
          edited_by?: string | null;
          end_time?: string | null;
          extracted_name?: string | null;
          id?: string;
          import_id: string;
          location_id: string;
          match_candidates?: NonNullable<Json>;
          matched_membership_id?: string | null;
          metadata?: NonNullable<Json>;
          page?: number;
          review_status?: Database['public']['Enums']['import_row_status'];
          row_index: number;
          shift_date?: string | null;
          source_text?: string | null;
          start_time?: string | null;
          updated_at?: string;
          validation_errors?: NonNullable<Json>;
        };
        Update: {
          break_end?: string | null;
          break_minutes?: number | null;
          break_start?: string | null;
          business_id?: string;
          confidence?: number;
          created_at?: string;
          created_shift_id?: string | null;
          edited_at?: string | null;
          edited_by?: string | null;
          end_time?: string | null;
          extracted_name?: string | null;
          id?: string;
          import_id?: string;
          location_id?: string;
          match_candidates?: NonNullable<Json>;
          matched_membership_id?: string | null;
          metadata?: NonNullable<Json>;
          page?: number;
          review_status?: Database['public']['Enums']['import_row_status'];
          row_index?: number;
          shift_date?: string | null;
          source_text?: string | null;
          start_time?: string | null;
          updated_at?: string;
          validation_errors?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'pdf_import_rows_created_shift_id_fkey';
            columns: ['created_shift_id'];
            isOneToOne: true;
            referencedRelation: 'shifts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'pdf_import_rows_edited_by_fkey';
            columns: ['edited_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'pdf_import_rows_import_fkey';
            columns: ['import_id', 'business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'pdf_imports';
            referencedColumns: ['id', 'business_id', 'location_id'];
          },
          {
            foreignKeyName: 'pdf_import_rows_membership_fkey';
            columns: ['business_id', 'matched_membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['business_id', 'id'];
          },
        ];
      };
      pdf_imports: {
        Row: {
          business_id: string;
          confidence: number | null;
          confirmed_by: string | null;
          created_at: string;
          error_details: Json | null;
          extraction_method: string | null;
          extraction_result: Json | null;
          file_deleted_at: string | null;
          file_sha256: string | null;
          file_size_bytes: number | null;
          id: string;
          imported_at: string | null;
          location_id: string;
          original_filename: string | null;
          page_count: number | null;
          processed_at: string | null;
          retain_until: string | null;
          schedule_id: string | null;
          status: Database['public']['Enums']['pdf_import_status'];
          storage_path: string;
          updated_at: string;
          uploaded_by: string | null;
          week_start: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          confidence?: number | null;
          confirmed_by?: string | null;
          created_at?: string;
          error_details?: Json | null;
          extraction_method?: string | null;
          extraction_result?: Json | null;
          file_deleted_at?: string | null;
          file_sha256?: string | null;
          file_size_bytes?: number | null;
          id?: string;
          imported_at?: string | null;
          location_id: string;
          original_filename?: string | null;
          page_count?: number | null;
          processed_at?: string | null;
          retain_until?: string | null;
          schedule_id?: string | null;
          status?: Database['public']['Enums']['pdf_import_status'];
          storage_path: string;
          updated_at?: string;
          uploaded_by?: string | null;
          week_start?: string | null;
        };
        Update: {
          business_id?: string;
          confidence?: number | null;
          confirmed_by?: string | null;
          created_at?: string;
          error_details?: Json | null;
          extraction_method?: string | null;
          extraction_result?: Json | null;
          file_deleted_at?: string | null;
          file_sha256?: string | null;
          file_size_bytes?: number | null;
          id?: string;
          imported_at?: string | null;
          location_id?: string;
          original_filename?: string | null;
          page_count?: number | null;
          processed_at?: string | null;
          retain_until?: string | null;
          schedule_id?: string | null;
          status?: Database['public']['Enums']['pdf_import_status'];
          storage_path?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          week_start?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'pdf_imports_confirmed_by_fkey';
            columns: ['confirmed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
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
      profile_change_requests: {
        Row: {
          business_id: string;
          created_at: string;
          field: string;
          id: string;
          membership_id: string;
          reason: string | null;
          requested_by: string | null;
          requested_value: string;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database['public']['Enums']['change_request_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          field: string;
          id?: string;
          membership_id: string;
          reason?: string | null;
          requested_by?: string | null;
          requested_value: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database['public']['Enums']['change_request_status'];
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          field?: string;
          id?: string;
          membership_id?: string;
          reason?: string | null;
          requested_by?: string | null;
          requested_value?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database['public']['Enums']['change_request_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profile_change_requests_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'profile_change_requests_membership_fkey';
            columns: ['business_id', 'membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'profile_change_requests_requested_by_fkey';
            columns: ['requested_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'profile_change_requests_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          preferred_locale: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id: string;
          preferred_locale?: string;
          updated_at?: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          preferred_locale?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_deliveries: {
        Row: {
          created_at: string;
          device_id: string | null;
          error: string | null;
          id: number;
          notification_id: string;
          receipt_checked_at: string | null;
          receipt_error: string | null;
          sent_at: string | null;
          status: string;
          ticket_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          device_id?: string | null;
          error?: string | null;
          id?: never;
          notification_id: string;
          receipt_checked_at?: string | null;
          receipt_error?: string | null;
          sent_at?: string | null;
          status?: string;
          ticket_id?: string | null;
        };
        Update: {
          created_at?: string;
          device_id?: string | null;
          error?: string | null;
          id?: never;
          notification_id?: string;
          receipt_checked_at?: string | null;
          receipt_error?: string | null;
          sent_at?: string | null;
          status?: string;
          ticket_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'push_deliveries_device_id_fkey';
            columns: ['device_id'];
            isOneToOne: false;
            referencedRelation: 'push_devices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'push_deliveries_notification_id_fkey';
            columns: ['notification_id'];
            isOneToOne: false;
            referencedRelation: 'notifications';
            referencedColumns: ['id'];
          },
        ];
      };
      push_devices: {
        Row: {
          app_version: string | null;
          created_at: string;
          expo_push_token: string;
          id: string;
          installation_id: string;
          last_registered_at: string;
          platform: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          app_version?: string | null;
          created_at?: string;
          expo_push_token: string;
          id?: string;
          installation_id: string;
          last_registered_at?: string;
          platform: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          app_version?: string | null;
          created_at?: string;
          expo_push_token?: string;
          id?: string;
          installation_id?: string;
          last_registered_at?: string;
          platform?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_devices_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      roster_name_aliases: {
        Row: {
          alias: string;
          business_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          ignored: boolean;
          location_id: string;
          membership_id: string | null;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          alias: string;
          business_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          ignored?: boolean;
          location_id: string;
          membership_id?: string | null;
          source?: string;
        };
        Update: {
          alias?: string;
          business_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          ignored?: boolean;
          location_id?: string;
          membership_id?: string | null;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'roster_name_aliases_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'roster_name_aliases_location_fkey';
            columns: ['business_id', 'location_id'];
            isOneToOne: false;
            referencedRelation: 'locations';
            referencedColumns: ['business_id', 'id'];
          },
          {
            foreignKeyName: 'roster_name_aliases_membership_fkey';
            columns: ['business_id', 'membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['business_id', 'id'];
          },
        ];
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
      accept_invitation: { Args: { p_full_name?: string; p_token: string }; Returns: string };
      cancel_change_request: { Args: { p_request_id: string }; Returns: undefined };
      claim_push_batch: {
        Args: { p_limit?: number };
        Returns: {
          delivery_id: number;
          expo_push_token: string;
          locale: string;
          notification_id: string;
          notification_type: Database['public']['Enums']['notification_type'];
        }[];
      };
      complete_push_batch: { Args: { p_results: Json }; Returns: undefined };
      confirm_pdf_import: {
        Args: { p_allow_published?: boolean; p_import_id: string };
        Returns: Json;
      };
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
      create_calendar_feed: { Args: Record<PropertyKey, never>; Returns: string };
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
      create_link_invitation: {
        Args: { p_business_id: string; p_location_id?: string };
        Returns: {
          expires_at: string;
          invitation_id: string;
          token: string;
        }[];
      };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      enqueue_shift_reminders: { Args: { p_now?: string }; Returns: number };
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json };
      get_business_usage: {
        Args: { p_business_id: string };
        Returns: {
          audit_logs: number;
          locations: number;
          members: number;
          notifications: number;
          pdf_imports: number;
          schedules: number;
          shifts: number;
          storage_bytes: number;
          storage_objects: number;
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
      get_my_shift_overlaps: {
        Args: { p_business_id: string; p_from: string; p_to: string };
        Returns: {
          full_name: string;
          membership_id: string;
          overlap_ends_at: string;
          overlap_starts_at: string;
          shift_id: string;
        }[];
      };
      get_team_status: { Args: { p_business_id: string }; Returns: Json };
      list_orphaned_avatars: { Args: { p_limit?: number }; Returns: string[] };
      mark_pdf_import_file_deleted: { Args: { p_import_id: string }; Returns: undefined };
      pending_push_receipts: {
        Args: { p_limit?: number };
        Returns: {
          ticket_id: string;
        }[];
      };
      preview_invitation: {
        Args: { p_token: string };
        Returns: {
          business_name: string;
          email: string;
          expires_at: string;
          kind: Database['public']['Enums']['invitation_kind'];
          location_name: string;
          role: Database['public']['Enums']['membership_role'];
          state: string;
        }[];
      };
      prune_push_data: { Args: Record<PropertyKey, never>; Returns: undefined };
      publish_schedule: { Args: { p_schedule_id: string }; Returns: string };
      record_push_receipts: { Args: { p_results: Json }; Returns: undefined };
      register_push_device: {
        Args: {
          p_app_version?: string;
          p_expo_push_token: string;
          p_installation_id: string;
          p_platform: string;
        };
        Returns: undefined;
      };
      review_change_request: {
        Args: { p_approve: boolean; p_note?: string; p_request_id: string };
        Returns: undefined;
      };
      revoke_calendar_feed: { Args: Record<PropertyKey, never>; Returns: undefined };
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
      set_member_display_name: {
        Args: { p_full_name: string; p_membership_id: string };
        Returns: undefined;
      };
      set_my_avatar: { Args: { p_path: string }; Returns: string };
      submit_change_request: {
        Args: { p_field: string; p_reason?: string; p_requested_value: string };
        Returns: string;
      };
      unregister_push_device: { Args: { p_installation_id: string }; Returns: undefined };
      unschedule_pdf_import_row: { Args: { p_row_id: string }; Returns: string };
      update_my_display_name: { Args: { p_full_name: string }; Returns: undefined };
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
      change_request_status: 'pending' | 'approved' | 'rejected' | 'cancelled';
      employment_type: 'full_time' | 'part_time' | 'marginal' | 'apprentice' | 'other';
      import_row_status: 'pending' | 'approved' | 'rejected' | 'imported';
      invitation_kind: 'email' | 'link';
      invitation_status: 'pending' | 'accepted' | 'revoked';
      membership_role: 'owner' | 'manager' | 'employee';
      membership_status: 'active' | 'inactive';
      notification_type:
        | 'schedule_published'
        | 'shift_updated'
        | 'invitation'
        | 'import_completed'
        | 'import_failed'
        | 'general'
        | 'shift_cancelled'
        | 'shift_reminder';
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
      change_request_status: ['pending', 'approved', 'rejected', 'cancelled'],
      employment_type: ['full_time', 'part_time', 'marginal', 'apprentice', 'other'],
      import_row_status: ['pending', 'approved', 'rejected', 'imported'],
      invitation_kind: ['email', 'link'],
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
        'shift_cancelled',
        'shift_reminder',
      ],
      pdf_import_status: ['uploaded', 'processing', 'needs_review', 'completed', 'failed'],
      schedule_status: ['draft', 'published', 'archived'],
      shift_status: ['scheduled', 'cancelled'],
    },
  },
} as const;
