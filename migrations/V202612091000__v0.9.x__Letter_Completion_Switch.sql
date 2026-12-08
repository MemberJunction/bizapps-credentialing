-- =====================================================================================================
-- Signed-decision letters complete through a durable step (plan Phase 8, Task 41).
--
-- Signing now enqueues 'Credentialing: Complete Letter' in its own transaction, so every decision signed
-- from here on gets its letter from that step if the signing's own post-commit attempt did not store it.
-- The SignAndIssue.CompleteLetters sweep becomes drain-only: it completes letters of decisions signed
-- BEFORE this marker (whose signing enqueued no step), and still removes orphaned letter files.
--
-- The marker is the SweepRun row (StepName 'SignAndIssue.CompleteLetters', Slot 'SwitchedAt'); its
-- StartedAt is the moment this migration is applied.
-- =====================================================================================================

INSERT INTO ${flyway:defaultSchema}.[SweepRun] ([ID], [StepName], [Slot], [ClaimID], [StartedAt], [FinishedAt], [Outcome])
VALUES ('5AFE1F89-3FB2-4588-A530-AD9EF47A65E4', N'SignAndIssue.CompleteLetters', N'SwitchedAt', '5AFE1F89-3FB2-4588-A530-AD9EF47A65E4', SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET(),
        N'Letter completion switched to the durable Credentialing: Complete Letter step.');
GO
