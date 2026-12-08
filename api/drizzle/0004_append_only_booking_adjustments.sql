CREATE TRIGGER booking_adjustments_append_only
  BEFORE UPDATE OR DELETE ON booking_adjustments
  FOR EACH ROW EXECUTE FUNCTION reject_change();
