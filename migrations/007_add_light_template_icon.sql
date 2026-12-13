-- Light Profiles (renamed from "Templates", AGENTS_TO_DO.md 2026-09-01 -
-- Light Program Editor feedback round) - optional icon per profile
-- (emoji or short glyph), purely decorative for the list/edit UI,
-- nullable since most templates won't bother setting one.
ALTER TABLE light_templates ADD COLUMN IF NOT EXISTS icon text;
