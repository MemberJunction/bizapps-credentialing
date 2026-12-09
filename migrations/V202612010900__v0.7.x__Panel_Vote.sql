-- ============================================================
-- BizApps Credentialing: panel-vote extension point (v0.7.x)
--
-- Adds PanelVote table (one open vote per application via filtered unique index)
-- and ProgramVersion.PanelVoteThreshold ('Majority', 'Two Thirds', 'Unanimous').
-- System columns, foreign-key indexes, views and stored procedures are CodeGen's.
-- ============================================================

-- 1. PanelVote
CREATE TABLE ${flyway:defaultSchema}.[PanelVote] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_PanelVote] PRIMARY KEY CONSTRAINT [DF_PanelVote_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ProviderName] NVARCHAR(100) NOT NULL,
    [ExternalElectionID] NVARCHAR(100) NOT NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_PanelVote_Status] DEFAULT (N'Open'),
    [OpenedAt] DATETIMEOFFSET NOT NULL CONSTRAINT [DF_PanelVote_OpenedAt] DEFAULT (SYSDATETIMEOFFSET()),
    [RecordedAt] DATETIMEOFFSET NULL,
    CONSTRAINT [FK_PanelVote_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_PanelVote_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [CK_PanelVote_Status] CHECK ([Status] IN (N'Open', N'Passed', N'Failed', N'Tied', N'Void'))
);
GO

CREATE UNIQUE INDEX [UQ_PanelVote_OneOpenPerApplication]
    ON ${flyway:defaultSchema}.[PanelVote]([ApplicationID])
    WHERE [Status] = N'Open';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A panel vote opened through a registered BasePanelVoteProvider when an application enters Committee.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the panel vote record.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application being decided by this panel vote.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The credentialing subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Name of the registered BasePanelVoteProvider that opened the external election.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'ProviderName';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Identifier of the external election returned by the panel vote provider.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'ExternalElectionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Current status of the panel vote: Open, Passed, Failed, Tied, or Void.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the panel vote was opened.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'OpenedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the panel vote result or voiding was recorded, or NULL while Open.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'PanelVote',
    @level2type = N'COLUMN', @level2name = N'RecordedAt';
GO

-- 2. ProgramVersion.PanelVoteThreshold
ALTER TABLE ${flyway:defaultSchema}.[ProgramVersion] ADD
    [PanelVoteThreshold] NVARCHAR(20) NOT NULL CONSTRAINT [DF_ProgramVersion_PanelVoteThreshold] DEFAULT (N'Majority');
GO

ALTER TABLE ${flyway:defaultSchema}.[ProgramVersion]
    ADD CONSTRAINT [CK_ProgramVersion_PanelVoteThreshold] CHECK ([PanelVoteThreshold] IN (N'Majority', N'Two Thirds', N'Unanimous'));
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Approval threshold required when DecisionMode is Panel Vote: Majority, Two Thirds, or Unanimous.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersion',
    @level2type = N'COLUMN', @level2name = N'PanelVoteThreshold';
GO
