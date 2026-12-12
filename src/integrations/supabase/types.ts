export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17";
  };
  public: {
    Tables: {
      _backup_20260922_follows: {
        Row: {
          created_at: string | null;
          follower_id: string | null;
          following_id: string | null;
        };
        Insert: {
          created_at?: string | null;
          follower_id?: string | null;
          following_id?: string | null;
        };
        Update: {
          created_at?: string | null;
          follower_id?: string | null;
          following_id?: string | null;
        };
        Relationships: [];
      };
      _backup_20260922_notifications: {
        Row: {
          actor_id: string | null;
          created_at: string | null;
          id: string | null;
          kind: string | null;
          note_id: string | null;
          post_id: string | null;
          preview: string | null;
          read: boolean | null;
          user_id: string | null;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string | null;
          id?: string | null;
          kind?: string | null;
          note_id?: string | null;
          post_id?: string | null;
          preview?: string | null;
          read?: boolean | null;
          user_id?: string | null;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string | null;
          id?: string | null;
          kind?: string | null;
          note_id?: string | null;
          post_id?: string | null;
          preview?: string | null;
          read?: boolean | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      _backup_20260922_post_reactions: {
        Row: {
          created_at: string | null;
          post_id: string | null;
          user_id: string | null;
          value: number | null;
        };
        Insert: {
          created_at?: string | null;
          post_id?: string | null;
          user_id?: string | null;
          value?: number | null;
        };
        Update: {
          created_at?: string | null;
          post_id?: string | null;
          user_id?: string | null;
          value?: number | null;
        };
        Relationships: [];
      };
      _backup_20260922_posts: {
        Row: {
          author_id: string | null;
          category_id: string | null;
          content: string | null;
          cover_image_ai: boolean | null;
          cover_image_url: string | null;
          created_at: string | null;
          embedding: string | null;
          excerpt: string | null;
          id: string | null;
          is_private: boolean | null;
          published: boolean | null;
          published_at: string | null;
          slug: string | null;
          title: string | null;
          updated_at: string | null;
        };
        Insert: {
          author_id?: string | null;
          category_id?: string | null;
          content?: string | null;
          cover_image_ai?: boolean | null;
          cover_image_url?: string | null;
          created_at?: string | null;
          embedding?: string | null;
          excerpt?: string | null;
          id?: string | null;
          is_private?: boolean | null;
          published?: boolean | null;
          published_at?: string | null;
          slug?: string | null;
          title?: string | null;
          updated_at?: string | null;
        };
        Update: {
          author_id?: string | null;
          category_id?: string | null;
          content?: string | null;
          cover_image_ai?: boolean | null;
          cover_image_url?: string | null;
          created_at?: string | null;
          embedding?: string | null;
          excerpt?: string | null;
          id?: string | null;
          is_private?: boolean | null;
          published?: boolean | null;
          published_at?: string | null;
          slug?: string | null;
          title?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      auth_otp_aliases: {
        Row: {
          action_type: string;
          attempt_count: number;
          created_at: string;
          email: string;
          expires_at: string;
          full_token: string;
          id: string;
          short_token: string;
          used_at: string | null;
        };
        Insert: {
          action_type?: string;
          attempt_count?: number;
          created_at?: string;
          email: string;
          expires_at: string;
          full_token: string;
          id?: string;
          short_token: string;
          used_at?: string | null;
        };
        Update: {
          action_type?: string;
          attempt_count?: number;
          created_at?: string;
          email?: string;
          expires_at?: string;
          full_token?: string;
          id?: string;
          short_token?: string;
          used_at?: string | null;
        };
        Relationships: [];
      };
      auth_request_log: {
        Row: {
          action: string;
          created_at: string;
          email: string;
          id: string;
        };
        Insert: {
          action: string;
          created_at?: string;
          email: string;
          id?: string;
        };
        Update: {
          action?: string;
          created_at?: string;
          email?: string;
          id?: string;
        };
        Relationships: [];
      };
      bookmarks: {
        Row: {
          created_at: string;
          id: string;
          note_id: string | null;
          post_id: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          note_id?: string | null;
          post_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          note_id?: string | null;
          post_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmarks_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmarks_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      call_signals: {
        Row: {
          call_id: string;
          created_at: string;
          id: number;
          kind: string;
          payload: Json;
          recipient: string;
          sender: string;
        };
        Insert: {
          call_id: string;
          created_at?: string;
          id?: never;
          kind: string;
          payload?: Json;
          recipient: string;
          sender: string;
        };
        Update: {
          call_id?: string;
          created_at?: string;
          id?: never;
          kind?: string;
          payload?: Json;
          recipient?: string;
          sender?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          slug: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          slug: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      comment_reactions: {
        Row: {
          comment_id: string;
          created_at: string;
          user_id: string;
          value: number;
        };
        Insert: {
          comment_id: string;
          created_at?: string;
          user_id: string;
          value: number;
        };
        Update: {
          comment_id?: string;
          created_at?: string;
          user_id?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "comment_reactions_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          author_id: string;
          content: string;
          created_at: string;
          id: string;
          is_hidden: boolean;
          moderation_request_id: number | null;
          moderation_score: number | null;
          moderation_state: string;
          parent_id: string | null;
          post_id: string;
          updated_at: string;
        };
        Insert: {
          author_id: string;
          content: string;
          created_at?: string;
          id?: string;
          is_hidden?: boolean;
          moderation_request_id?: number | null;
          moderation_score?: number | null;
          moderation_state?: string;
          parent_id?: string | null;
          post_id: string;
          updated_at?: string;
        };
        Update: {
          author_id?: string;
          content?: string;
          created_at?: string;
          id?: string;
          is_hidden?: boolean;
          moderation_request_id?: number | null;
          moderation_score?: number | null;
          moderation_state?: string;
          parent_id?: string | null;
          post_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      conversation_participants: {
        Row: {
          conversation_id: string;
          joined_at: string;
          user_id: string;
        };
        Insert: {
          conversation_id: string;
          joined_at?: string;
          user_id: string;
        };
        Update: {
          conversation_id?: string;
          joined_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          last_message_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          last_message_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          last_message_at?: string;
        };
        Relationships: [];
      };
      direct_messages: {
        Row: {
          attachment_iv: string | null;
          attachment_kind: string | null;
          attachment_mime: string | null;
          attachment_name: string | null;
          attachment_path: string | null;
          attachment_size: number | null;
          ciphertext: string;
          created_at: string;
          deleted_at: string | null;
          deleted_for: string[];
          e2ee: boolean;
          id: string;
          iv: string;
          read_at: string | null;
          recipient_id: string;
          sender_id: string;
          updated_at: string;
        };
        Insert: {
          attachment_iv?: string | null;
          attachment_kind?: string | null;
          attachment_mime?: string | null;
          attachment_name?: string | null;
          attachment_path?: string | null;
          attachment_size?: number | null;
          ciphertext: string;
          created_at?: string;
          deleted_at?: string | null;
          deleted_for?: string[];
          e2ee?: boolean;
          id?: string;
          iv: string;
          read_at?: string | null;
          recipient_id: string;
          sender_id: string;
          updated_at?: string;
        };
        Update: {
          attachment_iv?: string | null;
          attachment_kind?: string | null;
          attachment_mime?: string | null;
          attachment_name?: string | null;
          attachment_path?: string | null;
          attachment_size?: number | null;
          ciphertext?: string;
          created_at?: string;
          deleted_at?: string | null;
          deleted_for?: string[];
          e2ee?: boolean;
          id?: string;
          iv?: string;
          read_at?: string | null;
          recipient_id?: string;
          sender_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      dm_public_keys: {
        Row: {
          created_at: string;
          key_version: number;
          public_key: Json;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          key_version?: number;
          public_key: Json;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          key_version?: number;
          public_key?: Json;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      drive_files: {
        Row: {
          created_at: string;
          drive_file_id: string;
          id: string;
          mime: string;
          owner_id: string | null;
          server_encrypted: boolean;
          size_bytes: number;
          source_bucket: string | null;
          source_path: string | null;
          visibility: string;
        };
        Insert: {
          created_at?: string;
          drive_file_id: string;
          id?: string;
          mime: string;
          owner_id?: string | null;
          server_encrypted?: boolean;
          size_bytes: number;
          source_bucket?: string | null;
          source_path?: string | null;
          visibility?: string;
        };
        Update: {
          created_at?: string;
          drive_file_id?: string;
          id?: string;
          mime?: string;
          owner_id?: string | null;
          server_encrypted?: boolean;
          size_bytes?: number;
          source_bucket?: string | null;
          source_path?: string | null;
          visibility?: string;
        };
        Relationships: [];
      };
      drive_upload_log: {
        Row: {
          created_at: string;
          id: number;
          size_bytes: number;
        };
        Insert: {
          created_at?: string;
          id?: number;
          size_bytes: number;
        };
        Update: {
          created_at?: string;
          id?: number;
          size_bytes?: number;
        };
        Relationships: [];
      };
      edge_fn_usage: {
        Row: {
          created_at: string;
          fn: string;
          id: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          fn: string;
          id?: never;
          user_id: string;
        };
        Update: {
          created_at?: string;
          fn?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      email_logs: {
        Row: {
          body: string | null;
          created_at: string;
          error: string | null;
          id: string;
          recipient_email: string;
          sent_at: string | null;
          status: string;
          subject: string;
        };
        Insert: {
          body?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          recipient_email: string;
          sent_at?: string | null;
          status?: string;
          subject: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          recipient_email?: string;
          sent_at?: string | null;
          status?: string;
          subject?: string;
        };
        Relationships: [];
      };
      email_send_log: {
        Row: {
          created_at: string;
          error_message: string | null;
          id: string;
          message_id: string | null;
          metadata: Json | null;
          recipient_email: string;
          status: string;
          template_name: string;
        };
        Insert: {
          created_at?: string;
          error_message?: string | null;
          id?: string;
          message_id?: string | null;
          metadata?: Json | null;
          recipient_email: string;
          status: string;
          template_name: string;
        };
        Update: {
          created_at?: string;
          error_message?: string | null;
          id?: string;
          message_id?: string | null;
          metadata?: Json | null;
          recipient_email?: string;
          status?: string;
          template_name?: string;
        };
        Relationships: [];
      };
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number;
          batch_size: number;
          id: number;
          retry_after_until: string | null;
          send_delay_ms: number;
          transactional_email_ttl_minutes: number;
          updated_at: string;
        };
        Insert: {
          auth_email_ttl_minutes?: number;
          batch_size?: number;
          id?: number;
          retry_after_until?: string | null;
          send_delay_ms?: number;
          transactional_email_ttl_minutes?: number;
          updated_at?: string;
        };
        Update: {
          auth_email_ttl_minutes?: number;
          batch_size?: number;
          id?: number;
          retry_after_until?: string | null;
          send_delay_ms?: number;
          transactional_email_ttl_minutes?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      email_unsubscribe_tokens: {
        Row: {
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          token: string;
          used_at: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          token: string;
          used_at?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          token?: string;
          used_at?: string | null;
        };
        Relationships: [];
      };
      email_unsubscribes: {
        Row: {
          created_at: string;
          email: string;
          reason: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          reason?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          reason?: string | null;
        };
        Relationships: [];
      };
      follows: {
        Row: {
          created_at: string;
          follower_id: string;
          following_id: string;
        };
        Insert: {
          created_at?: string;
          follower_id: string;
          following_id: string;
        };
        Update: {
          created_at?: string;
          follower_id?: string;
          following_id?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          content: string;
          conversation_id: string;
          created_at: string;
          id: string;
          read_at: string | null;
          sender_id: string;
        };
        Insert: {
          content: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          read_at?: string | null;
          sender_id: string;
        };
        Update: {
          content?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          read_at?: string | null;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      moderation_feedback: {
        Row: {
          comment_id: string | null;
          created_at: string;
          expected_label: string;
          feedback_kind: string;
          id: number;
          model_score: number | null;
          model_state: string | null;
          reported_by: string | null;
          source: string;
          status: string;
          text: string;
        };
        Insert: {
          comment_id?: string | null;
          created_at?: string;
          expected_label: string;
          feedback_kind: string;
          id?: never;
          model_score?: number | null;
          model_state?: string | null;
          reported_by?: string | null;
          source?: string;
          status?: string;
          text: string;
        };
        Update: {
          comment_id?: string | null;
          created_at?: string;
          expected_label?: string;
          feedback_kind?: string;
          id?: never;
          model_score?: number | null;
          model_state?: string | null;
          reported_by?: string | null;
          source?: string;
          status?: string;
          text?: string;
        };
        Relationships: [
          {
            foreignKeyName: "moderation_feedback_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
        ];
      };
      moderation_log: {
        Row: {
          action: string;
          admin_id: string | null;
          created_at: string;
          id: string;
          reason: string | null;
          target_id: string | null;
          target_type: string;
        };
        Insert: {
          action: string;
          admin_id?: string | null;
          created_at?: string;
          id?: string;
          reason?: string | null;
          target_id?: string | null;
          target_type: string;
        };
        Update: {
          action?: string;
          admin_id?: string | null;
          created_at?: string;
          id?: string;
          reason?: string | null;
          target_id?: string | null;
          target_type?: string;
        };
        Relationships: [];
      };
      note_likes: {
        Row: {
          created_at: string;
          note_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          note_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          note_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "note_likes_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
        ];
      };
      notes: {
        Row: {
          author_id: string;
          body: string;
          category_id: string | null;
          content: string | null;
          created_at: string;
          id: string;
          image_urls: string[];
          is_private: boolean;
          parent_id: string | null;
          promoted_post_id: string | null;
          updated_at: string;
        };
        Insert: {
          author_id: string;
          body: string;
          category_id?: string | null;
          content?: string | null;
          created_at?: string;
          id?: string;
          image_urls?: string[];
          is_private?: boolean;
          parent_id?: string | null;
          promoted_post_id?: string | null;
          updated_at?: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          category_id?: string | null;
          content?: string | null;
          created_at?: string;
          id?: string;
          image_urls?: string[];
          is_private?: boolean;
          parent_id?: string | null;
          promoted_post_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notes_promoted_post_id_fkey";
            columns: ["promoted_post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor_id: string;
          created_at: string;
          id: string;
          kind: string;
          note_id: string | null;
          post_id: string | null;
          preview: string | null;
          read: boolean;
          user_id: string;
        };
        Insert: {
          actor_id: string;
          created_at?: string;
          id?: string;
          kind: string;
          note_id?: string | null;
          post_id?: string | null;
          preview?: string | null;
          read?: boolean;
          user_id: string;
        };
        Update: {
          actor_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          note_id?: string | null;
          post_id?: string | null;
          preview?: string | null;
          read?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_options: {
        Row: {
          created_at: string;
          id: string;
          label: string;
          note_id: string;
          position: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          label: string;
          note_id: string;
          position?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          label?: string;
          note_id?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "poll_options_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
        ];
      };
      poll_votes: {
        Row: {
          created_at: string;
          id: string;
          note_id: string;
          option_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          note_id: string;
          option_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          note_id?: string;
          option_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "poll_votes_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "poll_votes_option_id_fkey";
            columns: ["option_id"];
            isOneToOne: false;
            referencedRelation: "poll_options";
            referencedColumns: ["id"];
          },
        ];
      };
      post_reactions: {
        Row: {
          created_at: string;
          post_id: string;
          user_id: string;
          value: number;
        };
        Insert: {
          created_at?: string;
          post_id: string;
          user_id: string;
          value: number;
        };
        Update: {
          created_at?: string;
          post_id?: string;
          user_id?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "post_reactions_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      post_tags: {
        Row: {
          post_id: string;
          tag_id: string;
        };
        Insert: {
          post_id: string;
          tag_id: string;
        };
        Update: {
          post_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "post_tags_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "post_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      posts: {
        Row: {
          ai_metadata: Json | null;
          ai_moderation_score: number | null;
          audience_level: string | null;
          author_id: string;
          category_id: string | null;
          content: string;
          cover_image_ai: boolean;
          cover_image_url: string | null;
          created_at: string;
          embedding: string | null;
          excerpt: string | null;
          id: string;
          is_private: boolean;
          moderation_locked: boolean;
          moderation_reason: string | null;
          published: boolean;
          published_at: string | null;
          reading_minutes: number | null;
          seo_description: string | null;
          seo_keywords: string[];
          slug: string;
          tech_entities: string[];
          title: string;
          updated_at: string;
        };
        Insert: {
          ai_metadata?: Json | null;
          ai_moderation_score?: number | null;
          audience_level?: string | null;
          author_id: string;
          category_id?: string | null;
          content: string;
          cover_image_ai?: boolean;
          cover_image_url?: string | null;
          created_at?: string;
          embedding?: string | null;
          excerpt?: string | null;
          id?: string;
          is_private?: boolean;
          moderation_locked?: boolean;
          moderation_reason?: string | null;
          published?: boolean;
          published_at?: string | null;
          reading_minutes?: number | null;
          seo_description?: string | null;
          seo_keywords?: string[];
          slug: string;
          tech_entities?: string[];
          title: string;
          updated_at?: string;
        };
        Update: {
          ai_metadata?: Json | null;
          ai_moderation_score?: number | null;
          audience_level?: string | null;
          author_id?: string;
          category_id?: string | null;
          content?: string;
          cover_image_ai?: boolean;
          cover_image_url?: string | null;
          created_at?: string;
          embedding?: string | null;
          excerpt?: string | null;
          id?: string;
          is_private?: boolean;
          moderation_locked?: boolean;
          moderation_reason?: string | null;
          published?: boolean;
          published_at?: string | null;
          reading_minutes?: number | null;
          seo_description?: string | null;
          seo_keywords?: string[];
          slug?: string;
          tech_entities?: string[];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "posts_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          age_restricted: boolean;
          avatar_url: string | null;
          bio: string | null;
          created_at: string;
          display_name: string | null;
          id: string;
          updated_at: string;
          username: string | null;
          verified: boolean;
        };
        Insert: {
          age_restricted?: boolean;
          avatar_url?: string | null;
          bio?: string | null;
          created_at?: string;
          display_name?: string | null;
          id: string;
          updated_at?: string;
          username?: string | null;
          verified?: boolean;
        };
        Update: {
          age_restricted?: boolean;
          avatar_url?: string | null;
          bio?: string | null;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          updated_at?: string;
          username?: string | null;
          verified?: boolean;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          p256dh: string;
          updated_at: string;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          p256dh: string;
          updated_at?: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          p256dh?: string;
          updated_at?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          reason: string;
          reporter_id: string;
          status: string;
          target_id: string | null;
          target_type: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          reason: string;
          reporter_id: string;
          status?: string;
          target_id?: string | null;
          target_type: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          reason?: string;
          reporter_id?: string;
          status?: string;
          target_id?: string | null;
          target_type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      reposts: {
        Row: {
          created_at: string;
          id: string;
          note_id: string | null;
          post_id: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          note_id?: string | null;
          post_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          note_id?: string | null;
          post_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reposts_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reposts_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      server_rate_log: {
        Row: {
          bucket: string;
          created_at: string;
          id: number;
          key: string;
        };
        Insert: {
          bucket: string;
          created_at?: string;
          id?: never;
          key: string;
        };
        Update: {
          bucket?: string;
          created_at?: string;
          id?: never;
          key?: string;
        };
        Relationships: [];
      };
      support_ticket_replies: {
        Row: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          is_admin: boolean;
          ticket_id: string;
        };
        Insert: {
          author_id: string;
          body: string;
          created_at?: string;
          id?: string;
          is_admin?: boolean;
          ticket_id: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          is_admin?: boolean;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_replies_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          author_id: string;
          body: string;
          category: Database["public"]["Enums"]["ticket_category"];
          created_at: string;
          id: string;
          is_public: boolean;
          status: Database["public"]["Enums"]["ticket_status"];
          title: string;
          updated_at: string;
        };
        Insert: {
          author_id: string;
          body: string;
          category?: Database["public"]["Enums"]["ticket_category"];
          created_at?: string;
          id?: string;
          is_public?: boolean;
          status?: Database["public"]["Enums"]["ticket_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          category?: Database["public"]["Enums"]["ticket_category"];
          created_at?: string;
          id?: string;
          is_public?: boolean;
          status?: Database["public"]["Enums"]["ticket_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      suppressed_emails: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          metadata: Json | null;
          reason: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          metadata?: Json | null;
          reason: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          metadata?: Json | null;
          reason?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          slug: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      transactional_send_log: {
        Row: {
          created_at: string;
          id: number;
          recipient: string;
          template: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: never;
          recipient: string;
          template: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          recipient?: string;
          template?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
          id: string;
        };
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
          id?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
          id?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      user_sanctions: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          lifted_at: string | null;
          reason: string | null;
          type: Database["public"]["Enums"]["sanction_type"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          lifted_at?: string | null;
          reason?: string | null;
          type: Database["public"]["Enums"]["sanction_type"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          lifted_at?: string | null;
          reason?: string | null;
          type?: Database["public"]["Enums"]["sanction_type"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      comments_moderation_sweep: { Args: never; Returns: undefined };
      delete_email: {
        Args: { message_id: number; queue_name: string };
        Returns: boolean;
      };
      enqueue_email: {
        Args: { payload: Json; queue_name: string };
        Returns: number;
      };
      get_current_uid: { Args: never; Returns: string };
      get_dm_conversations: {
        Args: never;
        Returns: {
          last_at: string;
          last_ciphertext: string;
          last_deleted_at: string;
          last_e2ee: boolean;
          last_iv: string;
          partner_id: string;
          unread: number;
        }[];
      };
      get_feed_for_user:
        | {
            Args: { p_limit?: number };
            Returns: {
              author_id: string;
              category_name: string;
              category_slug: string;
              cover_image_ai: boolean;
              cover_image_url: string;
              created_at: string;
              excerpt: string;
              id: string;
              my_reaction: number;
              published_at: string;
              slug: string;
              title: string;
            }[];
          }
        | {
            Args: { p_limit?: number; p_user_id?: string };
            Returns: {
              author_id: string;
              category_name: string;
              category_slug: string;
              cover_image_ai: boolean;
              cover_image_url: string;
              created_at: string;
              excerpt: string;
              id: string;
              my_reaction: number;
              published_at: string;
              slug: string;
              title: string;
            }[];
          };
      get_note_counts: {
        Args: { p_ids: string[] };
        Returns: {
          like_count: number;
          note_id: string;
          reply_count: number;
          repost_count: number;
        }[];
      };
      get_post_comment_counts: {
        Args: { p_ids: string[] };
        Returns: {
          comment_count: number;
          post_id: string;
        }[];
      };
      get_recommended_posts: {
        Args: { p_limit?: number; p_user_id: string };
        Returns: {
          author_id: string;
          category_id: string;
          content: string;
          cover_image_url: string;
          created_at: string;
          excerpt: string;
          id: string;
          is_private: boolean;
          published_at: string;
          similarity: number;
          slug: string;
          title: string;
        }[];
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_mutual_follow: {
        Args: { user_a: string; user_b: string };
        Returns: boolean;
      };
      is_user_banned: { Args: { _user_id: string }; Returns: boolean };
      move_to_dlq: {
        Args: {
          dlq_name: string;
          message_id: number;
          payload: Json;
          source_queue: string;
        };
        Returns: number;
      };
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number };
        Returns: {
          message: Json;
          msg_id: number;
          read_ct: number;
        }[];
      };
      search_posts_semantic: {
        Args: {
          p_limit?: number;
          p_min_similarity?: number;
          p_query_embedding: string;
        };
        Returns: {
          author_id: string;
          category_name: string;
          category_slug: string;
          content: string;
          cover_image_url: string;
          created_at: string;
          excerpt: string;
          id: string;
          is_private: boolean;
          published_at: string;
          similarity: number;
          slug: string;
          title: string;
        }[];
      };
    };
    Enums: {
      app_role: "admin" | "moderator" | "user";
      sanction_type: "temp_ban" | "perm_ban" | "age_restrict" | "warning";
      ticket_category: "question" | "bug" | "pulse" | "data_deletion" | "other";
      ticket_status: "open" | "awaiting_user" | "resolved";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
      sanction_type: ["temp_ban", "perm_ban", "age_restrict", "warning"],
      ticket_category: ["question", "bug", "pulse", "data_deletion", "other"],
      ticket_status: ["open", "awaiting_user", "resolved"],
    },
  },
} as const;
