-- ============================================================
-- BizApps Credentialing: stage plan, application kinds, hooks, checks and staff tasks (v0.3.x)
--
-- Five new tables (ProgramVersionStage, ProgramVersionHook, HookRun, ApplicationCheck, StaffTask),
-- stage-plan settings on ProgramVersion, application Kind and expanded stage catalogue on
-- Application, and backfill of ProgramVersionStage from RequiresScreening / RequiresExecutiveApproval.
-- System columns, foreign-key indexes, views and stored procedures are CodeGen's.
-- ============================================================

-- 1. ProgramVersionStage
CREATE TABLE ${flyway:defaultSchema}.[ProgramVersionStage] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ProgramVersionStage] PRIMARY KEY CONSTRAINT [DF_ProgramVersionStage_ID] DEFAULT (NEWSEQUENTIALID()),
    [ProgramVersionID] UNIQUEIDENTIFIER NOT NULL,
    [StageCode] NVARCHAR(30) NOT NULL,
    [WindowDays] INT NULL,
    CONSTRAINT [FK_ProgramVersionStage_ProgramVersion] FOREIGN KEY ([ProgramVersionID]) REFERENCES ${flyway:defaultSchema}.[ProgramVersion]([ID]),
    CONSTRAINT [UQ_ProgramVersionStage_ProgramVersionID_StageCode] UNIQUE ([ProgramVersionID], [StageCode]),
    CONSTRAINT [CK_ProgramVersionStage_StageCode] CHECK ([StageCode] IN (N'Screening', N'Site Visit', N'Team Report', N'Response to Report', N'Executive Sign-Off')),
    CONSTRAINT [CK_ProgramVersionStage_WindowDays] CHECK ([WindowDays] IS NULL OR [WindowDays] >= 1)
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'An optional workflow stage enabled by a program version''s stage plan.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionStage';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the program version stage record.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionStage',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The program version whose stage plan enables this optional stage.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionStage',
    @level2type = N'COLUMN', @level2name = N'ProgramVersionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Catalogue code of the enabled optional stage.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionStage',
    @level2type = N'COLUMN', @level2name = N'StageCode';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional window in days for the stage, such as the applicant response window for Response to Report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionStage',
    @level2type = N'COLUMN', @level2name = N'WindowDays';
GO

-- 2. ProgramVersionHook
CREATE TABLE ${flyway:defaultSchema}.[ProgramVersionHook] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ProgramVersionHook] PRIMARY KEY CONSTRAINT [DF_ProgramVersionHook_ID] DEFAULT (NEWSEQUENTIALID()),
    [ProgramVersionID] UNIQUEIDENTIFIER NOT NULL,
    [Name] NVARCHAR(255) NOT NULL,
    [StageCode] NVARCHAR(30) NULL,
    [HookPoint] NVARCHAR(20) NOT NULL,
    [TargetKind] NVARCHAR(10) NOT NULL,
    [ActionID] UNIQUEIDENTIFIER NULL,
    [AgentID] UNIQUEIDENTIFIER NULL,
    [IsBlocking] BIT NOT NULL CONSTRAINT [DF_ProgramVersionHook_IsBlocking] DEFAULT (0),
    [TimeoutHours] INT NULL,
    [OnFailure] NVARCHAR(20) NOT NULL CONSTRAINT [DF_ProgramVersionHook_OnFailure] DEFAULT (N'Hold'),
    [Sequence] INT NOT NULL CONSTRAINT [DF_ProgramVersionHook_Sequence] DEFAULT (0),
    CONSTRAINT [FK_ProgramVersionHook_ProgramVersion] FOREIGN KEY ([ProgramVersionID]) REFERENCES ${flyway:defaultSchema}.[ProgramVersion]([ID]),
    CONSTRAINT [FK_ProgramVersionHook_Action] FOREIGN KEY ([ActionID]) REFERENCES [${mjSchema}].[Action]([ID]),
    CONSTRAINT [FK_ProgramVersionHook_Agent] FOREIGN KEY ([AgentID]) REFERENCES [${mjSchema}].[AIAgent]([ID]),
    CONSTRAINT [CK_ProgramVersionHook_HookPoint] CHECK ([HookPoint] IN (N'On Enter', N'Gate', N'On Signed', N'On Issued', N'On Cycle Opened')),
    CONSTRAINT [CK_ProgramVersionHook_TargetKind] CHECK ([TargetKind] IN (N'Action', N'Agent')),
    CONSTRAINT [CK_ProgramVersionHook_Target] CHECK (([TargetKind] = N'Action' AND [ActionID] IS NOT NULL AND [AgentID] IS NULL) OR ([TargetKind] = N'Agent' AND [AgentID] IS NOT NULL AND [ActionID] IS NULL)),
    CONSTRAINT [CK_ProgramVersionHook_StageRequired] CHECK (([HookPoint] IN (N'On Enter', N'Gate') AND [StageCode] IS NOT NULL) OR ([HookPoint] NOT IN (N'On Enter', N'Gate') AND [StageCode] IS NULL)),
    CONSTRAINT [CK_ProgramVersionHook_StageCode] CHECK ([StageCode] IS NULL OR [StageCode] IN (N'Submitted', N'Screening', N'In Review', N'Site Visit', N'Team Report', N'Response to Report', N'Committee', N'Executive Sign-Off')),
    CONSTRAINT [CK_ProgramVersionHook_BlockingGate] CHECK ([IsBlocking] = 0 OR [HookPoint] = N'Gate'),
    CONSTRAINT [CK_ProgramVersionHook_TimeoutHours] CHECK ([TimeoutHours] IS NULL OR [TimeoutHours] >= 1),
    CONSTRAINT [CK_ProgramVersionHook_GateTimeout] CHECK ([HookPoint] <> N'Gate' OR [TimeoutHours] IS NOT NULL),
    CONSTRAINT [CK_ProgramVersionHook_OnFailure] CHECK ([OnFailure] IN (N'Hold', N'Pass With Flag', N'Fail'))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'An automation hook bound to a stage boundary or lifecycle event on a program version.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the program version hook.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The program version that owns this hook binding.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'ProgramVersionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Human-readable name of the hook shown on checks and automation settings.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'Name';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Application stage at which On Enter and Gate hooks fire; NULL for non-stage hook points.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'StageCode';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Lifecycle boundary at which the hook executes: On Enter, Gate, On Signed, On Issued, or On Cycle Opened.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'HookPoint';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether the hook invokes a MemberJunction Action or AIAgent.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'TargetKind';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'MemberJunction Action invoked when TargetKind is Action; NULL otherwise.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'ActionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'MemberJunction AI Agent invoked when TargetKind is Agent; NULL otherwise.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'AgentID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether this Gate hook must pass (or be overridden) before leaving its stage.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'IsBlocking';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Maximum hours before the hook target times out; required for Gate hooks.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'TimeoutHours';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Check outcome recorded when the hook fails or times out: Hold, Pass With Flag, or Fail.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'OnFailure';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display and firing order among hooks on the same version.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersionHook',
    @level2type = N'COLUMN', @level2name = N'Sequence';
GO

-- 3. HookRun
CREATE TABLE ${flyway:defaultSchema}.[HookRun] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_HookRun] PRIMARY KEY CONSTRAINT [DF_HookRun_ID] DEFAULT (NEWSEQUENTIALID()),
    [ProgramVersionHookID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ApplicationID] UNIQUEIDENTIFIER NULL,
    [CredentialID] UNIQUEIDENTIFIER NULL,
    [CycleID] UNIQUEIDENTIFIER NULL,
    [TriggerKey] NVARCHAR(200) NOT NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_HookRun_Status] DEFAULT (N'Running'),
    [StartedAt] DATETIMEOFFSET NOT NULL CONSTRAINT [DF_HookRun_StartedAt] DEFAULT (SYSDATETIMEOFFSET()),
    [FinishedAt] DATETIMEOFFSET NULL,
    [ParentTaskID] UNIQUEIDENTIFIER NULL,
    [Note] NVARCHAR(500) NULL,
    CONSTRAINT [FK_HookRun_ProgramVersionHook] FOREIGN KEY ([ProgramVersionHookID]) REFERENCES ${flyway:defaultSchema}.[ProgramVersionHook]([ID]),
    CONSTRAINT [FK_HookRun_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_HookRun_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_HookRun_Credential] FOREIGN KEY ([CredentialID]) REFERENCES ${flyway:defaultSchema}.[Credential]([ID]),
    CONSTRAINT [FK_HookRun_Cycle] FOREIGN KEY ([CycleID]) REFERENCES ${flyway:defaultSchema}.[Cycle]([ID]),
    CONSTRAINT [UQ_HookRun_ProgramVersionHookID_TriggerKey] UNIQUE ([ProgramVersionHookID], [TriggerKey]),
    CONSTRAINT [CK_HookRun_Status] CHECK ([Status] IN (N'Running', N'Complete', N'Failed', N'Superseded'))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'An execution record of a ProgramVersionHook triggered by a stage change, signature, issuance, or cycle opening.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the hook run.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The version hook definition that was triggered.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'ProgramVersionHookID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The credentialing subject this hook run concerns, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application that triggered this run, or NULL for credential/cycle-only triggers.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The credential that triggered this run for On Issued hooks, or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'CredentialID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The renewal cycle that triggered this run for On Cycle Opened hooks, or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'CycleID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Idempotency key identifying the triggering event (for example stage-change:<id>).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'TriggerKey';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Current status of the hook run: Running, Complete, Failed, or Superseded.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the hook run was started.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'StartedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the hook run reached a final status, or NULL while Running.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'FinishedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Parent MJ Task ID of the submitted task graph, or NULL before submission.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'ParentTaskID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Short note describing completion, supersession, or failure reason.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'HookRun',
    @level2type = N'COLUMN', @level2name = N'Note';
GO

-- 4. ApplicationCheck
CREATE TABLE ${flyway:defaultSchema}.[ApplicationCheck] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ApplicationCheck] PRIMARY KEY CONSTRAINT [DF_ApplicationCheck_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ProgramVersionHookID] UNIQUEIDENTIFIER NULL,
    [HookRunID] UNIQUEIDENTIFIER NULL,
    [StageCode] NVARCHAR(30) NOT NULL,
    [Name] NVARCHAR(255) NOT NULL,
    [Result] NVARCHAR(20) NOT NULL,
    [Summary] NVARCHAR(MAX) NULL,
    [EvidenceDocumentID] UNIQUEIDENTIFIER NULL,
    [RecordedAt] DATETIMEOFFSET NOT NULL CONSTRAINT [DF_ApplicationCheck_RecordedAt] DEFAULT (SYSDATETIMEOFFSET()),
    [IsCurrent] BIT NOT NULL CONSTRAINT [DF_ApplicationCheck_IsCurrent] DEFAULT (1),
    [OverriddenByUserID] UNIQUEIDENTIFIER NULL,
    [OverriddenAt] DATETIMEOFFSET NULL,
    [OverrideReason] NVARCHAR(MAX) NULL,
    CONSTRAINT [FK_ApplicationCheck_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_ApplicationCheck_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_ApplicationCheck_ProgramVersionHook] FOREIGN KEY ([ProgramVersionHookID]) REFERENCES ${flyway:defaultSchema}.[ProgramVersionHook]([ID]),
    CONSTRAINT [FK_ApplicationCheck_HookRun] FOREIGN KEY ([HookRunID]) REFERENCES ${flyway:defaultSchema}.[HookRun]([ID]),
    CONSTRAINT [FK_ApplicationCheck_EvidenceDocument] FOREIGN KEY ([EvidenceDocumentID]) REFERENCES ${flyway:defaultSchema}.[EvidenceDocument]([ID]),
    CONSTRAINT [FK_ApplicationCheck_OverriddenByUser] FOREIGN KEY ([OverriddenByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [CK_ApplicationCheck_Result] CHECK ([Result] IN (N'Passed', N'Failed', N'Needs Review'))
);
GO

CREATE UNIQUE INDEX [UQ_ApplicationCheck_OneCurrentHook]
    ON ${flyway:defaultSchema}.[ApplicationCheck]([ApplicationID], [ProgramVersionHookID])
    WHERE [IsCurrent] = 1 AND [ProgramVersionHookID] IS NOT NULL;
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A check result recorded for an application at a stage, optionally tied to a ProgramVersionHook and overridden by staff.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the application check.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application this check applies to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The version hook that produced this check, or NULL for non-hook checks.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'ProgramVersionHookID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The hook run that recorded this check, or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'HookRunID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Application stage at which this check was recorded.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'StageCode';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display name of the check.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'Name';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Outcome of the check: Passed, Failed, or Needs Review.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'Result';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Summary explanation of the check result.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'Summary';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional evidence document supporting this check result.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'EvidenceDocumentID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when this check result was recorded.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'RecordedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether this check is the current result for its application and hook.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'IsCurrent';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Staff user who overrode this check, or NULL if not overridden.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'OverriddenByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when staff overrode this check, or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'OverriddenAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Staff-entered reason when overriding a blocking check.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationCheck',
    @level2type = N'COLUMN', @level2name = N'OverrideReason';
GO

-- 5. StaffTask
CREATE TABLE ${flyway:defaultSchema}.[StaffTask] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_StaffTask] PRIMARY KEY CONSTRAINT [DF_StaffTask_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [TaskGraphTaskID] UNIQUEIDENTIFIER NOT NULL,
    [Name] NVARCHAR(255) NOT NULL,
    [Instructions] NVARCHAR(MAX) NULL,
    [DueAt] DATETIMEOFFSET NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_StaffTask_Status] DEFAULT (N'Open'),
    [CompletedByUserID] UNIQUEIDENTIFIER NULL,
    [CompletedAt] DATETIMEOFFSET NULL,
    [Note] NVARCHAR(MAX) NULL,
    CONSTRAINT [FK_StaffTask_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_StaffTask_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_StaffTask_CompletedByUser] FOREIGN KEY ([CompletedByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [UQ_StaffTask_TaskGraphTaskID] UNIQUE ([TaskGraphTaskID]),
    CONSTRAINT [CK_StaffTask_Status] CHECK ([Status] IN (N'Open', N'Done', N'Rejected', N'Withdrawn'))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A human task item created by the Credentialing human-task provider for an application.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the staff task.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application this staff task belongs to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The waiting MJ Task ID in the task graph engine that this staff task corresponds to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'TaskGraphTaskID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Title of the staff task.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'Name';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional instructions shown to staff completing the task.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'Instructions';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional due date for the staff task.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'DueAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Current status of the staff task: Open, Done, Rejected, or Withdrawn.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Staff user who completed or rejected this task, or NULL while Open.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'CompletedByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the task was completed, rejected, or withdrawn.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'CompletedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional staff note recorded when completing or rejecting the task.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'StaffTask',
    @level2type = N'COLUMN', @level2name = N'Note';
GO

-- 6. Alters to ProgramVersion
ALTER TABLE ${flyway:defaultSchema}.[ProgramVersion] ADD
    [DecisionMode] NVARCHAR(20) NOT NULL CONSTRAINT [DF_ProgramVersion_DecisionMode] DEFAULT (N'Passive Window') CONSTRAINT [CK_ProgramVersion_DecisionMode] CHECK ([DecisionMode] IN (N'Passive Window', N'Panel Vote')),
    [AIPreReviewOnSubmit] BIT NOT NULL CONSTRAINT [DF_ProgramVersion_AIPreReviewOnSubmit] DEFAULT (1);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'How the Committee stage reaches a decision: Passive Window or Panel Vote.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersion',
    @level2type = N'COLUMN', @level2name = N'DecisionMode';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether the built-in AI pre-review runs automatically when an application is submitted.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersion',
    @level2type = N'COLUMN', @level2name = N'AIPreReviewOnSubmit';
GO

-- 7. Alters to Application
DROP INDEX [UQ_Application_OneLive] ON ${flyway:defaultSchema}.[Application];
ALTER TABLE ${flyway:defaultSchema}.[Application] DROP CONSTRAINT [CK_Application_Status];
ALTER TABLE ${flyway:defaultSchema}.[Application] ADD
    [Kind] NVARCHAR(30) NOT NULL CONSTRAINT [DF_Application_Kind] DEFAULT (N'Initial') CONSTRAINT [CK_Application_Kind] CHECK ([Kind] IN (N'Initial', N'Renewal', N'Monitoring Report', N'Interim Report', N'Substantive Change'));
GO

UPDATE ${flyway:defaultSchema}.[Application]
SET [Kind] = N'Renewal'
WHERE [IsRenewal] = 1;
GO

ALTER TABLE ${flyway:defaultSchema}.[Application] ADD
    CONSTRAINT [CK_Application_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Screening', N'In Review', N'Info Requested', N'Site Visit', N'Team Report', N'Response to Report', N'Committee', N'Executive Sign-Off', N'Decided', N'Closed', N'Withdrawn'));
GO

CREATE UNIQUE INDEX [UQ_Application_OneLive]
    ON ${flyway:defaultSchema}.[Application]([SubjectID], [ProgramVersionID], [CycleID], [Kind])
    WHERE [Status] <> N'Decided' AND [Status] <> N'Closed' AND [Status] <> N'Withdrawn' AND [IsHistorical] = 0 AND [Kind] IN (N'Initial', N'Renewal');
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Application kind: Initial, Renewal, Monitoring Report, Interim Report, or Substantive Change.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Application',
    @level2type = N'COLUMN', @level2name = N'Kind';
GO

-- 8. Backfill ProgramVersionStage from existing boolean toggles
INSERT INTO ${flyway:defaultSchema}.[ProgramVersionStage] ([ProgramVersionID], [StageCode], [WindowDays])
SELECT [ID], N'Screening', NULL
FROM ${flyway:defaultSchema}.[ProgramVersion]
WHERE [RequiresScreening] = 1;

INSERT INTO ${flyway:defaultSchema}.[ProgramVersionStage] ([ProgramVersionID], [StageCode], [WindowDays])
SELECT [ID], N'Executive Sign-Off', NULL
FROM ${flyway:defaultSchema}.[ProgramVersion]
WHERE [RequiresExecutiveApproval] = 1;
GO



















































/* ============================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   Generated by MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialing']).
   Contains entity/field/relationship metadata, system columns, FK indexes, base views,
   and CRUD stored procedures.
   ============================================================================================ */

/* SQL generated to create new entity MJ_BizApps_Credentialing: Program Version Hooks */

      INSERT INTO [${mjSchema}].[Entity] (
         [ID],
         [Name],
         [DisplayName],
         [Description],
         [NameSuffix],
         [BaseTable],
         [BaseView],
         [SchemaName],
         [IncludeInAPI],
         [AllowUserSearchAPI],
         [AllowCaching],
         [TrackRecordChanges],
         [AuditRecordAccess],
         [AuditViewRuns],
         [AllowAllRowsAPI],
         [AllowCreateAPI],
         [AllowUpdateAPI],
         [AllowDeleteAPI],
         [UserViewMaxRows]
         , [__mj_CreatedAt]
         , [__mj_UpdatedAt]
      )
      VALUES (
         '7c70a948-82ae-4f87-a07c-e01b496a5fb4',
         'MJ_BizApps_Credentialing: Program Version Hooks',
         'Program Version Hooks',
         'An automation hook bound to a stage boundary or lifecycle event on a program version.',
         NULL,
         'ProgramVersionHook',
         'vwProgramVersionHooks',
         '${flyway:defaultSchema}',
         1,
         1,
         0,
         1,
         0,
         0,
         0,
         1,
         1,
         1,
         1000
         , GETUTCDATE()
         , GETUTCDATE()
      );

/* SQL generated to add entity MJ_BizApps_Credentialing: Program Version Hooks to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '7c70a948-82ae-4f87-a07c-e01b496a5fb4', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Program Version Hooks for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('7c70a948-82ae-4f87-a07c-e01b496a5fb4' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('7c70a948-82ae-4f87-a07c-e01b496a5fb4' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Program Version Hooks for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('7c70a948-82ae-4f87-a07c-e01b496a5fb4' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('7c70a948-82ae-4f87-a07c-e01b496a5fb4' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Hook Runs */

      INSERT INTO [${mjSchema}].[Entity] (
         [ID],
         [Name],
         [DisplayName],
         [Description],
         [NameSuffix],
         [BaseTable],
         [BaseView],
         [SchemaName],
         [IncludeInAPI],
         [AllowUserSearchAPI],
         [AllowCaching],
         [TrackRecordChanges],
         [AuditRecordAccess],
         [AuditViewRuns],
         [AllowAllRowsAPI],
         [AllowCreateAPI],
         [AllowUpdateAPI],
         [AllowDeleteAPI],
         [UserViewMaxRows]
         , [__mj_CreatedAt]
         , [__mj_UpdatedAt]
      )
      VALUES (
         'a36b5ee2-0ec0-4e26-aff0-4b2703c75d05',
         'MJ_BizApps_Credentialing: Hook Runs',
         'Hook Runs',
         'An execution record of a ProgramVersionHook triggered by a stage change, signature, issuance, or cycle opening.',
         NULL,
         'HookRun',
         'vwHookRuns',
         '${flyway:defaultSchema}',
         1,
         1,
         0,
         1,
         0,
         0,
         0,
         1,
         1,
         1,
         1000
         , GETUTCDATE()
         , GETUTCDATE()
      );

/* SQL generated to add entity MJ_BizApps_Credentialing: Hook Runs to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', 'a36b5ee2-0ec0-4e26-aff0-4b2703c75d05', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Hook Runs for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('a36b5ee2-0ec0-4e26-aff0-4b2703c75d05' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('a36b5ee2-0ec0-4e26-aff0-4b2703c75d05' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Hook Runs for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('a36b5ee2-0ec0-4e26-aff0-4b2703c75d05' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('a36b5ee2-0ec0-4e26-aff0-4b2703c75d05' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Application Checks */

      INSERT INTO [${mjSchema}].[Entity] (
         [ID],
         [Name],
         [DisplayName],
         [Description],
         [NameSuffix],
         [BaseTable],
         [BaseView],
         [SchemaName],
         [IncludeInAPI],
         [AllowUserSearchAPI],
         [AllowCaching],
         [TrackRecordChanges],
         [AuditRecordAccess],
         [AuditViewRuns],
         [AllowAllRowsAPI],
         [AllowCreateAPI],
         [AllowUpdateAPI],
         [AllowDeleteAPI],
         [UserViewMaxRows]
         , [__mj_CreatedAt]
         , [__mj_UpdatedAt]
      )
      VALUES (
         '3962c586-b0d5-41bc-af11-ad308b3e975c',
         'MJ_BizApps_Credentialing: Application Checks',
         'Application Checks',
         'A check result recorded for an application at a stage, optionally tied to a ProgramVersionHook and overridden by staff.',
         NULL,
         'ApplicationCheck',
         'vwApplicationChecks',
         '${flyway:defaultSchema}',
         1,
         1,
         0,
         1,
         0,
         0,
         0,
         1,
         1,
         1,
         1000
         , GETUTCDATE()
         , GETUTCDATE()
      );

/* SQL generated to add entity MJ_BizApps_Credentialing: Application Checks to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '3962c586-b0d5-41bc-af11-ad308b3e975c', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Application Checks for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('3962c586-b0d5-41bc-af11-ad308b3e975c' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('3962c586-b0d5-41bc-af11-ad308b3e975c' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Application Checks for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('3962c586-b0d5-41bc-af11-ad308b3e975c' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('3962c586-b0d5-41bc-af11-ad308b3e975c' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Staff Tasks */

      INSERT INTO [${mjSchema}].[Entity] (
         [ID],
         [Name],
         [DisplayName],
         [Description],
         [NameSuffix],
         [BaseTable],
         [BaseView],
         [SchemaName],
         [IncludeInAPI],
         [AllowUserSearchAPI],
         [AllowCaching],
         [TrackRecordChanges],
         [AuditRecordAccess],
         [AuditViewRuns],
         [AllowAllRowsAPI],
         [AllowCreateAPI],
         [AllowUpdateAPI],
         [AllowDeleteAPI],
         [UserViewMaxRows]
         , [__mj_CreatedAt]
         , [__mj_UpdatedAt]
      )
      VALUES (
         '06fbd7c2-e32b-4491-be77-e1ca6baa1730',
         'MJ_BizApps_Credentialing: Staff Tasks',
         'Staff Tasks',
         'A human task item created by the Credentialing human-task provider for an application.',
         NULL,
         'StaffTask',
         'vwStaffTasks',
         '${flyway:defaultSchema}',
         1,
         1,
         0,
         1,
         0,
         0,
         0,
         1,
         1,
         1,
         1000
         , GETUTCDATE()
         , GETUTCDATE()
      );

/* SQL generated to add entity MJ_BizApps_Credentialing: Staff Tasks to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '06fbd7c2-e32b-4491-be77-e1ca6baa1730', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Staff Tasks for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('06fbd7c2-e32b-4491-be77-e1ca6baa1730' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('06fbd7c2-e32b-4491-be77-e1ca6baa1730' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Staff Tasks for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('06fbd7c2-e32b-4491-be77-e1ca6baa1730' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('06fbd7c2-e32b-4491-be77-e1ca6baa1730' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Program Version Stages */

      INSERT INTO [${mjSchema}].[Entity] (
         [ID],
         [Name],
         [DisplayName],
         [Description],
         [NameSuffix],
         [BaseTable],
         [BaseView],
         [SchemaName],
         [IncludeInAPI],
         [AllowUserSearchAPI],
         [AllowCaching],
         [TrackRecordChanges],
         [AuditRecordAccess],
         [AuditViewRuns],
         [AllowAllRowsAPI],
         [AllowCreateAPI],
         [AllowUpdateAPI],
         [AllowDeleteAPI],
         [UserViewMaxRows]
         , [__mj_CreatedAt]
         , [__mj_UpdatedAt]
      )
      VALUES (
         '1a8db81b-1eff-4525-af13-dcba73a56a69',
         'MJ_BizApps_Credentialing: Program Version Stages',
         'Program Version Stages',
         'An optional workflow stage enabled by a program version''s stage plan.',
         NULL,
         'ProgramVersionStage',
         'vwProgramVersionStages',
         '${flyway:defaultSchema}',
         1,
         1,
         0,
         1,
         0,
         0,
         0,
         1,
         1,
         1,
         1000
         , GETUTCDATE()
         , GETUTCDATE()
      );

/* SQL generated to add entity MJ_BizApps_Credentialing: Program Version Stages to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '1a8db81b-1eff-4525-af13-dcba73a56a69', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Program Version Stages for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('1a8db81b-1eff-4525-af13-dcba73a56a69' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('1a8db81b-1eff-4525-af13-dcba73a56a69' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Program Version Stages for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('1a8db81b-1eff-4525-af13-dcba73a56a69' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('1a8db81b-1eff-4525-af13-dcba73a56a69' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL text to update existing entities from schema */

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.HookRun */
ALTER TABLE [${flyway:defaultSchema}].[HookRun] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.HookRun */
UPDATE [${flyway:defaultSchema}].[HookRun] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.HookRun */
ALTER TABLE [${flyway:defaultSchema}].[HookRun] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.HookRun */
ALTER TABLE [${flyway:defaultSchema}].[HookRun] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_HookRun___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.HookRun */
ALTER TABLE [${flyway:defaultSchema}].[HookRun] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.HookRun */
UPDATE [${flyway:defaultSchema}].[HookRun] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.HookRun */
ALTER TABLE [${flyway:defaultSchema}].[HookRun] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.HookRun */
ALTER TABLE [${flyway:defaultSchema}].[HookRun] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_HookRun___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationCheck] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
UPDATE [${flyway:defaultSchema}].[ApplicationCheck] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationCheck] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationCheck] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ApplicationCheck___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationCheck] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
UPDATE [${flyway:defaultSchema}].[ApplicationCheck] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationCheck] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationCheck */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationCheck] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ApplicationCheck___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionStage] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
UPDATE [${flyway:defaultSchema}].[ProgramVersionStage] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionStage] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionStage] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ProgramVersionStage___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionStage] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
UPDATE [${flyway:defaultSchema}].[ProgramVersionStage] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionStage] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionStage */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionStage] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ProgramVersionStage___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionHook] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
UPDATE [${flyway:defaultSchema}].[ProgramVersionHook] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionHook] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionHook] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ProgramVersionHook___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionHook] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
UPDATE [${flyway:defaultSchema}].[ProgramVersionHook] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionHook] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramVersionHook */
ALTER TABLE [${flyway:defaultSchema}].[ProgramVersionHook] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ProgramVersionHook___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.StaffTask */
ALTER TABLE [${flyway:defaultSchema}].[StaffTask] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.StaffTask */
UPDATE [${flyway:defaultSchema}].[StaffTask] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.StaffTask */
ALTER TABLE [${flyway:defaultSchema}].[StaffTask] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.StaffTask */
ALTER TABLE [${flyway:defaultSchema}].[StaffTask] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_StaffTask___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.StaffTask */
ALTER TABLE [${flyway:defaultSchema}].[StaffTask] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.StaffTask */
UPDATE [${flyway:defaultSchema}].[StaffTask] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.StaffTask */
ALTER TABLE [${flyway:defaultSchema}].[StaffTask] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.StaffTask */
ALTER TABLE [${flyway:defaultSchema}].[StaffTask] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_StaffTask___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to insert 67 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '0ce64554-7122-4572-8957-69499bf980af' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'ID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '0ce64554-7122-4572-8957-69499bf980af',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'ID',
            'ID',
            'Unique identifier for the hook run.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '482a2751-07b4-43c3-b912-70e3e20cc4c3' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'ProgramVersionHookID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '482a2751-07b4-43c3-b912-70e3e20cc4c3',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'ProgramVersionHookID',
            'Program Version Hook ID',
            'The version hook definition that was triggered.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7ed4d1aa-5406-43be-88d1-2c771993dc0f' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'SubjectID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '7ed4d1aa-5406-43be-88d1-2c771993dc0f',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'SubjectID',
            'Subject ID',
            'The credentialing subject this hook run concerns, server-set.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '208290B3-A754-4C7A-94E7-E7279A8529F1',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3d8c026d-c129-414f-b7a0-763203441269' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'ApplicationID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3d8c026d-c129-414f-b7a0-763203441269',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'ApplicationID',
            'Application ID',
            'The application that triggered this run, or NULL for credential/cycle-only triggers.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            '32C23034-191B-412A-98DA-837F13525AAA',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '34a29ff6-2bef-4cb3-9633-35dab6c0187d' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'CredentialID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '34a29ff6-2bef-4cb3-9633-35dab6c0187d',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'CredentialID',
            'Credential ID',
            'The credential that triggered this run for On Issued hooks, or NULL.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            '02F0D154-9852-4DB0-82C5-18820344019C',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5e743ffc-a803-4d3d-a88b-8285aa93a9c4' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'CycleID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '5e743ffc-a803-4d3d-a88b-8285aa93a9c4',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'CycleID',
            'Cycle ID',
            'The renewal cycle that triggered this run for On Cycle Opened hooks, or NULL.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            'C2D9360E-F44A-4518-8FFF-6280BB28DEB6',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e9f0627d-f533-4bfe-aaa2-1793d6777726' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'TriggerKey')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e9f0627d-f533-4bfe-aaa2-1793d6777726',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'TriggerKey',
            'Trigger Key',
            'Idempotency key identifying the triggering event (for example stage-change:<id>).',
            'nvarchar',
            400,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '0b1e570a-670d-4ba8-8d74-4f788192dfc8' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'Status')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '0b1e570a-670d-4ba8-8d74-4f788192dfc8',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'Status',
            'Status',
            'Current status of the hook run: Running, Complete, Failed, or Superseded.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Running',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ce3e515b-51d6-47b1-a041-395e98f14d37' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'StartedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ce3e515b-51d6-47b1-a041-395e98f14d37',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'StartedAt',
            'Started At',
            'Timestamp when the hook run was started.',
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'sysdatetimeoffset()',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fbb5a3e7-f52e-4ad2-9166-33fc6865ec79' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'FinishedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'fbb5a3e7-f52e-4ad2-9166-33fc6865ec79',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'FinishedAt',
            'Finished At',
            'Timestamp when the hook run reached a final status, or NULL while Running.',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '858fce91-57bb-4f80-aa1b-e6e8d6486933' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'ParentTaskID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '858fce91-57bb-4f80-aa1b-e6e8d6486933',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'ParentTaskID',
            'Parent Task ID',
            'Parent MJ Task ID of the submitted task graph, or NULL before submission.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3aa05647-dfca-4799-98c8-472a85cd8b4d' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'Note')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3aa05647-dfca-4799-98c8-472a85cd8b4d',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'Note',
            'Note',
            'Short note describing completion, supersession, or failure reason.',
            'nvarchar',
            1000,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e486f3e3-89b1-4f7d-9301-41b4cc41bedc' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = '__mj_CreatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e486f3e3-89b1-4f7d-9301-41b4cc41bedc',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd086e59f-9e88-42fc-9575-b5006212597b' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = '__mj_UpdatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd086e59f-9e88-42fc-9575-b5006212597b',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7bacdfcf-b1db-4dbe-8764-8225dc23e352' OR (EntityID = '32C23034-191B-412A-98DA-837F13525AAA' AND Name = 'Kind')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '7bacdfcf-b1db-4dbe-8764-8225dc23e352',
            '32C23034-191B-412A-98DA-837F13525AAA', -- Entity: MJ_BizApps_Credentialing: Applications
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '32C23034-191B-412A-98DA-837F13525AAA'),
            'Kind',
            'Kind',
            'Application kind: Initial, Renewal, Monitoring Report, Interim Report, or Substantive Change.',
            'nvarchar',
            60,
            0,
            0,
            0,
            'Initial',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '93aac527-f1b5-4b7d-99a6-2c7c4ad9584d' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'ID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '93aac527-f1b5-4b7d-99a6-2c7c4ad9584d',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'ID',
            'ID',
            'Unique identifier for the application check.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'aca2d982-68a2-4506-8159-a5ce90995fb5' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'ApplicationID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'aca2d982-68a2-4506-8159-a5ce90995fb5',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'ApplicationID',
            'Application ID',
            'The application this check applies to.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '32C23034-191B-412A-98DA-837F13525AAA',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3847f0bf-5916-4da7-b0ca-c8f132b7792c' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'SubjectID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3847f0bf-5916-4da7-b0ca-c8f132b7792c',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'SubjectID',
            'Subject ID',
            'The subject of the application, server-set.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '208290B3-A754-4C7A-94E7-E7279A8529F1',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a3a3f053-f06e-4526-b927-caf7ada15d9e' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'ProgramVersionHookID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'a3a3f053-f06e-4526-b927-caf7ada15d9e',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'ProgramVersionHookID',
            'Program Version Hook ID',
            'The version hook that produced this check, or NULL for non-hook checks.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'eb6e64eb-4bf6-441e-b8c3-554f71e29275' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'HookRunID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'eb6e64eb-4bf6-441e-b8c3-554f71e29275',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'HookRunID',
            'Hook Run ID',
            'The hook run that recorded this check, or NULL.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd4718a25-6678-4699-abc8-8d42480e8c0b' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'StageCode')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd4718a25-6678-4699-abc8-8d42480e8c0b',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'StageCode',
            'Stage Code',
            'Application stage at which this check was recorded.',
            'nvarchar',
            60,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e195fad1-9db7-4bb0-9c18-d1d07dbe1ba7' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'Name')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e195fad1-9db7-4bb0-9c18-d1d07dbe1ba7',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'Name',
            'Name',
            'Display name of the check.',
            'nvarchar',
            510,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            1,
            1,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '68ec2406-aa29-4c06-8e7e-146407b386a9' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'Result')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '68ec2406-aa29-4c06-8e7e-146407b386a9',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'Result',
            'Result',
            'Outcome of the check: Passed, Failed, or Needs Review.',
            'nvarchar',
            40,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '44915cd5-7a4a-401a-8c4e-30c366f30370' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'Summary')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '44915cd5-7a4a-401a-8c4e-30c366f30370',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'Summary',
            'Summary',
            'Summary explanation of the check result.',
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '524eaa0e-9e17-4e5e-a0f9-9fa190f3f96f' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'EvidenceDocumentID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '524eaa0e-9e17-4e5e-a0f9-9fa190f3f96f',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'EvidenceDocumentID',
            'Evidence Document ID',
            'Optional evidence document supporting this check result.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            '852E8212-4C5B-4A90-B446-E89EECD3DB8D',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3c47bc62-a62d-4d28-bec0-deb5b1375dcf' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'RecordedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3c47bc62-a62d-4d28-bec0-deb5b1375dcf',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'RecordedAt',
            'Recorded At',
            'Timestamp when this check result was recorded.',
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'sysdatetimeoffset()',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '194ce4de-8cdd-46d5-b787-1feb2d4b5e72' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'IsCurrent')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '194ce4de-8cdd-46d5-b787-1feb2d4b5e72',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'IsCurrent',
            'Is Current',
            'Whether this check is the current result for its application and hook.',
            'bit',
            1,
            1,
            0,
            0,
            '(1)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b39a3b39-5610-4ca3-9e50-d8bc04e63739' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'OverriddenByUserID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'b39a3b39-5610-4ca3-9e50-d8bc04e63739',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'OverriddenByUserID',
            'Overridden By User ID',
            'Staff user who overrode this check, or NULL if not overridden.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            'E1238F34-2837-EF11-86D4-6045BDEE16E6',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4e7214a1-bf9e-42d2-aaa9-2582063d0f61' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'OverriddenAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '4e7214a1-bf9e-42d2-aaa9-2582063d0f61',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'OverriddenAt',
            'Overridden At',
            'Timestamp when staff overrode this check, or NULL.',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '6a9d7f7d-fdcc-422c-9df8-dc35a01cba43' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'OverrideReason')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '6a9d7f7d-fdcc-422c-9df8-dc35a01cba43',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'OverrideReason',
            'Override Reason',
            'Staff-entered reason when overriding a blocking check.',
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7e42d3eb-a974-4b82-a5f1-2d491c605685' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = '__mj_CreatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '7e42d3eb-a974-4b82-a5f1-2d491c605685',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '93cbe14b-72d5-46f8-93b5-80e4159597ad' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = '__mj_UpdatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '93cbe14b-72d5-46f8-93b5-80e4159597ad',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '89b212d7-9afa-469b-9fb8-e241d5db6b79' OR (EntityID = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF' AND Name = 'DecisionMode')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '89b212d7-9afa-469b-9fb8-e241d5db6b79',
            '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', -- Entity: MJ_BizApps_Credentialing: Program Versions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF'),
            'DecisionMode',
            'Decision Mode',
            'How the Committee stage reaches a decision: Passive Window or Panel Vote.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Passive Window',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fa2a4c1a-4418-423a-8091-bf694f4f57b2' OR (EntityID = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF' AND Name = 'AIPreReviewOnSubmit')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'fa2a4c1a-4418-423a-8091-bf694f4f57b2',
            '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', -- Entity: MJ_BizApps_Credentialing: Program Versions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF'),
            'AIPreReviewOnSubmit',
            'AI Pre Review On Submit',
            'Whether the built-in AI pre-review runs automatically when an application is submitted.',
            'bit',
            1,
            1,
            0,
            0,
            '(1)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '07611682-12da-49b4-94da-55d62c1844c7' OR (EntityID = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND Name = 'ID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '07611682-12da-49b4-94da-55d62c1844c7',
            '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', -- Entity: MJ_BizApps_Credentialing: Program Version Stages
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69'),
            'ID',
            'ID',
            'Unique identifier for the program version stage record.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e26ea961-6171-4f32-84aa-0834b5e06692' OR (EntityID = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND Name = 'ProgramVersionID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e26ea961-6171-4f32-84aa-0834b5e06692',
            '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', -- Entity: MJ_BizApps_Credentialing: Program Version Stages
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69'),
            'ProgramVersionID',
            'Program Version ID',
            'The program version whose stage plan enables this optional stage.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8ae22e02-8fe0-4880-9ba9-e16ba071b1e8' OR (EntityID = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND Name = 'StageCode')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '8ae22e02-8fe0-4880-9ba9-e16ba071b1e8',
            '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', -- Entity: MJ_BizApps_Credentialing: Program Version Stages
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69'),
            'StageCode',
            'Stage Code',
            'Catalogue code of the enabled optional stage.',
            'nvarchar',
            60,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '77c1f9b1-b140-4435-8e7a-3d2aa970914b' OR (EntityID = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND Name = 'WindowDays')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '77c1f9b1-b140-4435-8e7a-3d2aa970914b',
            '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', -- Entity: MJ_BizApps_Credentialing: Program Version Stages
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69'),
            'WindowDays',
            'Window Days',
            'Optional window in days for the stage, such as the applicant response window for Response to Report.',
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e662a189-bce7-4181-b3a2-6b2b5438f4d0' OR (EntityID = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND Name = '__mj_CreatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e662a189-bce7-4181-b3a2-6b2b5438f4d0',
            '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', -- Entity: MJ_BizApps_Credentialing: Program Version Stages
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69'),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '210e9cee-981c-4f55-ac57-9c38d4ca431a' OR (EntityID = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND Name = '__mj_UpdatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '210e9cee-981c-4f55-ac57-9c38d4ca431a',
            '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', -- Entity: MJ_BizApps_Credentialing: Program Version Stages
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69'),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '63d93506-4186-486c-ae19-09bd1ef1c886' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'ID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '63d93506-4186-486c-ae19-09bd1ef1c886',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'ID',
            'ID',
            'Unique identifier for the program version hook.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '28d04941-0625-4a73-a638-cd7f8baa9e4b' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'ProgramVersionID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '28d04941-0625-4a73-a638-cd7f8baa9e4b',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'ProgramVersionID',
            'Program Version ID',
            'The program version that owns this hook binding.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b703e202-dfc0-4d8a-b8b4-be13065e01e6' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'Name')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'b703e202-dfc0-4d8a-b8b4-be13065e01e6',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'Name',
            'Name',
            'Human-readable name of the hook shown on checks and automation settings.',
            'nvarchar',
            510,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            1,
            1,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '06162a95-f265-4516-9cd1-8e673f5a7c12' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'StageCode')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '06162a95-f265-4516-9cd1-8e673f5a7c12',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'StageCode',
            'Stage Code',
            'Application stage at which On Enter and Gate hooks fire; NULL for non-stage hook points.',
            'nvarchar',
            60,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '31ce83b6-a11c-4576-ba8f-ff076a84e636' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'HookPoint')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '31ce83b6-a11c-4576-ba8f-ff076a84e636',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'HookPoint',
            'Hook Point',
            'Lifecycle boundary at which the hook executes: On Enter, Gate, On Signed, On Issued, or On Cycle Opened.',
            'nvarchar',
            40,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '0f0c2e0b-0f67-4d61-914a-3a83cec200f5' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'TargetKind')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '0f0c2e0b-0f67-4d61-914a-3a83cec200f5',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'TargetKind',
            'Target Kind',
            'Whether the hook invokes a MemberJunction Action or AIAgent.',
            'nvarchar',
            20,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'aa8b5528-01e5-4b0f-9cd6-e1be7328a875' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'ActionID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'aa8b5528-01e5-4b0f-9cd6-e1be7328a875',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'ActionID',
            'Action ID',
            'MemberJunction Action invoked when TargetKind is Action; NULL otherwise.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            '38248F34-2837-EF11-86D4-6045BDEE16E6',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '6d25e2e2-8988-4359-80e6-696858eddde7' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'AgentID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '6d25e2e2-8988-4359-80e6-696858eddde7',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'AgentID',
            'Agent ID',
            'MemberJunction AI Agent invoked when TargetKind is Agent; NULL otherwise.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            'CDB135CC-6D3C-480B-90AE-25B7805F82C1',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '99caaca3-cb7c-4860-9d61-74e17b4b6bfa' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'IsBlocking')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '99caaca3-cb7c-4860-9d61-74e17b4b6bfa',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'IsBlocking',
            'Is Blocking',
            'Whether this Gate hook must pass (or be overridden) before leaving its stage.',
            'bit',
            1,
            1,
            0,
            0,
            '(0)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c0064e24-f431-4418-8c4d-b7d05db4db63' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'TimeoutHours')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'c0064e24-f431-4418-8c4d-b7d05db4db63',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'TimeoutHours',
            'Timeout Hours',
            'Maximum hours before the hook target times out; required for Gate hooks.',
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd27a2753-fef2-4f08-bb15-002d6337d7d7' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'OnFailure')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'd27a2753-fef2-4f08-bb15-002d6337d7d7',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'OnFailure',
            'On Failure',
            'Check outcome recorded when the hook fails or times out: Hold, Pass With Flag, or Fail.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Hold',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '50d2a419-3fd9-453a-a2a5-9a85d1b27e8b' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'Sequence')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '50d2a419-3fd9-453a-a2a5-9a85d1b27e8b',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'Sequence',
            'Sequence',
            'Display and firing order among hooks on the same version.',
            'int',
            4,
            10,
            0,
            0,
            '(0)',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8d1b453e-df2e-4d15-b3aa-95eac12eb206' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = '__mj_CreatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '8d1b453e-df2e-4d15-b3aa-95eac12eb206',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b4c2a6cf-6bfa-4bd3-998c-b2e5325430e4' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = '__mj_UpdatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'b4c2a6cf-6bfa-4bd3-998c-b2e5325430e4',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '27da0c25-f038-40fb-91fb-3f59a0036644' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'ID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '27da0c25-f038-40fb-91fb-3f59a0036644',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'ID',
            'ID',
            'Unique identifier for the staff task.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            'newsequentialid()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            1,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c0dde893-549a-4291-b482-3e118e8d5f25' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'ApplicationID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'c0dde893-549a-4291-b482-3e118e8d5f25',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'ApplicationID',
            'Application ID',
            'The application this staff task belongs to.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '32C23034-191B-412A-98DA-837F13525AAA',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7c0ea064-e406-4144-ba1f-00939756b208' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'SubjectID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '7c0ea064-e406-4144-ba1f-00939756b208',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'SubjectID',
            'Subject ID',
            'The subject of the application, server-set.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            '208290B3-A754-4C7A-94E7-E7279A8529F1',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '41f43fc4-fc85-424a-a0ad-2a7579c697c6' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'TaskGraphTaskID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '41f43fc4-fc85-424a-a0ad-2a7579c697c6',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'TaskGraphTaskID',
            'Task Graph Task ID',
            'The waiting MJ Task ID in the task graph engine that this staff task corresponds to.',
            'uniqueidentifier',
            16,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            1,
            0,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4971be1a-59a6-427e-af3d-fd94b5fda964' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'Name')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '4971be1a-59a6-427e-af3d-fd94b5fda964',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'Name',
            'Name',
            'Title of the staff task.',
            'nvarchar',
            510,
            0,
            0,
            0,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            1,
            1,
            0,
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'dcae00d1-f643-4921-8e1f-b1756e4e7bf9' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'Instructions')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'dcae00d1-f643-4921-8e1f-b1756e4e7bf9',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'Instructions',
            'Instructions',
            'Optional instructions shown to staff completing the task.',
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'aa4dcd3c-c92d-4fb6-a32f-835adf3d18a6' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'DueAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'aa4dcd3c-c92d-4fb6-a32f-835adf3d18a6',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'DueAt',
            'Due At',
            'Optional due date for the staff task.',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '0893dc38-890d-4f62-8222-2c50e90f3ecf' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'Status')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '0893dc38-890d-4f62-8222-2c50e90f3ecf',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'Status',
            'Status',
            'Current status of the staff task: Open, Done, Rejected, or Withdrawn.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Open',
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3e974436-45cc-443a-aa4d-3c9d2490543c' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'CompletedByUserID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3e974436-45cc-443a-aa4d-3c9d2490543c',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'CompletedByUserID',
            'Completed By User ID',
            'Staff user who completed or rejected this task, or NULL while Open.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            'E1238F34-2837-EF11-86D4-6045BDEE16E6',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '15afd7f4-584b-4167-8d5d-76e6ef94439a' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'CompletedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '15afd7f4-584b-4167-8d5d-76e6ef94439a',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'CompletedAt',
            'Completed At',
            'Timestamp when the task was completed, rejected, or withdrawn.',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '37754862-d9d7-4370-8b44-768ce0f7b0b7' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'Note')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '37754862-d9d7-4370-8b44-768ce0f7b0b7',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'Note',
            'Note',
            'Optional staff note recorded when completing or rejecting the task.',
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '262b7c3a-bc28-49c2-8ef4-da1c1aa1c7e1' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = '__mj_CreatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '262b7c3a-bc28-49c2-8ef4-da1c1aa1c7e1',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            '__mj_CreatedAt',
            'Created At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2bf6a7aa-68ae-4089-b29d-7bd21910fcac' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = '__mj_UpdatedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '2bf6a7aa-68ae-4089-b29d-7bd21910fcac',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            '__mj_UpdatedAt',
            'Updated At',
            NULL,
            'datetimeoffset',
            10,
            34,
            7,
            0,
            'getutcdate()',
            0,
            0,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to update existing entity fields from schema */

/* SQL text to sync entity unique keys (47 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('11f16da5-13b0-45ce-958a-4c03cd7b55f3', '02F0D154-9852-4DB0-82C5-18820344019C', 'UQ_Credential_CredentialNumber', 'CredentialNumber', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('6d54d740-f26b-4e0c-8561-1b1497baf0ad', '02F0D154-9852-4DB0-82C5-18820344019C', 'UQ_Credential_ImportKey', 'ImportBatchID,ImportKey', '([ImportBatchID] IS NOT NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('d83492c4-1784-4e7b-a67a-21dffaa08d5e', '02F0D154-9852-4DB0-82C5-18820344019C', 'UQ_Credential_OneLive', 'SubjectID,ProgramID', '([Status] IN (N''Active'', N''Suspended''))');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('a185c29a-3204-4fd9-a738-a2c30f68b06f', '02F0D154-9852-4DB0-82C5-18820344019C', 'UQ_Credential_ProgramID_SequenceNumber', 'ProgramID,SequenceNumber', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('71e27ee1-3fab-41cd-914e-480dd2cd4427', '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', 'UQ_StaffTask_TaskGraphTaskID', 'TaskGraphTaskID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('6f02b21e-5bea-4591-b20b-e5d753212195', '156F729F-E8E5-408F-902F-3F723E5FF735', 'UQ_Decision_ApplicationID', 'ApplicationID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('7b5d970c-d36e-4e26-bcd0-aaa101572490', '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', 'UQ_ProgramVersion_OneDraft', 'ProgramID', '([Status]=N''Draft'')');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('109ff348-506a-437d-abca-ebb3726aab8f', '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', 'UQ_ProgramVersion_ProgramID_Label', 'ProgramID,Label', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('25209f35-db66-4254-adbe-eae9687cfdb1', '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', 'UQ_ProgramVersionStage_ProgramVersionID_StageCode', 'ProgramVersionID,StageCode', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('0ce8f3d5-e60c-4a9f-a597-2ace96616879', '208290B3-A754-4C7A-94E7-E7279A8529F1', 'UQ_Subject_AccreditingOrganizationID_DisplayName', 'AccreditingOrganizationID,DisplayName', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('cc75845f-b950-4f1a-ba70-c7d4f3ed7e26', '208290B3-A754-4C7A-94E7-E7279A8529F1', 'UQ_Subject_ImportKey', 'ImportBatchID,ImportKey', '([ImportBatchID] IS NOT NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('aaffbbe2-4d97-41b1-a5ad-b352a1c6b30c', '2C661D67-FBB3-44EE-A543-3F1BDE4767E5', 'UQ_MessageRelease_ReviewMessageID', 'ReviewMessageID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('9df0153f-1a41-4f2b-b02d-29a847e87186', '32C23034-191B-412A-98DA-837F13525AAA', 'UQ_Application_ImportKey', 'ImportBatchID,ImportKey', '([ImportBatchID] IS NOT NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('776175cd-6623-4c65-b5e7-27ff6349be11', '32C23034-191B-412A-98DA-837F13525AAA', 'UQ_Application_OneLive', 'SubjectID,ProgramVersionID,CycleID,Kind', '([Status]<>N''Decided'' AND [Status]<>N''Closed'' AND [Status]<>N''Withdrawn'' AND [IsHistorical]=(0) AND ([Kind] IN (N''Initial'', N''Renewal'')))');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('9b97dbe7-8d66-4a71-b899-557f647f6844', '34F56991-F529-4384-9CA4-DB5D3910D9CE', 'UQ_ReviewAssignment_ApplicationID_ReviewerNumber', 'ApplicationID,ReviewerNumber', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('cfe2c967-47ae-4e4e-8ed8-f05c6764fee1', '34F56991-F529-4384-9CA4-DB5D3910D9CE', 'UQ_ReviewAssignment_OneActiveReviewer', 'ApplicationID,ReviewerUserID', '([Status]<>N''Withdrawn'')');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('cb1c71f9-2586-43b3-b103-1773565c5fff', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'UQ_ApplicationCheck_OneCurrentHook', 'ApplicationID,ProgramVersionHookID', '([IsCurrent]=(1) AND [ProgramVersionHookID] IS NOT NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('890b70f8-03f1-440b-9e5d-8d568af9ca6f', '41D8F978-3C65-48C2-837A-70514F4E7586', 'UQ_SweepRun_StepName_Slot', 'StepName,Slot', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('aa9a0752-f0b9-4679-844d-35e0564b8eb4', '446C13AC-E489-40F7-B9DC-7C0D5CBAAEF7', 'UQ_OrganizationMembership_AccreditingOrganizationID_UserID', 'AccreditingOrganizationID,UserID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('158510c6-a155-4174-a186-01ea26f44c54', '44B21AEE-60D7-4E12-B174-4D3D1B2102BE', 'UQ_AccreditingOrganization_Name', 'Name', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('00b04164-d791-45bc-afda-c73f7586892f', '44B21AEE-60D7-4E12-B174-4D3D1B2102BE', 'UQ_AccreditingOrganization_OrganizationID', 'OrganizationID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('462fd693-3d1c-4c7e-b2b2-5a08e3cb2cac', '4AF932AA-77FF-411E-AD94-E9B87AB25E3B', 'UQ_Extraction_OneCurrent', 'EvidenceDocumentID,StandardID', '([IsSuperseded]=(0))');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('2345bbbe-8e6d-41ec-bdba-854820d0463d', '504B3D47-E3BD-417B-B67B-38A041DEB700', 'UQ_DocumentAttestation_OneCurrent', 'SubjectID,DocumentRequirementID', '([IsSuperseded]=(0))');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('c784a6e6-c7fc-4f59-9512-5c6f8bcf9c0c', '52713E19-8B12-4595-86A6-497B68738CB1', 'UQ_SubjectContact_SubjectID_UserID', 'SubjectID,UserID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('2e9d3576-16bf-4827-8ecb-a168e1b00e1e', '7F23C9B0-211C-43BD-9AAD-180B1AEDF9A1', 'UQ_ApplicationClockPause_OneOpen', 'ApplicationID', '([ResumedAt] IS NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('22587f36-4fe4-4b98-b013-b55faf155f60', '82E1DFB0-3B46-4F20-A613-1CD624A71720', 'UQ_Standard_ProgramVersionID_Code', 'ProgramVersionID,Code', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('5689c138-d5f7-4256-9e54-0ef62c76be43', '82E1DFB0-3B46-4F20-A613-1CD624A71720', 'UQ_Standard_ProgramVersionID_LineageKey', 'ProgramVersionID,LineageKey', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('f33b2612-5cb7-48ad-9771-eaaee63f16c9', '852E8212-4C5B-4A90-B446-E89EECD3DB8D', 'UQ_EvidenceDocument_OneCurrentPerRequirement', 'SubjectID,DocumentRequirementID', '([DocumentRequirementID] IS NOT NULL AND [Status]<>N''Superseded'')');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('b58f5be1-5ff9-4ba2-b9c3-a92e677830ed', '9D122915-382D-4610-9BC2-D9D8C4926D13', 'UQ_OrganizationReviewer_AccreditingOrganizationID_UserID', 'AccreditingOrganizationID,UserID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('98f00ea9-9d3d-4a49-a30d-5786f366ba80', 'A0473C42-29DC-4C4D-BC7F-438C5732FAD6', 'UQ_StandardResponse_ApplicationID_StandardID', 'ApplicationID,StandardID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('66130b02-94ba-4168-92f7-044b1167d987', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', 'UQ_HookRun_ProgramVersionHookID_TriggerKey', 'ProgramVersionHookID,TriggerKey', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('de43677a-441e-46d9-b08b-557e093647c8', 'AEB8F07F-14DE-4B6E-BC4D-CCF3C2CBD2ED', 'UQ_ReviewAssignmentSection_ReviewAssignmentID_SectionID', 'ReviewAssignmentID,SectionID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('8ce19777-8e89-4b27-a532-6abc3fc5f709', 'AF021D2A-D0CE-4100-AA95-744E500FF821', 'UQ_ImportBatch_AccreditingOrganizationID_ContentHash', 'AccreditingOrganizationID,ContentHash', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('12b6df85-e850-4975-a24f-60ff86c6e3c5', 'B53A723D-E733-4B5F-AAFF-91FEEC2911DF', 'UQ_Section_ProgramVersionID_Number', 'ProgramVersionID,Number', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('4ab53c57-b5ff-418e-b1d2-6ffa78c265b8', 'B648A7D7-D7C8-47CB-BC10-7A9D326D9E41', 'UQ_DocumentRequirement_ProgramVersionID_Name', 'ProgramVersionID,Name', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('2a4304c9-6242-49fc-9767-cd4647ab11d1', 'C2D9360E-F44A-4518-8FFF-6280BB28DEB6', 'UQ_Cycle_OneNonClosed', 'CredentialID', '([Status]<>N''Closed'')');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('ca996b84-0c8d-401f-8066-ed5afbf1ee26', 'C57CD8EC-7A87-4B99-AAF3-9B71DF863571', 'UQ_Program_AccreditingOrganizationID_CredentialPrefix', 'AccreditingOrganizationID,CredentialPrefix', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('a52a76e2-a683-4c07-a6f0-15be69b8354a', 'C57CD8EC-7A87-4B99-AAF3-9B71DF863571', 'UQ_Program_AccreditingOrganizationID_Name', 'AccreditingOrganizationID,Name', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('777ec35e-7dff-42e0-983d-d450ba71e98b', 'D3AEB260-2C81-4FAE-AAE4-7CEEA575908E', 'UQ_AgreementStatistic_ProgramID_LineageKey_Period', 'ProgramID,LineageKey,Period', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('018cbebf-bf65-4654-b840-cad5c6c827e0', 'D98D5426-65AF-4827-8C37-3EA42F391F0C', 'UQ_ReviewRun_OnePendingSection', 'ApplicationID,Kind,SectionID', '([Status]=N''Pending'' AND [SectionID] IS NOT NULL AND [EvaluationRunID] IS NULL AND [TriggerObservationID] IS NULL AND [TriggerMessageID] IS NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('b22fe2e7-9591-46ef-ae40-a128090d4fae', 'D98D5426-65AF-4827-8C37-3EA42F391F0C', 'UQ_ReviewRun_OnePendingWhole', 'ApplicationID,Kind', '([Status]=N''Pending'' AND [SectionID] IS NULL AND [EvaluationRunID] IS NULL AND [TriggerObservationID] IS NULL AND [TriggerMessageID] IS NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('30dddf75-398a-47fd-a694-015df7765129', 'D98D5426-65AF-4827-8C37-3EA42F391F0C', 'UQ_ReviewRun_OneSubmissionRun', 'ApplicationID,Kind', '([IsSubmissionRun]=(1))');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('7a188bc5-7f66-4b25-8abf-47f68673eced', 'D9E6AC4F-5B8F-444B-B955-E1333A12CD18', 'UQ_OrganizationTemplate_AccreditingOrganizationID_Kind', 'AccreditingOrganizationID,Kind', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('5c0f0c66-027e-4960-821a-be446ba9c63d', 'E76B263E-556E-492D-86F6-881B3C5E23E4', 'UQ_OrganizationSignatory_AccreditingOrganizationID_UserID', 'AccreditingOrganizationID,UserID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('7b2998f5-987b-4d66-87d2-7a6a0feac1b8', 'EC783B88-1DF6-411C-B4D4-7521DCBAF000', 'UQ_NotificationLog_EventKey', 'EventKey', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('ecf4438f-3ef6-4e63-9680-568e637f7995', 'EFC01844-74C2-43B2-B597-347201BC59A3', 'UQ_ReviewRunStandard_ReviewRunID_StandardID', 'ReviewRunID,StandardID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('9bd96195-e3ec-4cd8-865c-212eaeade216', 'EFDCB5DE-9550-4870-B248-B697E5BE9108', 'UQ_ObservationReaction_OneCurrent', 'ReviewObservationID,ReviewerUserID', '([IsCurrent]=(1))');

/* SQL text to set default column width where needed */

/* SQL text to sync 4 entity field value row(s) for entity field ID 0B1E570A-670D-4BA8-8D74-4F788192DFC8 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('0a71c4cc-77a8-4d76-a841-6951c05813d0', '0B1E570A-670D-4BA8-8D74-4F788192DFC8', 1, 'Complete', 'Complete', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('23b2d1d0-bfe1-4c65-b942-070957e35719', '0B1E570A-670D-4BA8-8D74-4F788192DFC8', 2, 'Failed', 'Failed', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('19f1c68a-1153-4336-ae99-4110064d32aa', '0B1E570A-670D-4BA8-8D74-4F788192DFC8', 3, 'Running', 'Running', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d1e2e04f-c802-4b90-ba5e-7284026f30ee', '0B1E570A-670D-4BA8-8D74-4F788192DFC8', 4, 'Superseded', 'Superseded', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 0B1E570A-670D-4BA8-8D74-4F788192DFC8 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='0B1E570A-670D-4BA8-8D74-4F788192DFC8';

/* SQL text to sync 5 entity field value row(s) for entity field ID 7BACDFCF-B1DB-4DBE-8764-8225DC23E352 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('37c67aec-d740-427f-bcfe-4299e0bd67ff', '7BACDFCF-B1DB-4DBE-8764-8225DC23E352', 1, 'Initial', 'Initial', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('83845895-94e5-40fe-ab5c-b360e44502e8', '7BACDFCF-B1DB-4DBE-8764-8225DC23E352', 2, 'Interim Report', 'Interim Report', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('31466a13-3ba1-4dde-b58f-ef647b41eab5', '7BACDFCF-B1DB-4DBE-8764-8225DC23E352', 3, 'Monitoring Report', 'Monitoring Report', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('e947af44-bbed-425f-aff4-fecd5bd8c155', '7BACDFCF-B1DB-4DBE-8764-8225DC23E352', 4, 'Renewal', 'Renewal', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('5db5f7ca-0bf9-4db2-8fe9-d91ece95c985', '7BACDFCF-B1DB-4DBE-8764-8225DC23E352', 5, 'Substantive Change', 'Substantive Change', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 7BACDFCF-B1DB-4DBE-8764-8225DC23E352 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='7BACDFCF-B1DB-4DBE-8764-8225DC23E352';

/* SQL text to sync 6 entity field value row(s) for entity field ID 1F62A63D-B005-4ED3-AEF2-B2AD46385F97 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d1093d1c-2894-4f9e-bb7d-05687f90519d', '1F62A63D-B005-4ED3-AEF2-B2AD46385F97', 8, 'Response to Report', 'Response to Report', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('10904a0f-e4d1-4148-9ef7-87194832677a', '1F62A63D-B005-4ED3-AEF2-B2AD46385F97', 10, 'Site Visit', 'Site Visit', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('56fb7682-c841-460d-ba7f-02e01c809905', '1F62A63D-B005-4ED3-AEF2-B2AD46385F97', 12, 'Team Report', 'Team Report', 'Check', GETUTCDATE(), GETUTCDATE());
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=9 WHERE ID='943C265B-5A8F-4C18-A36E-BBC922D30355';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=11 WHERE ID='ED6E5AFD-B698-418E-8197-3789751B56BC';
UPDATE [${mjSchema}].[EntityFieldValue] SET Sequence=13 WHERE ID='D7F606C9-D9DB-4233-AF50-1B9E86CBCCD3';

/* SQL text to sync 3 entity field value row(s) for entity field ID 68EC2406-AA29-4C06-8E7E-146407B386A9 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('8f188c8e-e8e3-4ad6-85cf-54745ed18735', '68EC2406-AA29-4C06-8E7E-146407B386A9', 1, 'Failed', 'Failed', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('f3f4fcae-00da-4736-90a5-d683ec6cc6f9', '68EC2406-AA29-4C06-8E7E-146407B386A9', 2, 'Needs Review', 'Needs Review', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('c6db39be-3f8d-4ede-af73-fc318b61dcaf', '68EC2406-AA29-4C06-8E7E-146407B386A9', 3, 'Passed', 'Passed', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 68EC2406-AA29-4C06-8E7E-146407B386A9 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='68EC2406-AA29-4C06-8E7E-146407B386A9';

/* SQL text to sync 2 entity field value row(s) for entity field ID 89B212D7-9AFA-469B-9FB8-E241D5DB6B79 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('bed4098e-3071-47d1-8359-b3d4134ed40f', '89B212D7-9AFA-469B-9FB8-E241D5DB6B79', 1, 'Panel Vote', 'Panel Vote', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('4adfc402-f5ed-4b68-b6ca-fbcc629147cf', '89B212D7-9AFA-469B-9FB8-E241D5DB6B79', 2, 'Passive Window', 'Passive Window', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 89B212D7-9AFA-469B-9FB8-E241D5DB6B79 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='89B212D7-9AFA-469B-9FB8-E241D5DB6B79';

/* SQL text to sync 5 entity field value row(s) for entity field ID 8AE22E02-8FE0-4880-9BA9-E16BA071B1E8 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('da27bcaf-14a9-4b40-83ae-94d4997535db', '8AE22E02-8FE0-4880-9BA9-E16BA071B1E8', 1, 'Executive Sign-Off', 'Executive Sign-Off', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a31f63b1-67c8-4db3-9583-8a1fcaa51525', '8AE22E02-8FE0-4880-9BA9-E16BA071B1E8', 2, 'Response to Report', 'Response to Report', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('015a854e-30b7-4ad5-b861-88c10a550f87', '8AE22E02-8FE0-4880-9BA9-E16BA071B1E8', 3, 'Screening', 'Screening', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('9ff43cad-25d4-456a-a494-bc351272b03a', '8AE22E02-8FE0-4880-9BA9-E16BA071B1E8', 4, 'Site Visit', 'Site Visit', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('e7f04243-b18f-4a01-b29e-fd5c8127a06a', '8AE22E02-8FE0-4880-9BA9-E16BA071B1E8', 5, 'Team Report', 'Team Report', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 8AE22E02-8FE0-4880-9BA9-E16BA071B1E8 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='8AE22E02-8FE0-4880-9BA9-E16BA071B1E8';

/* SQL text to sync 5 entity field value row(s) for entity field ID 31CE83B6-A11C-4576-BA8F-FF076A84E636 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('532ad59e-25e9-4683-ba5c-c04966a69be4', '31CE83B6-A11C-4576-BA8F-FF076A84E636', 1, 'Gate', 'Gate', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('cb92ded4-f578-44a3-a3bd-51020717a767', '31CE83B6-A11C-4576-BA8F-FF076A84E636', 2, 'On Cycle Opened', 'On Cycle Opened', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('3b1ebfbb-db42-45e1-a65b-ef919f6bba99', '31CE83B6-A11C-4576-BA8F-FF076A84E636', 3, 'On Enter', 'On Enter', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a56f31b2-a6ff-4e37-a520-120e576f4617', '31CE83B6-A11C-4576-BA8F-FF076A84E636', 4, 'On Issued', 'On Issued', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('92b8f442-f0bf-4a63-9085-2dc2b7bb017e', '31CE83B6-A11C-4576-BA8F-FF076A84E636', 5, 'On Signed', 'On Signed', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 31CE83B6-A11C-4576-BA8F-FF076A84E636 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='31CE83B6-A11C-4576-BA8F-FF076A84E636';

/* SQL text to sync 2 entity field value row(s) for entity field ID 0F0C2E0B-0F67-4D61-914A-3A83CEC200F5 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a09c4ed0-e959-46d6-8447-06fd62892bd0', '0F0C2E0B-0F67-4D61-914A-3A83CEC200F5', 1, 'Action', 'Action', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('3bd06bd0-d5bd-4868-a804-3e943c65990f', '0F0C2E0B-0F67-4D61-914A-3A83CEC200F5', 2, 'Agent', 'Agent', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 0F0C2E0B-0F67-4D61-914A-3A83CEC200F5 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='0F0C2E0B-0F67-4D61-914A-3A83CEC200F5';

/* SQL text to sync 8 entity field value row(s) for entity field ID 06162A95-F265-4516-9CD1-8E673F5A7C12 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('413a57df-7378-4052-a656-71062f5cb7bd', '06162A95-F265-4516-9CD1-8E673F5A7C12', 1, 'Committee', 'Committee', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('b076c1d1-5b42-46b8-b2ee-a386acfbbc1b', '06162A95-F265-4516-9CD1-8E673F5A7C12', 2, 'Executive Sign-Off', 'Executive Sign-Off', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('846e6afc-f9d9-437e-a97c-b446967e7c16', '06162A95-F265-4516-9CD1-8E673F5A7C12', 3, 'In Review', 'In Review', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('577d4722-bc66-4142-ae8a-a77806c19839', '06162A95-F265-4516-9CD1-8E673F5A7C12', 4, 'Response to Report', 'Response to Report', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('f56ec71e-a3ae-4216-b4d2-19b4444a803c', '06162A95-F265-4516-9CD1-8E673F5A7C12', 5, 'Screening', 'Screening', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('eb17e587-7dec-4de4-a835-1b66826b6d3d', '06162A95-F265-4516-9CD1-8E673F5A7C12', 6, 'Site Visit', 'Site Visit', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('7dd0d246-295a-4d95-8dfb-b53c4b070cdc', '06162A95-F265-4516-9CD1-8E673F5A7C12', 7, 'Submitted', 'Submitted', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d0cd6601-4ff7-4ff4-88a5-05dbb8cda373', '06162A95-F265-4516-9CD1-8E673F5A7C12', 8, 'Team Report', 'Team Report', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 06162A95-F265-4516-9CD1-8E673F5A7C12 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='06162A95-F265-4516-9CD1-8E673F5A7C12';

/* SQL text to sync 3 entity field value row(s) for entity field ID D27A2753-FEF2-4F08-BB15-002D6337D7D7 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('e81c20cc-9fc9-4467-b20c-b4e3af7f8a25', 'D27A2753-FEF2-4F08-BB15-002D6337D7D7', 1, 'Fail', 'Fail', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('b7b64bd2-c400-4688-958a-755109b1c2dc', 'D27A2753-FEF2-4F08-BB15-002D6337D7D7', 2, 'Hold', 'Hold', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('bc6fc6a3-080e-4ebf-a736-a1596c01a74b', 'D27A2753-FEF2-4F08-BB15-002D6337D7D7', 3, 'Pass With Flag', 'Pass With Flag', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID D27A2753-FEF2-4F08-BB15-002D6337D7D7 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='D27A2753-FEF2-4F08-BB15-002D6337D7D7';

/* SQL text to sync 4 entity field value row(s) for entity field ID 0893DC38-890D-4F62-8222-2C50E90F3ECF */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('156adf38-7375-490e-97da-2ba6c2ebe847', '0893DC38-890D-4F62-8222-2C50E90F3ECF', 1, 'Done', 'Done', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('43bc653f-022d-4976-8214-e51a667a00b6', '0893DC38-890D-4F62-8222-2C50E90F3ECF', 2, 'Open', 'Open', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('91374268-d55e-43ab-87cd-28c2eb5a7e8c', '0893DC38-890D-4F62-8222-2C50E90F3ECF', 3, 'Rejected', 'Rejected', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('83332771-01d6-4e79-ab19-ab61dbee7bc2', '0893DC38-890D-4F62-8222-2C50E90F3ECF', 4, 'Withdrawn', 'Withdrawn', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 0893DC38-890D-4F62-8222-2C50E90F3ECF */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='0893DC38-890D-4F62-8222-2C50E90F3ECF';

/* Deterministic search-flag hygiene — clear AllowUserSearchAPI */

         UPDATE [${mjSchema}].[Entity]
         SET [AllowUserSearchAPI] = 0
         WHERE [ID] IN (
            SELECT e.[ID]
            FROM [${mjSchema}].[Entity] e
            WHERE e.[AllowUserSearchAPI] = 1
              AND e.[AutoUpdateAllowUserSearchAPI] = 1
              AND e.[VirtualEntity] = 0
              AND ISNULL(e.[FullTextSearchEnabled], 0) = 0
              AND e.[SchemaName] IN ('${flyway:defaultSchema}')
                 AND e.[SchemaName] NOT IN ('sys','staging','dbo','${mjSchema}','__mj_BizAppsCommon','__mj_BizAppsTasks','__mj_BizAppsCommittees')
              AND NOT EXISTS (
               SELECT 1 FROM [${mjSchema}].[EntityField] f2
               WHERE f2.[EntityID] = e.[ID]
                 AND f2.[IncludeInUserSearchAPI] = 1
            )
         );


/* Create Entity Relationship: MJ_BizApps_Credentialing: Credentials -> MJ_BizApps_Credentialing: Hook Runs (One To Many via CredentialID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'a7eed551-ee3b-4616-9327-81f1eaa50c5f' OR ([EntityID] = '02F0D154-9852-4DB0-82C5-18820344019C' AND [RelatedEntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityJoinField] = 'CredentialID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('a7eed551-ee3b-4616-9327-81f1eaa50c5f', '02F0D154-9852-4DB0-82C5-18820344019C', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', 'CredentialID', 'One To Many', 1, 1, 3, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: AI Agents -> MJ_BizApps_Credentialing: Program Version Hooks (One To Many via AgentID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '8261bf91-3f36-4544-8c24-ad90f47b0858' OR ([EntityID] = 'CDB135CC-6D3C-480B-90AE-25B7805F82C1' AND [RelatedEntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND [RelatedEntityJoinField] = 'AgentID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('8261bf91-3f36-4544-8c24-ad90f47b0858', 'CDB135CC-6D3C-480B-90AE-25B7805F82C1', '7C70A948-82AE-4F87-A07C-E01B496A5FB4', 'AgentID', 'One To Many', 1, 1, 46, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Hook Runs -> MJ_BizApps_Credentialing: Application Checks (One To Many via HookRunID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '74373db3-228a-4f67-a313-d899cdfa90df' OR ([EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND [RelatedEntityJoinField] = 'HookRunID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('74373db3-228a-4f67-a313-d899cdfa90df', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'HookRunID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Application Checks (One To Many via OverriddenByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '3c97f090-c409-4270-840e-8d5c4d6f1f38' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND [RelatedEntityJoinField] = 'OverriddenByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('3c97f090-c409-4270-840e-8d5c4d6f1f38', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'OverriddenByUserID', 'One To Many', 1, 1, 171, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Staff Tasks (One To Many via CompletedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'fc61bd72-bb09-4f5f-8c87-c8378990847f' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND [RelatedEntityJoinField] = 'CompletedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('fc61bd72-bb09-4f5f-8c87-c8378990847f', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', 'CompletedByUserID', 'One To Many', 1, 1, 172, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Actions -> MJ_BizApps_Credentialing: Program Version Hooks (One To Many via ActionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '24317ade-1f44-400c-8e2f-e110d28f6a39' OR ([EntityID] = '38248F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND [RelatedEntityJoinField] = 'ActionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('24317ade-1f44-400c-8e2f-e110d28f6a39', '38248F34-2837-EF11-86D4-6045BDEE16E6', '7C70A948-82AE-4F87-A07C-E01B496A5FB4', 'ActionID', 'One To Many', 1, 1, 27, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Cycles -> MJ_BizApps_Credentialing: Hook Runs (One To Many via CycleID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '81e4fc4a-c5a2-433d-aa6c-c768f039e1a5' OR ([EntityID] = 'C2D9360E-F44A-4518-8FFF-6280BB28DEB6' AND [RelatedEntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityJoinField] = 'CycleID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('81e4fc4a-c5a2-433d-aa6c-c768f039e1a5', 'C2D9360E-F44A-4518-8FFF-6280BB28DEB6', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', 'CycleID', 'One To Many', 1, 1, 2, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Hook Runs (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'ae38d6e9-ebf0-4704-aec1-fc1311045067' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('ae38d6e9-ebf0-4704-aec1-fc1311045067', '32C23034-191B-412A-98DA-837F13525AAA', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', 'ApplicationID', 'One To Many', 1, 1, 12, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Application Checks (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '9155acfd-fc02-47a6-b680-71383465b61a' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('9155acfd-fc02-47a6-b680-71383465b61a', '32C23034-191B-412A-98DA-837F13525AAA', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'ApplicationID', 'One To Many', 1, 1, 13, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Staff Tasks (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'dda2a153-ef3b-4229-a60e-826e5f22c724' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('dda2a153-ef3b-4229-a60e-826e5f22c724', '32C23034-191B-412A-98DA-837F13525AAA', '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', 'ApplicationID', 'One To Many', 1, 1, 14, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Program Versions -> MJ_BizApps_Credentialing: Program Version Stages (One To Many via ProgramVersionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'a0ea8106-4fd1-469f-9987-223477395b9a' OR ([EntityID] = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF' AND [RelatedEntityID] = '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69' AND [RelatedEntityJoinField] = 'ProgramVersionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('a0ea8106-4fd1-469f-9987-223477395b9a', '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', '1A8DB81B-1EFF-4525-AF13-DCBA73A56A69', 'ProgramVersionID', 'One To Many', 1, 1, 9, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Program Versions -> MJ_BizApps_Credentialing: Program Version Hooks (One To Many via ProgramVersionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '17fde973-4998-4278-9adc-320fa37ab075' OR ([EntityID] = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF' AND [RelatedEntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND [RelatedEntityJoinField] = 'ProgramVersionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('17fde973-4998-4278-9adc-320fa37ab075', '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', '7C70A948-82AE-4F87-A07C-E01B496A5FB4', 'ProgramVersionID', 'One To Many', 1, 1, 10, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Program Version Hooks -> MJ_BizApps_Credentialing: Hook Runs (One To Many via ProgramVersionHookID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '38f7adf7-f754-4559-bc0c-00984d8b34f3' OR ([EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND [RelatedEntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityJoinField] = 'ProgramVersionHookID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('38f7adf7-f754-4559-bc0c-00984d8b34f3', '7C70A948-82AE-4F87-A07C-E01B496A5FB4', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', 'ProgramVersionHookID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Program Version Hooks -> MJ_BizApps_Credentialing: Application Checks (One To Many via ProgramVersionHookID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'ca269b2c-b67d-4fe6-a01c-66d2e24bf325' OR ([EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND [RelatedEntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND [RelatedEntityJoinField] = 'ProgramVersionHookID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('ca269b2c-b67d-4fe6-a01c-66d2e24bf325', '7C70A948-82AE-4F87-A07C-E01B496A5FB4', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'ProgramVersionHookID', 'One To Many', 1, 1, 2, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Hook Runs (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '1e09425c-4c7f-405c-9c4c-4933644cce75' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('1e09425c-4c7f-405c-9c4c-4933644cce75', '208290B3-A754-4C7A-94E7-E7279A8529F1', 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', 'SubjectID', 'One To Many', 1, 1, 25, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Application Checks (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '8b31cef6-6062-4b04-9c7f-7d88cdbc7a96' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('8b31cef6-6062-4b04-9c7f-7d88cdbc7a96', '208290B3-A754-4C7A-94E7-E7279A8529F1', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'SubjectID', 'One To Many', 1, 1, 26, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Staff Tasks (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '452678f1-215b-4c90-859e-f7ec1af9552b' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('452678f1-215b-4c90-859e-f7ec1af9552b', '208290B3-A754-4C7A-94E7-E7279A8529F1', '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', 'SubjectID', 'One To Many', 1, 1, 27, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Evidence Documents -> MJ_BizApps_Credentialing: Application Checks (One To Many via EvidenceDocumentID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'bff3bffb-7180-45ae-9b27-6f83fbf2b16f' OR ([EntityID] = '852E8212-4C5B-4A90-B446-E89EECD3DB8D' AND [RelatedEntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND [RelatedEntityJoinField] = 'EvidenceDocumentID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('bff3bffb-7180-45ae-9b27-6f83fbf2b16f', '852E8212-4C5B-4A90-B446-E89EECD3DB8D', '3962C586-B0D5-41BC-AF11-AD308B3E975C', 'EvidenceDocumentID', 'One To Many', 1, 1, 6, GETUTCDATE(), GETUTCDATE())
   END;

/* SQL text to sync schema info from database schemas */

/* SQL text to update entity field related entity name field map for entity field ID A3A3F053-F06E-4526-B927-CAF7ADA15D9E */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='A3A3F053-F06E-4526-B927-CAF7ADA15D9E', @RelatedEntityNameFieldMap='ProgramVersionHook';

/* SQL text to update entity field related entity name field map for entity field ID B39A3B39-5610-4CA3-9E50-D8BC04E63739 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='B39A3B39-5610-4CA3-9E50-D8BC04E63739', @RelatedEntityNameFieldMap='OverriddenByUser';

/* Base View SQL for MJ_BizApps_Credentialing: Accrediting Organizations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Accrediting Organizations
-- Item: vwAccreditingOrganizations
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Accrediting Organizations
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  AccreditingOrganization
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwAccreditingOrganizations]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwAccreditingOrganizations];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwAccreditingOrganizations]
AS
SELECT
    a.*,
    mjBizAppsCommonOrganization_OrganizationID.[Name] AS [Organization]
FROM
    [${flyway:defaultSchema}].[AccreditingOrganization] AS a
LEFT OUTER JOIN
    [__mj_BizAppsCommon].[Organization] AS mjBizAppsCommonOrganization_OrganizationID
  ON
    [a].[OrganizationID] = mjBizAppsCommonOrganization_OrganizationID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwAccreditingOrganizations] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwAccreditingOrganizations] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwAccreditingOrganizations] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Accrediting Organizations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Accrediting Organizations
-- Item: Permissions for vwAccreditingOrganizations
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwAccreditingOrganizations] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwAccreditingOrganizations] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwAccreditingOrganizations] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Accrediting Organizations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Accrediting Organizations
-- Item: spCreateAccreditingOrganization
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR AccreditingOrganization
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateAccreditingOrganization]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateAccreditingOrganization];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateAccreditingOrganization]
    @ID uniqueidentifier = NULL,
    @OrganizationID uniqueidentifier,
    @Name nvarchar(255),
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[AccreditingOrganization]
            (
                [ID],
                [OrganizationID],
                [Name],
                [Description],
                [Status]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @OrganizationID,
                @Name,
                CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, NULL) END,
                ISNULL(@Status, 'Active')
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[AccreditingOrganization]
            (
                [OrganizationID],
                [Name],
                [Description],
                [Status]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @OrganizationID,
                @Name,
                CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, NULL) END,
                ISNULL(@Status, 'Active')
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwAccreditingOrganizations] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAccreditingOrganization] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAccreditingOrganization] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateAccreditingOrganization] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Accrediting Organizations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAccreditingOrganization] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAccreditingOrganization] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateAccreditingOrganization] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Accrediting Organizations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Accrediting Organizations
-- Item: spUpdateAccreditingOrganization
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR AccreditingOrganization
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateAccreditingOrganization]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateAccreditingOrganization];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateAccreditingOrganization]
    @ID uniqueidentifier,
    @OrganizationID uniqueidentifier = NULL,
    @Name nvarchar(255) = NULL,
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[AccreditingOrganization]
    SET
        [OrganizationID] = ISNULL(@OrganizationID, [OrganizationID]),
        [Name] = ISNULL(@Name, [Name]),
        [Description] = CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, [Description]) END,
        [Status] = ISNULL(@Status, [Status]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwAccreditingOrganizations] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwAccreditingOrganizations]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAccreditingOrganization] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAccreditingOrganization] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateAccreditingOrganization] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the AccreditingOrganization table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateAccreditingOrganization]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateAccreditingOrganization];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateAccreditingOrganization
ON [${flyway:defaultSchema}].[AccreditingOrganization]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[AccreditingOrganization]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[AccreditingOrganization] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Accrediting Organizations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAccreditingOrganization] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAccreditingOrganization] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateAccreditingOrganization] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Accrediting Organizations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Accrediting Organizations
-- Item: spDeleteAccreditingOrganization
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR AccreditingOrganization
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteAccreditingOrganization]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteAccreditingOrganization];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteAccreditingOrganization]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[AccreditingOrganization]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAccreditingOrganization] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAccreditingOrganization] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteAccreditingOrganization] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Accrediting Organizations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAccreditingOrganization] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAccreditingOrganization] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteAccreditingOrganization] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Agreement Statistics */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Agreement Statistics
-- Item: vwAgreementStatistics
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Agreement Statistics
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  AgreementStatistic
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwAgreementStatistics]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwAgreementStatistics];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwAgreementStatistics]
AS
SELECT
    a.*,
    mjBizAppsCredentialingProgram_ProgramID.[Name] AS [Program]
FROM
    [${flyway:defaultSchema}].[AgreementStatistic] AS a
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Program] AS mjBizAppsCredentialingProgram_ProgramID
  ON
    [a].[ProgramID] = mjBizAppsCredentialingProgram_ProgramID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwAgreementStatistics] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwAgreementStatistics] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwAgreementStatistics] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Agreement Statistics */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Agreement Statistics
-- Item: Permissions for vwAgreementStatistics
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwAgreementStatistics] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwAgreementStatistics] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwAgreementStatistics] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Agreement Statistics */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Agreement Statistics
-- Item: spCreateAgreementStatistic
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR AgreementStatistic
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateAgreementStatistic]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateAgreementStatistic];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateAgreementStatistic]
    @ID uniqueidentifier = NULL,
    @ProgramID uniqueidentifier,
    @LineageKey uniqueidentifier,
    @Period char(7),
    @AgreeCount int,
    @DisagreeCount int,
    @ObservationCount int,
    @ReviewerCount int,
    @AgreeRate_Clear bit = 0,
    @AgreeRate decimal(5, 4) = NULL,
    @ReplayFloor_Clear bit = 0,
    @ReplayFloor decimal(5, 4) = NULL,
    @ComputedAt datetimeoffset
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[AgreementStatistic]
            (
                [ID],
                [ProgramID],
                [LineageKey],
                [Period],
                [AgreeCount],
                [DisagreeCount],
                [ObservationCount],
                [ReviewerCount],
                [AgreeRate],
                [ReplayFloor],
                [ComputedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramID,
                @LineageKey,
                @Period,
                @AgreeCount,
                @DisagreeCount,
                @ObservationCount,
                @ReviewerCount,
                CASE WHEN @AgreeRate_Clear = 1 THEN NULL ELSE ISNULL(@AgreeRate, NULL) END,
                CASE WHEN @ReplayFloor_Clear = 1 THEN NULL ELSE ISNULL(@ReplayFloor, NULL) END,
                @ComputedAt
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[AgreementStatistic]
            (
                [ProgramID],
                [LineageKey],
                [Period],
                [AgreeCount],
                [DisagreeCount],
                [ObservationCount],
                [ReviewerCount],
                [AgreeRate],
                [ReplayFloor],
                [ComputedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramID,
                @LineageKey,
                @Period,
                @AgreeCount,
                @DisagreeCount,
                @ObservationCount,
                @ReviewerCount,
                CASE WHEN @AgreeRate_Clear = 1 THEN NULL ELSE ISNULL(@AgreeRate, NULL) END,
                CASE WHEN @ReplayFloor_Clear = 1 THEN NULL ELSE ISNULL(@ReplayFloor, NULL) END,
                @ComputedAt
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwAgreementStatistics] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAgreementStatistic] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAgreementStatistic] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateAgreementStatistic] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Agreement Statistics */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAgreementStatistic] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateAgreementStatistic] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateAgreementStatistic] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Agreement Statistics */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Agreement Statistics
-- Item: spUpdateAgreementStatistic
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR AgreementStatistic
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateAgreementStatistic]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateAgreementStatistic];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateAgreementStatistic]
    @ID uniqueidentifier,
    @ProgramID uniqueidentifier = NULL,
    @LineageKey uniqueidentifier = NULL,
    @Period char(7) = NULL,
    @AgreeCount int = NULL,
    @DisagreeCount int = NULL,
    @ObservationCount int = NULL,
    @ReviewerCount int = NULL,
    @AgreeRate_Clear bit = 0,
    @AgreeRate decimal(5, 4) = NULL,
    @ReplayFloor_Clear bit = 0,
    @ReplayFloor decimal(5, 4) = NULL,
    @ComputedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[AgreementStatistic]
    SET
        [ProgramID] = ISNULL(@ProgramID, [ProgramID]),
        [LineageKey] = ISNULL(@LineageKey, [LineageKey]),
        [Period] = ISNULL(@Period, [Period]),
        [AgreeCount] = ISNULL(@AgreeCount, [AgreeCount]),
        [DisagreeCount] = ISNULL(@DisagreeCount, [DisagreeCount]),
        [ObservationCount] = ISNULL(@ObservationCount, [ObservationCount]),
        [ReviewerCount] = ISNULL(@ReviewerCount, [ReviewerCount]),
        [AgreeRate] = CASE WHEN @AgreeRate_Clear = 1 THEN NULL ELSE ISNULL(@AgreeRate, [AgreeRate]) END,
        [ReplayFloor] = CASE WHEN @ReplayFloor_Clear = 1 THEN NULL ELSE ISNULL(@ReplayFloor, [ReplayFloor]) END,
        [ComputedAt] = ISNULL(@ComputedAt, [ComputedAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwAgreementStatistics] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwAgreementStatistics]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAgreementStatistic] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAgreementStatistic] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateAgreementStatistic] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the AgreementStatistic table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateAgreementStatistic]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateAgreementStatistic];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateAgreementStatistic
ON [${flyway:defaultSchema}].[AgreementStatistic]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[AgreementStatistic]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[AgreementStatistic] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Agreement Statistics */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAgreementStatistic] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateAgreementStatistic] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateAgreementStatistic] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Agreement Statistics */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Agreement Statistics
-- Item: spDeleteAgreementStatistic
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR AgreementStatistic
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteAgreementStatistic]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteAgreementStatistic];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteAgreementStatistic]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[AgreementStatistic]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAgreementStatistic] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAgreementStatistic] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteAgreementStatistic] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Agreement Statistics */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAgreementStatistic] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteAgreementStatistic] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteAgreementStatistic] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for ApplicationCheck */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Checks
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table ApplicationCheck
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationCheck_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationCheck_ApplicationID ON [${flyway:defaultSchema}].[ApplicationCheck] ([ApplicationID]);

-- Index for foreign key SubjectID in table ApplicationCheck
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationCheck_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubjectID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationCheck_SubjectID ON [${flyway:defaultSchema}].[ApplicationCheck] ([SubjectID]);

-- Index for foreign key ProgramVersionHookID in table ApplicationCheck
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationCheck_ProgramVersionHookID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramVersionHookID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationCheck_ProgramVersionHookID ON [${flyway:defaultSchema}].[ApplicationCheck] ([ProgramVersionHookID]);

-- Index for foreign key HookRunID in table ApplicationCheck
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationCheck_HookRunID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'HookRunID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationCheck_HookRunID ON [${flyway:defaultSchema}].[ApplicationCheck] ([HookRunID]);

-- Index for foreign key EvidenceDocumentID in table ApplicationCheck
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationCheck_EvidenceDocumentID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'EvidenceDocumentID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationCheck_EvidenceDocumentID ON [${flyway:defaultSchema}].[ApplicationCheck] ([EvidenceDocumentID]);

-- Index for foreign key OverriddenByUserID in table ApplicationCheck
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationCheck_OverriddenByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationCheck]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'OverriddenByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationCheck_OverriddenByUserID ON [${flyway:defaultSchema}].[ApplicationCheck] ([OverriddenByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Application Checks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Checks
-- Item: vwApplicationChecks
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Application Checks
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ApplicationCheck
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwApplicationChecks]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwApplicationChecks];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwApplicationChecks]
AS
SELECT
    a.*,
    mjBizAppsCredentialingProgramVersionHook_ProgramVersionHookID.[Name] AS [ProgramVersionHook],
    MJUser_OverriddenByUserID.[Name] AS [OverriddenByUser]
FROM
    [${flyway:defaultSchema}].[ApplicationCheck] AS a
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[ProgramVersionHook] AS mjBizAppsCredentialingProgramVersionHook_ProgramVersionHookID
  ON
    [a].[ProgramVersionHookID] = mjBizAppsCredentialingProgramVersionHook_ProgramVersionHookID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_OverriddenByUserID
  ON
    [a].[OverriddenByUserID] = MJUser_OverriddenByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationChecks] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Application Checks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Checks
-- Item: Permissions for vwApplicationChecks
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationChecks] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Application Checks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Checks
-- Item: spCreateApplicationCheck
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ApplicationCheck
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateApplicationCheck]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationCheck];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationCheck]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ProgramVersionHookID_Clear bit = 0,
    @ProgramVersionHookID uniqueidentifier = NULL,
    @HookRunID_Clear bit = 0,
    @HookRunID uniqueidentifier = NULL,
    @StageCode nvarchar(30),
    @Name nvarchar(255),
    @Result nvarchar(20),
    @Summary_Clear bit = 0,
    @Summary nvarchar(MAX) = NULL,
    @EvidenceDocumentID_Clear bit = 0,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @RecordedAt datetimeoffset = NULL,
    @IsCurrent bit = NULL,
    @OverriddenByUserID_Clear bit = 0,
    @OverriddenByUserID uniqueidentifier = NULL,
    @OverriddenAt_Clear bit = 0,
    @OverriddenAt datetimeoffset = NULL,
    @OverrideReason_Clear bit = 0,
    @OverrideReason nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ApplicationCheck]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ProgramVersionHookID],
                [HookRunID],
                [StageCode],
                [Name],
                [Result],
                [Summary],
                [EvidenceDocumentID],
                [RecordedAt],
                [IsCurrent],
                [OverriddenByUserID],
                [OverriddenAt],
                [OverrideReason]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                CASE WHEN @ProgramVersionHookID_Clear = 1 THEN NULL ELSE ISNULL(@ProgramVersionHookID, NULL) END,
                CASE WHEN @HookRunID_Clear = 1 THEN NULL ELSE ISNULL(@HookRunID, NULL) END,
                @StageCode,
                @Name,
                @Result,
                CASE WHEN @Summary_Clear = 1 THEN NULL ELSE ISNULL(@Summary, NULL) END,
                CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, NULL) END,
                ISNULL(@RecordedAt, sysdatetimeoffset()),
                ISNULL(@IsCurrent, 1),
                CASE WHEN @OverriddenByUserID_Clear = 1 THEN NULL ELSE ISNULL(@OverriddenByUserID, NULL) END,
                CASE WHEN @OverriddenAt_Clear = 1 THEN NULL ELSE ISNULL(@OverriddenAt, NULL) END,
                CASE WHEN @OverrideReason_Clear = 1 THEN NULL ELSE ISNULL(@OverrideReason, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ApplicationCheck]
            (
                [ApplicationID],
                [SubjectID],
                [ProgramVersionHookID],
                [HookRunID],
                [StageCode],
                [Name],
                [Result],
                [Summary],
                [EvidenceDocumentID],
                [RecordedAt],
                [IsCurrent],
                [OverriddenByUserID],
                [OverriddenAt],
                [OverrideReason]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                CASE WHEN @ProgramVersionHookID_Clear = 1 THEN NULL ELSE ISNULL(@ProgramVersionHookID, NULL) END,
                CASE WHEN @HookRunID_Clear = 1 THEN NULL ELSE ISNULL(@HookRunID, NULL) END,
                @StageCode,
                @Name,
                @Result,
                CASE WHEN @Summary_Clear = 1 THEN NULL ELSE ISNULL(@Summary, NULL) END,
                CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, NULL) END,
                ISNULL(@RecordedAt, sysdatetimeoffset()),
                ISNULL(@IsCurrent, 1),
                CASE WHEN @OverriddenByUserID_Clear = 1 THEN NULL ELSE ISNULL(@OverriddenByUserID, NULL) END,
                CASE WHEN @OverriddenAt_Clear = 1 THEN NULL ELSE ISNULL(@OverriddenAt, NULL) END,
                CASE WHEN @OverrideReason_Clear = 1 THEN NULL ELSE ISNULL(@OverrideReason, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwApplicationChecks] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationCheck] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Application Checks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationCheck] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Application Checks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Checks
-- Item: spUpdateApplicationCheck
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ApplicationCheck
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateApplicationCheck]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationCheck];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationCheck]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ProgramVersionHookID_Clear bit = 0,
    @ProgramVersionHookID uniqueidentifier = NULL,
    @HookRunID_Clear bit = 0,
    @HookRunID uniqueidentifier = NULL,
    @StageCode nvarchar(30) = NULL,
    @Name nvarchar(255) = NULL,
    @Result nvarchar(20) = NULL,
    @Summary_Clear bit = 0,
    @Summary nvarchar(MAX) = NULL,
    @EvidenceDocumentID_Clear bit = 0,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @RecordedAt datetimeoffset = NULL,
    @IsCurrent bit = NULL,
    @OverriddenByUserID_Clear bit = 0,
    @OverriddenByUserID uniqueidentifier = NULL,
    @OverriddenAt_Clear bit = 0,
    @OverriddenAt datetimeoffset = NULL,
    @OverrideReason_Clear bit = 0,
    @OverrideReason nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ApplicationCheck]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ProgramVersionHookID] = CASE WHEN @ProgramVersionHookID_Clear = 1 THEN NULL ELSE ISNULL(@ProgramVersionHookID, [ProgramVersionHookID]) END,
        [HookRunID] = CASE WHEN @HookRunID_Clear = 1 THEN NULL ELSE ISNULL(@HookRunID, [HookRunID]) END,
        [StageCode] = ISNULL(@StageCode, [StageCode]),
        [Name] = ISNULL(@Name, [Name]),
        [Result] = ISNULL(@Result, [Result]),
        [Summary] = CASE WHEN @Summary_Clear = 1 THEN NULL ELSE ISNULL(@Summary, [Summary]) END,
        [EvidenceDocumentID] = CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, [EvidenceDocumentID]) END,
        [RecordedAt] = ISNULL(@RecordedAt, [RecordedAt]),
        [IsCurrent] = ISNULL(@IsCurrent, [IsCurrent]),
        [OverriddenByUserID] = CASE WHEN @OverriddenByUserID_Clear = 1 THEN NULL ELSE ISNULL(@OverriddenByUserID, [OverriddenByUserID]) END,
        [OverriddenAt] = CASE WHEN @OverriddenAt_Clear = 1 THEN NULL ELSE ISNULL(@OverriddenAt, [OverriddenAt]) END,
        [OverrideReason] = CASE WHEN @OverrideReason_Clear = 1 THEN NULL ELSE ISNULL(@OverrideReason, [OverrideReason]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwApplicationChecks] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwApplicationChecks]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationCheck] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ApplicationCheck table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateApplicationCheck]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateApplicationCheck];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateApplicationCheck
ON [${flyway:defaultSchema}].[ApplicationCheck]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ApplicationCheck]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ApplicationCheck] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Application Checks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationCheck] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Application Checks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Checks
-- Item: spDeleteApplicationCheck
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ApplicationCheck
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteApplicationCheck]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationCheck];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationCheck]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ApplicationCheck]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationCheck] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Application Checks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationCheck] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Application Clock Pauses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Clock Pauses
-- Item: vwApplicationClockPauses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Application Clock Pauses
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ApplicationClockPause
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwApplicationClockPauses]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwApplicationClockPauses];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwApplicationClockPauses]
AS
SELECT
    a.*,
    MJUser_PausedByUserID.[Name] AS [PausedByUser],
    MJUser_ResumedByUserID.[Name] AS [ResumedByUser]
FROM
    [${flyway:defaultSchema}].[ApplicationClockPause] AS a
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_PausedByUserID
  ON
    [a].[PausedByUserID] = MJUser_PausedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ResumedByUserID
  ON
    [a].[ResumedByUserID] = MJUser_ResumedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationClockPauses] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationClockPauses] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationClockPauses] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Application Clock Pauses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Clock Pauses
-- Item: Permissions for vwApplicationClockPauses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationClockPauses] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationClockPauses] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationClockPauses] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Application Clock Pauses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Clock Pauses
-- Item: spCreateApplicationClockPause
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ApplicationClockPause
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateApplicationClockPause]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationClockPause];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationClockPause]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @Reason nvarchar(MAX),
    @PausedByUserID uniqueidentifier,
    @PausedAt datetimeoffset,
    @ResumedByUserID_Clear bit = 0,
    @ResumedByUserID uniqueidentifier = NULL,
    @ResumedAt_Clear bit = 0,
    @ResumedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ApplicationClockPause]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [Reason],
                [PausedByUserID],
                [PausedAt],
                [ResumedByUserID],
                [ResumedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @Reason,
                @PausedByUserID,
                @PausedAt,
                CASE WHEN @ResumedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResumedByUserID, NULL) END,
                CASE WHEN @ResumedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResumedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ApplicationClockPause]
            (
                [ApplicationID],
                [SubjectID],
                [Reason],
                [PausedByUserID],
                [PausedAt],
                [ResumedByUserID],
                [ResumedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @Reason,
                @PausedByUserID,
                @PausedAt,
                CASE WHEN @ResumedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResumedByUserID, NULL) END,
                CASE WHEN @ResumedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResumedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwApplicationClockPauses] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationClockPause] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationClockPause] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationClockPause] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Application Clock Pauses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationClockPause] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationClockPause] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationClockPause] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Application Clock Pauses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Clock Pauses
-- Item: spUpdateApplicationClockPause
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ApplicationClockPause
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateApplicationClockPause]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationClockPause];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationClockPause]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Reason nvarchar(MAX) = NULL,
    @PausedByUserID uniqueidentifier = NULL,
    @PausedAt datetimeoffset = NULL,
    @ResumedByUserID_Clear bit = 0,
    @ResumedByUserID uniqueidentifier = NULL,
    @ResumedAt_Clear bit = 0,
    @ResumedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ApplicationClockPause]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Reason] = ISNULL(@Reason, [Reason]),
        [PausedByUserID] = ISNULL(@PausedByUserID, [PausedByUserID]),
        [PausedAt] = ISNULL(@PausedAt, [PausedAt]),
        [ResumedByUserID] = CASE WHEN @ResumedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResumedByUserID, [ResumedByUserID]) END,
        [ResumedAt] = CASE WHEN @ResumedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResumedAt, [ResumedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwApplicationClockPauses] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwApplicationClockPauses]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationClockPause] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationClockPause] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationClockPause] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ApplicationClockPause table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateApplicationClockPause]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateApplicationClockPause];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateApplicationClockPause
ON [${flyway:defaultSchema}].[ApplicationClockPause]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ApplicationClockPause]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ApplicationClockPause] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Application Clock Pauses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationClockPause] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationClockPause] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationClockPause] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Application Clock Pauses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Clock Pauses
-- Item: spDeleteApplicationClockPause
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ApplicationClockPause
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteApplicationClockPause]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationClockPause];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationClockPause]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ApplicationClockPause]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationClockPause] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationClockPause] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationClockPause] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Application Clock Pauses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationClockPause] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationClockPause] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationClockPause] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Application Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Documents
-- Item: spUpdateApplicationDocument
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ApplicationDocument
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateApplicationDocument]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationDocument];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationDocument]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @EvidenceDocumentID_Clear bit = 0,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @DocumentAttestationID_Clear bit = 0,
    @DocumentAttestationID uniqueidentifier = NULL,
    @FrozenAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ApplicationDocument]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [EvidenceDocumentID] = CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, [EvidenceDocumentID]) END,
        [DocumentAttestationID] = CASE WHEN @DocumentAttestationID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentAttestationID, [DocumentAttestationID]) END,
        [FrozenAt] = ISNULL(@FrozenAt, [FrozenAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwApplicationDocuments] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwApplicationDocuments]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationDocument] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ApplicationDocument table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateApplicationDocument]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateApplicationDocument];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateApplicationDocument
ON [${flyway:defaultSchema}].[ApplicationDocument]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ApplicationDocument]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ApplicationDocument] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Application Documents */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationDocument] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Application Stage Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Stage Changes
-- Item: spUpdateApplicationStageChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ApplicationStageChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateApplicationStageChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationStageChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationStageChange]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @FromStatus nvarchar(30) = NULL,
    @ToStatus nvarchar(30) = NULL,
    @ChangedByUserID_Clear bit = 0,
    @ChangedByUserID uniqueidentifier = NULL,
    @ChangedAt datetimeoffset = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ApplicationStageChange]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [FromStatus] = ISNULL(@FromStatus, [FromStatus]),
        [ToStatus] = ISNULL(@ToStatus, [ToStatus]),
        [ChangedByUserID] = CASE WHEN @ChangedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ChangedByUserID, [ChangedByUserID]) END,
        [ChangedAt] = ISNULL(@ChangedAt, [ChangedAt]),
        [Note] = CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, [Note]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwApplicationStageChanges] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwApplicationStageChanges]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStageChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStageChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStageChange] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ApplicationStageChange table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateApplicationStageChange]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateApplicationStageChange];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateApplicationStageChange
ON [${flyway:defaultSchema}].[ApplicationStageChange]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ApplicationStageChange]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ApplicationStageChange] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Application Stage Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStageChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStageChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStageChange] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for Application */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Applications
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key SubjectID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubjectID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_SubjectID ON [${flyway:defaultSchema}].[Application] ([SubjectID]);

-- Index for foreign key ProgramVersionID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_ProgramVersionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramVersionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_ProgramVersionID ON [${flyway:defaultSchema}].[Application] ([ProgramVersionID]);

-- Index for foreign key SubmittedByUserID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_SubmittedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubmittedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_SubmittedByUserID ON [${flyway:defaultSchema}].[Application] ([SubmittedByUserID]);

-- Index for foreign key AttestedByUserID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_AttestedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'AttestedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_AttestedByUserID ON [${flyway:defaultSchema}].[Application] ([AttestedByUserID]);

-- Index for foreign key WithdrawnByUserID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_WithdrawnByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'WithdrawnByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_WithdrawnByUserID ON [${flyway:defaultSchema}].[Application] ([WithdrawnByUserID]);

-- Index for foreign key CycleID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_CycleID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'CycleID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_CycleID ON [${flyway:defaultSchema}].[Application] ([CycleID]);

-- Index for foreign key ClosedByUserID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_ClosedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ClosedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_ClosedByUserID ON [${flyway:defaultSchema}].[Application] ([ClosedByUserID]);

-- Index for foreign key ImportBatchID in table Application
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Application_ImportBatchID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Application]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ImportBatchID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Application_ImportBatchID ON [${flyway:defaultSchema}].[Application] ([ImportBatchID]);

/* Base View SQL for MJ_BizApps_Credentialing: Applications */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Applications
-- Item: vwApplications
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Applications
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Application
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwApplications]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwApplications];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwApplications]
AS
SELECT
    a.*,
    MJUser_SubmittedByUserID.[Name] AS [SubmittedByUser],
    MJUser_AttestedByUserID.[Name] AS [AttestedByUser],
    MJUser_WithdrawnByUserID.[Name] AS [WithdrawnByUser],
    MJUser_ClosedByUserID.[Name] AS [ClosedByUser]
FROM
    [${flyway:defaultSchema}].[Application] AS a
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_SubmittedByUserID
  ON
    [a].[SubmittedByUserID] = MJUser_SubmittedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_AttestedByUserID
  ON
    [a].[AttestedByUserID] = MJUser_AttestedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_WithdrawnByUserID
  ON
    [a].[WithdrawnByUserID] = MJUser_WithdrawnByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ClosedByUserID
  ON
    [a].[ClosedByUserID] = MJUser_ClosedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplications] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplications] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplications] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Applications */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Applications
-- Item: Permissions for vwApplications
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplications] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplications] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplications] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Applications */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Applications
-- Item: spCreateApplication
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Application
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateApplication]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateApplication];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateApplication]
    @ID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier,
    @ProgramVersionID uniqueidentifier,
    @Status nvarchar(30) = NULL,
    @IsHistorical bit = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @SubmittedByUserID_Clear bit = 0,
    @SubmittedByUserID uniqueidentifier = NULL,
    @SubmissionDispatchedAt_Clear bit = 0,
    @SubmissionDispatchedAt datetimeoffset = NULL,
    @SubmissionDispatchClaimID_Clear bit = 0,
    @SubmissionDispatchClaimID uniqueidentifier = NULL,
    @SubmissionDispatchClaimedAt_Clear bit = 0,
    @SubmissionDispatchClaimedAt datetimeoffset = NULL,
    @SubmissionDispatchAttempts int = NULL,
    @SubmissionDispatchNote_Clear bit = 0,
    @SubmissionDispatchNote nvarchar(500) = NULL,
    @SubjectSnapshot_Clear bit = 0,
    @SubjectSnapshot nvarchar(MAX) = NULL,
    @AttestationOfficerName_Clear bit = 0,
    @AttestationOfficerName nvarchar(255) = NULL,
    @AttestationOfficerRole_Clear bit = 0,
    @AttestationOfficerRole nvarchar(255) = NULL,
    @AttestationApprovalDate_Clear bit = 0,
    @AttestationApprovalDate date = NULL,
    @AttestationStatement_Clear bit = 0,
    @AttestationStatement nvarchar(MAX) = NULL,
    @AttestedByUserID_Clear bit = 0,
    @AttestedByUserID uniqueidentifier = NULL,
    @AttestedAt_Clear bit = 0,
    @AttestedAt datetimeoffset = NULL,
    @WithdrawnAt_Clear bit = 0,
    @WithdrawnAt datetimeoffset = NULL,
    @WithdrawnByUserID_Clear bit = 0,
    @WithdrawnByUserID uniqueidentifier = NULL,
    @WithdrawalReason_Clear bit = 0,
    @WithdrawalReason nvarchar(MAX) = NULL,
    @CycleID_Clear bit = 0,
    @CycleID uniqueidentifier = NULL,
    @IsRenewal bit = NULL,
    @StageEnteredAt_Clear bit = 0,
    @StageEnteredAt datetimeoffset = NULL,
    @CommitteeWindowClosesAt_Clear bit = 0,
    @CommitteeWindowClosesAt datetimeoffset = NULL,
    @DecidedAt_Clear bit = 0,
    @DecidedAt datetimeoffset = NULL,
    @ClosedAt_Clear bit = 0,
    @ClosedAt datetimeoffset = NULL,
    @ClosedByUserID_Clear bit = 0,
    @ClosedByUserID uniqueidentifier = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL,
    @Kind nvarchar(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Application]
            (
                [ID],
                [SubjectID],
                [ProgramVersionID],
                [Status],
                [IsHistorical],
                [SubmittedAt],
                [SubmittedByUserID],
                [SubmissionDispatchedAt],
                [SubmissionDispatchClaimID],
                [SubmissionDispatchClaimedAt],
                [SubmissionDispatchAttempts],
                [SubmissionDispatchNote],
                [SubjectSnapshot],
                [AttestationOfficerName],
                [AttestationOfficerRole],
                [AttestationApprovalDate],
                [AttestationStatement],
                [AttestedByUserID],
                [AttestedAt],
                [WithdrawnAt],
                [WithdrawnByUserID],
                [WithdrawalReason],
                [CycleID],
                [IsRenewal],
                [StageEnteredAt],
                [CommitteeWindowClosesAt],
                [DecidedAt],
                [ClosedAt],
                [ClosedByUserID],
                [ImportBatchID],
                [ImportKey],
                [Kind]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SubjectID,
                @ProgramVersionID,
                ISNULL(@Status, 'Draft'),
                ISNULL(@IsHistorical, 0),
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @SubmittedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedByUserID, NULL) END,
                CASE WHEN @SubmissionDispatchedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchedAt, NULL) END,
                CASE WHEN @SubmissionDispatchClaimID_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchClaimID, NULL) END,
                CASE WHEN @SubmissionDispatchClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchClaimedAt, NULL) END,
                ISNULL(@SubmissionDispatchAttempts, 0),
                CASE WHEN @SubmissionDispatchNote_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchNote, NULL) END,
                CASE WHEN @SubjectSnapshot_Clear = 1 THEN NULL ELSE ISNULL(@SubjectSnapshot, NULL) END,
                CASE WHEN @AttestationOfficerName_Clear = 1 THEN NULL ELSE ISNULL(@AttestationOfficerName, NULL) END,
                CASE WHEN @AttestationOfficerRole_Clear = 1 THEN NULL ELSE ISNULL(@AttestationOfficerRole, NULL) END,
                CASE WHEN @AttestationApprovalDate_Clear = 1 THEN NULL ELSE ISNULL(@AttestationApprovalDate, NULL) END,
                CASE WHEN @AttestationStatement_Clear = 1 THEN NULL ELSE ISNULL(@AttestationStatement, NULL) END,
                CASE WHEN @AttestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@AttestedByUserID, NULL) END,
                CASE WHEN @AttestedAt_Clear = 1 THEN NULL ELSE ISNULL(@AttestedAt, NULL) END,
                CASE WHEN @WithdrawnAt_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawnAt, NULL) END,
                CASE WHEN @WithdrawnByUserID_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawnByUserID, NULL) END,
                CASE WHEN @WithdrawalReason_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawalReason, NULL) END,
                CASE WHEN @CycleID_Clear = 1 THEN NULL ELSE ISNULL(@CycleID, NULL) END,
                ISNULL(@IsRenewal, 0),
                CASE WHEN @StageEnteredAt_Clear = 1 THEN NULL ELSE ISNULL(@StageEnteredAt, NULL) END,
                CASE WHEN @CommitteeWindowClosesAt_Clear = 1 THEN NULL ELSE ISNULL(@CommitteeWindowClosesAt, NULL) END,
                CASE WHEN @DecidedAt_Clear = 1 THEN NULL ELSE ISNULL(@DecidedAt, NULL) END,
                CASE WHEN @ClosedAt_Clear = 1 THEN NULL ELSE ISNULL(@ClosedAt, NULL) END,
                CASE WHEN @ClosedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ClosedByUserID, NULL) END,
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END,
                ISNULL(@Kind, 'Initial')
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Application]
            (
                [SubjectID],
                [ProgramVersionID],
                [Status],
                [IsHistorical],
                [SubmittedAt],
                [SubmittedByUserID],
                [SubmissionDispatchedAt],
                [SubmissionDispatchClaimID],
                [SubmissionDispatchClaimedAt],
                [SubmissionDispatchAttempts],
                [SubmissionDispatchNote],
                [SubjectSnapshot],
                [AttestationOfficerName],
                [AttestationOfficerRole],
                [AttestationApprovalDate],
                [AttestationStatement],
                [AttestedByUserID],
                [AttestedAt],
                [WithdrawnAt],
                [WithdrawnByUserID],
                [WithdrawalReason],
                [CycleID],
                [IsRenewal],
                [StageEnteredAt],
                [CommitteeWindowClosesAt],
                [DecidedAt],
                [ClosedAt],
                [ClosedByUserID],
                [ImportBatchID],
                [ImportKey],
                [Kind]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SubjectID,
                @ProgramVersionID,
                ISNULL(@Status, 'Draft'),
                ISNULL(@IsHistorical, 0),
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @SubmittedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedByUserID, NULL) END,
                CASE WHEN @SubmissionDispatchedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchedAt, NULL) END,
                CASE WHEN @SubmissionDispatchClaimID_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchClaimID, NULL) END,
                CASE WHEN @SubmissionDispatchClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchClaimedAt, NULL) END,
                ISNULL(@SubmissionDispatchAttempts, 0),
                CASE WHEN @SubmissionDispatchNote_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchNote, NULL) END,
                CASE WHEN @SubjectSnapshot_Clear = 1 THEN NULL ELSE ISNULL(@SubjectSnapshot, NULL) END,
                CASE WHEN @AttestationOfficerName_Clear = 1 THEN NULL ELSE ISNULL(@AttestationOfficerName, NULL) END,
                CASE WHEN @AttestationOfficerRole_Clear = 1 THEN NULL ELSE ISNULL(@AttestationOfficerRole, NULL) END,
                CASE WHEN @AttestationApprovalDate_Clear = 1 THEN NULL ELSE ISNULL(@AttestationApprovalDate, NULL) END,
                CASE WHEN @AttestationStatement_Clear = 1 THEN NULL ELSE ISNULL(@AttestationStatement, NULL) END,
                CASE WHEN @AttestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@AttestedByUserID, NULL) END,
                CASE WHEN @AttestedAt_Clear = 1 THEN NULL ELSE ISNULL(@AttestedAt, NULL) END,
                CASE WHEN @WithdrawnAt_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawnAt, NULL) END,
                CASE WHEN @WithdrawnByUserID_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawnByUserID, NULL) END,
                CASE WHEN @WithdrawalReason_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawalReason, NULL) END,
                CASE WHEN @CycleID_Clear = 1 THEN NULL ELSE ISNULL(@CycleID, NULL) END,
                ISNULL(@IsRenewal, 0),
                CASE WHEN @StageEnteredAt_Clear = 1 THEN NULL ELSE ISNULL(@StageEnteredAt, NULL) END,
                CASE WHEN @CommitteeWindowClosesAt_Clear = 1 THEN NULL ELSE ISNULL(@CommitteeWindowClosesAt, NULL) END,
                CASE WHEN @DecidedAt_Clear = 1 THEN NULL ELSE ISNULL(@DecidedAt, NULL) END,
                CASE WHEN @ClosedAt_Clear = 1 THEN NULL ELSE ISNULL(@ClosedAt, NULL) END,
                CASE WHEN @ClosedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ClosedByUserID, NULL) END,
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END,
                ISNULL(@Kind, 'Initial')
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwApplications] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplication] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplication] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplication] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Applications */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplication] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplication] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplication] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Applications */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Applications
-- Item: spUpdateApplication
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Application
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateApplication]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateApplication];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateApplication]
    @ID uniqueidentifier,
    @SubjectID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier = NULL,
    @Status nvarchar(30) = NULL,
    @IsHistorical bit = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @SubmittedByUserID_Clear bit = 0,
    @SubmittedByUserID uniqueidentifier = NULL,
    @SubmissionDispatchedAt_Clear bit = 0,
    @SubmissionDispatchedAt datetimeoffset = NULL,
    @SubmissionDispatchClaimID_Clear bit = 0,
    @SubmissionDispatchClaimID uniqueidentifier = NULL,
    @SubmissionDispatchClaimedAt_Clear bit = 0,
    @SubmissionDispatchClaimedAt datetimeoffset = NULL,
    @SubmissionDispatchAttempts int = NULL,
    @SubmissionDispatchNote_Clear bit = 0,
    @SubmissionDispatchNote nvarchar(500) = NULL,
    @SubjectSnapshot_Clear bit = 0,
    @SubjectSnapshot nvarchar(MAX) = NULL,
    @AttestationOfficerName_Clear bit = 0,
    @AttestationOfficerName nvarchar(255) = NULL,
    @AttestationOfficerRole_Clear bit = 0,
    @AttestationOfficerRole nvarchar(255) = NULL,
    @AttestationApprovalDate_Clear bit = 0,
    @AttestationApprovalDate date = NULL,
    @AttestationStatement_Clear bit = 0,
    @AttestationStatement nvarchar(MAX) = NULL,
    @AttestedByUserID_Clear bit = 0,
    @AttestedByUserID uniqueidentifier = NULL,
    @AttestedAt_Clear bit = 0,
    @AttestedAt datetimeoffset = NULL,
    @WithdrawnAt_Clear bit = 0,
    @WithdrawnAt datetimeoffset = NULL,
    @WithdrawnByUserID_Clear bit = 0,
    @WithdrawnByUserID uniqueidentifier = NULL,
    @WithdrawalReason_Clear bit = 0,
    @WithdrawalReason nvarchar(MAX) = NULL,
    @CycleID_Clear bit = 0,
    @CycleID uniqueidentifier = NULL,
    @IsRenewal bit = NULL,
    @StageEnteredAt_Clear bit = 0,
    @StageEnteredAt datetimeoffset = NULL,
    @CommitteeWindowClosesAt_Clear bit = 0,
    @CommitteeWindowClosesAt datetimeoffset = NULL,
    @DecidedAt_Clear bit = 0,
    @DecidedAt datetimeoffset = NULL,
    @ClosedAt_Clear bit = 0,
    @ClosedAt datetimeoffset = NULL,
    @ClosedByUserID_Clear bit = 0,
    @ClosedByUserID uniqueidentifier = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL,
    @Kind nvarchar(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Application]
    SET
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [Status] = ISNULL(@Status, [Status]),
        [IsHistorical] = ISNULL(@IsHistorical, [IsHistorical]),
        [SubmittedAt] = CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, [SubmittedAt]) END,
        [SubmittedByUserID] = CASE WHEN @SubmittedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedByUserID, [SubmittedByUserID]) END,
        [SubmissionDispatchedAt] = CASE WHEN @SubmissionDispatchedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchedAt, [SubmissionDispatchedAt]) END,
        [SubmissionDispatchClaimID] = CASE WHEN @SubmissionDispatchClaimID_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchClaimID, [SubmissionDispatchClaimID]) END,
        [SubmissionDispatchClaimedAt] = CASE WHEN @SubmissionDispatchClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchClaimedAt, [SubmissionDispatchClaimedAt]) END,
        [SubmissionDispatchAttempts] = ISNULL(@SubmissionDispatchAttempts, [SubmissionDispatchAttempts]),
        [SubmissionDispatchNote] = CASE WHEN @SubmissionDispatchNote_Clear = 1 THEN NULL ELSE ISNULL(@SubmissionDispatchNote, [SubmissionDispatchNote]) END,
        [SubjectSnapshot] = CASE WHEN @SubjectSnapshot_Clear = 1 THEN NULL ELSE ISNULL(@SubjectSnapshot, [SubjectSnapshot]) END,
        [AttestationOfficerName] = CASE WHEN @AttestationOfficerName_Clear = 1 THEN NULL ELSE ISNULL(@AttestationOfficerName, [AttestationOfficerName]) END,
        [AttestationOfficerRole] = CASE WHEN @AttestationOfficerRole_Clear = 1 THEN NULL ELSE ISNULL(@AttestationOfficerRole, [AttestationOfficerRole]) END,
        [AttestationApprovalDate] = CASE WHEN @AttestationApprovalDate_Clear = 1 THEN NULL ELSE ISNULL(@AttestationApprovalDate, [AttestationApprovalDate]) END,
        [AttestationStatement] = CASE WHEN @AttestationStatement_Clear = 1 THEN NULL ELSE ISNULL(@AttestationStatement, [AttestationStatement]) END,
        [AttestedByUserID] = CASE WHEN @AttestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@AttestedByUserID, [AttestedByUserID]) END,
        [AttestedAt] = CASE WHEN @AttestedAt_Clear = 1 THEN NULL ELSE ISNULL(@AttestedAt, [AttestedAt]) END,
        [WithdrawnAt] = CASE WHEN @WithdrawnAt_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawnAt, [WithdrawnAt]) END,
        [WithdrawnByUserID] = CASE WHEN @WithdrawnByUserID_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawnByUserID, [WithdrawnByUserID]) END,
        [WithdrawalReason] = CASE WHEN @WithdrawalReason_Clear = 1 THEN NULL ELSE ISNULL(@WithdrawalReason, [WithdrawalReason]) END,
        [CycleID] = CASE WHEN @CycleID_Clear = 1 THEN NULL ELSE ISNULL(@CycleID, [CycleID]) END,
        [IsRenewal] = ISNULL(@IsRenewal, [IsRenewal]),
        [StageEnteredAt] = CASE WHEN @StageEnteredAt_Clear = 1 THEN NULL ELSE ISNULL(@StageEnteredAt, [StageEnteredAt]) END,
        [CommitteeWindowClosesAt] = CASE WHEN @CommitteeWindowClosesAt_Clear = 1 THEN NULL ELSE ISNULL(@CommitteeWindowClosesAt, [CommitteeWindowClosesAt]) END,
        [DecidedAt] = CASE WHEN @DecidedAt_Clear = 1 THEN NULL ELSE ISNULL(@DecidedAt, [DecidedAt]) END,
        [ClosedAt] = CASE WHEN @ClosedAt_Clear = 1 THEN NULL ELSE ISNULL(@ClosedAt, [ClosedAt]) END,
        [ClosedByUserID] = CASE WHEN @ClosedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ClosedByUserID, [ClosedByUserID]) END,
        [ImportBatchID] = CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, [ImportBatchID]) END,
        [ImportKey] = CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, [ImportKey]) END,
        [Kind] = ISNULL(@Kind, [Kind]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwApplications] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwApplications]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplication] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplication] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplication] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Application table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateApplication]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateApplication];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateApplication
ON [${flyway:defaultSchema}].[Application]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Application]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Application] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Applications */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplication] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplication] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplication] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Applications */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Applications
-- Item: spDeleteApplication
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Application
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteApplication]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteApplication];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteApplication]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Application]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplication] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplication] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplication] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Applications */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplication] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplication] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplication] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Committee Objections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Committee Objections
-- Item: vwCommitteeObjections
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Committee Objections
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  CommitteeObjection
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwCommitteeObjections]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwCommitteeObjections];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwCommitteeObjections]
AS
SELECT
    c.*,
    MJUser_RaisedByUserID.[Name] AS [RaisedByUser],
    MJUser_ResolvedByUserID.[Name] AS [ResolvedByUser]
FROM
    [${flyway:defaultSchema}].[CommitteeObjection] AS c
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_RaisedByUserID
  ON
    [c].[RaisedByUserID] = MJUser_RaisedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ResolvedByUserID
  ON
    [c].[ResolvedByUserID] = MJUser_ResolvedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCommitteeObjections] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCommitteeObjections] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCommitteeObjections] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Committee Objections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Committee Objections
-- Item: Permissions for vwCommitteeObjections
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwCommitteeObjections] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCommitteeObjections] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCommitteeObjections] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Committee Objections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Committee Objections
-- Item: spCreateCommitteeObjection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR CommitteeObjection
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateCommitteeObjection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateCommitteeObjection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateCommitteeObjection]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @RaisedByUserID uniqueidentifier,
    @Note nvarchar(MAX),
    @Status nvarchar(20) = NULL,
    @Outcome_Clear bit = 0,
    @Outcome nvarchar(MAX) = NULL,
    @ResolvedByUserID_Clear bit = 0,
    @ResolvedByUserID uniqueidentifier = NULL,
    @ResolvedAt_Clear bit = 0,
    @ResolvedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[CommitteeObjection]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [RaisedByUserID],
                [Note],
                [Status],
                [Outcome],
                [ResolvedByUserID],
                [ResolvedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @RaisedByUserID,
                @Note,
                ISNULL(@Status, 'Open'),
                CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, NULL) END,
                CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, NULL) END,
                CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[CommitteeObjection]
            (
                [ApplicationID],
                [SubjectID],
                [RaisedByUserID],
                [Note],
                [Status],
                [Outcome],
                [ResolvedByUserID],
                [ResolvedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @RaisedByUserID,
                @Note,
                ISNULL(@Status, 'Open'),
                CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, NULL) END,
                CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, NULL) END,
                CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwCommitteeObjections] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCommitteeObjection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCommitteeObjection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCommitteeObjection] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Committee Objections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCommitteeObjection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCommitteeObjection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCommitteeObjection] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Committee Objections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Committee Objections
-- Item: spUpdateCommitteeObjection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR CommitteeObjection
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateCommitteeObjection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateCommitteeObjection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateCommitteeObjection]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @RaisedByUserID uniqueidentifier = NULL,
    @Note nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @Outcome_Clear bit = 0,
    @Outcome nvarchar(MAX) = NULL,
    @ResolvedByUserID_Clear bit = 0,
    @ResolvedByUserID uniqueidentifier = NULL,
    @ResolvedAt_Clear bit = 0,
    @ResolvedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[CommitteeObjection]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [RaisedByUserID] = ISNULL(@RaisedByUserID, [RaisedByUserID]),
        [Note] = ISNULL(@Note, [Note]),
        [Status] = ISNULL(@Status, [Status]),
        [Outcome] = CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, [Outcome]) END,
        [ResolvedByUserID] = CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, [ResolvedByUserID]) END,
        [ResolvedAt] = CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, [ResolvedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwCommitteeObjections] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwCommitteeObjections]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCommitteeObjection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCommitteeObjection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCommitteeObjection] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the CommitteeObjection table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateCommitteeObjection]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateCommitteeObjection];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateCommitteeObjection
ON [${flyway:defaultSchema}].[CommitteeObjection]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[CommitteeObjection]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[CommitteeObjection] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Committee Objections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCommitteeObjection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCommitteeObjection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCommitteeObjection] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Committee Objections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Committee Objections
-- Item: spDeleteCommitteeObjection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR CommitteeObjection
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteCommitteeObjection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteCommitteeObjection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteCommitteeObjection]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[CommitteeObjection]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCommitteeObjection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCommitteeObjection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCommitteeObjection] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Committee Objections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCommitteeObjection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCommitteeObjection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCommitteeObjection] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Credential Status Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Status Changes
-- Item: spUpdateCredentialStatusChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR CredentialStatusChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateCredentialStatusChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateCredentialStatusChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateCredentialStatusChange]
    @ID uniqueidentifier,
    @CredentialID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @FromStatus nvarchar(20) = NULL,
    @ToStatus nvarchar(20) = NULL,
    @Reason nvarchar(MAX) = NULL,
    @ChangedByUserID_Clear bit = 0,
    @ChangedByUserID uniqueidentifier = NULL,
    @ChangedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[CredentialStatusChange]
    SET
        [CredentialID] = ISNULL(@CredentialID, [CredentialID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [FromStatus] = ISNULL(@FromStatus, [FromStatus]),
        [ToStatus] = ISNULL(@ToStatus, [ToStatus]),
        [Reason] = ISNULL(@Reason, [Reason]),
        [ChangedByUserID] = CASE WHEN @ChangedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ChangedByUserID, [ChangedByUserID]) END,
        [ChangedAt] = ISNULL(@ChangedAt, [ChangedAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwCredentialStatusChanges] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwCredentialStatusChanges]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialStatusChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialStatusChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialStatusChange] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the CredentialStatusChange table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateCredentialStatusChange]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateCredentialStatusChange];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateCredentialStatusChange
ON [${flyway:defaultSchema}].[CredentialStatusChange]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[CredentialStatusChange]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[CredentialStatusChange] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Credential Status Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialStatusChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialStatusChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialStatusChange] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: vwCredentials
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Credentials
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Credential
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwCredentials]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwCredentials];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwCredentials]
AS
SELECT
    c.*,
    mjBizAppsCredentialingProgram_ProgramID.[Name] AS [Program]
FROM
    [${flyway:defaultSchema}].[Credential] AS c
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Program] AS mjBizAppsCredentialingProgram_ProgramID
  ON
    [c].[ProgramID] = mjBizAppsCredentialingProgram_ProgramID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentials] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: Permissions for vwCredentials
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentials] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentials] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: spCreateCredential
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Credential
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateCredential]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateCredential];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateCredential]
    @ID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier,
    @ProgramID uniqueidentifier,
    @IssuingApplicationID_Clear bit = 0,
    @IssuingApplicationID uniqueidentifier = NULL,
    @CredentialNumber nvarchar(100),
    @SequenceNumber int,
    @VersionLabel nvarchar(50),
    @Status nvarchar(20) = NULL,
    @IssuedOn date,
    @ExpiresOn date,
    @IssuingSource nvarchar(20) = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Credential]
            (
                [ID],
                [SubjectID],
                [ProgramID],
                [IssuingApplicationID],
                [CredentialNumber],
                [SequenceNumber],
                [VersionLabel],
                [Status],
                [IssuedOn],
                [ExpiresOn],
                [IssuingSource],
                [ImportBatchID],
                [ImportKey]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SubjectID,
                @ProgramID,
                CASE WHEN @IssuingApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@IssuingApplicationID, NULL) END,
                @CredentialNumber,
                @SequenceNumber,
                @VersionLabel,
                ISNULL(@Status, 'Active'),
                @IssuedOn,
                @ExpiresOn,
                ISNULL(@IssuingSource, 'Application'),
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Credential]
            (
                [SubjectID],
                [ProgramID],
                [IssuingApplicationID],
                [CredentialNumber],
                [SequenceNumber],
                [VersionLabel],
                [Status],
                [IssuedOn],
                [ExpiresOn],
                [IssuingSource],
                [ImportBatchID],
                [ImportKey]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SubjectID,
                @ProgramID,
                CASE WHEN @IssuingApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@IssuingApplicationID, NULL) END,
                @CredentialNumber,
                @SequenceNumber,
                @VersionLabel,
                ISNULL(@Status, 'Active'),
                @IssuedOn,
                @ExpiresOn,
                ISNULL(@IssuingSource, 'Application'),
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwCredentials] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Credentials */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredential] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: spUpdateCredential
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Credential
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateCredential]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateCredential];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateCredential]
    @ID uniqueidentifier,
    @SubjectID uniqueidentifier = NULL,
    @ProgramID uniqueidentifier = NULL,
    @IssuingApplicationID_Clear bit = 0,
    @IssuingApplicationID uniqueidentifier = NULL,
    @CredentialNumber nvarchar(100) = NULL,
    @SequenceNumber int = NULL,
    @VersionLabel nvarchar(50) = NULL,
    @Status nvarchar(20) = NULL,
    @IssuedOn date = NULL,
    @ExpiresOn date = NULL,
    @IssuingSource nvarchar(20) = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Credential]
    SET
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ProgramID] = ISNULL(@ProgramID, [ProgramID]),
        [IssuingApplicationID] = CASE WHEN @IssuingApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@IssuingApplicationID, [IssuingApplicationID]) END,
        [CredentialNumber] = ISNULL(@CredentialNumber, [CredentialNumber]),
        [SequenceNumber] = ISNULL(@SequenceNumber, [SequenceNumber]),
        [VersionLabel] = ISNULL(@VersionLabel, [VersionLabel]),
        [Status] = ISNULL(@Status, [Status]),
        [IssuedOn] = ISNULL(@IssuedOn, [IssuedOn]),
        [ExpiresOn] = ISNULL(@ExpiresOn, [ExpiresOn]),
        [IssuingSource] = ISNULL(@IssuingSource, [IssuingSource]),
        [ImportBatchID] = CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, [ImportBatchID]) END,
        [ImportKey] = CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, [ImportKey]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwCredentials] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwCredentials]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Credential table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateCredential]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateCredential];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateCredential
ON [${flyway:defaultSchema}].[Credential]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Credential]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Credential] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Credentials */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredential] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Credentials */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: spDeleteCredential
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Credential
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteCredential]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteCredential];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteCredential]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Credential]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Credentials */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredential] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Cycles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Cycles
-- Item: spUpdateCycle
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Cycle
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateCycle]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateCycle];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateCycle]
    @ID uniqueidentifier,
    @CredentialID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @WindowOpensOn date = NULL,
    @WindowClosesOn date = NULL,
    @Status nvarchar(10) = NULL,
    @OpenedAt_Clear bit = 0,
    @OpenedAt datetimeoffset = NULL,
    @ClosedAt_Clear bit = 0,
    @ClosedAt datetimeoffset = NULL,
    @LastReminderLeadDays_Clear bit = 0,
    @LastReminderLeadDays int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Cycle]
    SET
        [CredentialID] = ISNULL(@CredentialID, [CredentialID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [WindowOpensOn] = ISNULL(@WindowOpensOn, [WindowOpensOn]),
        [WindowClosesOn] = ISNULL(@WindowClosesOn, [WindowClosesOn]),
        [Status] = ISNULL(@Status, [Status]),
        [OpenedAt] = CASE WHEN @OpenedAt_Clear = 1 THEN NULL ELSE ISNULL(@OpenedAt, [OpenedAt]) END,
        [ClosedAt] = CASE WHEN @ClosedAt_Clear = 1 THEN NULL ELSE ISNULL(@ClosedAt, [ClosedAt]) END,
        [LastReminderLeadDays] = CASE WHEN @LastReminderLeadDays_Clear = 1 THEN NULL ELSE ISNULL(@LastReminderLeadDays, [LastReminderLeadDays]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwCycles] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwCycles]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCycle] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCycle] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCycle] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Cycle table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateCycle]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateCycle];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateCycle
ON [${flyway:defaultSchema}].[Cycle]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Cycle]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Cycle] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Cycles */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCycle] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateCycle] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCycle] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Decisions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decisions
-- Item: spUpdateDecision
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Decision
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateDecision]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateDecision];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateDecision]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Outcome_Clear bit = 0,
    @Outcome nvarchar(20) = NULL,
    @Conditions_Clear bit = 0,
    @Conditions nvarchar(MAX) = NULL,
    @EffectiveDate_Clear bit = 0,
    @EffectiveDate date = NULL,
    @LetterText_Clear bit = 0,
    @LetterText nvarchar(MAX) = NULL,
    @LetterFileID_Clear bit = 0,
    @LetterFileID uniqueidentifier = NULL,
    @LetterHash_Clear bit = 0,
    @LetterHash char(64) = NULL,
    @Status nvarchar(20) = NULL,
    @SignedByUserID_Clear bit = 0,
    @SignedByUserID uniqueidentifier = NULL,
    @SignedAt_Clear bit = 0,
    @SignedAt datetimeoffset = NULL,
    @SignerName_Clear bit = 0,
    @SignerName nvarchar(255) = NULL,
    @SignerTitle_Clear bit = 0,
    @SignerTitle nvarchar(255) = NULL,
    @ReturnedAt_Clear bit = 0,
    @ReturnedAt datetimeoffset = NULL,
    @ReturnNote_Clear bit = 0,
    @ReturnNote nvarchar(MAX) = NULL,
    @IsImported bit = NULL,
    @SupersedesDecisionID_Clear bit = 0,
    @SupersedesDecisionID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Decision]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Outcome] = CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, [Outcome]) END,
        [Conditions] = CASE WHEN @Conditions_Clear = 1 THEN NULL ELSE ISNULL(@Conditions, [Conditions]) END,
        [EffectiveDate] = CASE WHEN @EffectiveDate_Clear = 1 THEN NULL ELSE ISNULL(@EffectiveDate, [EffectiveDate]) END,
        [LetterText] = CASE WHEN @LetterText_Clear = 1 THEN NULL ELSE ISNULL(@LetterText, [LetterText]) END,
        [LetterFileID] = CASE WHEN @LetterFileID_Clear = 1 THEN NULL ELSE ISNULL(@LetterFileID, [LetterFileID]) END,
        [LetterHash] = CASE WHEN @LetterHash_Clear = 1 THEN NULL ELSE ISNULL(@LetterHash, [LetterHash]) END,
        [Status] = ISNULL(@Status, [Status]),
        [SignedByUserID] = CASE WHEN @SignedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SignedByUserID, [SignedByUserID]) END,
        [SignedAt] = CASE WHEN @SignedAt_Clear = 1 THEN NULL ELSE ISNULL(@SignedAt, [SignedAt]) END,
        [SignerName] = CASE WHEN @SignerName_Clear = 1 THEN NULL ELSE ISNULL(@SignerName, [SignerName]) END,
        [SignerTitle] = CASE WHEN @SignerTitle_Clear = 1 THEN NULL ELSE ISNULL(@SignerTitle, [SignerTitle]) END,
        [ReturnedAt] = CASE WHEN @ReturnedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReturnedAt, [ReturnedAt]) END,
        [ReturnNote] = CASE WHEN @ReturnNote_Clear = 1 THEN NULL ELSE ISNULL(@ReturnNote, [ReturnNote]) END,
        [IsImported] = ISNULL(@IsImported, [IsImported]),
        [SupersedesDecisionID] = CASE WHEN @SupersedesDecisionID_Clear = 1 THEN NULL ELSE ISNULL(@SupersedesDecisionID, [SupersedesDecisionID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwDecisions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwDecisions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecision] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecision] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecision] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Decision table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateDecision]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateDecision];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateDecision
ON [${flyway:defaultSchema}].[Decision]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Decision]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Decision] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Decisions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecision] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecision] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecision] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Document Attestations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Document Attestations
-- Item: vwDocumentAttestations
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Document Attestations
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  DocumentAttestation
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwDocumentAttestations]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwDocumentAttestations];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwDocumentAttestations]
AS
SELECT
    d.*,
    mjBizAppsCredentialingDocumentRequirement_DocumentRequirementID.[Name] AS [DocumentRequirement],
    MJUser_AttestedByUserID.[Name] AS [AttestedByUser]
FROM
    [${flyway:defaultSchema}].[DocumentAttestation] AS d
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[DocumentRequirement] AS mjBizAppsCredentialingDocumentRequirement_DocumentRequirementID
  ON
    [d].[DocumentRequirementID] = mjBizAppsCredentialingDocumentRequirement_DocumentRequirementID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_AttestedByUserID
  ON
    [d].[AttestedByUserID] = MJUser_AttestedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwDocumentAttestations] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwDocumentAttestations] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwDocumentAttestations] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Document Attestations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Document Attestations
-- Item: Permissions for vwDocumentAttestations
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwDocumentAttestations] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwDocumentAttestations] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwDocumentAttestations] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Document Attestations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Document Attestations
-- Item: spCreateDocumentAttestation
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR DocumentAttestation
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateDocumentAttestation]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateDocumentAttestation];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateDocumentAttestation]
    @ID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier,
    @DocumentRequirementID uniqueidentifier,
    @Statement nvarchar(MAX),
    @AttestedByUserID uniqueidentifier,
    @AttestedAt datetimeoffset,
    @IsSuperseded bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[DocumentAttestation]
            (
                [ID],
                [SubjectID],
                [DocumentRequirementID],
                [Statement],
                [AttestedByUserID],
                [AttestedAt],
                [IsSuperseded]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SubjectID,
                @DocumentRequirementID,
                @Statement,
                @AttestedByUserID,
                @AttestedAt,
                ISNULL(@IsSuperseded, 0)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[DocumentAttestation]
            (
                [SubjectID],
                [DocumentRequirementID],
                [Statement],
                [AttestedByUserID],
                [AttestedAt],
                [IsSuperseded]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SubjectID,
                @DocumentRequirementID,
                @Statement,
                @AttestedByUserID,
                @AttestedAt,
                ISNULL(@IsSuperseded, 0)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwDocumentAttestations] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDocumentAttestation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDocumentAttestation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDocumentAttestation] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Document Attestations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDocumentAttestation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDocumentAttestation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDocumentAttestation] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Document Attestations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Document Attestations
-- Item: spUpdateDocumentAttestation
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR DocumentAttestation
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateDocumentAttestation]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateDocumentAttestation];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateDocumentAttestation]
    @ID uniqueidentifier,
    @SubjectID uniqueidentifier = NULL,
    @DocumentRequirementID uniqueidentifier = NULL,
    @Statement nvarchar(MAX) = NULL,
    @AttestedByUserID uniqueidentifier = NULL,
    @AttestedAt datetimeoffset = NULL,
    @IsSuperseded bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[DocumentAttestation]
    SET
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [DocumentRequirementID] = ISNULL(@DocumentRequirementID, [DocumentRequirementID]),
        [Statement] = ISNULL(@Statement, [Statement]),
        [AttestedByUserID] = ISNULL(@AttestedByUserID, [AttestedByUserID]),
        [AttestedAt] = ISNULL(@AttestedAt, [AttestedAt]),
        [IsSuperseded] = ISNULL(@IsSuperseded, [IsSuperseded]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwDocumentAttestations] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwDocumentAttestations]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentAttestation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentAttestation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentAttestation] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the DocumentAttestation table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateDocumentAttestation]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateDocumentAttestation];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateDocumentAttestation
ON [${flyway:defaultSchema}].[DocumentAttestation]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[DocumentAttestation]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[DocumentAttestation] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Document Attestations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentAttestation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentAttestation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentAttestation] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Document Attestations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Document Attestations
-- Item: spDeleteDocumentAttestation
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR DocumentAttestation
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteDocumentAttestation]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteDocumentAttestation];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteDocumentAttestation]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[DocumentAttestation]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDocumentAttestation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDocumentAttestation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDocumentAttestation] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Document Attestations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDocumentAttestation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDocumentAttestation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDocumentAttestation] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Document Requirements */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Document Requirements
-- Item: spUpdateDocumentRequirement
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR DocumentRequirement
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateDocumentRequirement]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateDocumentRequirement];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateDocumentRequirement]
    @ID uniqueidentifier,
    @ProgramVersionID uniqueidentifier = NULL,
    @Name nvarchar(255) = NULL,
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @IsRequired bit = NULL,
    @SensitivityPolicy nvarchar(30) = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[DocumentRequirement]
    SET
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [Name] = ISNULL(@Name, [Name]),
        [Description] = CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, [Description]) END,
        [IsRequired] = ISNULL(@IsRequired, [IsRequired]),
        [SensitivityPolicy] = ISNULL(@SensitivityPolicy, [SensitivityPolicy]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwDocumentRequirements] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwDocumentRequirements]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentRequirement] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentRequirement] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentRequirement] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the DocumentRequirement table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateDocumentRequirement]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateDocumentRequirement];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateDocumentRequirement
ON [${flyway:defaultSchema}].[DocumentRequirement]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[DocumentRequirement]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[DocumentRequirement] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Document Requirements */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentRequirement] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentRequirement] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDocumentRequirement] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Evaluation Matches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evaluation Matches
-- Item: spUpdateEvaluationMatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR EvaluationMatch
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateEvaluationMatch]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateEvaluationMatch];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateEvaluationMatch]
    @ID uniqueidentifier,
    @EvaluationRunID uniqueidentifier = NULL,
    @LineageKey uniqueidentifier = NULL,
    @AgentObservationID_Clear bit = 0,
    @AgentObservationID uniqueidentifier = NULL,
    @HumanObservationID_Clear bit = 0,
    @HumanObservationID uniqueidentifier = NULL,
    @Verdict nvarchar(20) = NULL,
    @JudgePromptRunID_Clear bit = 0,
    @JudgePromptRunID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[EvaluationMatch]
    SET
        [EvaluationRunID] = ISNULL(@EvaluationRunID, [EvaluationRunID]),
        [LineageKey] = ISNULL(@LineageKey, [LineageKey]),
        [AgentObservationID] = CASE WHEN @AgentObservationID_Clear = 1 THEN NULL ELSE ISNULL(@AgentObservationID, [AgentObservationID]) END,
        [HumanObservationID] = CASE WHEN @HumanObservationID_Clear = 1 THEN NULL ELSE ISNULL(@HumanObservationID, [HumanObservationID]) END,
        [Verdict] = ISNULL(@Verdict, [Verdict]),
        [JudgePromptRunID] = CASE WHEN @JudgePromptRunID_Clear = 1 THEN NULL ELSE ISNULL(@JudgePromptRunID, [JudgePromptRunID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwEvaluationMatches] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwEvaluationMatches]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationMatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationMatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationMatch] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the EvaluationMatch table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateEvaluationMatch]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateEvaluationMatch];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateEvaluationMatch
ON [${flyway:defaultSchema}].[EvaluationMatch]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[EvaluationMatch]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[EvaluationMatch] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Evaluation Matches */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationMatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationMatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationMatch] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Evaluation Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evaluation Runs
-- Item: vwEvaluationRuns
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Evaluation Runs
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  EvaluationRun
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwEvaluationRuns]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwEvaluationRuns];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwEvaluationRuns]
AS
SELECT
    e.*,
    MJUser_StartedByUserID.[Name] AS [StartedByUser]
FROM
    [${flyway:defaultSchema}].[EvaluationRun] AS e
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_StartedByUserID
  ON
    [e].[StartedByUserID] = MJUser_StartedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvaluationRuns] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvaluationRuns] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwEvaluationRuns] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Evaluation Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evaluation Runs
-- Item: Permissions for vwEvaluationRuns
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvaluationRuns] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvaluationRuns] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwEvaluationRuns] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Evaluation Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evaluation Runs
-- Item: spCreateEvaluationRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR EvaluationRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateEvaluationRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateEvaluationRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateEvaluationRun]
    @ID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier,
    @StartedByUserID uniqueidentifier,
    @Status nvarchar(20) = NULL,
    @ConfigurationHash char(64),
    @ApplicationsPlanned int = NULL,
    @ApplicationsDone int = NULL,
    @PairsJudged int = NULL,
    @Agreement_Clear bit = 0,
    @Agreement decimal(5, 4) = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(500) = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[EvaluationRun]
            (
                [ID],
                [ProgramVersionID],
                [StartedByUserID],
                [Status],
                [ConfigurationHash],
                [ApplicationsPlanned],
                [ApplicationsDone],
                [PairsJudged],
                [Agreement],
                [Note],
                [StartedAt],
                [FinishedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramVersionID,
                @StartedByUserID,
                ISNULL(@Status, 'Pending'),
                @ConfigurationHash,
                ISNULL(@ApplicationsPlanned, 0),
                ISNULL(@ApplicationsDone, 0),
                ISNULL(@PairsJudged, 0),
                CASE WHEN @Agreement_Clear = 1 THEN NULL ELSE ISNULL(@Agreement, NULL) END,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[EvaluationRun]
            (
                [ProgramVersionID],
                [StartedByUserID],
                [Status],
                [ConfigurationHash],
                [ApplicationsPlanned],
                [ApplicationsDone],
                [PairsJudged],
                [Agreement],
                [Note],
                [StartedAt],
                [FinishedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramVersionID,
                @StartedByUserID,
                ISNULL(@Status, 'Pending'),
                @ConfigurationHash,
                ISNULL(@ApplicationsPlanned, 0),
                ISNULL(@ApplicationsDone, 0),
                ISNULL(@PairsJudged, 0),
                CASE WHEN @Agreement_Clear = 1 THEN NULL ELSE ISNULL(@Agreement, NULL) END,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END,
                CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, NULL) END,
                CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwEvaluationRuns] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvaluationRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvaluationRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateEvaluationRun] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Evaluation Runs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvaluationRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvaluationRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateEvaluationRun] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Evaluation Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evaluation Runs
-- Item: spUpdateEvaluationRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR EvaluationRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateEvaluationRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateEvaluationRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateEvaluationRun]
    @ID uniqueidentifier,
    @ProgramVersionID uniqueidentifier = NULL,
    @StartedByUserID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL,
    @ConfigurationHash char(64) = NULL,
    @ApplicationsPlanned int = NULL,
    @ApplicationsDone int = NULL,
    @PairsJudged int = NULL,
    @Agreement_Clear bit = 0,
    @Agreement decimal(5, 4) = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(500) = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[EvaluationRun]
    SET
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [StartedByUserID] = ISNULL(@StartedByUserID, [StartedByUserID]),
        [Status] = ISNULL(@Status, [Status]),
        [ConfigurationHash] = ISNULL(@ConfigurationHash, [ConfigurationHash]),
        [ApplicationsPlanned] = ISNULL(@ApplicationsPlanned, [ApplicationsPlanned]),
        [ApplicationsDone] = ISNULL(@ApplicationsDone, [ApplicationsDone]),
        [PairsJudged] = ISNULL(@PairsJudged, [PairsJudged]),
        [Agreement] = CASE WHEN @Agreement_Clear = 1 THEN NULL ELSE ISNULL(@Agreement, [Agreement]) END,
        [Note] = CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, [Note]) END,
        [StartedAt] = CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, [StartedAt]) END,
        [FinishedAt] = CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, [FinishedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwEvaluationRuns] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwEvaluationRuns]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationRun] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the EvaluationRun table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateEvaluationRun]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateEvaluationRun];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateEvaluationRun
ON [${flyway:defaultSchema}].[EvaluationRun]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[EvaluationRun]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[EvaluationRun] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Evaluation Runs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvaluationRun] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Evaluation Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evaluation Runs
-- Item: spDeleteEvaluationRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR EvaluationRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteEvaluationRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteEvaluationRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteEvaluationRun]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[EvaluationRun]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvaluationRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvaluationRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvaluationRun] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Evaluation Runs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvaluationRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvaluationRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvaluationRun] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID 482A2751-07B4-43C3-B912-70E3E20CC4C3 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='482A2751-07B4-43C3-B912-70E3E20CC4C3', @RelatedEntityNameFieldMap='ProgramVersionHook';

/* Base View SQL for MJ_BizApps_Credentialing: Evidence Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evidence Documents
-- Item: vwEvidenceDocuments
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Evidence Documents
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  EvidenceDocument
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwEvidenceDocuments]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwEvidenceDocuments];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwEvidenceDocuments]
AS
SELECT
    e.*,
    mjBizAppsCredentialingDocumentRequirement_DocumentRequirementID.[Name] AS [DocumentRequirement],
    MJFile_FileID.[Name] AS [File],
    MJUser_UploadedByUserID.[Name] AS [UploadedByUser]
FROM
    [${flyway:defaultSchema}].[EvidenceDocument] AS e
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[DocumentRequirement] AS mjBizAppsCredentialingDocumentRequirement_DocumentRequirementID
  ON
    [e].[DocumentRequirementID] = mjBizAppsCredentialingDocumentRequirement_DocumentRequirementID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[File] AS MJFile_FileID
  ON
    [e].[FileID] = MJFile_FileID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_UploadedByUserID
  ON
    [e].[UploadedByUserID] = MJUser_UploadedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvidenceDocuments] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvidenceDocuments] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwEvidenceDocuments] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Evidence Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evidence Documents
-- Item: Permissions for vwEvidenceDocuments
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvidenceDocuments] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwEvidenceDocuments] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwEvidenceDocuments] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Evidence Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evidence Documents
-- Item: spCreateEvidenceDocument
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR EvidenceDocument
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateEvidenceDocument]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateEvidenceDocument];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateEvidenceDocument]
    @ID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier,
    @DocumentRequirementID_Clear bit = 0,
    @DocumentRequirementID uniqueidentifier = NULL,
    @FileID uniqueidentifier,
    @FileName nvarchar(255),
    @ContentType nvarchar(150),
    @SizeBytes bigint,
    @ContentHash char(64),
    @ExtractedText_Clear bit = 0,
    @ExtractedText nvarchar(MAX) = NULL,
    @TextStatus nvarchar(30),
    @TextNote_Clear bit = 0,
    @TextNote nvarchar(500) = NULL,
    @PageCount_Clear bit = 0,
    @PageCount int = NULL,
    @ReadingStatus nvarchar(30) = NULL,
    @ReadingNote_Clear bit = 0,
    @ReadingNote nvarchar(500) = NULL,
    @ReadingClaimID_Clear bit = 0,
    @ReadingClaimID uniqueidentifier = NULL,
    @ReadingClaimedAt_Clear bit = 0,
    @ReadingClaimedAt datetimeoffset = NULL,
    @ReadingAttempts int = NULL,
    @Status nvarchar(20) = NULL,
    @SupersedesDocumentID_Clear bit = 0,
    @SupersedesDocumentID uniqueidentifier = NULL,
    @ConfirmedCurrentAt_Clear bit = 0,
    @ConfirmedCurrentAt datetimeoffset = NULL,
    @UploadedByUserID uniqueidentifier,
    @UploadedAt datetimeoffset
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[EvidenceDocument]
            (
                [ID],
                [SubjectID],
                [DocumentRequirementID],
                [FileID],
                [FileName],
                [ContentType],
                [SizeBytes],
                [ContentHash],
                [ExtractedText],
                [TextStatus],
                [TextNote],
                [PageCount],
                [ReadingStatus],
                [ReadingNote],
                [ReadingClaimID],
                [ReadingClaimedAt],
                [ReadingAttempts],
                [Status],
                [SupersedesDocumentID],
                [ConfirmedCurrentAt],
                [UploadedByUserID],
                [UploadedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SubjectID,
                CASE WHEN @DocumentRequirementID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentRequirementID, NULL) END,
                @FileID,
                @FileName,
                @ContentType,
                @SizeBytes,
                @ContentHash,
                CASE WHEN @ExtractedText_Clear = 1 THEN NULL ELSE ISNULL(@ExtractedText, NULL) END,
                @TextStatus,
                CASE WHEN @TextNote_Clear = 1 THEN NULL ELSE ISNULL(@TextNote, NULL) END,
                CASE WHEN @PageCount_Clear = 1 THEN NULL ELSE ISNULL(@PageCount, NULL) END,
                ISNULL(@ReadingStatus, 'Pending'),
                CASE WHEN @ReadingNote_Clear = 1 THEN NULL ELSE ISNULL(@ReadingNote, NULL) END,
                CASE WHEN @ReadingClaimID_Clear = 1 THEN NULL ELSE ISNULL(@ReadingClaimID, NULL) END,
                CASE WHEN @ReadingClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReadingClaimedAt, NULL) END,
                ISNULL(@ReadingAttempts, 0),
                ISNULL(@Status, 'Current'),
                CASE WHEN @SupersedesDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@SupersedesDocumentID, NULL) END,
                CASE WHEN @ConfirmedCurrentAt_Clear = 1 THEN NULL ELSE ISNULL(@ConfirmedCurrentAt, NULL) END,
                @UploadedByUserID,
                @UploadedAt
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[EvidenceDocument]
            (
                [SubjectID],
                [DocumentRequirementID],
                [FileID],
                [FileName],
                [ContentType],
                [SizeBytes],
                [ContentHash],
                [ExtractedText],
                [TextStatus],
                [TextNote],
                [PageCount],
                [ReadingStatus],
                [ReadingNote],
                [ReadingClaimID],
                [ReadingClaimedAt],
                [ReadingAttempts],
                [Status],
                [SupersedesDocumentID],
                [ConfirmedCurrentAt],
                [UploadedByUserID],
                [UploadedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SubjectID,
                CASE WHEN @DocumentRequirementID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentRequirementID, NULL) END,
                @FileID,
                @FileName,
                @ContentType,
                @SizeBytes,
                @ContentHash,
                CASE WHEN @ExtractedText_Clear = 1 THEN NULL ELSE ISNULL(@ExtractedText, NULL) END,
                @TextStatus,
                CASE WHEN @TextNote_Clear = 1 THEN NULL ELSE ISNULL(@TextNote, NULL) END,
                CASE WHEN @PageCount_Clear = 1 THEN NULL ELSE ISNULL(@PageCount, NULL) END,
                ISNULL(@ReadingStatus, 'Pending'),
                CASE WHEN @ReadingNote_Clear = 1 THEN NULL ELSE ISNULL(@ReadingNote, NULL) END,
                CASE WHEN @ReadingClaimID_Clear = 1 THEN NULL ELSE ISNULL(@ReadingClaimID, NULL) END,
                CASE WHEN @ReadingClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReadingClaimedAt, NULL) END,
                ISNULL(@ReadingAttempts, 0),
                ISNULL(@Status, 'Current'),
                CASE WHEN @SupersedesDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@SupersedesDocumentID, NULL) END,
                CASE WHEN @ConfirmedCurrentAt_Clear = 1 THEN NULL ELSE ISNULL(@ConfirmedCurrentAt, NULL) END,
                @UploadedByUserID,
                @UploadedAt
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwEvidenceDocuments] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvidenceDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvidenceDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateEvidenceDocument] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Evidence Documents */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvidenceDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateEvidenceDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateEvidenceDocument] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Evidence Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evidence Documents
-- Item: spUpdateEvidenceDocument
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR EvidenceDocument
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateEvidenceDocument]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateEvidenceDocument];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateEvidenceDocument]
    @ID uniqueidentifier,
    @SubjectID uniqueidentifier = NULL,
    @DocumentRequirementID_Clear bit = 0,
    @DocumentRequirementID uniqueidentifier = NULL,
    @FileID uniqueidentifier = NULL,
    @FileName nvarchar(255) = NULL,
    @ContentType nvarchar(150) = NULL,
    @SizeBytes bigint = NULL,
    @ContentHash char(64) = NULL,
    @ExtractedText_Clear bit = 0,
    @ExtractedText nvarchar(MAX) = NULL,
    @TextStatus nvarchar(30) = NULL,
    @TextNote_Clear bit = 0,
    @TextNote nvarchar(500) = NULL,
    @PageCount_Clear bit = 0,
    @PageCount int = NULL,
    @ReadingStatus nvarchar(30) = NULL,
    @ReadingNote_Clear bit = 0,
    @ReadingNote nvarchar(500) = NULL,
    @ReadingClaimID_Clear bit = 0,
    @ReadingClaimID uniqueidentifier = NULL,
    @ReadingClaimedAt_Clear bit = 0,
    @ReadingClaimedAt datetimeoffset = NULL,
    @ReadingAttempts int = NULL,
    @Status nvarchar(20) = NULL,
    @SupersedesDocumentID_Clear bit = 0,
    @SupersedesDocumentID uniqueidentifier = NULL,
    @ConfirmedCurrentAt_Clear bit = 0,
    @ConfirmedCurrentAt datetimeoffset = NULL,
    @UploadedByUserID uniqueidentifier = NULL,
    @UploadedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[EvidenceDocument]
    SET
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [DocumentRequirementID] = CASE WHEN @DocumentRequirementID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentRequirementID, [DocumentRequirementID]) END,
        [FileID] = ISNULL(@FileID, [FileID]),
        [FileName] = ISNULL(@FileName, [FileName]),
        [ContentType] = ISNULL(@ContentType, [ContentType]),
        [SizeBytes] = ISNULL(@SizeBytes, [SizeBytes]),
        [ContentHash] = ISNULL(@ContentHash, [ContentHash]),
        [ExtractedText] = CASE WHEN @ExtractedText_Clear = 1 THEN NULL ELSE ISNULL(@ExtractedText, [ExtractedText]) END,
        [TextStatus] = ISNULL(@TextStatus, [TextStatus]),
        [TextNote] = CASE WHEN @TextNote_Clear = 1 THEN NULL ELSE ISNULL(@TextNote, [TextNote]) END,
        [PageCount] = CASE WHEN @PageCount_Clear = 1 THEN NULL ELSE ISNULL(@PageCount, [PageCount]) END,
        [ReadingStatus] = ISNULL(@ReadingStatus, [ReadingStatus]),
        [ReadingNote] = CASE WHEN @ReadingNote_Clear = 1 THEN NULL ELSE ISNULL(@ReadingNote, [ReadingNote]) END,
        [ReadingClaimID] = CASE WHEN @ReadingClaimID_Clear = 1 THEN NULL ELSE ISNULL(@ReadingClaimID, [ReadingClaimID]) END,
        [ReadingClaimedAt] = CASE WHEN @ReadingClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReadingClaimedAt, [ReadingClaimedAt]) END,
        [ReadingAttempts] = ISNULL(@ReadingAttempts, [ReadingAttempts]),
        [Status] = ISNULL(@Status, [Status]),
        [SupersedesDocumentID] = CASE WHEN @SupersedesDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@SupersedesDocumentID, [SupersedesDocumentID]) END,
        [ConfirmedCurrentAt] = CASE WHEN @ConfirmedCurrentAt_Clear = 1 THEN NULL ELSE ISNULL(@ConfirmedCurrentAt, [ConfirmedCurrentAt]) END,
        [UploadedByUserID] = ISNULL(@UploadedByUserID, [UploadedByUserID]),
        [UploadedAt] = ISNULL(@UploadedAt, [UploadedAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwEvidenceDocuments] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwEvidenceDocuments]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvidenceDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvidenceDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvidenceDocument] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the EvidenceDocument table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateEvidenceDocument]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateEvidenceDocument];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateEvidenceDocument
ON [${flyway:defaultSchema}].[EvidenceDocument]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[EvidenceDocument]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[EvidenceDocument] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Evidence Documents */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvidenceDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvidenceDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateEvidenceDocument] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Evidence Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Evidence Documents
-- Item: spDeleteEvidenceDocument
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR EvidenceDocument
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteEvidenceDocument]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteEvidenceDocument];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteEvidenceDocument]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[EvidenceDocument]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvidenceDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvidenceDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvidenceDocument] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Evidence Documents */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvidenceDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvidenceDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteEvidenceDocument] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Extractions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Extractions
-- Item: spUpdateExtraction
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Extraction
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateExtraction]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateExtraction];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateExtraction]
    @ID uniqueidentifier,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Value nvarchar(MAX) = NULL,
    @Excerpt nvarchar(MAX) = NULL,
    @StartOffset int = NULL,
    @EndOffset int = NULL,
    @PageReference_Clear bit = 0,
    @PageReference nvarchar(50) = NULL,
    @HeadingPath_Clear bit = 0,
    @HeadingPath nvarchar(1000) = NULL,
    @Confidence decimal(5, 4) = NULL,
    @Reasoning_Clear bit = 0,
    @Reasoning nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @IsSuperseded bit = NULL,
    @AIPromptRunID_Clear bit = 0,
    @AIPromptRunID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Extraction]
    SET
        [EvidenceDocumentID] = ISNULL(@EvidenceDocumentID, [EvidenceDocumentID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Value] = ISNULL(@Value, [Value]),
        [Excerpt] = ISNULL(@Excerpt, [Excerpt]),
        [StartOffset] = ISNULL(@StartOffset, [StartOffset]),
        [EndOffset] = ISNULL(@EndOffset, [EndOffset]),
        [PageReference] = CASE WHEN @PageReference_Clear = 1 THEN NULL ELSE ISNULL(@PageReference, [PageReference]) END,
        [HeadingPath] = CASE WHEN @HeadingPath_Clear = 1 THEN NULL ELSE ISNULL(@HeadingPath, [HeadingPath]) END,
        [Confidence] = ISNULL(@Confidence, [Confidence]),
        [Reasoning] = CASE WHEN @Reasoning_Clear = 1 THEN NULL ELSE ISNULL(@Reasoning, [Reasoning]) END,
        [Status] = ISNULL(@Status, [Status]),
        [IsSuperseded] = ISNULL(@IsSuperseded, [IsSuperseded]),
        [AIPromptRunID] = CASE WHEN @AIPromptRunID_Clear = 1 THEN NULL ELSE ISNULL(@AIPromptRunID, [AIPromptRunID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwExtractions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwExtractions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateExtraction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateExtraction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateExtraction] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Extraction table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateExtraction]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateExtraction];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateExtraction
ON [${flyway:defaultSchema}].[Extraction]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Extraction]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Extraction] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Extractions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateExtraction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateExtraction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateExtraction] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for HookRun */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Hook Runs
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ProgramVersionHookID in table HookRun
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_HookRun_ProgramVersionHookID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramVersionHookID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_HookRun_ProgramVersionHookID ON [${flyway:defaultSchema}].[HookRun] ([ProgramVersionHookID]);

-- Index for foreign key SubjectID in table HookRun
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_HookRun_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubjectID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_HookRun_SubjectID ON [${flyway:defaultSchema}].[HookRun] ([SubjectID]);

-- Index for foreign key ApplicationID in table HookRun
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_HookRun_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_HookRun_ApplicationID ON [${flyway:defaultSchema}].[HookRun] ([ApplicationID]);

-- Index for foreign key CredentialID in table HookRun
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_HookRun_CredentialID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'CredentialID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_HookRun_CredentialID ON [${flyway:defaultSchema}].[HookRun] ([CredentialID]);

-- Index for foreign key CycleID in table HookRun
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_HookRun_CycleID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[HookRun]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'CycleID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_HookRun_CycleID ON [${flyway:defaultSchema}].[HookRun] ([CycleID]);

/* Base View SQL for MJ_BizApps_Credentialing: Hook Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Hook Runs
-- Item: vwHookRuns
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Hook Runs
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  HookRun
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwHookRuns]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwHookRuns];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwHookRuns]
AS
SELECT
    h.*,
    mjBizAppsCredentialingProgramVersionHook_ProgramVersionHookID.[Name] AS [ProgramVersionHook]
FROM
    [${flyway:defaultSchema}].[HookRun] AS h
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[ProgramVersionHook] AS mjBizAppsCredentialingProgramVersionHook_ProgramVersionHookID
  ON
    [h].[ProgramVersionHookID] = mjBizAppsCredentialingProgramVersionHook_ProgramVersionHookID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwHookRuns] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Hook Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Hook Runs
-- Item: Permissions for vwHookRuns
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwHookRuns] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Hook Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Hook Runs
-- Item: spCreateHookRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR HookRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateHookRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateHookRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateHookRun]
    @ID uniqueidentifier = NULL,
    @ProgramVersionHookID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ApplicationID_Clear bit = 0,
    @ApplicationID uniqueidentifier = NULL,
    @CredentialID_Clear bit = 0,
    @CredentialID uniqueidentifier = NULL,
    @CycleID_Clear bit = 0,
    @CycleID uniqueidentifier = NULL,
    @TriggerKey nvarchar(200),
    @Status nvarchar(20) = NULL,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL,
    @ParentTaskID_Clear bit = 0,
    @ParentTaskID uniqueidentifier = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[HookRun]
            (
                [ID],
                [ProgramVersionHookID],
                [SubjectID],
                [ApplicationID],
                [CredentialID],
                [CycleID],
                [TriggerKey],
                [Status],
                [StartedAt],
                [FinishedAt],
                [ParentTaskID],
                [Note]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramVersionHookID,
                @SubjectID,
                CASE WHEN @ApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@ApplicationID, NULL) END,
                CASE WHEN @CredentialID_Clear = 1 THEN NULL ELSE ISNULL(@CredentialID, NULL) END,
                CASE WHEN @CycleID_Clear = 1 THEN NULL ELSE ISNULL(@CycleID, NULL) END,
                @TriggerKey,
                ISNULL(@Status, 'Running'),
                ISNULL(@StartedAt, sysdatetimeoffset()),
                CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, NULL) END,
                CASE WHEN @ParentTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ParentTaskID, NULL) END,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[HookRun]
            (
                [ProgramVersionHookID],
                [SubjectID],
                [ApplicationID],
                [CredentialID],
                [CycleID],
                [TriggerKey],
                [Status],
                [StartedAt],
                [FinishedAt],
                [ParentTaskID],
                [Note]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramVersionHookID,
                @SubjectID,
                CASE WHEN @ApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@ApplicationID, NULL) END,
                CASE WHEN @CredentialID_Clear = 1 THEN NULL ELSE ISNULL(@CredentialID, NULL) END,
                CASE WHEN @CycleID_Clear = 1 THEN NULL ELSE ISNULL(@CycleID, NULL) END,
                @TriggerKey,
                ISNULL(@Status, 'Running'),
                ISNULL(@StartedAt, sysdatetimeoffset()),
                CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, NULL) END,
                CASE WHEN @ParentTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ParentTaskID, NULL) END,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwHookRuns] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateHookRun] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Hook Runs */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateHookRun] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Hook Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Hook Runs
-- Item: spUpdateHookRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR HookRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateHookRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateHookRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateHookRun]
    @ID uniqueidentifier,
    @ProgramVersionHookID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ApplicationID_Clear bit = 0,
    @ApplicationID uniqueidentifier = NULL,
    @CredentialID_Clear bit = 0,
    @CredentialID uniqueidentifier = NULL,
    @CycleID_Clear bit = 0,
    @CycleID uniqueidentifier = NULL,
    @TriggerKey nvarchar(200) = NULL,
    @Status nvarchar(20) = NULL,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL,
    @ParentTaskID_Clear bit = 0,
    @ParentTaskID uniqueidentifier = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[HookRun]
    SET
        [ProgramVersionHookID] = ISNULL(@ProgramVersionHookID, [ProgramVersionHookID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ApplicationID] = CASE WHEN @ApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@ApplicationID, [ApplicationID]) END,
        [CredentialID] = CASE WHEN @CredentialID_Clear = 1 THEN NULL ELSE ISNULL(@CredentialID, [CredentialID]) END,
        [CycleID] = CASE WHEN @CycleID_Clear = 1 THEN NULL ELSE ISNULL(@CycleID, [CycleID]) END,
        [TriggerKey] = ISNULL(@TriggerKey, [TriggerKey]),
        [Status] = ISNULL(@Status, [Status]),
        [StartedAt] = ISNULL(@StartedAt, [StartedAt]),
        [FinishedAt] = CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, [FinishedAt]) END,
        [ParentTaskID] = CASE WHEN @ParentTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ParentTaskID, [ParentTaskID]) END,
        [Note] = CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, [Note]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwHookRuns] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwHookRuns]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateHookRun] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the HookRun table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateHookRun]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateHookRun];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateHookRun
ON [${flyway:defaultSchema}].[HookRun]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[HookRun]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[HookRun] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Hook Runs */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateHookRun] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Hook Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Hook Runs
-- Item: spDeleteHookRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR HookRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteHookRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteHookRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteHookRun]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[HookRun]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteHookRun] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Hook Runs */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteHookRun] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Import Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Import Batches
-- Item: vwImportBatches
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Import Batches
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ImportBatch
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwImportBatches]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwImportBatches];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwImportBatches]
AS
SELECT
    i.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization],
    MJUser_ImportedByUserID.[Name] AS [ImportedByUser]
FROM
    [${flyway:defaultSchema}].[ImportBatch] AS i
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [i].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ImportedByUserID
  ON
    [i].[ImportedByUserID] = MJUser_ImportedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwImportBatches] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwImportBatches] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwImportBatches] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Import Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Import Batches
-- Item: Permissions for vwImportBatches
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwImportBatches] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwImportBatches] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwImportBatches] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Import Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Import Batches
-- Item: spCreateImportBatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ImportBatch
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateImportBatch]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateImportBatch];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateImportBatch]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @FileName nvarchar(255),
    @ContentHash char(64),
    @FormatVersion nvarchar(20),
    @Status nvarchar(20) = NULL,
    @ImportedByUserID uniqueidentifier,
    @StartedAt datetimeoffset,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL,
    @Counts_Clear bit = 0,
    @Counts nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ImportBatch]
            (
                [ID],
                [AccreditingOrganizationID],
                [FileName],
                [ContentHash],
                [FormatVersion],
                [Status],
                [ImportedByUserID],
                [StartedAt],
                [FinishedAt],
                [Counts]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @FileName,
                @ContentHash,
                @FormatVersion,
                ISNULL(@Status, 'Running'),
                @ImportedByUserID,
                @StartedAt,
                CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, NULL) END,
                CASE WHEN @Counts_Clear = 1 THEN NULL ELSE ISNULL(@Counts, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ImportBatch]
            (
                [AccreditingOrganizationID],
                [FileName],
                [ContentHash],
                [FormatVersion],
                [Status],
                [ImportedByUserID],
                [StartedAt],
                [FinishedAt],
                [Counts]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @FileName,
                @ContentHash,
                @FormatVersion,
                ISNULL(@Status, 'Running'),
                @ImportedByUserID,
                @StartedAt,
                CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, NULL) END,
                CASE WHEN @Counts_Clear = 1 THEN NULL ELSE ISNULL(@Counts, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwImportBatches] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateImportBatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateImportBatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateImportBatch] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Import Batches */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateImportBatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateImportBatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateImportBatch] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Import Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Import Batches
-- Item: spUpdateImportBatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ImportBatch
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateImportBatch]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateImportBatch];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateImportBatch]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @FileName nvarchar(255) = NULL,
    @ContentHash char(64) = NULL,
    @FormatVersion nvarchar(20) = NULL,
    @Status nvarchar(20) = NULL,
    @ImportedByUserID uniqueidentifier = NULL,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL,
    @Counts_Clear bit = 0,
    @Counts nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ImportBatch]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [FileName] = ISNULL(@FileName, [FileName]),
        [ContentHash] = ISNULL(@ContentHash, [ContentHash]),
        [FormatVersion] = ISNULL(@FormatVersion, [FormatVersion]),
        [Status] = ISNULL(@Status, [Status]),
        [ImportedByUserID] = ISNULL(@ImportedByUserID, [ImportedByUserID]),
        [StartedAt] = ISNULL(@StartedAt, [StartedAt]),
        [FinishedAt] = CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, [FinishedAt]) END,
        [Counts] = CASE WHEN @Counts_Clear = 1 THEN NULL ELSE ISNULL(@Counts, [Counts]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwImportBatches] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwImportBatches]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateImportBatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateImportBatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateImportBatch] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ImportBatch table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateImportBatch]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateImportBatch];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateImportBatch
ON [${flyway:defaultSchema}].[ImportBatch]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ImportBatch]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ImportBatch] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Import Batches */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateImportBatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateImportBatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateImportBatch] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Import Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Import Batches
-- Item: spDeleteImportBatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ImportBatch
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteImportBatch]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteImportBatch];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteImportBatch]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ImportBatch]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteImportBatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteImportBatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteImportBatch] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Import Batches */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteImportBatch] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteImportBatch] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteImportBatch] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Message Releases */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Message Releases
-- Item: vwMessageReleases
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Message Releases
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  MessageRelease
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwMessageReleases]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwMessageReleases];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwMessageReleases]
AS
SELECT
    m.*,
    MJUser_DecidedByUserID.[Name] AS [DecidedByUser]
FROM
    [${flyway:defaultSchema}].[MessageRelease] AS m
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_DecidedByUserID
  ON
    [m].[DecidedByUserID] = MJUser_DecidedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwMessageReleases] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwMessageReleases] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwMessageReleases] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Message Releases */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Message Releases
-- Item: Permissions for vwMessageReleases
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwMessageReleases] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwMessageReleases] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwMessageReleases] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Message Releases */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Message Releases
-- Item: spCreateMessageRelease
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR MessageRelease
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateMessageRelease]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateMessageRelease];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateMessageRelease]
    @ID uniqueidentifier = NULL,
    @ReviewMessageID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @Decision nvarchar(20),
    @DecidedByUserID uniqueidentifier,
    @DecidedAt datetimeoffset,
    @Note_Clear bit = 0,
    @Note nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[MessageRelease]
            (
                [ID],
                [ReviewMessageID],
                [SubjectID],
                [Decision],
                [DecidedByUserID],
                [DecidedAt],
                [Note]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ReviewMessageID,
                @SubjectID,
                @Decision,
                @DecidedByUserID,
                @DecidedAt,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[MessageRelease]
            (
                [ReviewMessageID],
                [SubjectID],
                [Decision],
                [DecidedByUserID],
                [DecidedAt],
                [Note]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ReviewMessageID,
                @SubjectID,
                @Decision,
                @DecidedByUserID,
                @DecidedAt,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwMessageReleases] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateMessageRelease] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateMessageRelease] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateMessageRelease] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Message Releases */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateMessageRelease] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateMessageRelease] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateMessageRelease] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Message Releases */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Message Releases
-- Item: spUpdateMessageRelease
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR MessageRelease
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateMessageRelease]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateMessageRelease];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateMessageRelease]
    @ID uniqueidentifier,
    @ReviewMessageID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Decision nvarchar(20) = NULL,
    @DecidedByUserID uniqueidentifier = NULL,
    @DecidedAt datetimeoffset = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[MessageRelease]
    SET
        [ReviewMessageID] = ISNULL(@ReviewMessageID, [ReviewMessageID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Decision] = ISNULL(@Decision, [Decision]),
        [DecidedByUserID] = ISNULL(@DecidedByUserID, [DecidedByUserID]),
        [DecidedAt] = ISNULL(@DecidedAt, [DecidedAt]),
        [Note] = CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, [Note]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwMessageReleases] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwMessageReleases]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateMessageRelease] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateMessageRelease] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateMessageRelease] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the MessageRelease table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateMessageRelease]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateMessageRelease];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateMessageRelease
ON [${flyway:defaultSchema}].[MessageRelease]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[MessageRelease]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[MessageRelease] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Message Releases */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateMessageRelease] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateMessageRelease] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateMessageRelease] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Message Releases */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Message Releases
-- Item: spDeleteMessageRelease
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR MessageRelease
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteMessageRelease]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteMessageRelease];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteMessageRelease]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[MessageRelease]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteMessageRelease] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteMessageRelease] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteMessageRelease] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Message Releases */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteMessageRelease] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteMessageRelease] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteMessageRelease] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Mode Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Mode Changes
-- Item: vwModeChanges
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Mode Changes
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ModeChange
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwModeChanges]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwModeChanges];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwModeChanges]
AS
SELECT
    m.*,
    MJUser_ChangedByUserID.[Name] AS [ChangedByUser]
FROM
    [${flyway:defaultSchema}].[ModeChange] AS m
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ChangedByUserID
  ON
    [m].[ChangedByUserID] = MJUser_ChangedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwModeChanges] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwModeChanges] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwModeChanges] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Mode Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Mode Changes
-- Item: Permissions for vwModeChanges
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwModeChanges] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwModeChanges] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwModeChanges] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Mode Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Mode Changes
-- Item: spCreateModeChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ModeChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateModeChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateModeChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateModeChange]
    @ID uniqueidentifier = NULL,
    @StandardID uniqueidentifier,
    @ProgramVersionID uniqueidentifier,
    @FromMode nvarchar(20),
    @ToMode nvarchar(20),
    @ChangedByUserID uniqueidentifier,
    @ChangedAt datetimeoffset,
    @Evidence nvarchar(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ModeChange]
            (
                [ID],
                [StandardID],
                [ProgramVersionID],
                [FromMode],
                [ToMode],
                [ChangedByUserID],
                [ChangedAt],
                [Evidence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @StandardID,
                @ProgramVersionID,
                @FromMode,
                @ToMode,
                @ChangedByUserID,
                @ChangedAt,
                @Evidence
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ModeChange]
            (
                [StandardID],
                [ProgramVersionID],
                [FromMode],
                [ToMode],
                [ChangedByUserID],
                [ChangedAt],
                [Evidence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @StandardID,
                @ProgramVersionID,
                @FromMode,
                @ToMode,
                @ChangedByUserID,
                @ChangedAt,
                @Evidence
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwModeChanges] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateModeChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateModeChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateModeChange] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Mode Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateModeChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateModeChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateModeChange] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Mode Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Mode Changes
-- Item: spUpdateModeChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ModeChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateModeChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateModeChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateModeChange]
    @ID uniqueidentifier,
    @StandardID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier = NULL,
    @FromMode nvarchar(20) = NULL,
    @ToMode nvarchar(20) = NULL,
    @ChangedByUserID uniqueidentifier = NULL,
    @ChangedAt datetimeoffset = NULL,
    @Evidence nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ModeChange]
    SET
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [FromMode] = ISNULL(@FromMode, [FromMode]),
        [ToMode] = ISNULL(@ToMode, [ToMode]),
        [ChangedByUserID] = ISNULL(@ChangedByUserID, [ChangedByUserID]),
        [ChangedAt] = ISNULL(@ChangedAt, [ChangedAt]),
        [Evidence] = ISNULL(@Evidence, [Evidence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwModeChanges] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwModeChanges]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateModeChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateModeChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateModeChange] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ModeChange table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateModeChange]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateModeChange];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateModeChange
ON [${flyway:defaultSchema}].[ModeChange]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ModeChange]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ModeChange] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Mode Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateModeChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateModeChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateModeChange] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Mode Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Mode Changes
-- Item: spDeleteModeChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ModeChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteModeChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteModeChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteModeChange]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ModeChange]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteModeChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteModeChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteModeChange] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Mode Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteModeChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteModeChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteModeChange] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Notification Logs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Notification Logs
-- Item: vwNotificationLogs
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Notification Logs
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  NotificationLog
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwNotificationLogs]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwNotificationLogs];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwNotificationLogs]
AS
SELECT
    n.*,
    MJUser_UserID.[Name] AS [User]
FROM
    [${flyway:defaultSchema}].[NotificationLog] AS n
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_UserID
  ON
    [n].[UserID] = MJUser_UserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwNotificationLogs] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwNotificationLogs] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwNotificationLogs] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Notification Logs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Notification Logs
-- Item: Permissions for vwNotificationLogs
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwNotificationLogs] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwNotificationLogs] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwNotificationLogs] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Notification Logs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Notification Logs
-- Item: spCreateNotificationLog
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR NotificationLog
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateNotificationLog]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateNotificationLog];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateNotificationLog]
    @ID uniqueidentifier = NULL,
    @EventKey nvarchar(200),
    @UserID uniqueidentifier,
    @TypeName nvarchar(100),
    @Title nvarchar(255),
    @Body nvarchar(MAX),
    @Target nvarchar(MAX),
    @DeliveredAt_Clear bit = 0,
    @DeliveredAt datetimeoffset = NULL,
    @Attempts int = NULL,
    @LastError_Clear bit = 0,
    @LastError nvarchar(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[NotificationLog]
            (
                [ID],
                [EventKey],
                [UserID],
                [TypeName],
                [Title],
                [Body],
                [Target],
                [DeliveredAt],
                [Attempts],
                [LastError]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @EventKey,
                @UserID,
                @TypeName,
                @Title,
                @Body,
                @Target,
                CASE WHEN @DeliveredAt_Clear = 1 THEN NULL ELSE ISNULL(@DeliveredAt, NULL) END,
                ISNULL(@Attempts, 0),
                CASE WHEN @LastError_Clear = 1 THEN NULL ELSE ISNULL(@LastError, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[NotificationLog]
            (
                [EventKey],
                [UserID],
                [TypeName],
                [Title],
                [Body],
                [Target],
                [DeliveredAt],
                [Attempts],
                [LastError]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @EventKey,
                @UserID,
                @TypeName,
                @Title,
                @Body,
                @Target,
                CASE WHEN @DeliveredAt_Clear = 1 THEN NULL ELSE ISNULL(@DeliveredAt, NULL) END,
                ISNULL(@Attempts, 0),
                CASE WHEN @LastError_Clear = 1 THEN NULL ELSE ISNULL(@LastError, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwNotificationLogs] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateNotificationLog] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateNotificationLog] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateNotificationLog] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Notification Logs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateNotificationLog] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateNotificationLog] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateNotificationLog] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Notification Logs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Notification Logs
-- Item: spUpdateNotificationLog
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR NotificationLog
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateNotificationLog]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateNotificationLog];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateNotificationLog]
    @ID uniqueidentifier,
    @EventKey nvarchar(200) = NULL,
    @UserID uniqueidentifier = NULL,
    @TypeName nvarchar(100) = NULL,
    @Title nvarchar(255) = NULL,
    @Body nvarchar(MAX) = NULL,
    @Target nvarchar(MAX) = NULL,
    @DeliveredAt_Clear bit = 0,
    @DeliveredAt datetimeoffset = NULL,
    @Attempts int = NULL,
    @LastError_Clear bit = 0,
    @LastError nvarchar(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[NotificationLog]
    SET
        [EventKey] = ISNULL(@EventKey, [EventKey]),
        [UserID] = ISNULL(@UserID, [UserID]),
        [TypeName] = ISNULL(@TypeName, [TypeName]),
        [Title] = ISNULL(@Title, [Title]),
        [Body] = ISNULL(@Body, [Body]),
        [Target] = ISNULL(@Target, [Target]),
        [DeliveredAt] = CASE WHEN @DeliveredAt_Clear = 1 THEN NULL ELSE ISNULL(@DeliveredAt, [DeliveredAt]) END,
        [Attempts] = ISNULL(@Attempts, [Attempts]),
        [LastError] = CASE WHEN @LastError_Clear = 1 THEN NULL ELSE ISNULL(@LastError, [LastError]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwNotificationLogs] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwNotificationLogs]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateNotificationLog] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateNotificationLog] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateNotificationLog] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the NotificationLog table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateNotificationLog]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateNotificationLog];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateNotificationLog
ON [${flyway:defaultSchema}].[NotificationLog]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[NotificationLog]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[NotificationLog] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Notification Logs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateNotificationLog] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateNotificationLog] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateNotificationLog] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Notification Logs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Notification Logs
-- Item: spDeleteNotificationLog
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR NotificationLog
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteNotificationLog]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteNotificationLog];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteNotificationLog]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[NotificationLog]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteNotificationLog] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteNotificationLog] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteNotificationLog] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Notification Logs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteNotificationLog] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteNotificationLog] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteNotificationLog] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Observation Reactions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Observation Reactions
-- Item: vwObservationReactions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Observation Reactions
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ObservationReaction
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwObservationReactions]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwObservationReactions];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwObservationReactions]
AS
SELECT
    o.*,
    MJUser_ReviewerUserID.[Name] AS [ReviewerUser]
FROM
    [${flyway:defaultSchema}].[ObservationReaction] AS o
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ReviewerUserID
  ON
    [o].[ReviewerUserID] = MJUser_ReviewerUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwObservationReactions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwObservationReactions] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwObservationReactions] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Observation Reactions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Observation Reactions
-- Item: Permissions for vwObservationReactions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwObservationReactions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwObservationReactions] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwObservationReactions] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Observation Reactions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Observation Reactions
-- Item: spCreateObservationReaction
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ObservationReaction
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateObservationReaction]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateObservationReaction];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateObservationReaction]
    @ID uniqueidentifier = NULL,
    @ReviewObservationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewerUserID uniqueidentifier,
    @Reaction nvarchar(20),
    @Rationale_Clear bit = 0,
    @Rationale nvarchar(MAX) = NULL,
    @IsCurrent bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ObservationReaction]
            (
                [ID],
                [ReviewObservationID],
                [SubjectID],
                [ReviewerUserID],
                [Reaction],
                [Rationale],
                [IsCurrent]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ReviewObservationID,
                @SubjectID,
                @ReviewerUserID,
                @Reaction,
                CASE WHEN @Rationale_Clear = 1 THEN NULL ELSE ISNULL(@Rationale, NULL) END,
                ISNULL(@IsCurrent, 1)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ObservationReaction]
            (
                [ReviewObservationID],
                [SubjectID],
                [ReviewerUserID],
                [Reaction],
                [Rationale],
                [IsCurrent]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ReviewObservationID,
                @SubjectID,
                @ReviewerUserID,
                @Reaction,
                CASE WHEN @Rationale_Clear = 1 THEN NULL ELSE ISNULL(@Rationale, NULL) END,
                ISNULL(@IsCurrent, 1)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwObservationReactions] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateObservationReaction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateObservationReaction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateObservationReaction] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Observation Reactions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateObservationReaction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateObservationReaction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateObservationReaction] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Observation Reactions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Observation Reactions
-- Item: spUpdateObservationReaction
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ObservationReaction
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateObservationReaction]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateObservationReaction];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateObservationReaction]
    @ID uniqueidentifier,
    @ReviewObservationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewerUserID uniqueidentifier = NULL,
    @Reaction nvarchar(20) = NULL,
    @Rationale_Clear bit = 0,
    @Rationale nvarchar(MAX) = NULL,
    @IsCurrent bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ObservationReaction]
    SET
        [ReviewObservationID] = ISNULL(@ReviewObservationID, [ReviewObservationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewerUserID] = ISNULL(@ReviewerUserID, [ReviewerUserID]),
        [Reaction] = ISNULL(@Reaction, [Reaction]),
        [Rationale] = CASE WHEN @Rationale_Clear = 1 THEN NULL ELSE ISNULL(@Rationale, [Rationale]) END,
        [IsCurrent] = ISNULL(@IsCurrent, [IsCurrent]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwObservationReactions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwObservationReactions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateObservationReaction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateObservationReaction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateObservationReaction] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ObservationReaction table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateObservationReaction]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateObservationReaction];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateObservationReaction
ON [${flyway:defaultSchema}].[ObservationReaction]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ObservationReaction]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ObservationReaction] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Observation Reactions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateObservationReaction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateObservationReaction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateObservationReaction] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Observation Reactions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Observation Reactions
-- Item: spDeleteObservationReaction
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ObservationReaction
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteObservationReaction]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteObservationReaction];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteObservationReaction]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ObservationReaction]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteObservationReaction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteObservationReaction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteObservationReaction] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Observation Reactions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteObservationReaction] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteObservationReaction] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteObservationReaction] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID AA8B5528-01E5-4B0F-9CD6-E1BE7328A875 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='AA8B5528-01E5-4B0F-9CD6-E1BE7328A875', @RelatedEntityNameFieldMap='Action';

/* SQL text to update entity field related entity name field map for entity field ID 6D25E2E2-8988-4359-80E6-696858EDDDE7 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='6D25E2E2-8988-4359-80E6-696858EDDDE7', @RelatedEntityNameFieldMap='Agent';

/* Base View SQL for MJ_BizApps_Credentialing: Organization Memberships */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Memberships
-- Item: vwOrganizationMemberships
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Organization Memberships
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  OrganizationMembership
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwOrganizationMemberships]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwOrganizationMemberships];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwOrganizationMemberships]
AS
SELECT
    o.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization],
    MJUser_UserID.[Name] AS [User]
FROM
    [${flyway:defaultSchema}].[OrganizationMembership] AS o
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [o].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_UserID
  ON
    [o].[UserID] = MJUser_UserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationMemberships] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationMemberships] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationMemberships] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Organization Memberships */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Memberships
-- Item: Permissions for vwOrganizationMemberships
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationMemberships] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationMemberships] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationMemberships] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Organization Memberships */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Memberships
-- Item: spCreateOrganizationMembership
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR OrganizationMembership
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateOrganizationMembership]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationMembership];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationMembership]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @UserID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[OrganizationMembership]
            (
                [ID],
                [AccreditingOrganizationID],
                [UserID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @UserID
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[OrganizationMembership]
            (
                [AccreditingOrganizationID],
                [UserID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @UserID
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwOrganizationMemberships] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationMembership] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationMembership] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationMembership] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Organization Memberships */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationMembership] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationMembership] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationMembership] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Organization Memberships */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Memberships
-- Item: spUpdateOrganizationMembership
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR OrganizationMembership
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateOrganizationMembership]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationMembership];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationMembership]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @UserID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[OrganizationMembership]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [UserID] = ISNULL(@UserID, [UserID]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwOrganizationMemberships] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwOrganizationMemberships]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationMembership] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationMembership] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationMembership] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the OrganizationMembership table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateOrganizationMembership]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateOrganizationMembership];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateOrganizationMembership
ON [${flyway:defaultSchema}].[OrganizationMembership]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[OrganizationMembership]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[OrganizationMembership] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Organization Memberships */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationMembership] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationMembership] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationMembership] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Organization Memberships */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Memberships
-- Item: spDeleteOrganizationMembership
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR OrganizationMembership
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteOrganizationMembership]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationMembership];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationMembership]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[OrganizationMembership]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationMembership] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationMembership] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationMembership] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Organization Memberships */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationMembership] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationMembership] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationMembership] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Organization Reviewers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Reviewers
-- Item: vwOrganizationReviewers
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Organization Reviewers
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  OrganizationReviewer
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwOrganizationReviewers]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwOrganizationReviewers];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwOrganizationReviewers]
AS
SELECT
    o.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization],
    MJUser_UserID.[Name] AS [User],
    MJUser_InvitedByUserID.[Name] AS [InvitedByUser]
FROM
    [${flyway:defaultSchema}].[OrganizationReviewer] AS o
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [o].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_UserID
  ON
    [o].[UserID] = MJUser_UserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_InvitedByUserID
  ON
    [o].[InvitedByUserID] = MJUser_InvitedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationReviewers] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationReviewers] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationReviewers] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Organization Reviewers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Reviewers
-- Item: Permissions for vwOrganizationReviewers
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationReviewers] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationReviewers] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationReviewers] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Organization Reviewers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Reviewers
-- Item: spCreateOrganizationReviewer
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR OrganizationReviewer
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateOrganizationReviewer]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationReviewer];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationReviewer]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @UserID uniqueidentifier,
    @IsActive bit = NULL,
    @InvitedByUserID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[OrganizationReviewer]
            (
                [ID],
                [AccreditingOrganizationID],
                [UserID],
                [IsActive],
                [InvitedByUserID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @UserID,
                ISNULL(@IsActive, 1),
                @InvitedByUserID
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[OrganizationReviewer]
            (
                [AccreditingOrganizationID],
                [UserID],
                [IsActive],
                [InvitedByUserID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @UserID,
                ISNULL(@IsActive, 1),
                @InvitedByUserID
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwOrganizationReviewers] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationReviewer] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationReviewer] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationReviewer] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Organization Reviewers */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationReviewer] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationReviewer] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationReviewer] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Organization Reviewers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Reviewers
-- Item: spUpdateOrganizationReviewer
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR OrganizationReviewer
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateOrganizationReviewer]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationReviewer];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationReviewer]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @UserID uniqueidentifier = NULL,
    @IsActive bit = NULL,
    @InvitedByUserID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[OrganizationReviewer]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [UserID] = ISNULL(@UserID, [UserID]),
        [IsActive] = ISNULL(@IsActive, [IsActive]),
        [InvitedByUserID] = ISNULL(@InvitedByUserID, [InvitedByUserID]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwOrganizationReviewers] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwOrganizationReviewers]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationReviewer] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationReviewer] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationReviewer] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the OrganizationReviewer table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateOrganizationReviewer]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateOrganizationReviewer];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateOrganizationReviewer
ON [${flyway:defaultSchema}].[OrganizationReviewer]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[OrganizationReviewer]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[OrganizationReviewer] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Organization Reviewers */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationReviewer] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationReviewer] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationReviewer] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Organization Reviewers */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Reviewers
-- Item: spDeleteOrganizationReviewer
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR OrganizationReviewer
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteOrganizationReviewer]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationReviewer];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationReviewer]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[OrganizationReviewer]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationReviewer] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationReviewer] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationReviewer] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Organization Reviewers */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationReviewer] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationReviewer] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationReviewer] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Organization Signatories */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Signatories
-- Item: vwOrganizationSignatories
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Organization Signatories
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  OrganizationSignatory
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwOrganizationSignatories]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwOrganizationSignatories];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwOrganizationSignatories]
AS
SELECT
    o.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization],
    MJUser_UserID.[Name] AS [User]
FROM
    [${flyway:defaultSchema}].[OrganizationSignatory] AS o
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [o].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_UserID
  ON
    [o].[UserID] = MJUser_UserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationSignatories] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationSignatories] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationSignatories] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Organization Signatories */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Signatories
-- Item: Permissions for vwOrganizationSignatories
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationSignatories] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationSignatories] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationSignatories] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Organization Signatories */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Signatories
-- Item: spCreateOrganizationSignatory
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR OrganizationSignatory
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateOrganizationSignatory]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationSignatory];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationSignatory]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @UserID uniqueidentifier,
    @Title nvarchar(255),
    @IsActive bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[OrganizationSignatory]
            (
                [ID],
                [AccreditingOrganizationID],
                [UserID],
                [Title],
                [IsActive]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @UserID,
                @Title,
                ISNULL(@IsActive, 1)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[OrganizationSignatory]
            (
                [AccreditingOrganizationID],
                [UserID],
                [Title],
                [IsActive]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @UserID,
                @Title,
                ISNULL(@IsActive, 1)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwOrganizationSignatories] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationSignatory] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationSignatory] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationSignatory] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Organization Signatories */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationSignatory] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationSignatory] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationSignatory] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Organization Signatories */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Signatories
-- Item: spUpdateOrganizationSignatory
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR OrganizationSignatory
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateOrganizationSignatory]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationSignatory];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationSignatory]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @UserID uniqueidentifier = NULL,
    @Title nvarchar(255) = NULL,
    @IsActive bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[OrganizationSignatory]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [UserID] = ISNULL(@UserID, [UserID]),
        [Title] = ISNULL(@Title, [Title]),
        [IsActive] = ISNULL(@IsActive, [IsActive]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwOrganizationSignatories] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwOrganizationSignatories]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationSignatory] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationSignatory] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationSignatory] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the OrganizationSignatory table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateOrganizationSignatory]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateOrganizationSignatory];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateOrganizationSignatory
ON [${flyway:defaultSchema}].[OrganizationSignatory]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[OrganizationSignatory]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[OrganizationSignatory] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Organization Signatories */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationSignatory] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationSignatory] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationSignatory] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Organization Signatories */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Signatories
-- Item: spDeleteOrganizationSignatory
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR OrganizationSignatory
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteOrganizationSignatory]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationSignatory];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationSignatory]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[OrganizationSignatory]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationSignatory] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationSignatory] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationSignatory] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Organization Signatories */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationSignatory] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationSignatory] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationSignatory] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Organization Templates */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Templates
-- Item: vwOrganizationTemplates
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Organization Templates
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  OrganizationTemplate
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwOrganizationTemplates]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwOrganizationTemplates];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwOrganizationTemplates]
AS
SELECT
    o.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization]
FROM
    [${flyway:defaultSchema}].[OrganizationTemplate] AS o
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [o].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationTemplates] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationTemplates] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationTemplates] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Organization Templates */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Templates
-- Item: Permissions for vwOrganizationTemplates
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationTemplates] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwOrganizationTemplates] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwOrganizationTemplates] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Organization Templates */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Templates
-- Item: spCreateOrganizationTemplate
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR OrganizationTemplate
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateOrganizationTemplate]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationTemplate];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateOrganizationTemplate]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @Kind nvarchar(30),
    @Body nvarchar(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[OrganizationTemplate]
            (
                [ID],
                [AccreditingOrganizationID],
                [Kind],
                [Body]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @Kind,
                @Body
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[OrganizationTemplate]
            (
                [AccreditingOrganizationID],
                [Kind],
                [Body]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @Kind,
                @Body
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwOrganizationTemplates] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationTemplate] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationTemplate] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationTemplate] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Organization Templates */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationTemplate] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationTemplate] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateOrganizationTemplate] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Organization Templates */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Templates
-- Item: spUpdateOrganizationTemplate
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR OrganizationTemplate
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateOrganizationTemplate]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationTemplate];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateOrganizationTemplate]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @Kind nvarchar(30) = NULL,
    @Body nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[OrganizationTemplate]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [Kind] = ISNULL(@Kind, [Kind]),
        [Body] = ISNULL(@Body, [Body]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwOrganizationTemplates] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwOrganizationTemplates]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationTemplate] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationTemplate] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationTemplate] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the OrganizationTemplate table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateOrganizationTemplate]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateOrganizationTemplate];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateOrganizationTemplate
ON [${flyway:defaultSchema}].[OrganizationTemplate]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[OrganizationTemplate]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[OrganizationTemplate] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Organization Templates */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationTemplate] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationTemplate] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateOrganizationTemplate] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Organization Templates */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Organization Templates
-- Item: spDeleteOrganizationTemplate
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR OrganizationTemplate
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteOrganizationTemplate]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationTemplate];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteOrganizationTemplate]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[OrganizationTemplate]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationTemplate] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationTemplate] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationTemplate] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Organization Templates */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationTemplate] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationTemplate] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteOrganizationTemplate] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for ProgramVersionHook */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Hooks
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ProgramVersionID in table ProgramVersionHook
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersionHook_ProgramVersionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionHook]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionHook]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramVersionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersionHook_ProgramVersionID ON [${flyway:defaultSchema}].[ProgramVersionHook] ([ProgramVersionID]);

-- Index for foreign key ActionID in table ProgramVersionHook
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersionHook_ActionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionHook]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionHook]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ActionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersionHook_ActionID ON [${flyway:defaultSchema}].[ProgramVersionHook] ([ActionID]);

-- Index for foreign key AgentID in table ProgramVersionHook
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersionHook_AgentID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionHook]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionHook]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'AgentID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersionHook_AgentID ON [${flyway:defaultSchema}].[ProgramVersionHook] ([AgentID]);

/* Base View SQL for MJ_BizApps_Credentialing: Program Version Hooks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Hooks
-- Item: vwProgramVersionHooks
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Program Version Hooks
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ProgramVersionHook
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwProgramVersionHooks]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwProgramVersionHooks];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwProgramVersionHooks]
AS
SELECT
    p.*,
    MJAction_ActionID.[Name] AS [Action],
    MJAIAgent_AgentID.[Name] AS [Agent]
FROM
    [${flyway:defaultSchema}].[ProgramVersionHook] AS p
LEFT OUTER JOIN
    [${mjSchema}].[Action] AS MJAction_ActionID
  ON
    [p].[ActionID] = MJAction_ActionID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[AIAgent] AS MJAIAgent_AgentID
  ON
    [p].[AgentID] = MJAIAgent_AgentID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramVersionHooks] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Program Version Hooks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Hooks
-- Item: Permissions for vwProgramVersionHooks
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramVersionHooks] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Program Version Hooks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Hooks
-- Item: spCreateProgramVersionHook
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ProgramVersionHook
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateProgramVersionHook]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateProgramVersionHook];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateProgramVersionHook]
    @ID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier,
    @Name nvarchar(255),
    @StageCode_Clear bit = 0,
    @StageCode nvarchar(30) = NULL,
    @HookPoint nvarchar(20),
    @TargetKind nvarchar(10),
    @ActionID_Clear bit = 0,
    @ActionID uniqueidentifier = NULL,
    @AgentID_Clear bit = 0,
    @AgentID uniqueidentifier = NULL,
    @IsBlocking bit = NULL,
    @TimeoutHours_Clear bit = 0,
    @TimeoutHours int = NULL,
    @OnFailure nvarchar(20) = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ProgramVersionHook]
            (
                [ID],
                [ProgramVersionID],
                [Name],
                [StageCode],
                [HookPoint],
                [TargetKind],
                [ActionID],
                [AgentID],
                [IsBlocking],
                [TimeoutHours],
                [OnFailure],
                [Sequence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramVersionID,
                @Name,
                CASE WHEN @StageCode_Clear = 1 THEN NULL ELSE ISNULL(@StageCode, NULL) END,
                @HookPoint,
                @TargetKind,
                CASE WHEN @ActionID_Clear = 1 THEN NULL ELSE ISNULL(@ActionID, NULL) END,
                CASE WHEN @AgentID_Clear = 1 THEN NULL ELSE ISNULL(@AgentID, NULL) END,
                ISNULL(@IsBlocking, 0),
                CASE WHEN @TimeoutHours_Clear = 1 THEN NULL ELSE ISNULL(@TimeoutHours, NULL) END,
                ISNULL(@OnFailure, 'Hold'),
                ISNULL(@Sequence, 0)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ProgramVersionHook]
            (
                [ProgramVersionID],
                [Name],
                [StageCode],
                [HookPoint],
                [TargetKind],
                [ActionID],
                [AgentID],
                [IsBlocking],
                [TimeoutHours],
                [OnFailure],
                [Sequence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramVersionID,
                @Name,
                CASE WHEN @StageCode_Clear = 1 THEN NULL ELSE ISNULL(@StageCode, NULL) END,
                @HookPoint,
                @TargetKind,
                CASE WHEN @ActionID_Clear = 1 THEN NULL ELSE ISNULL(@ActionID, NULL) END,
                CASE WHEN @AgentID_Clear = 1 THEN NULL ELSE ISNULL(@AgentID, NULL) END,
                ISNULL(@IsBlocking, 0),
                CASE WHEN @TimeoutHours_Clear = 1 THEN NULL ELSE ISNULL(@TimeoutHours, NULL) END,
                ISNULL(@OnFailure, 'Hold'),
                ISNULL(@Sequence, 0)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwProgramVersionHooks] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersionHook] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Program Version Hooks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersionHook] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Program Version Hooks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Hooks
-- Item: spUpdateProgramVersionHook
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ProgramVersionHook
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateProgramVersionHook]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramVersionHook];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramVersionHook]
    @ID uniqueidentifier,
    @ProgramVersionID uniqueidentifier = NULL,
    @Name nvarchar(255) = NULL,
    @StageCode_Clear bit = 0,
    @StageCode nvarchar(30) = NULL,
    @HookPoint nvarchar(20) = NULL,
    @TargetKind nvarchar(10) = NULL,
    @ActionID_Clear bit = 0,
    @ActionID uniqueidentifier = NULL,
    @AgentID_Clear bit = 0,
    @AgentID uniqueidentifier = NULL,
    @IsBlocking bit = NULL,
    @TimeoutHours_Clear bit = 0,
    @TimeoutHours int = NULL,
    @OnFailure nvarchar(20) = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ProgramVersionHook]
    SET
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [Name] = ISNULL(@Name, [Name]),
        [StageCode] = CASE WHEN @StageCode_Clear = 1 THEN NULL ELSE ISNULL(@StageCode, [StageCode]) END,
        [HookPoint] = ISNULL(@HookPoint, [HookPoint]),
        [TargetKind] = ISNULL(@TargetKind, [TargetKind]),
        [ActionID] = CASE WHEN @ActionID_Clear = 1 THEN NULL ELSE ISNULL(@ActionID, [ActionID]) END,
        [AgentID] = CASE WHEN @AgentID_Clear = 1 THEN NULL ELSE ISNULL(@AgentID, [AgentID]) END,
        [IsBlocking] = ISNULL(@IsBlocking, [IsBlocking]),
        [TimeoutHours] = CASE WHEN @TimeoutHours_Clear = 1 THEN NULL ELSE ISNULL(@TimeoutHours, [TimeoutHours]) END,
        [OnFailure] = ISNULL(@OnFailure, [OnFailure]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwProgramVersionHooks] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwProgramVersionHooks]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersionHook] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ProgramVersionHook table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateProgramVersionHook]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateProgramVersionHook];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateProgramVersionHook
ON [${flyway:defaultSchema}].[ProgramVersionHook]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ProgramVersionHook]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ProgramVersionHook] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Program Version Hooks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersionHook] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Program Version Hooks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Hooks
-- Item: spDeleteProgramVersionHook
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ProgramVersionHook
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteProgramVersionHook]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramVersionHook];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramVersionHook]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ProgramVersionHook]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersionHook] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Program Version Hooks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersionHook] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for ProgramVersionStage */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Stages
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ProgramVersionID in table ProgramVersionStage
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersionStage_ProgramVersionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionStage]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersionStage]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramVersionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersionStage_ProgramVersionID ON [${flyway:defaultSchema}].[ProgramVersionStage] ([ProgramVersionID]);

/* Base View SQL for MJ_BizApps_Credentialing: Program Version Stages */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Stages
-- Item: vwProgramVersionStages
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Program Version Stages
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ProgramVersionStage
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwProgramVersionStages]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwProgramVersionStages];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwProgramVersionStages]
AS
SELECT
    p.*
FROM
    [${flyway:defaultSchema}].[ProgramVersionStage] AS p
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramVersionStages] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Program Version Stages */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Stages
-- Item: Permissions for vwProgramVersionStages
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramVersionStages] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Program Version Stages */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Stages
-- Item: spCreateProgramVersionStage
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ProgramVersionStage
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateProgramVersionStage]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateProgramVersionStage];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateProgramVersionStage]
    @ID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier,
    @StageCode nvarchar(30),
    @WindowDays_Clear bit = 0,
    @WindowDays int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ProgramVersionStage]
            (
                [ID],
                [ProgramVersionID],
                [StageCode],
                [WindowDays]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramVersionID,
                @StageCode,
                CASE WHEN @WindowDays_Clear = 1 THEN NULL ELSE ISNULL(@WindowDays, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ProgramVersionStage]
            (
                [ProgramVersionID],
                [StageCode],
                [WindowDays]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramVersionID,
                @StageCode,
                CASE WHEN @WindowDays_Clear = 1 THEN NULL ELSE ISNULL(@WindowDays, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwProgramVersionStages] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersionStage] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Program Version Stages */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersionStage] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Program Version Stages */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Stages
-- Item: spUpdateProgramVersionStage
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ProgramVersionStage
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateProgramVersionStage]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramVersionStage];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramVersionStage]
    @ID uniqueidentifier,
    @ProgramVersionID uniqueidentifier = NULL,
    @StageCode nvarchar(30) = NULL,
    @WindowDays_Clear bit = 0,
    @WindowDays int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ProgramVersionStage]
    SET
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [StageCode] = ISNULL(@StageCode, [StageCode]),
        [WindowDays] = CASE WHEN @WindowDays_Clear = 1 THEN NULL ELSE ISNULL(@WindowDays, [WindowDays]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwProgramVersionStages] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwProgramVersionStages]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersionStage] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ProgramVersionStage table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateProgramVersionStage]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateProgramVersionStage];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateProgramVersionStage
ON [${flyway:defaultSchema}].[ProgramVersionStage]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ProgramVersionStage]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ProgramVersionStage] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Program Version Stages */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersionStage] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Program Version Stages */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Version Stages
-- Item: spDeleteProgramVersionStage
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ProgramVersionStage
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteProgramVersionStage]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramVersionStage];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramVersionStage]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ProgramVersionStage]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersionStage] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Program Version Stages */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersionStage] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for ProgramVersion */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Versions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ProgramID in table ProgramVersion
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersion_ProgramID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersion]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersion]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersion_ProgramID ON [${flyway:defaultSchema}].[ProgramVersion] ([ProgramID]);

-- Index for foreign key ClonedFromVersionID in table ProgramVersion
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersion_ClonedFromVersionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersion]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersion]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ClonedFromVersionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersion_ClonedFromVersionID ON [${flyway:defaultSchema}].[ProgramVersion] ([ClonedFromVersionID]);

-- Index for foreign key CommitteeID in table ProgramVersion
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramVersion_CommitteeID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersion]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramVersion]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'CommitteeID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramVersion_CommitteeID ON [${flyway:defaultSchema}].[ProgramVersion] ([CommitteeID]);

/* Base View SQL for MJ_BizApps_Credentialing: Program Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Versions
-- Item: vwProgramVersions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Program Versions
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ProgramVersion
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwProgramVersions]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwProgramVersions];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwProgramVersions]
AS
SELECT
    p.*,
    mjBizAppsCredentialingProgram_ProgramID.[Name] AS [Program],
    mjBizAppsCommitteesCommittee_CommitteeID.[Name] AS [Committee]
FROM
    [${flyway:defaultSchema}].[ProgramVersion] AS p
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Program] AS mjBizAppsCredentialingProgram_ProgramID
  ON
    [p].[ProgramID] = mjBizAppsCredentialingProgram_ProgramID.[ID]
LEFT OUTER JOIN
    [__mj_BizAppsCommittees].[vwCommittees] AS mjBizAppsCommitteesCommittee_CommitteeID
  ON
    [p].[CommitteeID] = mjBizAppsCommitteesCommittee_CommitteeID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwProgramVersions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwProgramVersions] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramVersions] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Program Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Versions
-- Item: Permissions for vwProgramVersions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwProgramVersions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwProgramVersions] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramVersions] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Program Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Versions
-- Item: spCreateProgramVersion
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ProgramVersion
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateProgramVersion]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateProgramVersion];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateProgramVersion]
    @ID uniqueidentifier = NULL,
    @ProgramID uniqueidentifier,
    @Label nvarchar(50),
    @Status nvarchar(20) = NULL,
    @ActivatedAt_Clear bit = 0,
    @ActivatedAt datetimeoffset = NULL,
    @RetiredAt_Clear bit = 0,
    @RetiredAt datetimeoffset = NULL,
    @ClonedFromVersionID_Clear bit = 0,
    @ClonedFromVersionID uniqueidentifier = NULL,
    @CommitteeID_Clear bit = 0,
    @CommitteeID uniqueidentifier = NULL,
    @PeerReviewerCount int = NULL,
    @PassiveApprovalWindowDays int = NULL,
    @RequiresScreening bit = NULL,
    @RequiresExecutiveApproval bit = NULL,
    @RequiresGoverningBodyAttestation bit = NULL,
    @MinimumAgreeRate decimal(5, 4) = NULL,
    @MinimumObservations int = NULL,
    @MinimumReviewers int = NULL,
    @MinimumReplayFloor decimal(5, 4) = NULL,
    @AgentObservationsVisibleToReviewers bit = NULL,
    @PromotionEnabled bit = NULL,
    @AutoCarryForwardOnRenewal bit = NULL,
    @CredentialTermMonths int = NULL,
    @RenewalLeadDays int = NULL,
    @ExpiryReminderLeadDays nvarchar(100) = NULL,
    @CommunicationMode nvarchar(20) = NULL,
    @DecisionMode nvarchar(20) = NULL,
    @AIPreReviewOnSubmit bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ProgramVersion]
            (
                [ID],
                [ProgramID],
                [Label],
                [Status],
                [ActivatedAt],
                [RetiredAt],
                [ClonedFromVersionID],
                [CommitteeID],
                [PeerReviewerCount],
                [PassiveApprovalWindowDays],
                [RequiresScreening],
                [RequiresExecutiveApproval],
                [RequiresGoverningBodyAttestation],
                [MinimumAgreeRate],
                [MinimumObservations],
                [MinimumReviewers],
                [MinimumReplayFloor],
                [AgentObservationsVisibleToReviewers],
                [PromotionEnabled],
                [AutoCarryForwardOnRenewal],
                [CredentialTermMonths],
                [RenewalLeadDays],
                [ExpiryReminderLeadDays],
                [CommunicationMode],
                [DecisionMode],
                [AIPreReviewOnSubmit]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramID,
                @Label,
                ISNULL(@Status, 'Draft'),
                CASE WHEN @ActivatedAt_Clear = 1 THEN NULL ELSE ISNULL(@ActivatedAt, NULL) END,
                CASE WHEN @RetiredAt_Clear = 1 THEN NULL ELSE ISNULL(@RetiredAt, NULL) END,
                CASE WHEN @ClonedFromVersionID_Clear = 1 THEN NULL ELSE ISNULL(@ClonedFromVersionID, NULL) END,
                CASE WHEN @CommitteeID_Clear = 1 THEN NULL ELSE ISNULL(@CommitteeID, NULL) END,
                ISNULL(@PeerReviewerCount, 2),
                ISNULL(@PassiveApprovalWindowDays, 14),
                ISNULL(@RequiresScreening, 0),
                ISNULL(@RequiresExecutiveApproval, 1),
                ISNULL(@RequiresGoverningBodyAttestation, 0),
                ISNULL(@MinimumAgreeRate, 0.9000),
                ISNULL(@MinimumObservations, 30),
                ISNULL(@MinimumReviewers, 3),
                ISNULL(@MinimumReplayFloor, 0.8500),
                ISNULL(@AgentObservationsVisibleToReviewers, 0),
                ISNULL(@PromotionEnabled, 0),
                ISNULL(@AutoCarryForwardOnRenewal, 1),
                ISNULL(@CredentialTermMonths, 36),
                ISNULL(@RenewalLeadDays, 180),
                ISNULL(@ExpiryReminderLeadDays, '90,30'),
                ISNULL(@CommunicationMode, 'Staff Mediated'),
                ISNULL(@DecisionMode, 'Passive Window'),
                ISNULL(@AIPreReviewOnSubmit, 1)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ProgramVersion]
            (
                [ProgramID],
                [Label],
                [Status],
                [ActivatedAt],
                [RetiredAt],
                [ClonedFromVersionID],
                [CommitteeID],
                [PeerReviewerCount],
                [PassiveApprovalWindowDays],
                [RequiresScreening],
                [RequiresExecutiveApproval],
                [RequiresGoverningBodyAttestation],
                [MinimumAgreeRate],
                [MinimumObservations],
                [MinimumReviewers],
                [MinimumReplayFloor],
                [AgentObservationsVisibleToReviewers],
                [PromotionEnabled],
                [AutoCarryForwardOnRenewal],
                [CredentialTermMonths],
                [RenewalLeadDays],
                [ExpiryReminderLeadDays],
                [CommunicationMode],
                [DecisionMode],
                [AIPreReviewOnSubmit]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramID,
                @Label,
                ISNULL(@Status, 'Draft'),
                CASE WHEN @ActivatedAt_Clear = 1 THEN NULL ELSE ISNULL(@ActivatedAt, NULL) END,
                CASE WHEN @RetiredAt_Clear = 1 THEN NULL ELSE ISNULL(@RetiredAt, NULL) END,
                CASE WHEN @ClonedFromVersionID_Clear = 1 THEN NULL ELSE ISNULL(@ClonedFromVersionID, NULL) END,
                CASE WHEN @CommitteeID_Clear = 1 THEN NULL ELSE ISNULL(@CommitteeID, NULL) END,
                ISNULL(@PeerReviewerCount, 2),
                ISNULL(@PassiveApprovalWindowDays, 14),
                ISNULL(@RequiresScreening, 0),
                ISNULL(@RequiresExecutiveApproval, 1),
                ISNULL(@RequiresGoverningBodyAttestation, 0),
                ISNULL(@MinimumAgreeRate, 0.9000),
                ISNULL(@MinimumObservations, 30),
                ISNULL(@MinimumReviewers, 3),
                ISNULL(@MinimumReplayFloor, 0.8500),
                ISNULL(@AgentObservationsVisibleToReviewers, 0),
                ISNULL(@PromotionEnabled, 0),
                ISNULL(@AutoCarryForwardOnRenewal, 1),
                ISNULL(@CredentialTermMonths, 36),
                ISNULL(@RenewalLeadDays, 180),
                ISNULL(@ExpiryReminderLeadDays, '90,30'),
                ISNULL(@CommunicationMode, 'Staff Mediated'),
                ISNULL(@DecisionMode, 'Passive Window'),
                ISNULL(@AIPreReviewOnSubmit, 1)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwProgramVersions] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersion] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersion] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersion] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Program Versions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersion] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersion] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramVersion] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Program Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Versions
-- Item: spUpdateProgramVersion
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ProgramVersion
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateProgramVersion]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramVersion];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramVersion]
    @ID uniqueidentifier,
    @ProgramID uniqueidentifier = NULL,
    @Label nvarchar(50) = NULL,
    @Status nvarchar(20) = NULL,
    @ActivatedAt_Clear bit = 0,
    @ActivatedAt datetimeoffset = NULL,
    @RetiredAt_Clear bit = 0,
    @RetiredAt datetimeoffset = NULL,
    @ClonedFromVersionID_Clear bit = 0,
    @ClonedFromVersionID uniqueidentifier = NULL,
    @CommitteeID_Clear bit = 0,
    @CommitteeID uniqueidentifier = NULL,
    @PeerReviewerCount int = NULL,
    @PassiveApprovalWindowDays int = NULL,
    @RequiresScreening bit = NULL,
    @RequiresExecutiveApproval bit = NULL,
    @RequiresGoverningBodyAttestation bit = NULL,
    @MinimumAgreeRate decimal(5, 4) = NULL,
    @MinimumObservations int = NULL,
    @MinimumReviewers int = NULL,
    @MinimumReplayFloor decimal(5, 4) = NULL,
    @AgentObservationsVisibleToReviewers bit = NULL,
    @PromotionEnabled bit = NULL,
    @AutoCarryForwardOnRenewal bit = NULL,
    @CredentialTermMonths int = NULL,
    @RenewalLeadDays int = NULL,
    @ExpiryReminderLeadDays nvarchar(100) = NULL,
    @CommunicationMode nvarchar(20) = NULL,
    @DecisionMode nvarchar(20) = NULL,
    @AIPreReviewOnSubmit bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ProgramVersion]
    SET
        [ProgramID] = ISNULL(@ProgramID, [ProgramID]),
        [Label] = ISNULL(@Label, [Label]),
        [Status] = ISNULL(@Status, [Status]),
        [ActivatedAt] = CASE WHEN @ActivatedAt_Clear = 1 THEN NULL ELSE ISNULL(@ActivatedAt, [ActivatedAt]) END,
        [RetiredAt] = CASE WHEN @RetiredAt_Clear = 1 THEN NULL ELSE ISNULL(@RetiredAt, [RetiredAt]) END,
        [ClonedFromVersionID] = CASE WHEN @ClonedFromVersionID_Clear = 1 THEN NULL ELSE ISNULL(@ClonedFromVersionID, [ClonedFromVersionID]) END,
        [CommitteeID] = CASE WHEN @CommitteeID_Clear = 1 THEN NULL ELSE ISNULL(@CommitteeID, [CommitteeID]) END,
        [PeerReviewerCount] = ISNULL(@PeerReviewerCount, [PeerReviewerCount]),
        [PassiveApprovalWindowDays] = ISNULL(@PassiveApprovalWindowDays, [PassiveApprovalWindowDays]),
        [RequiresScreening] = ISNULL(@RequiresScreening, [RequiresScreening]),
        [RequiresExecutiveApproval] = ISNULL(@RequiresExecutiveApproval, [RequiresExecutiveApproval]),
        [RequiresGoverningBodyAttestation] = ISNULL(@RequiresGoverningBodyAttestation, [RequiresGoverningBodyAttestation]),
        [MinimumAgreeRate] = ISNULL(@MinimumAgreeRate, [MinimumAgreeRate]),
        [MinimumObservations] = ISNULL(@MinimumObservations, [MinimumObservations]),
        [MinimumReviewers] = ISNULL(@MinimumReviewers, [MinimumReviewers]),
        [MinimumReplayFloor] = ISNULL(@MinimumReplayFloor, [MinimumReplayFloor]),
        [AgentObservationsVisibleToReviewers] = ISNULL(@AgentObservationsVisibleToReviewers, [AgentObservationsVisibleToReviewers]),
        [PromotionEnabled] = ISNULL(@PromotionEnabled, [PromotionEnabled]),
        [AutoCarryForwardOnRenewal] = ISNULL(@AutoCarryForwardOnRenewal, [AutoCarryForwardOnRenewal]),
        [CredentialTermMonths] = ISNULL(@CredentialTermMonths, [CredentialTermMonths]),
        [RenewalLeadDays] = ISNULL(@RenewalLeadDays, [RenewalLeadDays]),
        [ExpiryReminderLeadDays] = ISNULL(@ExpiryReminderLeadDays, [ExpiryReminderLeadDays]),
        [CommunicationMode] = ISNULL(@CommunicationMode, [CommunicationMode]),
        [DecisionMode] = ISNULL(@DecisionMode, [DecisionMode]),
        [AIPreReviewOnSubmit] = ISNULL(@AIPreReviewOnSubmit, [AIPreReviewOnSubmit]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwProgramVersions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwProgramVersions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersion] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersion] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersion] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ProgramVersion table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateProgramVersion]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateProgramVersion];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateProgramVersion
ON [${flyway:defaultSchema}].[ProgramVersion]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ProgramVersion]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ProgramVersion] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Program Versions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersion] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersion] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramVersion] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Program Versions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Versions
-- Item: spDeleteProgramVersion
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ProgramVersion
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteProgramVersion]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramVersion];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramVersion]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ProgramVersion]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersion] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersion] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersion] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Program Versions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersion] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersion] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramVersion] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Programs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Programs
-- Item: vwPrograms
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Programs
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Program
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwPrograms]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwPrograms];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwPrograms]
AS
SELECT
    p.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization],
    MJEntity_HostEntityID.[Name] AS [HostEntity]
FROM
    [${flyway:defaultSchema}].[Program] AS p
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [p].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[Entity] AS MJEntity_HostEntityID
  ON
    [p].[HostEntityID] = MJEntity_HostEntityID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwPrograms] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwPrograms] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwPrograms] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Programs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Programs
-- Item: Permissions for vwPrograms
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwPrograms] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwPrograms] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwPrograms] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Programs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Programs
-- Item: spCreateProgram
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Program
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateProgram]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateProgram];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateProgram]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @Name nvarchar(255),
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @ProgramType nvarchar(20),
    @SubjectType nvarchar(20),
    @SubjectNoun nvarchar(100),
    @CredentialPrefix nvarchar(20),
    @HostEntityID_Clear bit = 0,
    @HostEntityID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Program]
            (
                [ID],
                [AccreditingOrganizationID],
                [Name],
                [Description],
                [ProgramType],
                [SubjectType],
                [SubjectNoun],
                [CredentialPrefix],
                [HostEntityID],
                [Status]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @Name,
                CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, NULL) END,
                @ProgramType,
                @SubjectType,
                @SubjectNoun,
                @CredentialPrefix,
                CASE WHEN @HostEntityID_Clear = 1 THEN NULL ELSE ISNULL(@HostEntityID, NULL) END,
                ISNULL(@Status, 'Active')
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Program]
            (
                [AccreditingOrganizationID],
                [Name],
                [Description],
                [ProgramType],
                [SubjectType],
                [SubjectNoun],
                [CredentialPrefix],
                [HostEntityID],
                [Status]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @Name,
                CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, NULL) END,
                @ProgramType,
                @SubjectType,
                @SubjectNoun,
                @CredentialPrefix,
                CASE WHEN @HostEntityID_Clear = 1 THEN NULL ELSE ISNULL(@HostEntityID, NULL) END,
                ISNULL(@Status, 'Active')
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwPrograms] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgram] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgram] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgram] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Programs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgram] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateProgram] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgram] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Programs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Programs
-- Item: spUpdateProgram
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Program
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateProgram]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateProgram];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateProgram]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @Name nvarchar(255) = NULL,
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @ProgramType nvarchar(20) = NULL,
    @SubjectType nvarchar(20) = NULL,
    @SubjectNoun nvarchar(100) = NULL,
    @CredentialPrefix nvarchar(20) = NULL,
    @HostEntityID_Clear bit = 0,
    @HostEntityID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Program]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [Name] = ISNULL(@Name, [Name]),
        [Description] = CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, [Description]) END,
        [ProgramType] = ISNULL(@ProgramType, [ProgramType]),
        [SubjectType] = ISNULL(@SubjectType, [SubjectType]),
        [SubjectNoun] = ISNULL(@SubjectNoun, [SubjectNoun]),
        [CredentialPrefix] = ISNULL(@CredentialPrefix, [CredentialPrefix]),
        [HostEntityID] = CASE WHEN @HostEntityID_Clear = 1 THEN NULL ELSE ISNULL(@HostEntityID, [HostEntityID]) END,
        [Status] = ISNULL(@Status, [Status]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwPrograms] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwPrograms]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgram] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgram] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgram] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Program table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateProgram]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateProgram];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateProgram
ON [${flyway:defaultSchema}].[Program]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Program]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Program] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Programs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgram] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgram] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgram] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Programs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Programs
-- Item: spDeleteProgram
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Program
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteProgram]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteProgram];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteProgram]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Program]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgram] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgram] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgram] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Programs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgram] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgram] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgram] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Recommendations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Recommendations
-- Item: spUpdateRecommendation
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Recommendation
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateRecommendation]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateRecommendation];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateRecommendation]
    @ID uniqueidentifier,
    @DecisionID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Body nvarchar(MAX) = NULL,
    @SourceObservationID_Clear bit = 0,
    @SourceObservationID uniqueidentifier = NULL,
    @IsIncluded bit = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Recommendation]
    SET
        [DecisionID] = ISNULL(@DecisionID, [DecisionID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Body] = ISNULL(@Body, [Body]),
        [SourceObservationID] = CASE WHEN @SourceObservationID_Clear = 1 THEN NULL ELSE ISNULL(@SourceObservationID, [SourceObservationID]) END,
        [IsIncluded] = ISNULL(@IsIncluded, [IsIncluded]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwRecommendations] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwRecommendations]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateRecommendation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateRecommendation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateRecommendation] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Recommendation table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateRecommendation]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateRecommendation];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateRecommendation
ON [${flyway:defaultSchema}].[Recommendation]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Recommendation]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Recommendation] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Recommendations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateRecommendation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateRecommendation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateRecommendation] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Response Citations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Response Citations
-- Item: spUpdateResponseCitation
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ResponseCitation
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateResponseCitation]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateResponseCitation];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateResponseCitation]
    @ID uniqueidentifier,
    @StandardResponseID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @ExtractionID_Clear bit = 0,
    @ExtractionID uniqueidentifier = NULL,
    @SourceLabel nvarchar(500) = NULL,
    @PageReference_Clear bit = 0,
    @PageReference nvarchar(50) = NULL,
    @Excerpt nvarchar(MAX) = NULL,
    @StartOffset int = NULL,
    @EndOffset int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ResponseCitation]
    SET
        [StandardResponseID] = ISNULL(@StandardResponseID, [StandardResponseID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [EvidenceDocumentID] = ISNULL(@EvidenceDocumentID, [EvidenceDocumentID]),
        [ExtractionID] = CASE WHEN @ExtractionID_Clear = 1 THEN NULL ELSE ISNULL(@ExtractionID, [ExtractionID]) END,
        [SourceLabel] = ISNULL(@SourceLabel, [SourceLabel]),
        [PageReference] = CASE WHEN @PageReference_Clear = 1 THEN NULL ELSE ISNULL(@PageReference, [PageReference]) END,
        [Excerpt] = ISNULL(@Excerpt, [Excerpt]),
        [StartOffset] = ISNULL(@StartOffset, [StartOffset]),
        [EndOffset] = ISNULL(@EndOffset, [EndOffset]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwResponseCitations] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwResponseCitations]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseCitation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseCitation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseCitation] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ResponseCitation table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateResponseCitation]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateResponseCitation];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateResponseCitation
ON [${flyway:defaultSchema}].[ResponseCitation]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ResponseCitation]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ResponseCitation] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Response Citations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseCitation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseCitation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseCitation] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Response Sources */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Response Sources
-- Item: spUpdateResponseSource
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ResponseSource
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateResponseSource]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateResponseSource];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateResponseSource]
    @ID uniqueidentifier,
    @StandardID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier = NULL,
    @SourceType nvarchar(30) = NULL,
    @DocumentRequirementID_Clear bit = 0,
    @DocumentRequirementID uniqueidentifier = NULL,
    @Mode nvarchar(20) = NULL,
    @Rank int = NULL,
    @Sequence int = NULL,
    @Status nvarchar(20) = NULL,
    @QueryID_Clear bit = 0,
    @QueryID uniqueidentifier = NULL,
    @ResultField_Clear bit = 0,
    @ResultField nvarchar(128) = NULL,
    @PartyParameter_Clear bit = 0,
    @PartyParameter nvarchar(128) = NULL,
    @LastDryRunAt_Clear bit = 0,
    @LastDryRunAt datetimeoffset = NULL,
    @LastDryRunOutcome_Clear bit = 0,
    @LastDryRunOutcome nvarchar(20) = NULL,
    @LastDryRunNote_Clear bit = 0,
    @LastDryRunNote nvarchar(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ResponseSource]
    SET
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [SourceType] = ISNULL(@SourceType, [SourceType]),
        [DocumentRequirementID] = CASE WHEN @DocumentRequirementID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentRequirementID, [DocumentRequirementID]) END,
        [Mode] = ISNULL(@Mode, [Mode]),
        [Rank] = ISNULL(@Rank, [Rank]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [Status] = ISNULL(@Status, [Status]),
        [QueryID] = CASE WHEN @QueryID_Clear = 1 THEN NULL ELSE ISNULL(@QueryID, [QueryID]) END,
        [ResultField] = CASE WHEN @ResultField_Clear = 1 THEN NULL ELSE ISNULL(@ResultField, [ResultField]) END,
        [PartyParameter] = CASE WHEN @PartyParameter_Clear = 1 THEN NULL ELSE ISNULL(@PartyParameter, [PartyParameter]) END,
        [LastDryRunAt] = CASE WHEN @LastDryRunAt_Clear = 1 THEN NULL ELSE ISNULL(@LastDryRunAt, [LastDryRunAt]) END,
        [LastDryRunOutcome] = CASE WHEN @LastDryRunOutcome_Clear = 1 THEN NULL ELSE ISNULL(@LastDryRunOutcome, [LastDryRunOutcome]) END,
        [LastDryRunNote] = CASE WHEN @LastDryRunNote_Clear = 1 THEN NULL ELSE ISNULL(@LastDryRunNote, [LastDryRunNote]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwResponseSources] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwResponseSources]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseSource] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseSource] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseSource] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ResponseSource table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateResponseSource]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateResponseSource];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateResponseSource
ON [${flyway:defaultSchema}].[ResponseSource]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ResponseSource]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ResponseSource] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Response Sources */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseSource] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseSource] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateResponseSource] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Review Assignment Sections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignment Sections
-- Item: vwReviewAssignmentSections
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Review Assignment Sections
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ReviewAssignmentSection
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwReviewAssignmentSections]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwReviewAssignmentSections];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwReviewAssignmentSections]
AS
SELECT
    r.*,
    mjBizAppsCredentialingSection_SectionID.[Name] AS [Section]
FROM
    [${flyway:defaultSchema}].[ReviewAssignmentSection] AS r
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Section] AS mjBizAppsCredentialingSection_SectionID
  ON
    [r].[SectionID] = mjBizAppsCredentialingSection_SectionID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignmentSections] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignmentSections] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwReviewAssignmentSections] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Review Assignment Sections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignment Sections
-- Item: Permissions for vwReviewAssignmentSections
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignmentSections] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignmentSections] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwReviewAssignmentSections] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Review Assignment Sections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignment Sections
-- Item: spCreateReviewAssignmentSection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ReviewAssignmentSection
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateReviewAssignmentSection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateReviewAssignmentSection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateReviewAssignmentSection]
    @ID uniqueidentifier = NULL,
    @ReviewAssignmentID uniqueidentifier,
    @SectionID uniqueidentifier,
    @SubjectID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ReviewAssignmentSection]
            (
                [ID],
                [ReviewAssignmentID],
                [SectionID],
                [SubjectID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ReviewAssignmentID,
                @SectionID,
                @SubjectID
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ReviewAssignmentSection]
            (
                [ReviewAssignmentID],
                [SectionID],
                [SubjectID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ReviewAssignmentID,
                @SectionID,
                @SubjectID
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwReviewAssignmentSections] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignmentSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignmentSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignmentSection] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Review Assignment Sections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignmentSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignmentSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignmentSection] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Assignment Sections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignment Sections
-- Item: spUpdateReviewAssignmentSection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewAssignmentSection
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewAssignmentSection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection]
    @ID uniqueidentifier,
    @ReviewAssignmentID uniqueidentifier = NULL,
    @SectionID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewAssignmentSection]
    SET
        [ReviewAssignmentID] = ISNULL(@ReviewAssignmentID, [ReviewAssignmentID]),
        [SectionID] = ISNULL(@SectionID, [SectionID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewAssignmentSections] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewAssignmentSections]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewAssignmentSection table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewAssignmentSection]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewAssignmentSection];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewAssignmentSection
ON [${flyway:defaultSchema}].[ReviewAssignmentSection]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewAssignmentSection]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewAssignmentSection] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Assignment Sections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignmentSection] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Review Assignment Sections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignment Sections
-- Item: spDeleteReviewAssignmentSection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ReviewAssignmentSection
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteReviewAssignmentSection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ReviewAssignmentSection]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Review Assignment Sections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignmentSection] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Review Assignments */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignments
-- Item: vwReviewAssignments
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Review Assignments
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ReviewAssignment
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwReviewAssignments]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwReviewAssignments];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwReviewAssignments]
AS
SELECT
    r.*,
    MJUser_ReviewerUserID.[Name] AS [ReviewerUser],
    MJUser_AssignedByUserID.[Name] AS [AssignedByUser]
FROM
    [${flyway:defaultSchema}].[ReviewAssignment] AS r
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ReviewerUserID
  ON
    [r].[ReviewerUserID] = MJUser_ReviewerUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_AssignedByUserID
  ON
    [r].[AssignedByUserID] = MJUser_AssignedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignments] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignments] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwReviewAssignments] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Review Assignments */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignments
-- Item: Permissions for vwReviewAssignments
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignments] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwReviewAssignments] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwReviewAssignments] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Review Assignments */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignments
-- Item: spCreateReviewAssignment
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ReviewAssignment
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateReviewAssignment]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateReviewAssignment];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateReviewAssignment]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewerUserID uniqueidentifier,
    @DueAt_Clear bit = 0,
    @DueAt datetimeoffset = NULL,
    @Status nvarchar(20) = NULL,
    @ConflictAttestedAt_Clear bit = 0,
    @ConflictAttestedAt datetimeoffset = NULL,
    @LastVisitedAt_Clear bit = 0,
    @LastVisitedAt datetimeoffset = NULL,
    @AssignedByUserID uniqueidentifier,
    @ReviewerNumber int
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ReviewAssignment]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ReviewerUserID],
                [DueAt],
                [Status],
                [ConflictAttestedAt],
                [LastVisitedAt],
                [AssignedByUserID],
                [ReviewerNumber]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @ReviewerUserID,
                CASE WHEN @DueAt_Clear = 1 THEN NULL ELSE ISNULL(@DueAt, NULL) END,
                ISNULL(@Status, 'Assigned'),
                CASE WHEN @ConflictAttestedAt_Clear = 1 THEN NULL ELSE ISNULL(@ConflictAttestedAt, NULL) END,
                CASE WHEN @LastVisitedAt_Clear = 1 THEN NULL ELSE ISNULL(@LastVisitedAt, NULL) END,
                @AssignedByUserID,
                @ReviewerNumber
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ReviewAssignment]
            (
                [ApplicationID],
                [SubjectID],
                [ReviewerUserID],
                [DueAt],
                [Status],
                [ConflictAttestedAt],
                [LastVisitedAt],
                [AssignedByUserID],
                [ReviewerNumber]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @ReviewerUserID,
                CASE WHEN @DueAt_Clear = 1 THEN NULL ELSE ISNULL(@DueAt, NULL) END,
                ISNULL(@Status, 'Assigned'),
                CASE WHEN @ConflictAttestedAt_Clear = 1 THEN NULL ELSE ISNULL(@ConflictAttestedAt, NULL) END,
                CASE WHEN @LastVisitedAt_Clear = 1 THEN NULL ELSE ISNULL(@LastVisitedAt, NULL) END,
                @AssignedByUserID,
                @ReviewerNumber
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwReviewAssignments] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignment] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignment] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignment] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Review Assignments */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignment] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignment] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewAssignment] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Assignments */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignments
-- Item: spUpdateReviewAssignment
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewAssignment
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewAssignment]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewAssignment];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewAssignment]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewerUserID uniqueidentifier = NULL,
    @DueAt_Clear bit = 0,
    @DueAt datetimeoffset = NULL,
    @Status nvarchar(20) = NULL,
    @ConflictAttestedAt_Clear bit = 0,
    @ConflictAttestedAt datetimeoffset = NULL,
    @LastVisitedAt_Clear bit = 0,
    @LastVisitedAt datetimeoffset = NULL,
    @AssignedByUserID uniqueidentifier = NULL,
    @ReviewerNumber int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewAssignment]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewerUserID] = ISNULL(@ReviewerUserID, [ReviewerUserID]),
        [DueAt] = CASE WHEN @DueAt_Clear = 1 THEN NULL ELSE ISNULL(@DueAt, [DueAt]) END,
        [Status] = ISNULL(@Status, [Status]),
        [ConflictAttestedAt] = CASE WHEN @ConflictAttestedAt_Clear = 1 THEN NULL ELSE ISNULL(@ConflictAttestedAt, [ConflictAttestedAt]) END,
        [LastVisitedAt] = CASE WHEN @LastVisitedAt_Clear = 1 THEN NULL ELSE ISNULL(@LastVisitedAt, [LastVisitedAt]) END,
        [AssignedByUserID] = ISNULL(@AssignedByUserID, [AssignedByUserID]),
        [ReviewerNumber] = ISNULL(@ReviewerNumber, [ReviewerNumber]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewAssignments] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewAssignments]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignment] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignment] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignment] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewAssignment table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewAssignment]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewAssignment];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewAssignment
ON [${flyway:defaultSchema}].[ReviewAssignment]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewAssignment]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewAssignment] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Assignments */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignment] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignment] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewAssignment] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Review Assignments */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignments
-- Item: spDeleteReviewAssignment
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ReviewAssignment
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteReviewAssignment]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteReviewAssignment];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteReviewAssignment]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ReviewAssignment]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignment] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignment] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignment] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Review Assignments */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignment] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignment] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewAssignment] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Messages */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Messages
-- Item: spUpdateReviewMessage
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewMessage
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewMessage]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewMessage];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewMessage]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @StandardID_Clear bit = 0,
    @StandardID uniqueidentifier = NULL,
    @AuthorType nvarchar(10) = NULL,
    @AuthorUserID_Clear bit = 0,
    @AuthorUserID uniqueidentifier = NULL,
    @Lane nvarchar(20) = NULL,
    @Channel nvarchar(20) = NULL,
    @IsForCommittee bit = NULL,
    @Body nvarchar(MAX) = NULL,
    @ReleaseState nvarchar(20) = NULL,
    @ReleasesMessageID_Clear bit = 0,
    @ReleasesMessageID uniqueidentifier = NULL,
    @IsImported bit = NULL,
    @ReviewRunID_Clear bit = 0,
    @ReviewRunID uniqueidentifier = NULL,
    @AIPromptRunID_Clear bit = 0,
    @AIPromptRunID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewMessage]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [StandardID] = CASE WHEN @StandardID_Clear = 1 THEN NULL ELSE ISNULL(@StandardID, [StandardID]) END,
        [AuthorType] = ISNULL(@AuthorType, [AuthorType]),
        [AuthorUserID] = CASE WHEN @AuthorUserID_Clear = 1 THEN NULL ELSE ISNULL(@AuthorUserID, [AuthorUserID]) END,
        [Lane] = ISNULL(@Lane, [Lane]),
        [Channel] = ISNULL(@Channel, [Channel]),
        [IsForCommittee] = ISNULL(@IsForCommittee, [IsForCommittee]),
        [Body] = ISNULL(@Body, [Body]),
        [ReleaseState] = ISNULL(@ReleaseState, [ReleaseState]),
        [ReleasesMessageID] = CASE WHEN @ReleasesMessageID_Clear = 1 THEN NULL ELSE ISNULL(@ReleasesMessageID, [ReleasesMessageID]) END,
        [IsImported] = ISNULL(@IsImported, [IsImported]),
        [ReviewRunID] = CASE WHEN @ReviewRunID_Clear = 1 THEN NULL ELSE ISNULL(@ReviewRunID, [ReviewRunID]) END,
        [AIPromptRunID] = CASE WHEN @AIPromptRunID_Clear = 1 THEN NULL ELSE ISNULL(@AIPromptRunID, [AIPromptRunID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewMessages] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewMessages]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewMessage] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewMessage] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewMessage] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewMessage table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewMessage]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewMessage];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewMessage
ON [${flyway:defaultSchema}].[ReviewMessage]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewMessage]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewMessage] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Messages */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewMessage] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewMessage] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewMessage] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Observations */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Observations
-- Item: spUpdateReviewObservation
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewObservation
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewObservation]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewObservation];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewObservation]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @StandardID_Clear bit = 0,
    @StandardID uniqueidentifier = NULL,
    @AuthorType nvarchar(10) = NULL,
    @AuthorUserID_Clear bit = 0,
    @AuthorUserID uniqueidentifier = NULL,
    @AgentName_Clear bit = 0,
    @AgentName nvarchar(50) = NULL,
    @ObservationType nvarchar(20) = NULL,
    @Severity nvarchar(10) = NULL,
    @Confidence_Clear bit = 0,
    @Confidence decimal(5, 4) = NULL,
    @Body nvarchar(MAX) = NULL,
    @Reasoning_Clear bit = 0,
    @Reasoning nvarchar(MAX) = NULL,
    @Lane nvarchar(20) = NULL,
    @Status nvarchar(10) = NULL,
    @ResolvedByUserID_Clear bit = 0,
    @ResolvedByUserID uniqueidentifier = NULL,
    @ResolvedAt_Clear bit = 0,
    @ResolvedAt datetimeoffset = NULL,
    @ParentObservationID_Clear bit = 0,
    @ParentObservationID uniqueidentifier = NULL,
    @IsBoardAction bit = NULL,
    @IsAutomatedResult bit = NULL,
    @Verdict_Clear bit = 0,
    @Verdict nvarchar(20) = NULL,
    @IsImported bit = NULL,
    @IsSuperseded bit = NULL,
    @ReviewRunID_Clear bit = 0,
    @ReviewRunID uniqueidentifier = NULL,
    @AIPromptRunID_Clear bit = 0,
    @AIPromptRunID uniqueidentifier = NULL,
    @EvaluationRunID_Clear bit = 0,
    @EvaluationRunID uniqueidentifier = NULL,
    @EvidenceDocumentID_Clear bit = 0,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @Excerpt_Clear bit = 0,
    @Excerpt nvarchar(MAX) = NULL,
    @StartOffset_Clear bit = 0,
    @StartOffset int = NULL,
    @EndOffset_Clear bit = 0,
    @EndOffset int = NULL,
    @ExpectedValue_Clear bit = 0,
    @ExpectedValue nvarchar(MAX) = NULL,
    @FoundValue_Clear bit = 0,
    @FoundValue nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewObservation]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [StandardID] = CASE WHEN @StandardID_Clear = 1 THEN NULL ELSE ISNULL(@StandardID, [StandardID]) END,
        [AuthorType] = ISNULL(@AuthorType, [AuthorType]),
        [AuthorUserID] = CASE WHEN @AuthorUserID_Clear = 1 THEN NULL ELSE ISNULL(@AuthorUserID, [AuthorUserID]) END,
        [AgentName] = CASE WHEN @AgentName_Clear = 1 THEN NULL ELSE ISNULL(@AgentName, [AgentName]) END,
        [ObservationType] = ISNULL(@ObservationType, [ObservationType]),
        [Severity] = ISNULL(@Severity, [Severity]),
        [Confidence] = CASE WHEN @Confidence_Clear = 1 THEN NULL ELSE ISNULL(@Confidence, [Confidence]) END,
        [Body] = ISNULL(@Body, [Body]),
        [Reasoning] = CASE WHEN @Reasoning_Clear = 1 THEN NULL ELSE ISNULL(@Reasoning, [Reasoning]) END,
        [Lane] = ISNULL(@Lane, [Lane]),
        [Status] = ISNULL(@Status, [Status]),
        [ResolvedByUserID] = CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, [ResolvedByUserID]) END,
        [ResolvedAt] = CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, [ResolvedAt]) END,
        [ParentObservationID] = CASE WHEN @ParentObservationID_Clear = 1 THEN NULL ELSE ISNULL(@ParentObservationID, [ParentObservationID]) END,
        [IsBoardAction] = ISNULL(@IsBoardAction, [IsBoardAction]),
        [IsAutomatedResult] = ISNULL(@IsAutomatedResult, [IsAutomatedResult]),
        [Verdict] = CASE WHEN @Verdict_Clear = 1 THEN NULL ELSE ISNULL(@Verdict, [Verdict]) END,
        [IsImported] = ISNULL(@IsImported, [IsImported]),
        [IsSuperseded] = ISNULL(@IsSuperseded, [IsSuperseded]),
        [ReviewRunID] = CASE WHEN @ReviewRunID_Clear = 1 THEN NULL ELSE ISNULL(@ReviewRunID, [ReviewRunID]) END,
        [AIPromptRunID] = CASE WHEN @AIPromptRunID_Clear = 1 THEN NULL ELSE ISNULL(@AIPromptRunID, [AIPromptRunID]) END,
        [EvaluationRunID] = CASE WHEN @EvaluationRunID_Clear = 1 THEN NULL ELSE ISNULL(@EvaluationRunID, [EvaluationRunID]) END,
        [EvidenceDocumentID] = CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, [EvidenceDocumentID]) END,
        [Excerpt] = CASE WHEN @Excerpt_Clear = 1 THEN NULL ELSE ISNULL(@Excerpt, [Excerpt]) END,
        [StartOffset] = CASE WHEN @StartOffset_Clear = 1 THEN NULL ELSE ISNULL(@StartOffset, [StartOffset]) END,
        [EndOffset] = CASE WHEN @EndOffset_Clear = 1 THEN NULL ELSE ISNULL(@EndOffset, [EndOffset]) END,
        [ExpectedValue] = CASE WHEN @ExpectedValue_Clear = 1 THEN NULL ELSE ISNULL(@ExpectedValue, [ExpectedValue]) END,
        [FoundValue] = CASE WHEN @FoundValue_Clear = 1 THEN NULL ELSE ISNULL(@FoundValue, [FoundValue]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewObservations] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewObservations]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewObservation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewObservation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewObservation] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewObservation table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewObservation]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewObservation];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewObservation
ON [${flyway:defaultSchema}].[ReviewObservation]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewObservation]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewObservation] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Observations */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewObservation] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewObservation] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewObservation] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Run Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Run Standards
-- Item: spUpdateReviewRunStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewRunStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewRunStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewRunStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewRunStandard]
    @ID uniqueidentifier,
    @ReviewRunID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Outcome nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewRunStandard]
    SET
        [ReviewRunID] = ISNULL(@ReviewRunID, [ReviewRunID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Outcome] = ISNULL(@Outcome, [Outcome]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewRunStandards] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewRunStandards]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRunStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRunStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRunStandard] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewRunStandard table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewRunStandard]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewRunStandard];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewRunStandard
ON [${flyway:defaultSchema}].[ReviewRunStandard]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewRunStandard]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewRunStandard] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Run Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRunStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRunStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRunStandard] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID 3E974436-45CC-443A-AA4D-3C9D2490543C */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='3E974436-45CC-443A-AA4D-3C9D2490543C', @RelatedEntityNameFieldMap='CompletedByUser';

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Runs
-- Item: spUpdateReviewRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewRun]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Kind nvarchar(20) = NULL,
    @SectionID_Clear bit = 0,
    @SectionID uniqueidentifier = NULL,
    @TriggerObservationID_Clear bit = 0,
    @TriggerObservationID uniqueidentifier = NULL,
    @TriggerMessageID_Clear bit = 0,
    @TriggerMessageID uniqueidentifier = NULL,
    @IsSubmissionRun bit = NULL,
    @EvaluationRunID_Clear bit = 0,
    @EvaluationRunID uniqueidentifier = NULL,
    @RequestedByUserID_Clear bit = 0,
    @RequestedByUserID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL,
    @ClaimID_Clear bit = 0,
    @ClaimID uniqueidentifier = NULL,
    @ClaimedAt_Clear bit = 0,
    @ClaimedAt datetimeoffset = NULL,
    @Attempts int = NULL,
    @StandardsRead int = NULL,
    @RowsWritten int = NULL,
    @RowsRefused int = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(500) = NULL,
    @Summary_Clear bit = 0,
    @Summary nvarchar(MAX) = NULL,
    @StartedAt_Clear bit = 0,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewRun]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Kind] = ISNULL(@Kind, [Kind]),
        [SectionID] = CASE WHEN @SectionID_Clear = 1 THEN NULL ELSE ISNULL(@SectionID, [SectionID]) END,
        [TriggerObservationID] = CASE WHEN @TriggerObservationID_Clear = 1 THEN NULL ELSE ISNULL(@TriggerObservationID, [TriggerObservationID]) END,
        [TriggerMessageID] = CASE WHEN @TriggerMessageID_Clear = 1 THEN NULL ELSE ISNULL(@TriggerMessageID, [TriggerMessageID]) END,
        [IsSubmissionRun] = ISNULL(@IsSubmissionRun, [IsSubmissionRun]),
        [EvaluationRunID] = CASE WHEN @EvaluationRunID_Clear = 1 THEN NULL ELSE ISNULL(@EvaluationRunID, [EvaluationRunID]) END,
        [RequestedByUserID] = CASE WHEN @RequestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@RequestedByUserID, [RequestedByUserID]) END,
        [Status] = ISNULL(@Status, [Status]),
        [ClaimID] = CASE WHEN @ClaimID_Clear = 1 THEN NULL ELSE ISNULL(@ClaimID, [ClaimID]) END,
        [ClaimedAt] = CASE WHEN @ClaimedAt_Clear = 1 THEN NULL ELSE ISNULL(@ClaimedAt, [ClaimedAt]) END,
        [Attempts] = ISNULL(@Attempts, [Attempts]),
        [StandardsRead] = ISNULL(@StandardsRead, [StandardsRead]),
        [RowsWritten] = ISNULL(@RowsWritten, [RowsWritten]),
        [RowsRefused] = ISNULL(@RowsRefused, [RowsRefused]),
        [Note] = CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, [Note]) END,
        [Summary] = CASE WHEN @Summary_Clear = 1 THEN NULL ELSE ISNULL(@Summary, [Summary]) END,
        [StartedAt] = CASE WHEN @StartedAt_Clear = 1 THEN NULL ELSE ISNULL(@StartedAt, [StartedAt]) END,
        [FinishedAt] = CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, [FinishedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewRuns] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewRuns]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRun] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewRun table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewRun]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewRun];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewRun
ON [${flyway:defaultSchema}].[ReviewRun]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewRun]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewRun] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Runs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewRun] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Sections */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Sections
-- Item: spUpdateSection
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Section
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSection]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSection];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSection]
    @ID uniqueidentifier,
    @ProgramVersionID uniqueidentifier = NULL,
    @Number nvarchar(20) = NULL,
    @Name nvarchar(255) = NULL,
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Section]
    SET
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [Number] = ISNULL(@Number, [Number]),
        [Name] = ISNULL(@Name, [Name]),
        [Description] = CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, [Description]) END,
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSections] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSections]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSection] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Section table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSection]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSection];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSection
ON [${flyway:defaultSchema}].[Section]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Section]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Section] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Sections */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSection] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSection] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSection] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for StaffTask */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Staff Tasks
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table StaffTask
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_StaffTask_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[StaffTask]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[StaffTask]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_StaffTask_ApplicationID ON [${flyway:defaultSchema}].[StaffTask] ([ApplicationID]);

-- Index for foreign key SubjectID in table StaffTask
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_StaffTask_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[StaffTask]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[StaffTask]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SubjectID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_StaffTask_SubjectID ON [${flyway:defaultSchema}].[StaffTask] ([SubjectID]);

-- Index for foreign key CompletedByUserID in table StaffTask
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_StaffTask_CompletedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[StaffTask]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[StaffTask]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'CompletedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_StaffTask_CompletedByUserID ON [${flyway:defaultSchema}].[StaffTask] ([CompletedByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Staff Tasks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Staff Tasks
-- Item: vwStaffTasks
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Staff Tasks
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  StaffTask
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwStaffTasks]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwStaffTasks];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwStaffTasks]
AS
SELECT
    s.*,
    MJUser_CompletedByUserID.[Name] AS [CompletedByUser]
FROM
    [${flyway:defaultSchema}].[StaffTask] AS s
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_CompletedByUserID
  ON
    [s].[CompletedByUserID] = MJUser_CompletedByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwStaffTasks] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Staff Tasks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Staff Tasks
-- Item: Permissions for vwStaffTasks
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwStaffTasks] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Staff Tasks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Staff Tasks
-- Item: spCreateStaffTask
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR StaffTask
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateStaffTask]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateStaffTask];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateStaffTask]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @TaskGraphTaskID uniqueidentifier,
    @Name nvarchar(255),
    @Instructions_Clear bit = 0,
    @Instructions nvarchar(MAX) = NULL,
    @DueAt_Clear bit = 0,
    @DueAt datetimeoffset = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedByUserID_Clear bit = 0,
    @CompletedByUserID uniqueidentifier = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[StaffTask]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [TaskGraphTaskID],
                [Name],
                [Instructions],
                [DueAt],
                [Status],
                [CompletedByUserID],
                [CompletedAt],
                [Note]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @TaskGraphTaskID,
                @Name,
                CASE WHEN @Instructions_Clear = 1 THEN NULL ELSE ISNULL(@Instructions, NULL) END,
                CASE WHEN @DueAt_Clear = 1 THEN NULL ELSE ISNULL(@DueAt, NULL) END,
                ISNULL(@Status, 'Open'),
                CASE WHEN @CompletedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@CompletedByUserID, NULL) END,
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[StaffTask]
            (
                [ApplicationID],
                [SubjectID],
                [TaskGraphTaskID],
                [Name],
                [Instructions],
                [DueAt],
                [Status],
                [CompletedByUserID],
                [CompletedAt],
                [Note]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @TaskGraphTaskID,
                @Name,
                CASE WHEN @Instructions_Clear = 1 THEN NULL ELSE ISNULL(@Instructions, NULL) END,
                CASE WHEN @DueAt_Clear = 1 THEN NULL ELSE ISNULL(@DueAt, NULL) END,
                ISNULL(@Status, 'Open'),
                CASE WHEN @CompletedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@CompletedByUserID, NULL) END,
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END,
                CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwStaffTasks] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateStaffTask] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Staff Tasks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateStaffTask] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Staff Tasks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Staff Tasks
-- Item: spUpdateStaffTask
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR StaffTask
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateStaffTask]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateStaffTask];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateStaffTask]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @TaskGraphTaskID uniqueidentifier = NULL,
    @Name nvarchar(255) = NULL,
    @Instructions_Clear bit = 0,
    @Instructions nvarchar(MAX) = NULL,
    @DueAt_Clear bit = 0,
    @DueAt datetimeoffset = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedByUserID_Clear bit = 0,
    @CompletedByUserID uniqueidentifier = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL,
    @Note_Clear bit = 0,
    @Note nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[StaffTask]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [TaskGraphTaskID] = ISNULL(@TaskGraphTaskID, [TaskGraphTaskID]),
        [Name] = ISNULL(@Name, [Name]),
        [Instructions] = CASE WHEN @Instructions_Clear = 1 THEN NULL ELSE ISNULL(@Instructions, [Instructions]) END,
        [DueAt] = CASE WHEN @DueAt_Clear = 1 THEN NULL ELSE ISNULL(@DueAt, [DueAt]) END,
        [Status] = ISNULL(@Status, [Status]),
        [CompletedByUserID] = CASE WHEN @CompletedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@CompletedByUserID, [CompletedByUserID]) END,
        [CompletedAt] = CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, [CompletedAt]) END,
        [Note] = CASE WHEN @Note_Clear = 1 THEN NULL ELSE ISNULL(@Note, [Note]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwStaffTasks] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwStaffTasks]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStaffTask] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the StaffTask table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateStaffTask]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateStaffTask];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateStaffTask
ON [${flyway:defaultSchema}].[StaffTask]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[StaffTask]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[StaffTask] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Staff Tasks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStaffTask] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Staff Tasks */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Staff Tasks
-- Item: spDeleteStaffTask
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR StaffTask
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteStaffTask]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteStaffTask];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteStaffTask]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[StaffTask]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteStaffTask] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Staff Tasks */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteStaffTask] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Standard Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standard Responses
-- Item: spUpdateStandardResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR StandardResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateStandardResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateStandardResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateStandardResponse]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ResponseText_Clear bit = 0,
    @ResponseText nvarchar(MAX) = NULL,
    @SelfAssessment_Clear bit = 0,
    @SelfAssessment nvarchar(20) = NULL,
    @Status nvarchar(20) = NULL,
    @AuthorType nvarchar(10) = NULL,
    @LastEditedByUserID_Clear bit = 0,
    @LastEditedByUserID uniqueidentifier = NULL,
    @ConfirmedByUserID_Clear bit = 0,
    @ConfirmedByUserID uniqueidentifier = NULL,
    @ConfirmedAt_Clear bit = 0,
    @ConfirmedAt datetimeoffset = NULL,
    @SourceType_Clear bit = 0,
    @SourceType nvarchar(30) = NULL,
    @SourceLabel_Clear bit = 0,
    @SourceLabel nvarchar(500) = NULL,
    @SourceReference_Clear bit = 0,
    @SourceReference nvarchar(100) = NULL,
    @SourceRetrievedAt_Clear bit = 0,
    @SourceRetrievedAt datetimeoffset = NULL,
    @SourceRawValue_Clear bit = 0,
    @SourceRawValue nvarchar(MAX) = NULL,
    @IsStale bit = NULL,
    @ReopenReason_Clear bit = 0,
    @ReopenReason nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[StandardResponse]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ResponseText] = CASE WHEN @ResponseText_Clear = 1 THEN NULL ELSE ISNULL(@ResponseText, [ResponseText]) END,
        [SelfAssessment] = CASE WHEN @SelfAssessment_Clear = 1 THEN NULL ELSE ISNULL(@SelfAssessment, [SelfAssessment]) END,
        [Status] = ISNULL(@Status, [Status]),
        [AuthorType] = ISNULL(@AuthorType, [AuthorType]),
        [LastEditedByUserID] = CASE WHEN @LastEditedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@LastEditedByUserID, [LastEditedByUserID]) END,
        [ConfirmedByUserID] = CASE WHEN @ConfirmedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ConfirmedByUserID, [ConfirmedByUserID]) END,
        [ConfirmedAt] = CASE WHEN @ConfirmedAt_Clear = 1 THEN NULL ELSE ISNULL(@ConfirmedAt, [ConfirmedAt]) END,
        [SourceType] = CASE WHEN @SourceType_Clear = 1 THEN NULL ELSE ISNULL(@SourceType, [SourceType]) END,
        [SourceLabel] = CASE WHEN @SourceLabel_Clear = 1 THEN NULL ELSE ISNULL(@SourceLabel, [SourceLabel]) END,
        [SourceReference] = CASE WHEN @SourceReference_Clear = 1 THEN NULL ELSE ISNULL(@SourceReference, [SourceReference]) END,
        [SourceRetrievedAt] = CASE WHEN @SourceRetrievedAt_Clear = 1 THEN NULL ELSE ISNULL(@SourceRetrievedAt, [SourceRetrievedAt]) END,
        [SourceRawValue] = CASE WHEN @SourceRawValue_Clear = 1 THEN NULL ELSE ISNULL(@SourceRawValue, [SourceRawValue]) END,
        [IsStale] = ISNULL(@IsStale, [IsStale]),
        [ReopenReason] = CASE WHEN @ReopenReason_Clear = 1 THEN NULL ELSE ISNULL(@ReopenReason, [ReopenReason]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwStandardResponses] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwStandardResponses]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandardResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandardResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandardResponse] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the StandardResponse table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateStandardResponse]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateStandardResponse];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateStandardResponse
ON [${flyway:defaultSchema}].[StandardResponse]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[StandardResponse]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[StandardResponse] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Standard Responses */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandardResponse] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandardResponse] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandardResponse] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: vwStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Standards
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Standard
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwStandards]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwStandards];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwStandards]
AS
SELECT
    s.*,
    mjBizAppsCredentialingSection_SectionID.[Name] AS [Section]
FROM
    [${flyway:defaultSchema}].[Standard] AS s
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Section] AS mjBizAppsCredentialingSection_SectionID
  ON
    [s].[SectionID] = mjBizAppsCredentialingSection_SectionID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwStandards] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: Permissions for vwStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwStandards] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwStandards] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: spCreateStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Standard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateStandard]
    @ID uniqueidentifier = NULL,
    @SectionID uniqueidentifier,
    @ProgramVersionID uniqueidentifier,
    @Code nvarchar(50),
    @Statement nvarchar(MAX),
    @Guidance_Clear bit = 0,
    @Guidance nvarchar(MAX) = NULL,
    @ResponseType nvarchar(20),
    @IntakeMode nvarchar(20) = NULL,
    @EvaluationMode nvarchar(20) = NULL,
    @IsInterpretive bit = NULL,
    @IsEligibility bit = NULL,
    @IsNewForVersion bit = NULL,
    @EvidenceHint_Clear bit = 0,
    @EvidenceHint nvarchar(MAX) = NULL,
    @LineageKey uniqueidentifier = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Standard]
            (
                [ID],
                [SectionID],
                [ProgramVersionID],
                [Code],
                [Statement],
                [Guidance],
                [ResponseType],
                [IntakeMode],
                [EvaluationMode],
                [IsInterpretive],
                [IsEligibility],
                [IsNewForVersion],
                [EvidenceHint],
                [LineageKey],
                [Sequence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SectionID,
                @ProgramVersionID,
                @Code,
                @Statement,
                CASE WHEN @Guidance_Clear = 1 THEN NULL ELSE ISNULL(@Guidance, NULL) END,
                @ResponseType,
                ISNULL(@IntakeMode, 'Manual'),
                ISNULL(@EvaluationMode, 'Human Only'),
                ISNULL(@IsInterpretive, 0),
                ISNULL(@IsEligibility, 0),
                ISNULL(@IsNewForVersion, 0),
                CASE WHEN @EvidenceHint_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceHint, NULL) END,
                CASE WHEN @LineageKey = '00000000-0000-0000-0000-000000000000' THEN newid() ELSE ISNULL(@LineageKey, newid()) END,
                ISNULL(@Sequence, 0)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Standard]
            (
                [SectionID],
                [ProgramVersionID],
                [Code],
                [Statement],
                [Guidance],
                [ResponseType],
                [IntakeMode],
                [EvaluationMode],
                [IsInterpretive],
                [IsEligibility],
                [IsNewForVersion],
                [EvidenceHint],
                [LineageKey],
                [Sequence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SectionID,
                @ProgramVersionID,
                @Code,
                @Statement,
                CASE WHEN @Guidance_Clear = 1 THEN NULL ELSE ISNULL(@Guidance, NULL) END,
                @ResponseType,
                ISNULL(@IntakeMode, 'Manual'),
                ISNULL(@EvaluationMode, 'Human Only'),
                ISNULL(@IsInterpretive, 0),
                ISNULL(@IsEligibility, 0),
                ISNULL(@IsNewForVersion, 0),
                CASE WHEN @EvidenceHint_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceHint, NULL) END,
                CASE WHEN @LineageKey = '00000000-0000-0000-0000-000000000000' THEN newid() ELSE ISNULL(@LineageKey, newid()) END,
                ISNULL(@Sequence, 0)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwStandards] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateStandard] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: spUpdateStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Standard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateStandard]
    @ID uniqueidentifier,
    @SectionID uniqueidentifier = NULL,
    @ProgramVersionID uniqueidentifier = NULL,
    @Code nvarchar(50) = NULL,
    @Statement nvarchar(MAX) = NULL,
    @Guidance_Clear bit = 0,
    @Guidance nvarchar(MAX) = NULL,
    @ResponseType nvarchar(20) = NULL,
    @IntakeMode nvarchar(20) = NULL,
    @EvaluationMode nvarchar(20) = NULL,
    @IsInterpretive bit = NULL,
    @IsEligibility bit = NULL,
    @IsNewForVersion bit = NULL,
    @EvidenceHint_Clear bit = 0,
    @EvidenceHint nvarchar(MAX) = NULL,
    @LineageKey uniqueidentifier = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Standard]
    SET
        [SectionID] = ISNULL(@SectionID, [SectionID]),
        [ProgramVersionID] = ISNULL(@ProgramVersionID, [ProgramVersionID]),
        [Code] = ISNULL(@Code, [Code]),
        [Statement] = ISNULL(@Statement, [Statement]),
        [Guidance] = CASE WHEN @Guidance_Clear = 1 THEN NULL ELSE ISNULL(@Guidance, [Guidance]) END,
        [ResponseType] = ISNULL(@ResponseType, [ResponseType]),
        [IntakeMode] = ISNULL(@IntakeMode, [IntakeMode]),
        [EvaluationMode] = ISNULL(@EvaluationMode, [EvaluationMode]),
        [IsInterpretive] = ISNULL(@IsInterpretive, [IsInterpretive]),
        [IsEligibility] = ISNULL(@IsEligibility, [IsEligibility]),
        [IsNewForVersion] = ISNULL(@IsNewForVersion, [IsNewForVersion]),
        [EvidenceHint] = CASE WHEN @EvidenceHint_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceHint, [EvidenceHint]) END,
        [LineageKey] = ISNULL(@LineageKey, [LineageKey]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwStandards] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwStandards]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Standard table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateStandard]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateStandard];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateStandard
ON [${flyway:defaultSchema}].[Standard]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Standard]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Standard] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Standards
-- Item: spDeleteStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Standard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteStandard]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Standard]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Standards */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteStandard] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Subject Contacts */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subject Contacts
-- Item: vwSubjectContacts
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Subject Contacts
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  SubjectContact
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwSubjectContacts]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwSubjectContacts];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwSubjectContacts]
AS
SELECT
    s.*,
    MJUser_UserID.[Name] AS [User],
    MJUser_InvitedByUserID.[Name] AS [InvitedByUser]
FROM
    [${flyway:defaultSchema}].[SubjectContact] AS s
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_UserID
  ON
    [s].[UserID] = MJUser_UserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_InvitedByUserID
  ON
    [s].[InvitedByUserID] = MJUser_InvitedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjectContacts] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjectContacts] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwSubjectContacts] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Subject Contacts */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subject Contacts
-- Item: Permissions for vwSubjectContacts
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjectContacts] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjectContacts] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwSubjectContacts] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Subject Contacts */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subject Contacts
-- Item: spCreateSubjectContact
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR SubjectContact
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateSubjectContact]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateSubjectContact];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateSubjectContact]
    @ID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier,
    @UserID uniqueidentifier,
    @ContactRole nvarchar(20) = NULL,
    @InvitedByUserID uniqueidentifier,
    @LastInvitedAt datetimeoffset
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[SubjectContact]
            (
                [ID],
                [SubjectID],
                [UserID],
                [ContactRole],
                [InvitedByUserID],
                [LastInvitedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @SubjectID,
                @UserID,
                ISNULL(@ContactRole, 'Primary'),
                @InvitedByUserID,
                @LastInvitedAt
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[SubjectContact]
            (
                [SubjectID],
                [UserID],
                [ContactRole],
                [InvitedByUserID],
                [LastInvitedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @SubjectID,
                @UserID,
                ISNULL(@ContactRole, 'Primary'),
                @InvitedByUserID,
                @LastInvitedAt
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwSubjectContacts] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubjectContact] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubjectContact] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSubjectContact] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Subject Contacts */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubjectContact] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubjectContact] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSubjectContact] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Subject Contacts */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subject Contacts
-- Item: spUpdateSubjectContact
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR SubjectContact
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSubjectContact]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSubjectContact];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSubjectContact]
    @ID uniqueidentifier,
    @SubjectID uniqueidentifier = NULL,
    @UserID uniqueidentifier = NULL,
    @ContactRole nvarchar(20) = NULL,
    @InvitedByUserID uniqueidentifier = NULL,
    @LastInvitedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[SubjectContact]
    SET
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [UserID] = ISNULL(@UserID, [UserID]),
        [ContactRole] = ISNULL(@ContactRole, [ContactRole]),
        [InvitedByUserID] = ISNULL(@InvitedByUserID, [InvitedByUserID]),
        [LastInvitedAt] = ISNULL(@LastInvitedAt, [LastInvitedAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSubjectContacts] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSubjectContacts]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubjectContact] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubjectContact] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubjectContact] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the SubjectContact table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSubjectContact]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSubjectContact];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSubjectContact
ON [${flyway:defaultSchema}].[SubjectContact]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[SubjectContact]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[SubjectContact] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Subject Contacts */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubjectContact] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubjectContact] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubjectContact] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Subject Contacts */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subject Contacts
-- Item: spDeleteSubjectContact
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR SubjectContact
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteSubjectContact]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteSubjectContact];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteSubjectContact]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[SubjectContact]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubjectContact] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubjectContact] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubjectContact] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Subject Contacts */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubjectContact] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubjectContact] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubjectContact] TO [cdp_Developer], [cdp_Integration];

/* Base View SQL for MJ_BizApps_Credentialing: Subjects */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subjects
-- Item: vwSubjects
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Subjects
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Subject
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwSubjects]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwSubjects];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwSubjects]
AS
SELECT
    s.*,
    mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[Name] AS [AccreditingOrganization],
    MJEntity_PartyEntityID.[Name] AS [PartyEntity]
FROM
    [${flyway:defaultSchema}].[Subject] AS s
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[AccreditingOrganization] AS mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID
  ON
    [s].[AccreditingOrganizationID] = mjBizAppsCredentialingAccreditingOrganization_AccreditingOrganizationID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[Entity] AS MJEntity_PartyEntityID
  ON
    [s].[PartyEntityID] = MJEntity_PartyEntityID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjects] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjects] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwSubjects] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Subjects */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subjects
-- Item: Permissions for vwSubjects
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjects] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwSubjects] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwSubjects] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Subjects */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subjects
-- Item: spCreateSubject
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Subject
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateSubject]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateSubject];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateSubject]
    @ID uniqueidentifier = NULL,
    @AccreditingOrganizationID uniqueidentifier,
    @SubjectType nvarchar(20),
    @DisplayName nvarchar(255),
    @PrimaryEmail nvarchar(255),
    @Status nvarchar(20) = NULL,
    @PartyEntityID_Clear bit = 0,
    @PartyEntityID uniqueidentifier = NULL,
    @PartyRecordID_Clear bit = 0,
    @PartyRecordID nvarchar(450) = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Subject]
            (
                [ID],
                [AccreditingOrganizationID],
                [SubjectType],
                [DisplayName],
                [PrimaryEmail],
                [Status],
                [PartyEntityID],
                [PartyRecordID],
                [ImportBatchID],
                [ImportKey]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @AccreditingOrganizationID,
                @SubjectType,
                @DisplayName,
                @PrimaryEmail,
                ISNULL(@Status, 'Active'),
                CASE WHEN @PartyEntityID_Clear = 1 THEN NULL ELSE ISNULL(@PartyEntityID, NULL) END,
                CASE WHEN @PartyRecordID_Clear = 1 THEN NULL ELSE ISNULL(@PartyRecordID, NULL) END,
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Subject]
            (
                [AccreditingOrganizationID],
                [SubjectType],
                [DisplayName],
                [PrimaryEmail],
                [Status],
                [PartyEntityID],
                [PartyRecordID],
                [ImportBatchID],
                [ImportKey]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @AccreditingOrganizationID,
                @SubjectType,
                @DisplayName,
                @PrimaryEmail,
                ISNULL(@Status, 'Active'),
                CASE WHEN @PartyEntityID_Clear = 1 THEN NULL ELSE ISNULL(@PartyEntityID, NULL) END,
                CASE WHEN @PartyRecordID_Clear = 1 THEN NULL ELSE ISNULL(@PartyRecordID, NULL) END,
                CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, NULL) END,
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwSubjects] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubject] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubject] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSubject] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Subjects */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubject] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateSubject] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSubject] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Subjects */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subjects
-- Item: spUpdateSubject
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR Subject
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSubject]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSubject];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSubject]
    @ID uniqueidentifier,
    @AccreditingOrganizationID uniqueidentifier = NULL,
    @SubjectType nvarchar(20) = NULL,
    @DisplayName nvarchar(255) = NULL,
    @PrimaryEmail nvarchar(255) = NULL,
    @Status nvarchar(20) = NULL,
    @PartyEntityID_Clear bit = 0,
    @PartyEntityID uniqueidentifier = NULL,
    @PartyRecordID_Clear bit = 0,
    @PartyRecordID nvarchar(450) = NULL,
    @ImportBatchID_Clear bit = 0,
    @ImportBatchID uniqueidentifier = NULL,
    @ImportKey_Clear bit = 0,
    @ImportKey nvarchar(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[Subject]
    SET
        [AccreditingOrganizationID] = ISNULL(@AccreditingOrganizationID, [AccreditingOrganizationID]),
        [SubjectType] = ISNULL(@SubjectType, [SubjectType]),
        [DisplayName] = ISNULL(@DisplayName, [DisplayName]),
        [PrimaryEmail] = ISNULL(@PrimaryEmail, [PrimaryEmail]),
        [Status] = ISNULL(@Status, [Status]),
        [PartyEntityID] = CASE WHEN @PartyEntityID_Clear = 1 THEN NULL ELSE ISNULL(@PartyEntityID, [PartyEntityID]) END,
        [PartyRecordID] = CASE WHEN @PartyRecordID_Clear = 1 THEN NULL ELSE ISNULL(@PartyRecordID, [PartyRecordID]) END,
        [ImportBatchID] = CASE WHEN @ImportBatchID_Clear = 1 THEN NULL ELSE ISNULL(@ImportBatchID, [ImportBatchID]) END,
        [ImportKey] = CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, [ImportKey]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSubjects] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSubjects]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubject] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubject] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubject] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the Subject table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSubject]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSubject];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSubject
ON [${flyway:defaultSchema}].[Subject]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[Subject]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[Subject] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Subjects */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubject] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubject] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSubject] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Subjects */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Subjects
-- Item: spDeleteSubject
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Subject
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteSubject]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteSubject];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteSubject]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Subject]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubject] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubject] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubject] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Subjects */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubject] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubject] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSubject] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Sweep Runs */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Sweep Runs
-- Item: spUpdateSweepRun
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR SweepRun
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSweepRun]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSweepRun];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSweepRun]
    @ID uniqueidentifier,
    @StepName nvarchar(50) = NULL,
    @Slot nvarchar(20) = NULL,
    @ClaimID uniqueidentifier = NULL,
    @StartedAt datetimeoffset = NULL,
    @FinishedAt_Clear bit = 0,
    @FinishedAt datetimeoffset = NULL,
    @Outcome_Clear bit = 0,
    @Outcome nvarchar(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[SweepRun]
    SET
        [StepName] = ISNULL(@StepName, [StepName]),
        [Slot] = ISNULL(@Slot, [Slot]),
        [ClaimID] = ISNULL(@ClaimID, [ClaimID]),
        [StartedAt] = ISNULL(@StartedAt, [StartedAt]),
        [FinishedAt] = CASE WHEN @FinishedAt_Clear = 1 THEN NULL ELSE ISNULL(@FinishedAt, [FinishedAt]) END,
        [Outcome] = CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, [Outcome]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSweepRuns] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSweepRuns]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSweepRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSweepRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSweepRun] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the SweepRun table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSweepRun]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSweepRun];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSweepRun
ON [${flyway:defaultSchema}].[SweepRun]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[SweepRun]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[SweepRun] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Sweep Runs */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSweepRun] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateSweepRun] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSweepRun] TO [cdp_Developer], [cdp_Integration];

/* SQL text to delete unneeded entity fields */

/* SQL text to insert 6 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3a983a8e-0f15-4634-b01a-6afe04a928e6' OR (EntityID = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05' AND Name = 'ProgramVersionHook')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3a983a8e-0f15-4634-b01a-6afe04a928e6',
            'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05', -- Entity: MJ_BizApps_Credentialing: Hook Runs
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'A36B5EE2-0EC0-4E26-AFF0-4B2703C75D05'),
            'ProgramVersionHook',
            'Program Version Hook',
            NULL,
            'nvarchar',
            510,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5d36a4b1-4047-473f-85cb-b96b47a7c407' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'ProgramVersionHook')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '5d36a4b1-4047-473f-85cb-b96b47a7c407',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'ProgramVersionHook',
            'Program Version Hook',
            NULL,
            'nvarchar',
            510,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b08ecda4-18e6-4f0d-9a34-a137321e11bd' OR (EntityID = '3962C586-B0D5-41BC-AF11-AD308B3E975C' AND Name = 'OverriddenByUser')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'b08ecda4-18e6-4f0d-9a34-a137321e11bd',
            '3962C586-B0D5-41BC-AF11-AD308B3E975C', -- Entity: MJ_BizApps_Credentialing: Application Checks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3962C586-B0D5-41BC-AF11-AD308B3E975C'),
            'OverriddenByUser',
            'Overridden By User',
            NULL,
            'nvarchar',
            200,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '775cd4e2-b49e-492d-a3d8-a34c75213bc9' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'Action')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '775cd4e2-b49e-492d-a3d8-a34c75213bc9',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'Action',
            'Action',
            NULL,
            'nvarchar',
            850,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'da69b31e-ac48-4749-baae-610af2aafb9b' OR (EntityID = '7C70A948-82AE-4F87-A07C-E01B496A5FB4' AND Name = 'Agent')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'da69b31e-ac48-4749-baae-610af2aafb9b',
            '7C70A948-82AE-4F87-A07C-E01B496A5FB4', -- Entity: MJ_BizApps_Credentialing: Program Version Hooks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '7C70A948-82AE-4F87-A07C-E01B496A5FB4'),
            'Agent',
            'Agent',
            NULL,
            'nvarchar',
            510,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e4b991f6-0bc5-4a41-9e0e-17b960f74640' OR (EntityID = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730' AND Name = 'CompletedByUser')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e4b991f6-0bc5-4a41-9e0e-17b960f74640',
            '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730', -- Entity: MJ_BizApps_Credentialing: Staff Tasks
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '06FBD7C2-E32B-4491-BE77-E1CA6BAA1730'),
            'CompletedByUser',
            'Completed By User',
            NULL,
            'nvarchar',
            200,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to update existing entity fields from schema (7 scoped entities) */

/* SQL text to set default column width where needed */
