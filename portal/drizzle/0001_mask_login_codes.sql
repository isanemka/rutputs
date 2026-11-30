-- Maskera inloggningskoder i meddelanden som redan har lämnat kön (samma regel som redactBody i outbox.ts).
UPDATE "messages" SET "body" = regexp_replace("body", '[0-9]{4,}', '******', 'g') WHERE "kind" = 'login_code' AND "status" <> 'queued';
