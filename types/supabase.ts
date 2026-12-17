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
    PostgrestVersion: "12.2.3 (519615d)"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      completed: {
        Row: {
          asignee: string | null
          assigneeColor: string | null
          color: string | null
          due_date: string | null
          history: Json | null
          ihd_date: string | null
          ink: string | null
          inserted_date: string | null
          lamination: string | null
          material: string | null
          name_id: string
          notes: string | null
          order_id: number
          orderType: number | null
          print_method: string | null
          production_status: string | null
          quantity: string
          rush: string | null
          shape: string | null
          shipping_method: string | null
        }
        Insert: {
          asignee?: string | null
          assigneeColor?: string | null
          color?: string | null
          due_date?: string | null
          history?: Json | null
          ihd_date?: string | null
          ink?: string | null
          inserted_date?: string | null
          lamination?: string | null
          material?: string | null
          name_id: string
          notes?: string | null
          order_id?: number
          orderType?: number | null
          print_method?: string | null
          production_status?: string | null
          quantity?: string
          rush?: string | null
          shape?: string | null
          shipping_method?: string | null
        }
        Update: {
          asignee?: string | null
          assigneeColor?: string | null
          color?: string | null
          due_date?: string | null
          history?: Json | null
          ihd_date?: string | null
          ink?: string | null
          inserted_date?: string | null
          lamination?: string | null
          material?: string | null
          name_id?: string
          notes?: string | null
          order_id?: number
          orderType?: number | null
          print_method?: string | null
          production_status?: string | null
          quantity?: string
          rush?: string | null
          shape?: string | null
          shipping_method?: string | null
        }
        Relationships: []
      }
      history: {
        Row: {
          id: number
          inserted_at: string
          name_id: string | null
          production_change: string
          user_id: string
        }
        Insert: {
          id?: number
          inserted_at?: string
          name_id?: string | null
          production_change: string
          user_id: string
        }
        Update: {
          id?: number
          inserted_at?: string
          name_id?: string | null
          production_change?: string
          user_id?: string
        }
        Relationships: []
      }
      order_viewers: {
        Row: {
          last_updated: string
          name_id: string
          user_email: string | null
          user_id: string
        }
        Insert: {
          last_updated?: string
          name_id: string
          user_email?: string | null
          user_id?: string
        }
        Update: {
          last_updated?: string
          name_id?: string
          user_email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          asignee: string | null
          color: string | null
          due_date: string
          history: Json | null
          ihd_date: string | null
          ink: string | null
          inserted_date: string | null
          lamination: string | null
          material: string | null
          name_id: string
          notes: string | null
          order_id: number
          orderType: number
          print_method: string | null
          production_status: string | null
          quantity: string
          quantityColor: string | null
          rush: boolean
          shape: string | null
          shipping_method: string | null
        }
        Insert: {
          asignee?: string | null
          color?: string | null
          due_date: string
          history?: Json | null
          ihd_date?: string | null
          ink?: string | null
          inserted_date?: string | null
          lamination?: string | null
          material?: string | null
          name_id: string
          notes?: string | null
          order_id?: number
          orderType?: number
          print_method?: string | null
          production_status?: string | null
          quantity?: string
          quantityColor?: string | null
          rush?: boolean
          shape?: string | null
          shipping_method?: string | null
        }
        Update: {
          asignee?: string | null
          color?: string | null
          due_date?: string
          history?: Json | null
          ihd_date?: string | null
          ink?: string | null
          inserted_date?: string | null
          lamination?: string | null
          material?: string | null
          name_id?: string
          notes?: string | null
          order_id?: number
          orderType?: number
          print_method?: string | null
          production_status?: string | null
          quantity?: string
          quantityColor?: string | null
          rush?: boolean
          shape?: string | null
          shipping_method?: string | null
        }
        Relationships: []
      }
      orders_performance: {
        Row: {
          key: string
          notes: string | null
          order_id: number
          step_name: string | null
          timestamp: string
        }
        Insert: {
          key?: string
          notes?: string | null
          order_id: number
          step_name?: string | null
          timestamp?: string
        }
        Update: {
          key?: string
          notes?: string | null
          order_id?: number
          step_name?: string | null
          timestamp?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          color: string
          created_at: string
          id: string
          identifier: string | null
          initials: string | null
          latest_version_review: string | null
          position: Database["public"]["Enums"]["position"] | null
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          color?: string
          created_at?: string
          id: string
          identifier?: string | null
          initials?: string | null
          latest_version_review?: string | null
          position?: Database["public"]["Enums"]["position"] | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          identifier?: string | null
          initials?: string | null
          latest_version_review?: string | null
          position?: Database["public"]["Enums"]["position"] | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: []
      }
      timeline: {
        Row: {
          ihd_date: string | null
          order_id: number
          production_status: string | null
          ship_date: string | null
          shipping_method: string | null
        }
        Insert: {
          ihd_date?: string | null
          order_id: number
          production_status?: string | null
          ship_date?: string | null
          shipping_method?: string | null
        }
        Update: {
          ihd_date?: string | null
          order_id?: number
          production_status?: string | null
          ship_date?: string | null
          shipping_method?: string | null
        }
        Relationships: []
      }
      tracking_orders: {
        Row: {
          active: boolean
          counter: number | null
          created_at: string
          current_status: string | null
          email_key: string | null
          history: Json | null
          isBackdoor: boolean
          items: Json | null
          last_update: string | null
          online_id: number | null
          order_id: number
          provided_date: string | null
          ihd_date: string | null
          ship_date: string | null
          shipping_method: string | null
          special_color: string | null
          ticket_status: string | null
          tracking_info: string | null
          tracking_token: string
        }
        Insert: {
          active?: boolean
          counter?: number | null
          created_at?: string
          current_status?: string | null
          email_key?: string | null
          history?: Json | null
          isBackdoor?: boolean
          items?: Json | null
          last_update?: string | null
          online_id?: number | null
          order_id?: number
          provided_date?: string | null
          ihd_date: string | null
          ship_date?: string | null
          shipping_method?: string | null
          special_color?: string | null
          ticket_status?: string | null
          tracking_info?: string | null
          tracking_token?: string
        }
        Update: {
          active?: boolean
          counter?: number | null
          created_at?: string
          current_status?: string | null
          email_key?: string | null
          history?: Json | null
          isBackdoor?: boolean
          items?: Json | null
          last_update?: string | null
          online_id?: number | null
          order_id?: number
          provided_date?: string | null
          ihd_date: string | null
          ship_date?: string | null
          shipping_method?: string | null
          special_color?: string | null
          ticket_status?: string | null
          tracking_info?: string | null
          tracking_token?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      clear_old_tracking_orders: { Args: never; Returns: undefined }
      debug_old_tracking_orders: { Args: never; Returns: undefined }
      move_order: { Args: { p_id: string }; Returns: undefined }
      move_orderId: { Args: { orderId: number }; Returns: undefined }
      scheduler_deleter: { Args: never; Returns: undefined }
    }
    Enums: {
      position:
        | "packing"
        | "production"
        | "roll-label"
        | "prepress"
        | "printing"
        | "cutting"
        | "support"
      user_role: "user" | "admin" | "manager"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      position: [
        "packing",
        "production",
        "roll-label",
        "prepress",
        "printing",
        "cutting",
        "support",
      ],
      user_role: ["user", "admin", "manager"],
    },
  },
} as const
