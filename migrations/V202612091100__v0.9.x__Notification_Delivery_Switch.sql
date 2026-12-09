-- =====================================================================================================
-- Credentialing notifications are delivered through MJ's work queue (plan Phase 8, Task 40).
--
-- Notifications.Queue still writes each NotificationLog outbox row in the operation's transaction (the row stays
-- the dedupe record, UQ_NotificationLog_EventKey) and now also publishes one message per new row to the
-- 'credentialing.notifications' topic, enlisted in the same transaction and deduplicated by EventKey. The
-- 'credentialing.notifications.deliver' subscription's handler sends a row only while it is undelivered, so a
-- redelivered message sends nothing.
--
-- The Notifications.Deliver sweep becomes drain-only: it delivers rows created BEFORE this marker (which have no
-- message) and leaves every later row to the queue. The marker is the SweepRun row (StepName
-- 'Notifications.Deliver', Slot 'SwitchedAt'); its StartedAt is the moment this migration is applied.
-- =====================================================================================================

INSERT INTO ${flyway:defaultSchema}.[SweepRun] ([ID], [StepName], [Slot], [ClaimID], [StartedAt], [FinishedAt], [Outcome])
VALUES ('8D046645-E36B-4E43-8CE4-C1A911653D67', N'Notifications.Deliver', N'SwitchedAt', '8D046645-E36B-4E43-8CE4-C1A911653D67', SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET(),
        N'Notification delivery switched to the credentialing.notifications work-queue topic.');
GO
