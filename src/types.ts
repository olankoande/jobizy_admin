export type AuthState = {
  apiBaseUrl: string;
  token: string;
  forceAdminHeader: boolean;
};

export type ApiEnvelope<T> = {
  data: T;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
  };
};

export type PaginatedResult<T> = {
  rows: T[];
  total: number;
  page: number;
  limit: number;
};

export type AdminAccess = {
  role: string;
  admin_role_codes: string[];
  admin_permissions: string[];
};

export type AdminOverview = {
  users: number;
  providers: number;
  requests: number;
  open_requests: number;
  quotes_waiting: number;
  missions: number;
  active_missions: number;
  open_disputes: number;
  active_subscriptions: number;
  unread_notifications: number;
};

export type PlatformSettings = {
  currency: string;
  default_locale: string;
  supported_locales: string[] | string;
  brand_logo_url?: string | null;
  pwa_push_enabled: boolean | number;
  request_auto_expiry_days: number;
  request_publication_payment_enabled?: boolean | number;
  default_request_publication_price_cents?: number;
};

export type Category = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  image_url?: string | null;
  icon?: string | null;
  marketing_title?: string | null;
  marketing_subtitle?: string | null;
  status: string;
  sort_order: number;
  commission_bps_override?: number | null;
  // Version anglaise (vide = le site anglais affiche le texte français)
  name_en?: string | null;
  description_en?: string | null;
  marketing_title_en?: string | null;
  marketing_subtitle_en?: string | null;
};

export type AdminService = {
  id: string;
  category_id: string;
  category_name?: string | null;
  name: string;
  slug: string;
  description?: string | null;
  image_url?: string | null;
  marketing_title?: string | null;
  price_label?: string | null;
  base_publication_price_cents?: number | null;
  status: string;
  sort_order: number;
  pricing_mode?: "quote" | "fixed";
  travel_fee_cents?: number | null;
  requires_license?: boolean | number;
  urgent_allowed?: boolean | number;
  pricing_note?: string | null;
  items_count?: number;
  name_en?: string | null;
  description_en?: string | null;
  marketing_title_en?: string | null;
  price_label_en?: string | null;
  pricing_note_en?: string | null;
};

export type ServiceItem = {
  id: string;
  service_id: string;
  name: string;
  slug: string;
  description?: string | null;
  image_url?: string | null;
  unit_label: string;
  unit_price_cents: number;
  min_quantity: number;
  max_quantity?: number | null;
  quantity_step: number;
  status: string;
  sort_order: number;
  name_en?: string | null;
  description_en?: string | null;
  unit_label_en?: string | null;
};

export type PricingSettings = {
  fixed_orders_enabled: boolean;
  stripe_tax_enabled: boolean;
  provider_commission_bps: number;
  client_service_fee_bps: number;
  travel_base_fee_cents: number;
  travel_included_km: number;
  travel_per_km_cents: number;
  travel_margin_bps: number;
  urgent_surcharge_bps: number;
  selection_window_hours: number;
  full_refund_hours_before: number;
  late_cancel_refund_bps: number;
  payout_delay_hours: number;
};

export type FixedOrder = {
  id: string;
  title: string;
  status: string;
  desired_date?: string | null;
  total_cents?: number | null;
  subtotal_cents?: number | null;
  commission_cents?: number | null;
  client_service_fee_cents?: number | null;
  travel_margin_cents?: number | null;
  provider_payout_cents?: number | null;
  created_at: string;
  client_email: string;
  service_name: string;
  zone_name: string;
  payment_status?: string | null;
  paid_cents?: number | null;
  tax_amount_cents?: number | null;
  refunded_amount_cents?: number | null;
  mission_id?: string | null;
  mission_status?: string | null;
  payout_status?: string | null;
  payout_error?: string | null;
  provider_name?: string | null;
  payouts_enabled?: number | boolean | null;
};

export type RevenueMonth = {
  month: string;
  orders: number;
  gross_cents: number;
  tax_cents: number;
  refunded_cents: number;
  urgent_cents: number;
  commission_cents: number;
  client_fee_cents: number;
  travel_margin_cents: number;
  provider_subscription_cents: number;
  client_subscription_cents: number;
  publication_fee_cents: number;
  payouts_cents: number;
  platform_revenue_cents: number;
};

export type RevenueReport = {
  months: RevenueMonth[];
  pending_payouts_cents: number;
  pending_payouts_count: number;
};

export type AdminProviderProfile = {
  id: string;
  display_name?: string | null;
  business_name?: string | null;
  provider_status?: string | null;
  verification_status?: string | null;
  license_verified: number | boolean;
  license_note?: string | null;
  payouts_enabled: number | boolean;
  stripe_connected: number | boolean;
  email: string;
  pending_payouts: number;
};
