-- A spectrum template's channel shares are percents of its own base power (the editor saves them so -
-- plugins/aquarium-light-control/ui/AquariumLightControlTemplatesTab.jsx), so they add up to 100. The seeded
-- templates (010, the demo's own) added up to 25-350 %: "Sunny Day" - 90 W base, 305 % of it in its channels,
-- so its plant channels (140 %) came out above all the light, and the day editor's green plant line ran over
-- the yellow one (the user, 2026-11-10). Brought to 100 %, each channel's watts kept: the base power becomes
-- the channels' real sum, every share divided by the old sum. A template already at 100 % (saved by the
-- editor) or empty is left. The MPT columns - the light plugin's recalcAll at the start.
BEGIN;

UPDATE light_templates t
SET base_power_watts = round((t.base_power_watts * s.total / 100)::numeric, 2),
    channel_spectrum = (
      SELECT jsonb_agg(round((x::numeric * 100 / s.total), 3) ORDER BY i)
      FROM jsonb_array_elements_text(t.channel_spectrum) WITH ORDINALITY AS e(x, i))
FROM (
  SELECT id, (SELECT sum(x::numeric) FROM jsonb_array_elements_text(channel_spectrum) x) AS total
  FROM light_templates
) s
WHERE s.id = t.id AND s.total > 0 AND abs(s.total - 100) > 0.5;

COMMIT;
