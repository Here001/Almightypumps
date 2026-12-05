-- 2026-12-05: a second card company (Sudo Africa) next to Flutterwave. Each card remembers who issued it.
ALTER TABLE virtual_cards ADD COLUMN provider text NOT NULL DEFAULT 'flutterwave' CHECK (provider IN ('flutterwave', 'sudo'));
-- Sudo: the id of the card's own wallet account (money is added by a transfer into it).
ALTER TABLE virtual_cards ADD COLUMN provider_account_id text;
