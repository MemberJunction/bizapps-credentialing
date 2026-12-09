-- =====================================================================================================
-- Submission dispatch moves onto a durable step (plan Phase 8, Task 39).
--
-- SubmitApplication now enqueues 'Credentialing: Dispatch Submission' in its own transaction, so every
-- application submitted from here on is dispatched by that step. The ApplicationEvents.Redispatch sweep
-- becomes drain-only: it dispatches applications submitted BEFORE this marker (whose submissions enqueued
-- no step) and leaves every later one to its step, so no submission is dispatched by both.
--
-- The marker is the SweepRun row (StepName 'ApplicationEvents.Redispatch', Slot 'SwitchedAt'); its
-- StartedAt is the moment this migration is applied. The sweep step is removed in the release after this
-- one, once no undispatched pre-switch application remains.
-- =====================================================================================================

INSERT INTO ${flyway:defaultSchema}.[SweepRun] ([ID], [StepName], [Slot], [ClaimID], [StartedAt], [FinishedAt], [Outcome])
VALUES ('C8E7DE77-C653-4259-9613-73A96BB43CDB', N'ApplicationEvents.Redispatch', N'SwitchedAt', 'C8E7DE77-C653-4259-9613-73A96BB43CDB', SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET(),
        N'Submission dispatch switched to the durable Credentialing: Dispatch Submission step.');
GO
