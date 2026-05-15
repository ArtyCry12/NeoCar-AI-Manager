export type UiLanguage = "ru" | "ro" | "en";

export type InterestStage =
  | "cold"
  | "curious"
  | "warm"
  | "hot"
  | "ready_to_buy";

export type ClientProfile = {
  equipment?: string | null;
  brand?: string | null;
  urgency?: string | null;
  preferences?: string | null;
  last_goal?: string | null;
  summary?: string | null;
};

export type SessionRow = {
  id: string;
  telegram_chat_id: number;
  contact_name: string | null;
  username: string | null;
  telegram_username: string | null;
  ai_paused: boolean;
  user_message_count: number;
  lead_score: number | null;
  qualification: unknown | null;
  qualification_done: boolean;
  consecutive_ai_failures: number;
  crm_deal_id: string | null;
  crm_contact_id: string | null;
  crm_pushed_at: string | null;
  ui_language: UiLanguage;
  onboarding_done: boolean;
  interest_stage: InterestStage;
  client_profile: ClientProfile;
  detected_goals: string[];
  last_admin_notify_at: string | null;
  last_client_nudge_at: string | null;
  last_client_message_id: number | null;
  last_tech_alert_at: string | null;
  start_count: number;
};
