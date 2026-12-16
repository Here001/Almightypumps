-- Verification codes: a second supplier (5sim) with numbers from many countries.
-- provider says who rented the number; country/operator are 5sim's names for it (NULL for TextVerified = United States).
ALTER TABLE sms_verifications ADD COLUMN provider text NOT NULL DEFAULT 'textverified' CHECK (provider IN ('textverified', 'fivesim'));
ALTER TABLE sms_verifications ADD COLUMN country text;
ALTER TABLE sms_verifications ADD COLUMN operator text;
