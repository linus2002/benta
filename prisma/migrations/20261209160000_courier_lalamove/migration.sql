-- Lalamove (same-city, on-demand). Off until an admin enables it after adding API keys.
INSERT INTO "Courier" ("code", "name", "isActive", "baseFee", "perKgFee", "interIslandSurcharge", "etaDaysMin", "etaDaysMax", "config")
VALUES ('LALAMOVE', 'Lalamove', false, 12000, 1000, 0, 0, 0, '{}')
ON CONFLICT ("code") DO NOTHING;
