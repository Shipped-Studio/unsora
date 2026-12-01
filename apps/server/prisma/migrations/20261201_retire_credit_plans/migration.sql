-- Monthly credits ("AI Studio") plans are no longer sold: a user has one
-- subscription, the scheduler plan, and buys credits as one-time top-ups.
-- The plans stay (switched off) so subscriptions already on them still route
-- through credit-subscription.service until they're cancelled.
UPDATE "plans"
SET "isActive" = false, "isPopular" = false, "updatedAt" = now()
WHERE "type" = 'CREDIT_SUBSCRIPTION';
