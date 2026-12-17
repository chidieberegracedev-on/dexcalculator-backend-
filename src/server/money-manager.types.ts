import type { Json } from "./database.types.js";

/**
 * TypeScript contract for the Money Manager schema in money_manager_schema.sql.
 *
 * This file is deliberately separate from the generated/maintained application
 * database types because the Money Manager SQL has not been applied yet.
 * Use MoneyManagerDatabase when constructing a typed Supabase client for this
 * schema after the migration has been applied.
 *
 * PostgreSQL numeric(18,2) values are represented as numbers at the PostgREST
 * JSON boundary. Do not use these values directly for arithmetic: convert to
 * integer minor units (or a decimal representation) in calculation code.
 */

export type MoneyUuid = string;
export type MoneyDate = string; // PostgreSQL date: YYYY-MM-DD
export type MoneyTimestamp = string; // PostgreSQL timestamptz: ISO-8601
export type MoneyDecimal = number; // PostgREST JSON representation of numeric(18,2)

export type MoneyAccountType = "cash" | "bank" | "savings" | "mobile_money" | "card";
export type MoneyCategoryKind = "expense" | "income";
export type MoneyTransactionKind = MoneyCategoryKind;
export type MoneyTransactionSource = "manual" | "import" | "agent" | "recurring";
export type MoneyGoalContributionSource = "manual" | "agent" | "recurring";
export type MoneySubscriptionCycle = "weekly" | "monthly" | "yearly";
export type MoneySubscriptionStatus = "active" | "cancelled";
export type MoneyTrackingMethod = "head" | "sheet" | "app" | "none";
export type MoneyAiDataAccess = "off" | "summary" | "full";
export type MoneyCheckinQuestionKey = "subscription_use" | "month_feel" | "next_priority";
export type MoneyScoreConfidence = "low" | "medium" | "high";
export type MoneyInsightSeverity = "info" | "tip" | "warning" | "celebrate";
export type MoneyInsightStatus = "new" | "seen" | "dismissed" | "acted";
export type MoneyAgentActionType =
  | "create_goal"
  | "add_goal_contribution"
  | "set_budget"
  | "create_reminder"
  | "mark_subscription_cancelled"
  | "create_category"
  | "recategorize_transactions";
export type MoneyAgentActionStatus = "pending" | "approved" | "rejected" | "applied" | "expired" | "failed";

export interface MoneyProfileRow {
  user_id: MoneyUuid;
  currency_code: string;
  timezone: string;
  monthly_budget: MoneyDecimal | null;
  onboarding_goals: string[];
  tracking_method: MoneyTrackingMethod | null;
  onboarding_completed_at: MoneyTimestamp | null;
  tour_completed_at: MoneyTimestamp | null;
  ai_data_access: MoneyAiDataAccess;
  ai_access_decided_at: MoneyTimestamp | null;
  ai_proactive_enabled: boolean;
  brief_local_hour: number;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
}

export interface MoneyAccountRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  name: string;
  type: MoneyAccountType;
  icon: string;
  opening_balance: MoneyDecimal;
  sort_order: number;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneyCategoryRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  name: string;
  icon: string;
  kind: MoneyCategoryKind;
  system_key: "debt" | "business_costs" | null;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneyTransactionRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  account_id: MoneyUuid;
  category_id: MoneyUuid;
  kind: MoneyTransactionKind;
  amount: MoneyDecimal;
  occurred_on: MoneyDate;
  note: string;
  source: MoneyTransactionSource;
  subscription_id: MoneyUuid | null;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneyGoalRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  name: string;
  note: string;
  icon: string;
  target_amount: MoneyDecimal;
  target_date: MoneyDate | null;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneyGoalContributionRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  goal_id: MoneyUuid;
  account_id: MoneyUuid | null;
  amount: MoneyDecimal;
  occurred_on: MoneyDate;
  source: MoneyGoalContributionSource;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneySubscriptionRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  name: string;
  amount: MoneyDecimal;
  cycle: MoneySubscriptionCycle;
  next_due_on: MoneyDate;
  last_used_on: MoneyDate | null;
  status: MoneySubscriptionStatus;
  cancelled_on: MoneyDate | null;
  category_id: MoneyUuid | null;
  account_id: MoneyUuid | null;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneyCheckinRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  question_key: MoneyCheckinQuestionKey;
  answer_key: string;
  subject_id: MoneyUuid | null;
  answered_at: MoneyTimestamp;
  created_at: MoneyTimestamp;
  updated_at: MoneyTimestamp;
  deleted_at: MoneyTimestamp | null;
}

export interface MoneyScoreSnapshotRow {
  user_id: MoneyUuid;
  as_of: MoneyDate;
  score: number;
  confidence: MoneyScoreConfidence;
  components: Json;
  ruleset_version: number;
  created_at: MoneyTimestamp;
}

export interface MoneyInsightRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  kind: string;
  severity: MoneyInsightSeverity;
  title: string;
  body: string;
  data: Json;
  impact_amount: MoneyDecimal | null;
  proposed_action_id: MoneyUuid | null;
  dedupe_key: string;
  generated_for: MoneyDate;
  status: MoneyInsightStatus;
  seen_at: MoneyTimestamp | null;
  expires_at: MoneyTimestamp | null;
  created_at: MoneyTimestamp;
}

export interface MoneyAgentActionRow {
  id: MoneyUuid;
  user_id: MoneyUuid;
  type: MoneyAgentActionType;
  title: string;
  rationale: string;
  payload: Json;
  status: MoneyAgentActionStatus;
  source_insight_id: MoneyUuid | null;
  created_at: MoneyTimestamp;
  decided_at: MoneyTimestamp | null;
  applied_at: MoneyTimestamp | null;
  expires_at: MoneyTimestamp | null;
  result: Json | null;
}

export interface MoneyAccountBalanceViewRow {
  account_id: MoneyUuid;
  user_id: MoneyUuid;
  name: string;
  type: MoneyAccountType;
  opening_balance: MoneyDecimal;
  balance: MoneyDecimal;
}

export interface MoneyGoalProgressViewRow {
  goal_id: MoneyUuid;
  user_id: MoneyUuid;
  name: string;
  target_amount: MoneyDecimal;
  target_date: MoneyDate | null;
  saved_amount: MoneyDecimal;
  progress: MoneyDecimal;
}

type InsertShape<Row, RequiredKeys extends keyof Row> =
  Pick<Row, RequiredKeys> & Partial<Omit<Row, RequiredKeys>>;
type UpdateShape<Row> = Partial<Row>;
type Relationship<
  ForeignKeyName extends string,
  Columns extends string[],
  ReferencedRelation extends string,
  ReferencedColumns extends string[],
> = {
  foreignKeyName: ForeignKeyName;
  columns: Columns;
  isOneToOne: false;
  referencedRelation: ReferencedRelation;
  referencedColumns: ReferencedColumns;
};
type MoneyTable<Row, Insert, Update = UpdateShape<Row>, Relationships = []> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};

/** Supabase-compatible schema fragment for a dedicated Money Manager client. */
export type MoneyManagerDatabase = {
  __InternalSupabase: { PostgrestVersion: "14.18" };
  public: {
    Tables: {
      money_profiles: MoneyTable<
        MoneyProfileRow,
        InsertShape<MoneyProfileRow, "user_id">,
        Partial<Omit<MoneyProfileRow, "user_id">>
      >;
      money_accounts: MoneyTable<
        MoneyAccountRow,
        InsertShape<MoneyAccountRow, "user_id" | "name" | "type">
      >;
      money_categories: MoneyTable<
        MoneyCategoryRow,
        InsertShape<MoneyCategoryRow, "user_id" | "name" | "kind">
      >;
      money_transactions: MoneyTable<
        MoneyTransactionRow,
        InsertShape<MoneyTransactionRow, "user_id" | "account_id" | "category_id" | "kind" | "amount" | "occurred_on">,
        UpdateShape<MoneyTransactionRow>,
        [
          Relationship<"money_transactions_account_id_fkey", ["account_id"], "money_accounts", ["id"]>,
          Relationship<"money_transactions_category_id_fkey", ["category_id"], "money_categories", ["id"]>,
          Relationship<"money_transactions_subscription_fk", ["subscription_id"], "money_subscriptions", ["id"]>,
        ]
      >;
      money_goals: MoneyTable<
        MoneyGoalRow,
        InsertShape<MoneyGoalRow, "user_id" | "name" | "target_amount">
      >;
      money_goal_contributions: MoneyTable<
        MoneyGoalContributionRow,
        InsertShape<MoneyGoalContributionRow, "user_id" | "goal_id" | "amount" | "occurred_on">,
        UpdateShape<MoneyGoalContributionRow>,
        [
          Relationship<"money_goal_contributions_goal_id_fkey", ["goal_id"], "money_goals", ["id"]>,
          Relationship<"money_goal_contributions_account_id_fkey", ["account_id"], "money_accounts", ["id"]>,
        ]
      >;
      money_subscriptions: MoneyTable<
        MoneySubscriptionRow,
        InsertShape<MoneySubscriptionRow, "user_id" | "name" | "amount" | "cycle" | "next_due_on">,
        UpdateShape<MoneySubscriptionRow>,
        [
          Relationship<"money_subscriptions_category_id_fkey", ["category_id"], "money_categories", ["id"]>,
          Relationship<"money_subscriptions_account_id_fkey", ["account_id"], "money_accounts", ["id"]>,
        ]
      >;
      money_checkins: MoneyTable<
        MoneyCheckinRow,
        InsertShape<MoneyCheckinRow, "user_id" | "question_key" | "answer_key">
      >;
      money_score_snapshots: MoneyTable<
        MoneyScoreSnapshotRow,
        InsertShape<MoneyScoreSnapshotRow, "user_id" | "as_of" | "score" | "confidence" | "components" | "ruleset_version">,
        Partial<Omit<MoneyScoreSnapshotRow, "user_id" | "as_of">>
      >;
      money_insights: MoneyTable<
        MoneyInsightRow,
        InsertShape<MoneyInsightRow, "user_id" | "kind" | "title" | "body" | "dedupe_key" | "generated_for">,
        Partial<Omit<MoneyInsightRow, "id" | "user_id" | "created_at">>,
        [Relationship<"money_insights_action_fk", ["proposed_action_id"], "money_agent_actions", ["id"]>]
      >;
      money_agent_actions: MoneyTable<
        MoneyAgentActionRow,
        InsertShape<MoneyAgentActionRow, "user_id" | "type" | "title" | "payload">,
        Partial<Omit<MoneyAgentActionRow, "id" | "user_id" | "created_at">>,
        [Relationship<"money_agent_actions_source_insight_fk", ["source_insight_id"], "money_insights", ["id"]>]
      >;
    };
    Views: {
      money_account_balances: {
        Row: MoneyAccountBalanceViewRow;
        Relationships: [];
      };
      money_goal_progress: {
        Row: MoneyGoalProgressViewRow;
        Relationships: [];
      };
    };
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type MoneyManagerTableName = keyof MoneyManagerDatabase["public"]["Tables"];
export type MoneyManagerTableRow<Name extends MoneyManagerTableName> =
  MoneyManagerDatabase["public"]["Tables"][Name]["Row"];
export type MoneyManagerTableInsert<Name extends MoneyManagerTableName> =
  MoneyManagerDatabase["public"]["Tables"][Name]["Insert"];
export type MoneyManagerTableUpdate<Name extends MoneyManagerTableName> =
  MoneyManagerDatabase["public"]["Tables"][Name]["Update"];
