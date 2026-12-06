-- Tar bort testjobbet #1001 (kunden "TestPerson", avbokat) från provkörningen 30 november,
-- så att det första riktiga jobbet får nummer 1001. Gör ingenting om #1001 är något annat jobb.
DO $$
DECLARE
  test_customer integer;
  test_property integer;
BEGIN
  SELECT j.customer_id, j.property_id INTO test_customer, test_property
  FROM jobs j JOIN customers c ON c.id = j.customer_id
  WHERE j.id = 1001 AND j.status = 'cancelled' AND c.name = 'TestPerson';

  IF FOUND THEN
    DELETE FROM bid_slots WHERE bid_id IN (SELECT id FROM bids WHERE job_id = 1001);
    DELETE FROM bids WHERE job_id = 1001;
    DELETE FROM job_invitations WHERE job_id = 1001;
    DELETE FROM messages WHERE job_id = 1001;
    DELETE FROM job_events WHERE job_id = 1001;
    DELETE FROM jobs WHERE id = 1001;
    DELETE FROM properties WHERE id = test_property AND NOT EXISTS (SELECT 1 FROM jobs WHERE property_id = test_property);
    DELETE FROM customers WHERE id = test_customer
      AND NOT EXISTS (SELECT 1 FROM jobs WHERE customer_id = test_customer)
      AND NOT EXISTS (SELECT 1 FROM properties WHERE customer_id = test_customer);
  END IF;

  -- Finns inga jobb kvar får nästa jobb nummer 1001.
  IF NOT EXISTS (SELECT 1 FROM jobs) THEN
    PERFORM setval('jobs_id_seq', 1001, false);
  END IF;
END $$;
