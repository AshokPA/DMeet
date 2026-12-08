CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid,
	"actor_type" text NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip_hash" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"password_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"active_org_id" uuid,
	"refresh_token_hash" text NOT NULL,
	"previous_token_hash" text,
	"platform" text DEFAULT 'web' NOT NULL,
	"user_agent" text,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoke_reason" text,
	CONSTRAINT "auth_sessions_refresh_token_hash_unique" UNIQUE("refresh_token_hash")
);
--> statement-breakpoint
CREATE TABLE "meeting_hosts" (
	"meeting_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'cohost' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_hosts_meeting_id_user_id_pk" PRIMARY KEY("meeting_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "meetings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"owner_user_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"start_at" timestamp with time zone,
	"duration_min" integer DEFAULT 30 NOT NULL,
	"timezone" text,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"passcode_encrypted" text,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"settings_version" integer DEFAULT 1 NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meetings_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "org_invitations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"email" "citext" NOT NULL,
	"role" text NOT NULL,
	"invited_by_member_id" uuid,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_by_user_id" uuid,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "org_members" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"title" text,
	"department" text,
	"source" text NOT NULL,
	"invited_by_member_id" uuid,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deactivated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"plan" text DEFAULT 'free' NOT NULL,
	"data_region" text DEFAULT 'asia-south1' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "participant_connections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"participant_id" uuid NOT NULL,
	"rtc_session_id" uuid NOT NULL,
	"realtime_node" text,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"close_code" integer,
	"close_reason" text,
	"user_agent" text,
	"browser" text,
	"os" text,
	"platform" text,
	"sdk_version" text,
	"network_type" text,
	"ip_hash" text,
	"ice_local_type" text,
	"ice_remote_type" text,
	"ice_protocol" text,
	"relay_protocol" text
);
--> statement-breakpoint
CREATE TABLE "quality_samples" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "quality_samples_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"rtc_session_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"connection_id" uuid,
	"remote_participant_id" uuid,
	"window_start" timestamp with time zone NOT NULL,
	"window_sec" real NOT NULL,
	"direction" text NOT NULL,
	"media" text NOT NULL,
	"bitrate_kbps" real,
	"packet_loss_pct" real,
	"jitter_ms" real,
	"rtt_ms" real,
	"fps" real,
	"width" integer,
	"height" integer,
	"freeze_count" integer,
	"freeze_ms" integer,
	"concealment_pct" real,
	"quality_limitation" text,
	"available_out_kbps" real
);
--> statement-breakpoint
CREATE TABLE "rtc_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"rtc_session_id" uuid,
	"org_id" uuid,
	"occurred_at" timestamp with time zone NOT NULL,
	"client_at" timestamp with time zone,
	"source" text NOT NULL,
	"type" text NOT NULL,
	"severity" text NOT NULL,
	"participant_id" uuid,
	"connection_id" uuid,
	"target_participant_id" uuid,
	"node" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rtc_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid,
	"kind" text DEFAULT 'meeting' NOT NULL,
	"meeting_id" uuid,
	"code" text NOT NULL,
	"title" text,
	"realtime_node" text,
	"media_room" text,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" text,
	"peak_participants" integer DEFAULT 0 NOT NULL,
	"total_participants" integer DEFAULT 0 NOT NULL,
	"effective_settings" jsonb,
	"health_score" smallint,
	"last_event_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_incidents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"rtc_session_id" uuid NOT NULL,
	"org_id" uuid,
	"type" text NOT NULL,
	"severity" text NOT NULL,
	"cause" text NOT NULL,
	"confidence" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"affected_participant_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"related_participant_id" uuid,
	"trigger_event_id" uuid,
	"summary" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"detector_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_participants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"rtc_session_id" uuid NOT NULL,
	"org_id" uuid,
	"kind" text NOT NULL,
	"user_id" uuid,
	"display_name" text NOT NULL,
	"role_at_join" text NOT NULL,
	"final_role" text NOT NULL,
	"join_method" text,
	"waiting_since" timestamp with time zone,
	"admitted_at" timestamp with time zone,
	"first_joined_at" timestamp with time zone,
	"last_left_at" timestamp with time zone,
	"total_duration_sec" integer DEFAULT 0 NOT NULL,
	"leave_reason" text,
	"connection_count" integer DEFAULT 0 NOT NULL,
	"rejoin_count" integer DEFAULT 0 NOT NULL,
	"quality_summary" jsonb,
	"had_incident" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"email" "citext" NOT NULL,
	"email_verified_at" timestamp with time zone,
	"display_name" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"timezone" text,
	"status" text DEFAULT 'active' NOT NULL,
	"platform_role" text DEFAULT 'none' NOT NULL,
	"personal_org_id" uuid,
	"last_active_org_id" uuid,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "auth_accounts" ADD CONSTRAINT "auth_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_hosts" ADD CONSTRAINT "meeting_hosts_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_hosts" ADD CONSTRAINT "meeting_hosts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_invitations" ADD CONSTRAINT "org_invitations_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_connections" ADD CONSTRAINT "participant_connections_rtc_session_id_rtc_sessions_id_fk" FOREIGN KEY ("rtc_session_id") REFERENCES "public"."rtc_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_incidents" ADD CONSTRAINT "session_incidents_rtc_session_id_rtc_sessions_id_fk" FOREIGN KEY ("rtc_session_id") REFERENCES "public"."rtc_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_participants" ADD CONSTRAINT "session_participants_rtc_session_id_rtc_sessions_id_fk" FOREIGN KEY ("rtc_session_id") REFERENCES "public"."rtc_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_org_created_idx" ON "audit_logs" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_accounts_provider_uq" ON "auth_accounts" USING btree ("provider","provider_account_id");--> statement-breakpoint
CREATE INDEX "auth_accounts_user_idx" ON "auth_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_sessions_user_idx" ON "auth_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_sessions_prev_idx" ON "auth_sessions" USING btree ("previous_token_hash");--> statement-breakpoint
CREATE INDEX "meetings_org_start_idx" ON "meetings" USING btree ("org_id","start_at");--> statement-breakpoint
CREATE INDEX "meetings_owner_start_idx" ON "meetings" USING btree ("owner_user_id","start_at");--> statement-breakpoint
CREATE UNIQUE INDEX "org_invitations_pending_uq" ON "org_invitations" USING btree ("org_id","email") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "org_invitations_email_idx" ON "org_invitations" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "org_members_org_user_uq" ON "org_members" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "org_members_user_idx" ON "org_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "participant_connections_session_idx" ON "participant_connections" USING btree ("rtc_session_id");--> statement-breakpoint
CREATE INDEX "participant_connections_participant_idx" ON "participant_connections" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "quality_samples_session_time_idx" ON "quality_samples" USING btree ("rtc_session_id","window_start");--> statement-breakpoint
CREATE INDEX "quality_samples_participant_idx" ON "quality_samples" USING btree ("participant_id","window_start");--> statement-breakpoint
CREATE INDEX "rtc_events_session_time_idx" ON "rtc_events" USING btree ("rtc_session_id","occurred_at");--> statement-breakpoint
CREATE INDEX "rtc_events_time_idx" ON "rtc_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "rtc_sessions_org_started_idx" ON "rtc_sessions" USING btree ("org_id","started_at");--> statement-breakpoint
CREATE INDEX "rtc_sessions_meeting_idx" ON "rtc_sessions" USING btree ("meeting_id","started_at");--> statement-breakpoint
CREATE INDEX "rtc_sessions_started_idx" ON "rtc_sessions" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "session_incidents_session_idx" ON "session_incidents" USING btree ("rtc_session_id");--> statement-breakpoint
CREATE INDEX "session_participants_session_idx" ON "session_participants" USING btree ("rtc_session_id");--> statement-breakpoint
CREATE INDEX "session_participants_user_idx" ON "session_participants" USING btree ("user_id");