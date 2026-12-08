CREATE TYPE "public"."booking_status" AS ENUM('draft', 'pending', 'confirmed', 'completed');--> statement-breakpoint
CREATE TYPE "public"."booking_type" AS ENUM('hotel', 'resort', 'cruise', 'package');--> statement-breakpoint
CREATE TYPE "public"."component_status" AS ENUM('pending', 'partially_paid', 'paid', 'booked', 'confirmed');--> statement-breakpoint
CREATE TYPE "public"."component_type" AS ENUM('flight', 'hotel', 'cruise', 'transport', 'other');--> statement-breakpoint
CREATE TYPE "public"."passenger_type" AS ENUM('adult', 'child', 'infant');--> statement-breakpoint
CREATE TYPE "public"."supplier_category" AS ENUM('airline', 'cruise_line', 'hotel', 'resort', 'tour_operator', 'transport', 'host_agency', 'other');--> statement-breakpoint
CREATE TYPE "public"."supplier_status" AS ENUM('active', 'archived');--> statement-breakpoint
CREATE SEQUENCE "public"."booking_reference_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "booking_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"previous_total_minor" bigint NOT NULL,
	"new_total_minor" bigint NOT NULL,
	"delta_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_adjustments_delta_matches" CHECK ("booking_adjustments"."delta_minor" = "booking_adjustments"."new_total_minor" - "booking_adjustments"."previous_total_minor")
);
--> statement-breakpoint
CREATE TABLE "booking_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"type" "component_type" NOT NULL,
	"details" text NOT NULL,
	"reference" text,
	"start_date" date NOT NULL,
	"end_date" date,
	"status" "component_status" DEFAULT 'pending' NOT NULL,
	"cost_minor" bigint,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "booking_components_dates_in_order" CHECK ("booking_components"."end_date" IS NULL OR "booking_components"."end_date" >= "booking_components"."start_date"),
	CONSTRAINT "booking_components_cost_range" CHECK ("booking_components"."cost_minor" IS NULL OR "booking_components"."cost_minor" BETWEEN 0 AND 100000000000)
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text DEFAULT 'BK-' || nextval('booking_reference_seq') NOT NULL,
	"client_id" uuid NOT NULL,
	"title" text NOT NULL,
	"type" "booking_type" NOT NULL,
	"destination" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"passenger_count" integer NOT NULL,
	"total_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"notes" text,
	"status" "booking_status" DEFAULT 'draft' NOT NULL,
	"archived_at" timestamp with time zone,
	"archived_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "bookings_reference_unique" UNIQUE("reference"),
	CONSTRAINT "bookings_dates_in_order" CHECK ("bookings"."end_date" >= "bookings"."start_date"),
	CONSTRAINT "bookings_passenger_count_range" CHECK ("bookings"."passenger_count" BETWEEN 1 AND 999),
	CONSTRAINT "bookings_total_range" CHECK ("bookings"."total_minor" BETWEEN 0 AND 100000000000)
);
--> statement-breakpoint
CREATE TABLE "passengers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"type" "passenger_type" NOT NULL,
	"date_of_birth" date,
	"is_lead" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" "supplier_category" NOT NULL,
	"contact_name" text,
	"email" text,
	"phone" text,
	"reference" text,
	"notes" text,
	"status" "supplier_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "suppliers_email_lowercase" CHECK ("suppliers"."email" = lower("suppliers"."email"))
);
--> statement-breakpoint
ALTER TABLE "booking_adjustments" ADD CONSTRAINT "booking_adjustments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_adjustments" ADD CONSTRAINT "booking_adjustments_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_components" ADD CONSTRAINT "booking_components_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_components" ADD CONSTRAINT "booking_components_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_components" ADD CONSTRAINT "booking_components_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passengers" ADD CONSTRAINT "passengers_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_adjustments_booking_id_index" ON "booking_adjustments" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_components_booking_id_index" ON "booking_components" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_components_supplier_id_index" ON "booking_components" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "bookings_client_id_index" ON "bookings" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "bookings_status_index" ON "bookings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "bookings_start_date_index" ON "bookings" USING btree ("start_date");--> statement-breakpoint
CREATE INDEX "bookings_created_at_index" ON "bookings" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "passengers_booking_id_index" ON "passengers" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "passengers_one_lead_per_booking" ON "passengers" USING btree ("booking_id") WHERE "passengers"."is_lead";--> statement-breakpoint
CREATE INDEX "suppliers_status_index" ON "suppliers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "suppliers_name_index" ON "suppliers" USING btree ("name");