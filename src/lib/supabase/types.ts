export type OrderStatus =
  | "pending"
  | "cutting"
  | "stitching"
  | "ready"
  | "delivered";

export type DashboardBucket =
  | "overdue"
  | "today"
  | "upcoming"
  | "ready"
  | "later";

export type PaymentType = "advance" | "balance";

export type CustomerLanguage = "te" | "en";

export type OrderKind = "new_cloth" | "alteration";

export type TargetGroup = "women" | "men" | "kids";

export type PhotoCategory = "cloth" | "design" | "measurement_ref";

export type CategorizedPhotos = {
  cloth: string[];
  design: string[];
  measurement_ref: string[];
};

export type MeasurementSpecs = Record<string, string | number>;

export type ChethipaniEntryType = "sent" | "settled";

export type ChethipaniSettleMode = "full_reset" | "by_blouses" | "by_amount";

export type PoornaEntryType = "given" | "settled";

export type PoornaSettleMode = "reset_all" | "minus_counts";

export type Shop = {
  id: string;
  name: string;
  next_order_number: number;
  created_at: string;
};

export type Profile = {
  id: string;
  shop_id: string;
  role: "owner" | "worker";
  created_at: string;
};

export type Customer = {
  id: string;
  shop_id: string;
  name: string;
  phone: string;
  notes: string | null;
  preferred_language: CustomerLanguage;
  avatar_public_id: string | null;
  archived: boolean;
  created_at: string;
};

export type Measurement = {
  id: string;
  shop_id: string;
  customer_id: string;
  garment_type: string;
  specs: MeasurementSpecs;
  fit_notes: string | null;
  updated_at: string;
};

export type MeasurementVersion = {
  id: string;
  shop_id: string;
  measurement_id: string;
  specs: MeasurementSpecs;
  fit_notes: string | null;
  valid_until: string;
};

export type Order = {
  id: string;
  shop_id: string;
  order_number: number;
  client_request_id: string;
  order_group_id: string | null;
  customer_id: string;
  measurement_id: string | null;
  specs_snapshot: MeasurementSpecs;
  garment_type: string;
  order_kind: OrderKind;
  target_group: TargetGroup;
  quantity: number;
  unit_price: number;
  photo_public_ids: string[];
  categorized_photos: CategorizedPhotos;
  design_notes: string | null;
  lining_included: boolean;
  start_date: string;
  delivery_date: string;
  status: OrderStatus;
  total_amount: number;
  ready_at: string | null;
  delivered_at: string | null;
  archived: boolean;
  created_at: string;
};

export type Payment = {
  id: string;
  shop_id: string;
  order_id: string;
  amount: number;
  type: PaymentType;
  note: string | null;
  paid_at: string;
};

export type ChethipaniLog = {
  id: string;
  shop_id: string;
  entry_type: ChethipaniEntryType;
  blouse_count: number;
  rate_per_blouse: number;
  amount: number;
  worker_name: string | null;
  note: string | null;
  recorded_at: string;
};

export type ChethipaniSummary = {
  today_sent_blouses: number;
  today_sent_amount: number;
  outstanding_blouses: number;
  outstanding_amount: number;
};

export type PoornaStitchingLog = {
  id: string;
  shop_id: string;
  worker_name: string;
  entry_type: PoornaEntryType;
  lining_count: number;
  sadha_count: number;
  note: string | null;
  recorded_at: string;
};

export type PoornaStitchingSummary = {
  today_lining_count: number;
  today_sadha_count: number;
  today_total_count: number;
  total_lining_count: number;
  total_sadha_count: number;
  grand_total_count: number;
};

export type PoornaRpcResponse = {
  entry: PoornaStitchingLog;
  summary: PoornaStitchingSummary;
};

export type CalendarOrderSummary = {
  id: string;
  order_number: number;
  customer_name: string;
  garment_type: string;
  target_group?: TargetGroup;
  order_kind?: OrderKind;
  quantity: number;
  status: OrderStatus;
  is_pending_sync?: boolean;
};

export type DeliveryCalendarLoadRow = {
  delivery_date: string;
  order_count: number;
  total_quantity: number;
  orders: CalendarOrderSummary[];
};

export type DashboardOrderRow = Order & {
  customer_name: string;
  customer_phone: string;
  customer_language: CustomerLanguage;
  customer_avatar: string | null;
  total_paid: number;
  balance_due: number;
  bucket: DashboardBucket;
};

export type DashboardOrder = DashboardOrderRow & {
  is_pending_sync?: boolean;
  local_preview_urls?: string[];
};

export type OrderWithDetails = Order & {
  customer_name: string;
  customer_phone: string;
  customer_language?: CustomerLanguage;
  customer_avatar?: string | null;
  total_paid: number;
  balance_due: number;
  payments?: Payment[];
};

export type CreateOrderRpcParams = {
  p_client_request_id: string;
  p_customer_id: string | null;
  p_customer_name: string;
  p_customer_phone: string;
  p_garment_type: string;
  p_specs: MeasurementSpecs;
  p_fit_notes: string | null;
  p_save_measurements: boolean;
  p_quantity: number;
  p_design_notes: string | null;
  p_photo_public_ids: string[];
  p_lining_included: boolean;
  p_delivery_date: string;
  p_total_amount: number;
  p_advance: number;
  p_order_kind?: OrderKind;
  p_target_group?: TargetGroup;
  p_start_date?: string | null;
  p_unit_price?: number;
  p_categorized_photos?: CategorizedPhotos;
  p_order_group_id?: string | null;
  p_customer_language?: CustomerLanguage;
  p_customer_avatar?: string | null;
};

export type MultiOrderItemInput = {
  client_request_id: string;
  order_kind: OrderKind;
  target_group: TargetGroup;
  garment_type: string;
  specs: MeasurementSpecs;
  fit_notes: string | null;
  save_measurements: boolean;
  quantity: number;
  unit_price: number;
  design_notes: string | null;
  photo_public_ids: string[];
  categorized_photos: CategorizedPhotos;
  lining_included: boolean;
};

export type CreateMultiOrderRpcParams = {
  p_order_group_id: string;
  p_customer_id: string | null;
  p_customer_name: string;
  p_customer_phone: string;
  p_customer_language?: CustomerLanguage;
  p_customer_avatar?: string | null;
  p_start_date?: string | null;
  p_delivery_date: string;
  p_advance: number;
  p_items: MultiOrderItemInput[];
};

export type MarkDeliveredRpcParams = {
  p_order_id: string;
  p_amount_collected: number;
};

export type SendChethipaniRpcParams = {
  p_blouse_count: number;
  p_rate_per_blouse: number;
  p_worker_name: string | null;
  p_note: string | null;
};

export type SettleChethipaniRpcParams = {
  p_mode: ChethipaniSettleMode;
  p_blouse_count: number;
  p_amount: number;
  p_rate_per_blouse: number;
  p_worker_name: string | null;
  p_note: string | null;
};

export type GivePoornaRpcParams = {
  p_lining_count: number;
  p_sadha_count: number;
  p_note?: string | null;
  p_worker_name?: string;
};

export type SettlePoornaRpcParams = {
  p_lining_count: number;
  p_sadha_count: number;
  p_note?: string | null;
};

export type ResetPoornaRpcParams = {
  p_note?: string | null;
};

export type Database = {
  public: {
    Tables: {
      shops: {
        Row: Shop;
        Insert: {
          id?: string;
          name: string;
          next_order_number?: number;
          created_at?: string;
        };
        Update: {
          name?: string;
          next_order_number?: number;
        };
        Relationships: [];
      };
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          shop_id: string;
          role?: "owner" | "worker";
          created_at?: string;
        };
        Update: {
          shop_id?: string;
          role?: "owner" | "worker";
        };
        Relationships: [];
      };
      customers: {
        Row: Customer;
        Insert: {
          id?: string;
          shop_id: string;
          name: string;
          phone: string;
          notes?: string | null;
          preferred_language?: CustomerLanguage;
          avatar_public_id?: string | null;
          archived?: boolean;
          created_at?: string;
        };
        Update: {
          name?: string;
          phone?: string;
          notes?: string | null;
          preferred_language?: CustomerLanguage;
          avatar_public_id?: string | null;
          archived?: boolean;
        };
        Relationships: [];
      };
      measurements: {
        Row: Measurement;
        Insert: {
          id?: string;
          shop_id: string;
          customer_id: string;
          garment_type: string;
          specs?: MeasurementSpecs;
          fit_notes?: string | null;
          updated_at?: string;
        };
        Update: {
          specs?: MeasurementSpecs;
          fit_notes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      measurement_versions: {
        Row: MeasurementVersion;
        Insert: {
          id?: string;
          shop_id: string;
          measurement_id: string;
          specs: MeasurementSpecs;
          fit_notes?: string | null;
          valid_until?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      orders: {
        Row: Order;
        Insert: {
          id?: string;
          shop_id: string;
          order_number: number;
          client_request_id: string;
          order_group_id?: string | null;
          customer_id: string;
          measurement_id?: string | null;
          specs_snapshot?: MeasurementSpecs;
          garment_type: string;
          order_kind?: OrderKind;
          target_group?: TargetGroup;
          quantity?: number;
          unit_price?: number;
          photo_public_ids?: string[];
          categorized_photos?: CategorizedPhotos;
          design_notes?: string | null;
          lining_included?: boolean;
          start_date?: string;
          delivery_date: string;
          status?: OrderStatus;
          total_amount?: number;
          ready_at?: string | null;
          delivered_at?: string | null;
          archived?: boolean;
          created_at?: string;
        };
        Update: {
          status?: OrderStatus;
          design_notes?: string | null;
          delivery_date?: string;
          total_amount?: number;
          archived?: boolean;
          photo_public_ids?: string[];
          categorized_photos?: CategorizedPhotos;
        };
        Relationships: [];
      };
      payments: {
        Row: Payment;
        Insert: {
          id?: string;
          shop_id: string;
          order_id: string;
          amount: number;
          type: PaymentType;
          note?: string | null;
          paid_at?: string;
        };
        Update: {
          amount?: number;
          note?: string | null;
        };
        Relationships: [];
      };
      chethipani_logs: {
        Row: ChethipaniLog;
        Insert: {
          id?: string;
          shop_id: string;
          entry_type: ChethipaniEntryType;
          blouse_count: number;
          rate_per_blouse?: number;
          amount: number;
          worker_name?: string | null;
          note?: string | null;
          recorded_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      poorna_stitching_logs: {
        Row: PoornaStitchingLog;
        Insert: {
          id?: string;
          shop_id: string;
          worker_name?: string;
          entry_type: PoornaEntryType;
          lining_count?: number;
          sadha_count?: number;
          note?: string | null;
          recorded_at?: string;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      dashboard_orders: {
        Row: DashboardOrderRow;
        Relationships: [];
      };
      chethipani_summary: {
        Row: ChethipaniSummary;
        Relationships: [];
      };
      poorna_stitching_summary: {
        Row: PoornaStitchingSummary;
        Relationships: [];
      };
      delivery_calendar_load: {
        Row: DeliveryCalendarLoadRow;
        Relationships: [];
      };
    };
    Functions: {
      ensure_shop_profile: {
        Args: Record<string, never>;
        Returns: string;
      };
      create_order: {
        Args: CreateOrderRpcParams;
        Returns: Order;
      };
      create_multi_order: {
        Args: CreateMultiOrderRpcParams;
        Returns: Order[];
      };
      mark_delivered: {
        Args: MarkDeliveredRpcParams;
        Returns: Order;
      };
      send_chethipani: {
        Args: SendChethipaniRpcParams;
        Returns: ChethipaniLog;
      };
      settle_chethipani: {
        Args: SettleChethipaniRpcParams;
        Returns: ChethipaniLog;
      };
      give_poorna_blouses: {
        Args: GivePoornaRpcParams;
        Returns: PoornaRpcResponse;
      };
      settle_poorna_counts: {
        Args: SettlePoornaRpcParams;
        Returns: PoornaRpcResponse;
      };
      reset_poorna_counts: {
        Args: ResetPoornaRpcParams;
        Returns: PoornaRpcResponse;
      };
    };
  };
};
