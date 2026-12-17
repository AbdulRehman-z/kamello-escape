CREATE TYPE "public"."driver_status" AS ENUM('active', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."leg_status" AS ENUM('pending', 'assigned', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."transport_booking_status" AS ENUM('scheduled', 'in_progress', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."transport_expense_category" AS ENUM('fuel', 'tolls', 'parking', 'airport_fee', 'other');--> statement-breakpoint
ALTER TYPE "public"."transport_quote_status" ADD VALUE 'accepted';--> statement-breakpoint
ALTER TYPE "public"."transport_request_status" ADD VALUE 'accepted';--> statement-breakpoint
CREATE TABLE "drivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"vehicle" text,
	"plate" text,
	"status" "driver_status" DEFAULT 'active' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transport_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transport_booking_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" "document_mime_type" NOT NULL,
	"size_bytes" integer NOT NULL,
	"checksum_sha256" text NOT NULL,
	"object_key" text NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	"archived_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "transport_attachments_objectKey_unique" UNIQUE("object_key"),
	CONSTRAINT "transport_attachments_size_range" CHECK ("transport_attachments"."size_bytes" BETWEEN 1 AND 10485760)
);
--> statement-breakpoint
CREATE TABLE "transport_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"booking_id" uuid,
	"status" "transport_booking_status" DEFAULT 'scheduled' NOT NULL,
	"accepted_by" uuid NOT NULL,
	"completed_on" date,
	"completion_notes" text,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "transport_bookings_quoteId_unique" UNIQUE("quote_id"),
	CONSTRAINT "transport_bookings_completed_on" CHECK (("transport_bookings"."status" = 'completed') = ("transport_bookings"."completed_on" IS NOT NULL)),
	CONSTRAINT "transport_bookings_cancelled" CHECK (num_nonnulls("transport_bookings"."cancelled_at", "transport_bookings"."cancelled_by", "transport_bookings"."cancel_reason") = CASE WHEN "transport_bookings"."status" = 'cancelled' THEN 3 ELSE 0 END)
);
--> statement-breakpoint
CREATE TABLE "transport_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transport_booking_id" uuid NOT NULL,
	"category" "transport_expense_category" NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "transport_expenses_amount_range" CHECK ("transport_expenses"."amount_minor" BETWEEN 1 AND 10000000)
);
--> statement-breakpoint
ALTER TABLE "transport_legs" ADD COLUMN "status" "leg_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "transport_legs" ADD COLUMN "driver_id" uuid;--> statement-breakpoint
ALTER TABLE "transport_legs" ADD COLUMN "duration_minutes" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "transport_legs" ADD COLUMN "assignment_note" text;--> statement-breakpoint
ALTER TABLE "transport_legs" ADD COLUMN "driver_payable_minor" bigint;--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_attachments" ADD CONSTRAINT "transport_attachments_transport_booking_id_transport_bookings_id_fk" FOREIGN KEY ("transport_booking_id") REFERENCES "public"."transport_bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_attachments" ADD CONSTRAINT "transport_attachments_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_attachments" ADD CONSTRAINT "transport_attachments_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_bookings" ADD CONSTRAINT "transport_bookings_quote_id_transport_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."transport_quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_bookings" ADD CONSTRAINT "transport_bookings_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_bookings" ADD CONSTRAINT "transport_bookings_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_bookings" ADD CONSTRAINT "transport_bookings_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_expenses" ADD CONSTRAINT "transport_expenses_transport_booking_id_transport_bookings_id_fk" FOREIGN KEY ("transport_booking_id") REFERENCES "public"."transport_bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_expenses" ADD CONSTRAINT "transport_expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_expenses" ADD CONSTRAINT "transport_expenses_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drivers_status_index" ON "drivers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "transport_attachments_transport_booking_id_index" ON "transport_attachments" USING btree ("transport_booking_id");--> statement-breakpoint
CREATE INDEX "transport_bookings_booking_id_index" ON "transport_bookings" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "transport_bookings_status_index" ON "transport_bookings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "transport_expenses_transport_booking_id_index" ON "transport_expenses" USING btree ("transport_booking_id");--> statement-breakpoint
ALTER TABLE "transport_legs" ADD CONSTRAINT "transport_legs_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transport_legs_driver_id_service_date_index" ON "transport_legs" USING btree ("driver_id","service_date");--> statement-breakpoint
ALTER TABLE "transport_legs" ADD CONSTRAINT "transport_legs_driver_matches_status" CHECK (CASE "transport_legs"."status" WHEN 'pending' THEN "transport_legs"."driver_id" IS NULL WHEN 'cancelled' THEN true ELSE "transport_legs"."driver_id" IS NOT NULL END);--> statement-breakpoint
ALTER TABLE "transport_legs" ADD CONSTRAINT "transport_legs_payable" CHECK ("transport_legs"."driver_payable_minor" IS NULL OR ("transport_legs"."driver_id" IS NOT NULL AND "transport_legs"."driver_payable_minor" BETWEEN 0 AND 10000000));--> statement-breakpoint
ALTER TABLE "transport_legs" ADD CONSTRAINT "transport_legs_duration_range" CHECK ("transport_legs"."duration_minutes" BETWEEN 15 AND 720);