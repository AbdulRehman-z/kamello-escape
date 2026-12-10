CREATE TYPE "public"."commission_rule_level" AS ENUM('default', 'supplier', 'booking');--> statement-breakpoint
CREATE TYPE "public"."commission_status" AS ENUM('pending', 'received');--> statement-breakpoint
CREATE TYPE "public"."commission_value_type" AS ENUM('percentage', 'fixed');--> statement-breakpoint
CREATE TABLE "commission_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"commission_id" uuid NOT NULL,
	"gross_delta_minor" bigint NOT NULL,
	"host_delta_minor" bigint NOT NULL,
	"net_delta_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_adjustments_net_matches" CHECK ("commission_adjustments"."net_delta_minor" = "commission_adjustments"."gross_delta_minor" - "commission_adjustments"."host_delta_minor"),
	CONSTRAINT "commission_adjustments_gross_not_zero" CHECK ("commission_adjustments"."gross_delta_minor" <> 0)
);
--> statement-breakpoint
CREATE TABLE "commission_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"level" "commission_rule_level" NOT NULL,
	"supplier_id" uuid,
	"booking_id" uuid,
	"commission_type" "commission_value_type" NOT NULL,
	"rate_bps" integer,
	"fixed_minor" bigint,
	"host_share_type" "commission_value_type" NOT NULL,
	"host_share_bps" integer,
	"host_share_minor" bigint,
	"host_agency_id" uuid,
	"currency" char(3) NOT NULL,
	"archived_at" timestamp with time zone,
	"archived_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "commission_rules_level_target" CHECK (CASE "commission_rules"."level" WHEN 'default' THEN "commission_rules"."supplier_id" IS NULL AND "commission_rules"."booking_id" IS NULL WHEN 'supplier' THEN "commission_rules"."supplier_id" IS NOT NULL AND "commission_rules"."booking_id" IS NULL ELSE "commission_rules"."supplier_id" IS NOT NULL AND "commission_rules"."booking_id" IS NOT NULL END),
	CONSTRAINT "commission_rules_commission_value" CHECK (CASE WHEN "commission_rules"."commission_type" = 'percentage' THEN "commission_rules"."rate_bps" IS NOT NULL AND "commission_rules"."rate_bps" BETWEEN 0 AND 10000 AND "commission_rules"."fixed_minor" IS NULL ELSE "commission_rules"."fixed_minor" IS NOT NULL AND "commission_rules"."fixed_minor" BETWEEN 1 AND 10000000 AND "commission_rules"."rate_bps" IS NULL END),
	CONSTRAINT "commission_rules_host_share_value" CHECK (CASE WHEN "commission_rules"."host_share_type" = 'percentage' THEN "commission_rules"."host_share_bps" IS NOT NULL AND "commission_rules"."host_share_bps" BETWEEN 0 AND 10000 AND "commission_rules"."host_share_minor" IS NULL ELSE "commission_rules"."host_share_minor" IS NOT NULL AND "commission_rules"."host_share_minor" BETWEEN 0 AND 10000000 AND "commission_rules"."host_share_bps" IS NULL END)
);
--> statement-breakpoint
CREATE TABLE "commissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"commission_type" "commission_value_type" NOT NULL,
	"rate_bps" integer,
	"fixed_minor" bigint,
	"host_share_type" "commission_value_type" NOT NULL,
	"host_share_bps" integer,
	"host_share_minor" bigint,
	"host_agency_id" uuid,
	"base_minor" bigint NOT NULL,
	"gross_minor" bigint NOT NULL,
	"host_minor" bigint NOT NULL,
	"net_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"status" "commission_status" DEFAULT 'pending' NOT NULL,
	"expected_on" date,
	"received_on" date,
	"payment_reference" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "commissions_booking_supplier" UNIQUE("booking_id","supplier_id"),
	CONSTRAINT "commissions_net_matches" CHECK ("commissions"."net_minor" = "commissions"."gross_minor" - "commissions"."host_minor"),
	CONSTRAINT "commissions_amounts_range" CHECK ("commissions"."base_minor" BETWEEN 0 AND 100000000000 AND "commissions"."gross_minor" BETWEEN 0 AND 100000000000 AND "commissions"."host_minor" BETWEEN 0 AND "commissions"."gross_minor"),
	CONSTRAINT "commissions_received_on" CHECK (("commissions"."status" = 'received') = ("commissions"."received_on" IS NOT NULL)),
	CONSTRAINT "commissions_commission_value" CHECK (CASE WHEN "commissions"."commission_type" = 'percentage' THEN "commissions"."rate_bps" IS NOT NULL AND "commissions"."rate_bps" BETWEEN 0 AND 10000 AND "commissions"."fixed_minor" IS NULL ELSE "commissions"."fixed_minor" IS NOT NULL AND "commissions"."fixed_minor" BETWEEN 1 AND 10000000 AND "commissions"."rate_bps" IS NULL END),
	CONSTRAINT "commissions_host_share_value" CHECK (CASE WHEN "commissions"."host_share_type" = 'percentage' THEN "commissions"."host_share_bps" IS NOT NULL AND "commissions"."host_share_bps" BETWEEN 0 AND 10000 AND "commissions"."host_share_minor" IS NULL ELSE "commissions"."host_share_minor" IS NOT NULL AND "commissions"."host_share_minor" BETWEEN 0 AND 10000000 AND "commissions"."host_share_bps" IS NULL END)
);
--> statement-breakpoint
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_commission_id_commissions_id_fk" FOREIGN KEY ("commission_id") REFERENCES "public"."commissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_host_agency_id_suppliers_id_fk" FOREIGN KEY ("host_agency_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_rule_id_commission_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."commission_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_host_agency_id_suppliers_id_fk" FOREIGN KEY ("host_agency_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commission_adjustments_commission_id_index" ON "commission_adjustments" USING btree ("commission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "commission_rules_one_default" ON "commission_rules" USING btree ("level") WHERE "commission_rules"."level" = 'default' AND "commission_rules"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "commission_rules_one_per_supplier" ON "commission_rules" USING btree ("supplier_id") WHERE "commission_rules"."level" = 'supplier' AND "commission_rules"."archived_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "commission_rules_one_per_booking_supplier" ON "commission_rules" USING btree ("booking_id","supplier_id") WHERE "commission_rules"."level" = 'booking' AND "commission_rules"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "commissions_supplier_id_index" ON "commissions" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "commissions_status_index" ON "commissions" USING btree ("status");