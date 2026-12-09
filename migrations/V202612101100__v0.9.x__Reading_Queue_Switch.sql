-- =====================================================================================================
-- Evidence reading is worked through MJ's work queue (plan Phase 8, Task 40).
--
-- An upload that leaves a document Pending (DatabaseIntakeTransaction.Insert) and a "Read again"
-- (RequeueReading) now publish one message to the 'credentialing.reading' topic in the same transaction,
-- partitioned by subject. The 'credentialing.reading.read' subscription (PartitionMode 'Exclusive',
-- MaxAttempts 3 = ReadingQueue.MaxAttempts) reads the document; the queue owns the retry.
--
-- The reading sweep becomes drain-only for the queue itself: it claims, reads and requeues only documents
-- created BEFORE this marker (which have no message). Its other steps (contributed steps, orphan removal,
-- the reading-committed hook's recovery) are unchanged. The marker is the SweepRun row (StepName
-- 'ReadingQueue.Sweep', Slot 'SwitchedAt'); its StartedAt is the moment this migration is applied.
-- =====================================================================================================

INSERT INTO ${flyway:defaultSchema}.[SweepRun] ([ID], [StepName], [Slot], [ClaimID], [StartedAt], [FinishedAt], [Outcome])
VALUES ('12F66667-E507-445C-9386-4DD421DE8F60', N'ReadingQueue.Sweep', N'SwitchedAt', '12F66667-E507-445C-9386-4DD421DE8F60', SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET(),
        N'Evidence reading switched to the credentialing.reading work-queue topic.');
GO
