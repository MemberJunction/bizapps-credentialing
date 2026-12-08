-- =====================================================================================================
-- AI review runs are worked through MJ's work queue (plan Phase 8, Task 40).
--
-- Every ReviewRun insert (LockedRunScope.InsertRun: ReviewRunQueue.Enqueue, the conversation's Reply runs, an
-- evaluation's Replay runs) now publishes one message to the 'credentialing.review-runs' topic in the same
-- transaction, partitioned by application. The 'credentialing.review-runs.run' subscription (PartitionMode
-- 'Exclusive', MaxAttempts 3 = ReviewRunQueue.MaxAttempts) works the run; the queue owns the retry.
--
-- The ReviewRunQueue.Sweep step becomes drain-only: it claims, runs and requeues only runs created BEFORE this
-- marker (which have no message) and leaves every later run to the queue. The marker is the SweepRun row
-- (StepName 'ReviewRunQueue.Sweep', Slot 'SwitchedAt'); its StartedAt is the moment this migration is applied.
-- =====================================================================================================

INSERT INTO ${flyway:defaultSchema}.[SweepRun] ([ID], [StepName], [Slot], [ClaimID], [StartedAt], [FinishedAt], [Outcome])
VALUES ('2554EDB7-24FD-4737-A48B-4815AC11BBBC', N'ReviewRunQueue.Sweep', N'SwitchedAt', '2554EDB7-24FD-4737-A48B-4815AC11BBBC', SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET(),
        N'AI review runs switched to the credentialing.review-runs work-queue topic.');
GO
