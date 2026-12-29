-- Tar bort testjobbet #1002 (kunden "TEST") från testförfrågan 29 december, så att nästa
-- riktiga jobb får nummer 1002. Gör ingenting om #1002 är något annat jobb eller har fått ett bud.
DO $$
DECLARE
  test_customer integer;
  test_property integer;
BEGIN
  -- Ingen ny förfrågan får ta ett nummer medan serien backas.
  LOCK TABLE jobs IN SHARE ROW EXCLUSIVE MODE;

  SELECT j.customer_id, j.property_id INTO test_customer, test_property
  FROM jobs j JOIN customers c ON c.id = j.customer_id
  WHERE j.id = 1002 AND j.status IN ('new', 'cancelled') AND c.name = 'TEST'
    AND NOT EXISTS (SELECT 1 FROM bids WHERE job_id = 1002);

  IF FOUND THEN
    DELETE FROM job_invitations WHERE job_id = 1002;
    DELETE FROM messages WHERE job_id = 1002;
    DELETE FROM job_events WHERE job_id = 1002;
    DELETE FROM jobs WHERE id = 1002;
    DELETE FROM properties WHERE id = test_property AND NOT EXISTS (SELECT 1 FROM jobs WHERE property_id = test_property);
    DELETE FROM customers WHERE id = test_customer
      AND NOT EXISTS (SELECT 1 FROM jobs WHERE customer_id = test_customer)
      AND NOT EXISTS (SELECT 1 FROM properties WHERE customer_id = test_customer);

    -- Nästa jobb får numret efter det högsta som finns kvar.
    PERFORM setval('jobs_id_seq', (SELECT COALESCE(max(id), 1000) + 1 FROM jobs), false);
  END IF;
END $$;
