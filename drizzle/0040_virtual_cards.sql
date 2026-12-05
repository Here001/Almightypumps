-- 2026-12-05: virtual dollar cards (issued through Flutterwave). Card numbers/CVV are NEVER stored here: only the
-- provider's card id and the last 4 digits. The cardholder details Flutterwave requires are stored encrypted.
ALTER TABLE holds DROP CONSTRAINT IF EXISTS holds_purpose_check;
ALTER TABLE holds ADD CONSTRAINT holds_purpose_check CHECK (purpose IN
  ('smm_order', 'escrow', 'withdrawal', 'shop_order', 'sms_verify', 'esim_order', 'gift_card', 'airtime', 'travel_esim', 'shipping', 'vcard'));

CREATE TABLE card_holders (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  details_enc text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE virtual_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id serial UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  provider_card_id text,
  last4 text,
  name_on_card text NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'frozen', 'closed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX virtual_cards_user_idx ON virtual_cards (user_id, created_at DESC);

-- Every money movement on a card: creating it, adding money, closing it (refund of what was left).
CREATE TABLE virtual_card_ops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES virtual_cards(id),
  user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('create', 'fund', 'close')),
  usd_cents integer NOT NULL,
  amount_kobo bigint NOT NULL,
  fee_kobo bigint NOT NULL DEFAULT 0,
  rate_kobo bigint NOT NULL,
  hold_id uuid REFERENCES holds(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX virtual_card_ops_card_idx ON virtual_card_ops (card_id, created_at DESC);
CREATE INDEX virtual_card_ops_pending_idx ON virtual_card_ops (created_at) WHERE status = 'pending';
