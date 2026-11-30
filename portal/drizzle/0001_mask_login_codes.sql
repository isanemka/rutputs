-- Maskera inloggningskoder i meddelanden som är färdigbehandlade (samma regel som redactBody i outbox.ts).
-- Köade och pågående utskick lämnas orörda: den förra driftsättningen kan fortfarande skicka dem medan bygget kör.
UPDATE "messages" SET "body" = regexp_replace("body", '[0-9]{4,}', '******', 'g') WHERE "kind" = 'login_code' AND "status" IN ('sent', 'failed', 'cancelled');
