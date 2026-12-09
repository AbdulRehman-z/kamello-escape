CREATE TYPE "public"."leg_direction" AS ENUM('arrival', 'departure');--> statement-breakpoint
CREATE TYPE "public"."quote_send_method" AS ENUM('email', 'link');--> statement-breakpoint
CREATE TYPE "public"."transfer_type" AS ENUM('arrival', 'departure', 'round_trip');--> statement-breakpoint
CREATE TYPE "public"."transport_quote_status" AS ENUM('draft', 'sent', 'declined');--> statement-breakpoint
CREATE TYPE "public"."transport_request_status" AS ENUM('new', 'quoted', 'declined');--> statement-breakpoint
CREATE SEQUENCE "public"."transport_reference_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "transport_legs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"direction" "leg_direction" NOT NULL,
	"service_date" date NOT NULL,
	"pickup_time" text NOT NULL,
	"pickup" text NOT NULL,
	"dropoff" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "transport_legs_quote_direction" UNIQUE("quote_id","direction"),
	CONSTRAINT "transport_legs_pickup_time_format" CHECK ("transport_legs"."pickup_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "transport_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"status" "transport_quote_status" DEFAULT 'draft' NOT NULL,
	"charge_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"valid_until" date NOT NULL,
	"note_to_guest" text,
	"token_hash" text,
	"sent_at" timestamp with time zone,
	"sent_method" "quote_send_method",
	"declined_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "transport_quotes_requestId_unique" UNIQUE("request_id"),
	CONSTRAINT "transport_quotes_tokenHash_unique" UNIQUE("token_hash"),
	CONSTRAINT "transport_quotes_charge_range" CHECK ("transport_quotes"."charge_minor" BETWEEN 1 AND 10000000)
);
--> statement-breakpoint
CREATE TABLE "transport_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text DEFAULT 'TR-' || nextval('transport_reference_seq') NOT NULL,
	"status" "transport_request_status" DEFAULT 'new' NOT NULL,
	"transfer_type" "transfer_type" NOT NULL,
	"guest_name" text NOT NULL,
	"guest_email" text NOT NULL,
	"guest_phone" text,
	"arrival_flight" text,
	"arrival_date" date,
	"arrival_time" text,
	"departure_flight" text,
	"departure_date" date,
	"departure_time" text,
	"time_zone" text DEFAULT 'America/Nassau' NOT NULL,
	"pickup" text NOT NULL,
	"dropoff" text NOT NULL,
	"passengers" integer NOT NULL,
	"bags" integer,
	"notes" text,
	"declined_at" timestamp with time zone,
	"declined_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "transport_requests_reference_unique" UNIQUE("reference"),
	CONSTRAINT "transport_requests_email_lowercase" CHECK ("transport_requests"."guest_email" = lower("transport_requests"."guest_email")),
	CONSTRAINT "transport_requests_arrival_fields" CHECK (CASE WHEN "transport_requests"."transfer_type" IN ('arrival', 'round_trip') THEN num_nonnulls("transport_requests"."arrival_flight", "transport_requests"."arrival_date", "transport_requests"."arrival_time") = 3 ELSE num_nonnulls("transport_requests"."arrival_flight", "transport_requests"."arrival_date", "transport_requests"."arrival_time") = 0 END),
	CONSTRAINT "transport_requests_departure_fields" CHECK (CASE WHEN "transport_requests"."transfer_type" IN ('departure', 'round_trip') THEN num_nonnulls("transport_requests"."departure_flight", "transport_requests"."departure_date", "transport_requests"."departure_time") = 3 ELSE num_nonnulls("transport_requests"."departure_flight", "transport_requests"."departure_date", "transport_requests"."departure_time") = 0 END),
	CONSTRAINT "transport_requests_arrival_time_format" CHECK ("transport_requests"."arrival_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "transport_requests_departure_time_format" CHECK ("transport_requests"."departure_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "transport_requests_dates_in_order" CHECK ("transport_requests"."departure_date" >= "transport_requests"."arrival_date"),
	CONSTRAINT "transport_requests_passengers_range" CHECK ("transport_requests"."passengers" BETWEEN 1 AND 99),
	CONSTRAINT "transport_requests_bags_range" CHECK ("transport_requests"."bags" IS NULL OR "transport_requests"."bags" BETWEEN 0 AND 99)
);
--> statement-breakpoint
ALTER TABLE "transport_legs" ADD CONSTRAINT "transport_legs_quote_id_transport_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."transport_quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_quotes" ADD CONSTRAINT "transport_quotes_request_id_transport_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."transport_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_quotes" ADD CONSTRAINT "transport_quotes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_requests" ADD CONSTRAINT "transport_requests_declined_by_users_id_fk" FOREIGN KEY ("declined_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transport_legs_service_date_index" ON "transport_legs" USING btree ("service_date");--> statement-breakpoint
CREATE INDEX "transport_requests_status_index" ON "transport_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "transport_requests_arrival_date_index" ON "transport_requests" USING btree ("arrival_date");--> statement-breakpoint
CREATE INDEX "transport_requests_departure_date_index" ON "transport_requests" USING btree ("departure_date");--> statement-breakpoint
CREATE INDEX "transport_requests_created_at_index" ON "transport_requests" USING btree ("created_at");