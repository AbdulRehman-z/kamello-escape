-- A record's copy of its rule and its amounts never change after it is created (Handover §4:
-- "Snapshot rule/base/currency at record creation; changes use adjustments").
CREATE FUNCTION reject_commission_snapshot_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.booking_id, NEW.supplier_id, NEW.rule_id, NEW.commission_type, NEW.rate_bps,
      NEW.fixed_minor, NEW.host_share_type, NEW.host_share_bps, NEW.host_share_minor,
      NEW.host_agency_id, NEW.base_minor, NEW.gross_minor, NEW.host_minor, NEW.net_minor,
      NEW.currency, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM
     (OLD.booking_id, OLD.supplier_id, OLD.rule_id, OLD.commission_type, OLD.rate_bps,
      OLD.fixed_minor, OLD.host_share_type, OLD.host_share_bps, OLD.host_share_minor,
      OLD.host_agency_id, OLD.base_minor, OLD.gross_minor, OLD.host_minor, OLD.net_minor,
      OLD.currency, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'A commission record''s rule and amounts can''t change: add an adjustment';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER commissions_snapshot_fixed
  BEFORE UPDATE ON commissions
  FOR EACH ROW EXECUTE FUNCTION reject_commission_snapshot_change();
--> statement-breakpoint
CREATE TRIGGER commission_adjustments_append_only
  BEFORE UPDATE OR DELETE ON commission_adjustments
  FOR EACH ROW EXECUTE FUNCTION reject_change();
