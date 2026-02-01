export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      chat_messages: {
        Row: {
          content: string
          created_at: string | null
          id: string
          is_read: boolean | null
          room_id: string | null
          sender_id: string
        }
        Insert: {
          content: string
          created_at?: string | null
          id?: string
          is_read?: boolean | null
          room_id?: string | null
          sender_id: string
        }
        Update: {
          content?: string
          created_at?: string | null
          id?: string
          is_read?: boolean | null
          room_id?: string | null
          sender_id?: string
        }
        Relationships: []
      }
      chat_rooms: {
        Row: {
          created_at: string | null
          id: string
          participant1_id: string
          participant2_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          participant1_id: string
          participant2_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          participant1_id?: string
          participant2_id?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          cleaning_completed_at: string | null
          cleaning_started_at: string | null
          cleaning_type: string
          created_at: string
          date: string
          description: string
          duration: string
          id: string
          location: string
          price: number
          status: Database["public"]["Enums"]["job_status"] | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          cleaning_completed_at?: string | null
          cleaning_started_at?: string | null
          cleaning_type?: string
          created_at?: string
          date: string
          description: string
          duration: string
          id?: string
          location: string
          price: number
          status?: Database["public"]["Enums"]["job_status"] | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cleaning_completed_at?: string | null
          cleaning_started_at?: string | null
          cleaning_type?: string
          created_at?: string
          date?: string
          description?: string
          duration?: string
          id?: string
          location?: string
          price?: number
          status?: Database["public"]["Enums"]["job_status"] | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_jobs_user_id"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_applications: {
        Row: {
          applicant_id: string
          bid_amount: number | null
          created_at: string | null
          id: string
          introduction: string | null
          job_id: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          applicant_id: string
          bid_amount?: number | null
          created_at?: string | null
          id?: string
          introduction?: string | null
          job_id?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          applicant_id?: string
          bid_amount?: number | null
          created_at?: string | null
          id?: string
          introduction?: string | null
          job_id?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_job_applications_job_id"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_profiles_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_images: {
        Row: {
          created_at: string
          id: string
          image_url: string
          job_id: string
          type: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url: string
          job_id: string
          type?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string
          job_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_images_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_completion_messages: {
        Row: {
          id: string
          job_id: string
          message: string | null
          created_at: string
        }
        Insert: {
          id?: string
          job_id: string
          message?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          job_id?: string
          message?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_completion_messages_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      cleaner_ratings: {
        Row: {
          id: string
          job_id: string
          cleaner_id: string
          rating: number
          comment: string | null
          created_at: string
        }
        Insert: {
          id?: string
          job_id: string
          cleaner_id: string
          rating: number
          comment?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          job_id?: string
          cleaner_id?: string
          rating?: number
          comment?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cleaner_ratings_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          business_registration_number: string | null
          is_business_verified: boolean | null
          cleaning_experience: string | null
          created_at: string
          display_name: string | null
          email: string
          id: string
          name: string
          phone: string
          updated_at: string
          user_type: string | null
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          business_registration_number?: string | null
          is_business_verified?: boolean | null
          cleaning_experience?: string | null
          created_at?: string
          display_name?: string | null
          email: string
          id: string
          name: string
          phone: string
          updated_at?: string
          user_type?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          business_registration_number?: string | null
          is_business_verified?: boolean | null
          cleaning_experience?: string | null
          created_at?: string
          display_name?: string | null
          email?: string
          id?: string
          name?: string
          phone?: string
          updated_at?: string
          user_type?: string | null
        }
        Relationships: []
      }
      regions: {
        Row: {
          city: string
          created_at: string
          id: string
          province: string
        }
        Insert: {
          city: string
          created_at?: string
          id?: string
          province: string
        }
        Update: {
          city?: string
          created_at?: string
          id?: string
          province?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_user_memos: {
        Row: {
          id: string
          admin_id: string
          target_user_id: string
          memo: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          admin_id: string
          target_user_id: string
          memo: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          admin_id?: string
          target_user_id?: string
          memo?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_admin: {
        Args: { user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      job_status:
        | "registered"
        | "in_progress"
        | "completed"
        | "cleaning_started"
        | "bid_started"
        | "bid_completed"
        | "cleaning_completed"
        | "bid_suspended"
      user_role: "admin" | "user" | "cleaner"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type TablesInsert<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Insert']
export type Enums<T extends keyof Database['public']['Enums']> = Database['public']['Enums'][T]
