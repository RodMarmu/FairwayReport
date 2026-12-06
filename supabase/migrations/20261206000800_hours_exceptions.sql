-- Fermetures exceptionnelles et horaires spéciaux (jours fériés, inventaire, compétition…).
-- [{ "id": "...", "from": "2026-12-25", "to": "2026-12-25", "facilities": ["club_house"] | ["*"],
--    "slots": [] (fermé) | [["10:00","16:00"]], "note": "Noël" }, ...]
alter table public.tenants add column hours_exceptions jsonb not null default '[]'::jsonb
  check (jsonb_typeof(hours_exceptions) = 'array' and jsonb_array_length(hours_exceptions) <= 200);
