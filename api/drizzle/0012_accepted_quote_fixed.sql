-- Profit and the guest's payment both depend on an accepted quote's price, so it never changes
-- after acceptance, whatever the app does.
CREATE FUNCTION reject_accepted_quote_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'accepted' AND
     (NEW.status, NEW.charge_minor, NEW.currency)
     IS DISTINCT FROM (OLD.status, OLD.charge_minor, OLD.currency) THEN
    RAISE EXCEPTION 'An accepted quote''s status and charge can''t change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER transport_quotes_accepted_fixed
  BEFORE UPDATE ON transport_quotes
  FOR EACH ROW EXECUTE FUNCTION reject_accepted_quote_change();
