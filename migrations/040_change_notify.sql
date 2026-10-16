-- Change notifications on this project's own tables (AGENTS_TO_DO.md
-- 2026-10-16, item 10; nexus-edge migrations/1690000000062 - the
-- notify_change() trigger function): a manual test / calibration entered,
-- a light template / program / curve / profile edited - the processes
-- caching them (plugins/aquarium/context.ts RECORD_TABLES, LIGHT_TABLES)
-- re-read at once. CREATE OR REPLACE - migrate-extra reruns every file.
CREATE OR REPLACE TRIGGER aquarium_manual_tests_notify_change AFTER INSERT OR UPDATE OR DELETE ON aquarium_manual_tests
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER aquarium_calibrations_notify_change AFTER INSERT OR UPDATE OR DELETE ON aquarium_calibrations
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER light_templates_notify_change AFTER INSERT OR UPDATE OR DELETE ON light_templates
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER light_programs_notify_change AFTER INSERT OR UPDATE OR DELETE ON light_programs
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER power_curves_notify_change AFTER INSERT OR UPDATE OR DELETE ON power_curves
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER weekly_profiles_notify_change AFTER INSERT OR UPDATE OR DELETE ON weekly_profiles
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER monthly_profiles_notify_change AFTER INSERT OR UPDATE OR DELETE ON monthly_profiles
  FOR EACH ROW EXECUTE FUNCTION notify_change();
CREATE OR REPLACE TRIGGER yearly_profiles_notify_change AFTER INSERT OR UPDATE OR DELETE ON yearly_profiles
  FOR EACH ROW EXECUTE FUNCTION notify_change();
