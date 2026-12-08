-- ============================================================
-- BizApps Credentialing: organization accreditation schema (v0.4.x)
--
-- Eleven new tables (ReviewTeam, SiteVisit, TeamReport, TeamReportFinding, ReportResponse,
-- ProgramOutcome, DecisionCondition, DecisionConditionStandard, ApplicationStandardScope,
-- DecisionScope, CredentialScope), additions to ReviewAssignment, ApplicationDocument, Decision,
-- Credential, CredentialStatusChange and ProgramVersion, and backfill of ProgramOutcome and
-- Decision.ProgramOutcomeID.
-- System columns, foreign-key indexes, views and stored procedures are CodeGen's.
-- ============================================================

-- 1. ReviewTeam
CREATE TABLE ${flyway:defaultSchema}.[ReviewTeam] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ReviewTeam] PRIMARY KEY CONSTRAINT [DF_ReviewTeam_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [Kind] NVARCHAR(20) NOT NULL,
    [Name] NVARCHAR(255) NOT NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_ReviewTeam_Status] DEFAULT (N'Active'),
    CONSTRAINT [FK_ReviewTeam_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_ReviewTeam_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [CK_ReviewTeam_Kind] CHECK ([Kind] IN (N'Desk Review', N'Site Visit', N'Oral Board')),
    CONSTRAINT [CK_ReviewTeam_Status] CHECK ([Status] IN (N'Active', N'Complete', N'Dissolved'))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A named team of reviewers assigned to an application for a desk review, site visit, or oral board.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the review team.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application this review team evaluates.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Kind of team: Desk Review, Site Visit, or Oral Board.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam',
    @level2type = N'COLUMN', @level2name = N'Kind';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display name of the review team.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam',
    @level2type = N'COLUMN', @level2name = N'Name';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Lifecycle state of the team: Active, Complete, or Dissolved.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewTeam',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

-- 2. Alters to ReviewAssignment
ALTER TABLE ${flyway:defaultSchema}.[ReviewAssignment] ADD
    [ReviewTeamID] UNIQUEIDENTIFIER NULL,
    [Role] NVARCHAR(20) NOT NULL CONSTRAINT [DF_ReviewAssignment_Role] DEFAULT (N'Member') CONSTRAINT [CK_ReviewAssignment_Role] CHECK ([Role] IN (N'Chair', N'Member', N'Observer', N'Trainee')),
    CONSTRAINT [FK_ReviewAssignment_ReviewTeam] FOREIGN KEY ([ReviewTeamID]) REFERENCES ${flyway:defaultSchema}.[ReviewTeam]([ID]);
GO

CREATE UNIQUE INDEX [UQ_ReviewAssignment_OneActiveChair]
    ON ${flyway:defaultSchema}.[ReviewAssignment]([ReviewTeamID])
    WHERE [Role] = N'Chair' AND [Status] <> N'Withdrawn' AND [ReviewTeamID] IS NOT NULL;
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional review team this assignment belongs to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewAssignment',
    @level2type = N'COLUMN', @level2name = N'ReviewTeamID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Reviewer role within a team: Chair, Member, Observer, or Trainee.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReviewAssignment',
    @level2type = N'COLUMN', @level2name = N'Role';
GO

-- 3. SiteVisit
CREATE TABLE ${flyway:defaultSchema}.[SiteVisit] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_SiteVisit] PRIMARY KEY CONSTRAINT [DF_SiteVisit_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ReviewTeamID] UNIQUEIDENTIFIER NOT NULL,
    [StartsAt] DATETIMEOFFSET NOT NULL,
    [EndsAt] DATETIMEOFFSET NOT NULL,
    [Format] NVARCHAR(20) NOT NULL,
    [Location] NVARCHAR(500) NULL,
    [Agenda] NVARCHAR(MAX) NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_SiteVisit_Status] DEFAULT (N'Planned'),
    [CompletedAt] DATETIMEOFFSET NULL,
    CONSTRAINT [FK_SiteVisit_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_SiteVisit_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_SiteVisit_ReviewTeam] FOREIGN KEY ([ReviewTeamID]) REFERENCES ${flyway:defaultSchema}.[ReviewTeam]([ID]),
    CONSTRAINT [CK_SiteVisit_Format] CHECK ([Format] IN (N'On Site', N'Virtual', N'Hybrid')),
    CONSTRAINT [CK_SiteVisit_Status] CHECK ([Status] IN (N'Planned', N'Confirmed', N'Completed', N'Cancelled')),
    CONSTRAINT [CK_SiteVisit_EndsAfterStarts] CHECK ([EndsAt] >= [StartsAt])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A scheduled site visit conducted by a Site Visit review team for an application.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the site visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application being visited.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The Site Visit review team conducting this visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'ReviewTeamID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Scheduled start timestamp of the site visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'StartsAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Scheduled end timestamp of the site visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'EndsAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Visit format: On Site, Virtual, or Hybrid.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'Format';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Physical address or meeting location details for the site visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'Location';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional itinerary or agenda for the site visit.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'Agenda';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Lifecycle status of the site visit: Planned, Confirmed, Completed, or Cancelled.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the site visit was marked Completed.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'SiteVisit',
    @level2type = N'COLUMN', @level2name = N'CompletedAt';
GO

-- 4. TeamReport
CREATE TABLE ${flyway:defaultSchema}.[TeamReport] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_TeamReport] PRIMARY KEY CONSTRAINT [DF_TeamReport_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ReviewTeamID] UNIQUEIDENTIFIER NOT NULL,
    [Body] NVARCHAR(MAX) NOT NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_TeamReport_Status] DEFAULT (N'Draft'),
    [SubmittedByUserID] UNIQUEIDENTIFIER NULL,
    [SubmittedAt] DATETIMEOFFSET NULL,
    [ReleasedByUserID] UNIQUEIDENTIFIER NULL,
    [ReleasedAt] DATETIMEOFFSET NULL,
    CONSTRAINT [FK_TeamReport_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_TeamReport_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_TeamReport_ReviewTeam] FOREIGN KEY ([ReviewTeamID]) REFERENCES ${flyway:defaultSchema}.[ReviewTeam]([ID]),
    CONSTRAINT [FK_TeamReport_SubmittedByUser] FOREIGN KEY ([SubmittedByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [FK_TeamReport_ReleasedByUser] FOREIGN KEY ([ReleasedByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [UQ_TeamReport_ReviewTeamID] UNIQUE ([ReviewTeamID]),
    CONSTRAINT [CK_TeamReport_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Released'))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Formal report authored by a review team chair and released by staff to the applicant.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the team report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application this team report covers.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The review team that authored this report (at most one report per team).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'ReviewTeamID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Narrative body of the team report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'Body';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Workflow state of the report: Draft, Submitted, or Released.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Team chair user who submitted the report, or NULL while Draft.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'SubmittedByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the chair submitted the report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'SubmittedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Staff user who released the report to the applicant, or NULL before release.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'ReleasedByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when staff released the report to the applicant.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReport',
    @level2type = N'COLUMN', @level2name = N'ReleasedAt';
GO

-- 5. TeamReportFinding
CREATE TABLE ${flyway:defaultSchema}.[TeamReportFinding] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_TeamReportFinding] PRIMARY KEY CONSTRAINT [DF_TeamReportFinding_ID] DEFAULT (NEWSEQUENTIALID()),
    [TeamReportID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [ReviewObservationID] UNIQUEIDENTIFIER NOT NULL,
    [Sequence] INT NOT NULL CONSTRAINT [DF_TeamReportFinding_Sequence] DEFAULT (0),
    CONSTRAINT [FK_TeamReportFinding_TeamReport] FOREIGN KEY ([TeamReportID]) REFERENCES ${flyway:defaultSchema}.[TeamReport]([ID]),
    CONSTRAINT [FK_TeamReportFinding_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_TeamReportFinding_ReviewObservation] FOREIGN KEY ([ReviewObservationID]) REFERENCES ${flyway:defaultSchema}.[ReviewObservation]([ID]),
    CONSTRAINT [UQ_TeamReportFinding_TeamReportID_ReviewObservationID] UNIQUE ([TeamReportID], [ReviewObservationID])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'An ordered review observation selected for inclusion in a team report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReportFinding';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the team report finding link.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReportFinding',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The team report that includes this observation.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReportFinding',
    @level2type = N'COLUMN', @level2name = N'TeamReportID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the team report, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReportFinding',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The review observation included in the report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReportFinding',
    @level2type = N'COLUMN', @level2name = N'ReviewObservationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display order of this finding within the report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'TeamReportFinding',
    @level2type = N'COLUMN', @level2name = N'Sequence';
GO

-- 6. ReportResponse
CREATE TABLE ${flyway:defaultSchema}.[ReportResponse] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ReportResponse] PRIMARY KEY CONSTRAINT [DF_ReportResponse_ID] DEFAULT (NEWSEQUENTIALID()),
    [TeamReportID] UNIQUEIDENTIFIER NOT NULL,
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [Body] NVARCHAR(MAX) NOT NULL,
    [SubmittedByUserID] UNIQUEIDENTIFIER NOT NULL,
    [SubmittedAt] DATETIMEOFFSET NOT NULL,
    CONSTRAINT [FK_ReportResponse_TeamReport] FOREIGN KEY ([TeamReportID]) REFERENCES ${flyway:defaultSchema}.[TeamReport]([ID]),
    CONSTRAINT [FK_ReportResponse_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_ReportResponse_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_ReportResponse_SubmittedByUser] FOREIGN KEY ([SubmittedByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [UQ_ReportResponse_TeamReportID] UNIQUE ([TeamReportID])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'An applicant''s written response to a released team report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the report response.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The released team report this response answers.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'TeamReportID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The application the report and response belong to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Text of the applicant''s response to the team report.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'Body';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Applicant user who submitted this response.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'SubmittedByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the response was submitted.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ReportResponse',
    @level2type = N'COLUMN', @level2name = N'SubmittedAt';
GO

-- 7. Alter ApplicationDocument
ALTER TABLE ${flyway:defaultSchema}.[ApplicationDocument] ADD
    [ReportResponseID] UNIQUEIDENTIFIER NULL,
    CONSTRAINT [FK_ApplicationDocument_ReportResponse] FOREIGN KEY ([ReportResponseID]) REFERENCES ${flyway:defaultSchema}.[ReportResponse]([ID]);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The report response that froze this document link, or NULL when frozen at initial submission.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationDocument',
    @level2type = N'COLUMN', @level2name = N'ReportResponseID';
GO

-- 8. ProgramOutcome
CREATE TABLE ${flyway:defaultSchema}.[ProgramOutcome] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ProgramOutcome] PRIMARY KEY CONSTRAINT [DF_ProgramOutcome_ID] DEFAULT (NEWSEQUENTIALID()),
    [ProgramID] UNIQUEIDENTIFIER NOT NULL,
    [Code] NVARCHAR(50) NOT NULL,
    [Label] NVARCHAR(100) NOT NULL,
    [Disposition] NVARCHAR(20) NOT NULL,
    [Standing] NVARCHAR(20) NULL,
    [RequiresConditions] BIT NOT NULL CONSTRAINT [DF_ProgramOutcome_RequiresConditions] DEFAULT (0),
    [Sequence] INT NOT NULL CONSTRAINT [DF_ProgramOutcome_Sequence] DEFAULT (0),
    [IsActive] BIT NOT NULL CONSTRAINT [DF_ProgramOutcome_IsActive] DEFAULT (1),
    CONSTRAINT [FK_ProgramOutcome_Program] FOREIGN KEY ([ProgramID]) REFERENCES ${flyway:defaultSchema}.[Program]([ID]),
    CONSTRAINT [UQ_ProgramOutcome_ProgramID_Code] UNIQUE ([ProgramID], [Code]),
    CONSTRAINT [CK_ProgramOutcome_Disposition] CHECK ([Disposition] IN (N'Approved', N'Deferred', N'Denied')),
    CONSTRAINT [CK_ProgramOutcome_Standing] CHECK ([Standing] IN (N'Full', N'Conditional', N'Probation')),
    CONSTRAINT [CK_ProgramOutcome_StandingApproved] CHECK ([Standing] IS NULL OR [Disposition] = N'Approved')
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A program-specific decision outcome vocabulary entry mapping display label to disposition and credential standing.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the program outcome.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The program that defines this outcome option.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'ProgramID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Stable program-unique outcome code.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'Code';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Human-readable label shown to staff, committees, and applicants.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'Label';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Underlying decision disposition: Approved, Deferred, or Denied.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'Disposition';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Credential standing conferred when Approved (Full, Conditional, or Probation), or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'Standing';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether a decision using this outcome must specify at least one condition before leaving Draft.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'RequiresConditions';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display ordering within the program''s outcome list.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'Sequence';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether this outcome option is active for new decisions.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramOutcome',
    @level2type = N'COLUMN', @level2name = N'IsActive';
GO

-- 9. Alter Decision
ALTER TABLE ${flyway:defaultSchema}.[Decision] ADD
    [ProgramOutcomeID] UNIQUEIDENTIFIER NULL,
    CONSTRAINT [FK_Decision_ProgramOutcome] FOREIGN KEY ([ProgramOutcomeID]) REFERENCES ${flyway:defaultSchema}.[ProgramOutcome]([ID]);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Program outcome chosen for this decision, supplying its wording and credential standing.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Decision',
    @level2type = N'COLUMN', @level2name = N'ProgramOutcomeID';
GO

-- 10. Alter Credential
ALTER TABLE ${flyway:defaultSchema}.[Credential] ADD
    [Standing] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Credential_Standing] DEFAULT (N'Full') CONSTRAINT [CK_Credential_Standing] CHECK ([Standing] IN (N'Full', N'Conditional', N'Probation'));
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Current accreditation standing of the credential: Full, Conditional, or Probation.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'Credential',
    @level2type = N'COLUMN', @level2name = N'Standing';
GO

-- 11. Alter CredentialStatusChange
ALTER TABLE ${flyway:defaultSchema}.[CredentialStatusChange] ADD
    [ChangeKind] NVARCHAR(20) NOT NULL CONSTRAINT [DF_CredentialStatusChange_ChangeKind] DEFAULT (N'Status') CONSTRAINT [CK_CredentialStatusChange_ChangeKind] CHECK ([ChangeKind] IN (N'Status', N'Standing'));
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether this audit entry records a lifecycle Status change or a Standing change.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialStatusChange',
    @level2type = N'COLUMN', @level2name = N'ChangeKind';
GO

-- 12. DecisionCondition
CREATE TABLE ${flyway:defaultSchema}.[DecisionCondition] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_DecisionCondition] PRIMARY KEY CONSTRAINT [DF_DecisionCondition_ID] DEFAULT (NEWSEQUENTIALID()),
    [DecisionID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [Sequence] INT NOT NULL CONSTRAINT [DF_DecisionCondition_Sequence] DEFAULT (0),
    [Body] NVARCHAR(MAX) NOT NULL,
    [DueOn] DATE NOT NULL,
    [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_DecisionCondition_Status] DEFAULT (N'Open'),
    [MonitoringApplicationID] UNIQUEIDENTIFIER NULL,
    [ResolvedByUserID] UNIQUEIDENTIFIER NULL,
    [ResolvedAt] DATETIMEOFFSET NULL,
    [ResolutionNote] NVARCHAR(MAX) NULL,
    CONSTRAINT [FK_DecisionCondition_Decision] FOREIGN KEY ([DecisionID]) REFERENCES ${flyway:defaultSchema}.[Decision]([ID]),
    CONSTRAINT [FK_DecisionCondition_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_DecisionCondition_MonitoringApplication] FOREIGN KEY ([MonitoringApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_DecisionCondition_ResolvedByUser] FOREIGN KEY ([ResolvedByUserID]) REFERENCES [${mjSchema}].[User]([ID]),
    CONSTRAINT [CK_DecisionCondition_Status] CHECK ([Status] IN (N'Open', N'Submitted', N'Met', N'Not Met', N'Waived'))
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A structured condition attached to a decision, with due date and monitoring resolution state.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the decision condition.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The decision this condition belongs to.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'DecisionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the decision, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display ordering within the decision.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'Sequence';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Text of the condition the subject must satisfy.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'Body';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Calendar date by which the condition is due.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'DueOn';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Fulfillment status: Open, Submitted, Met, Not Met, or Waived.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Live or completed Monitoring Report follow-up application addressing this condition, or NULL.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'MonitoringApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Staff user who resolved or waived this condition, or NULL while unresolved.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'ResolvedByUserID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Timestamp when the condition was resolved or waived.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'ResolvedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Optional staff explanation recorded when resolving or waiving the condition.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionCondition',
    @level2type = N'COLUMN', @level2name = N'ResolutionNote';
GO

-- 13. DecisionConditionStandard
CREATE TABLE ${flyway:defaultSchema}.[DecisionConditionStandard] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_DecisionConditionStandard] PRIMARY KEY CONSTRAINT [DF_DecisionConditionStandard_ID] DEFAULT (NEWSEQUENTIALID()),
    [DecisionConditionID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [StandardLineageKey] NVARCHAR(100) NOT NULL,
    CONSTRAINT [FK_DecisionConditionStandard_DecisionCondition] FOREIGN KEY ([DecisionConditionID]) REFERENCES ${flyway:defaultSchema}.[DecisionCondition]([ID]),
    CONSTRAINT [FK_DecisionConditionStandard_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [UQ_DecisionConditionStandard_DecisionConditionID_StandardLineageKey] UNIQUE ([DecisionConditionID], [StandardLineageKey])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Links a decision condition to a standard lineage key used to scope monitoring follow-up applications.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionConditionStandard';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the condition standard link.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionConditionStandard',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The decision condition that references this standard lineage.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionConditionStandard',
    @level2type = N'COLUMN', @level2name = N'DecisionConditionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the decision condition, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionConditionStandard',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Stable lineage key of the standard to include in a monitoring follow-up.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionConditionStandard',
    @level2type = N'COLUMN', @level2name = N'StandardLineageKey';
GO

-- 14. ApplicationStandardScope
CREATE TABLE ${flyway:defaultSchema}.[ApplicationStandardScope] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ApplicationStandardScope] PRIMARY KEY CONSTRAINT [DF_ApplicationStandardScope_ID] DEFAULT (NEWSEQUENTIALID()),
    [ApplicationID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [StandardID] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [FK_ApplicationStandardScope_Application] FOREIGN KEY ([ApplicationID]) REFERENCES ${flyway:defaultSchema}.[Application]([ID]),
    CONSTRAINT [FK_ApplicationStandardScope_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_ApplicationStandardScope_Standard] FOREIGN KEY ([StandardID]) REFERENCES ${flyway:defaultSchema}.[Standard]([ID]),
    CONSTRAINT [UQ_ApplicationStandardScope_ApplicationID_StandardID] UNIQUE ([ApplicationID], [StandardID])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Subset of a version''s standards included in a follow-up application.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationStandardScope';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the application standard scope entry.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationStandardScope',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The follow-up application whose scope includes this standard.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationStandardScope',
    @level2type = N'COLUMN', @level2name = N'ApplicationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the application, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationStandardScope',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The version standard included in this follow-up application.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ApplicationStandardScope',
    @level2type = N'COLUMN', @level2name = N'StandardID';
GO

-- 15. Alter ProgramVersion
ALTER TABLE ${flyway:defaultSchema}.[ProgramVersion] ADD
    [FollowUpRequiresCommittee] BIT NOT NULL CONSTRAINT [DF_ProgramVersion_FollowUpRequiresCommittee] DEFAULT (0);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Whether follow-up applications on this version route through Committee instead of direct staff resolution.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'ProgramVersion',
    @level2type = N'COLUMN', @level2name = N'FollowUpRequiresCommittee';
GO

-- 16. DecisionScope
CREATE TABLE ${flyway:defaultSchema}.[DecisionScope] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_DecisionScope] PRIMARY KEY CONSTRAINT [DF_DecisionScope_ID] DEFAULT (NEWSEQUENTIALID()),
    [DecisionID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [OrganizationID] UNIQUEIDENTIFIER NOT NULL,
    [Label] NVARCHAR(255) NOT NULL,
    CONSTRAINT [FK_DecisionScope_Decision] FOREIGN KEY ([DecisionID]) REFERENCES ${flyway:defaultSchema}.[Decision]([ID]),
    CONSTRAINT [FK_DecisionScope_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_DecisionScope_Organization] FOREIGN KEY ([OrganizationID]) REFERENCES [__mj_BizAppsCommon].[Organization]([ID]),
    CONSTRAINT [UQ_DecisionScope_DecisionID_OrganizationID] UNIQUE ([DecisionID], [OrganizationID])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A site or child organization selected on a decision as covered by the accreditation.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionScope';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the decision scope entry.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionScope',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The decision that covers this organization site.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionScope',
    @level2type = N'COLUMN', @level2name = N'DecisionID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject of the decision, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionScope',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The BizApps Common organization representing the covered site.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionScope',
    @level2type = N'COLUMN', @level2name = N'OrganizationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Snapshot display label of the covered site at decision time.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'DecisionScope',
    @level2type = N'COLUMN', @level2name = N'Label';
GO

-- 17. CredentialScope
CREATE TABLE ${flyway:defaultSchema}.[CredentialScope] (
    [ID] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_CredentialScope] PRIMARY KEY CONSTRAINT [DF_CredentialScope_ID] DEFAULT (NEWSEQUENTIALID()),
    [CredentialID] UNIQUEIDENTIFIER NOT NULL,
    [SubjectID] UNIQUEIDENTIFIER NOT NULL,
    [OrganizationID] UNIQUEIDENTIFIER NOT NULL,
    [Label] NVARCHAR(255) NOT NULL,
    [RemovedOn] DATE NULL,
    CONSTRAINT [FK_CredentialScope_Credential] FOREIGN KEY ([CredentialID]) REFERENCES ${flyway:defaultSchema}.[Credential]([ID]),
    CONSTRAINT [FK_CredentialScope_Subject] FOREIGN KEY ([SubjectID]) REFERENCES ${flyway:defaultSchema}.[Subject]([ID]),
    CONSTRAINT [FK_CredentialScope_Organization] FOREIGN KEY ([OrganizationID]) REFERENCES [__mj_BizAppsCommon].[Organization]([ID]),
    CONSTRAINT [UQ_CredentialScope_CredentialID_OrganizationID] UNIQUE ([CredentialID], [OrganizationID])
);
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'A site or child organization covered by an issued credential.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Unique identifier for the credential scope entry.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope',
    @level2type = N'COLUMN', @level2name = N'ID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The credential covering this organization site.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope',
    @level2type = N'COLUMN', @level2name = N'CredentialID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The subject holding the credential, server-set.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope',
    @level2type = N'COLUMN', @level2name = N'SubjectID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'The BizApps Common organization representing the covered site.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope',
    @level2type = N'COLUMN', @level2name = N'OrganizationID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Display label of the covered site copied at issuance.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope',
    @level2type = N'COLUMN', @level2name = N'Label';
GO

EXEC sp_addextendedproperty @name = N'MS_Description', @value = N'Date the site was removed from credential scope, or NULL while covered.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}',
    @level1type = N'TABLE',  @level1name = N'CredentialScope',
    @level2type = N'COLUMN', @level2name = N'RemovedOn';
GO

-- 18. Backfill ProgramOutcome rows for every existing program (five for Accreditation, three otherwise)
INSERT INTO ${flyway:defaultSchema}.[ProgramOutcome] ([ProgramID], [Code], [Label], [Disposition], [Standing], [RequiresConditions], [Sequence], [IsActive])
SELECT p.[ID], v.[Code], v.[Label], v.[Disposition], v.[Standing], v.[RequiresConditions], v.[Sequence], 1
FROM ${flyway:defaultSchema}.[Program] p
CROSS APPLY (VALUES
    (N'accredited',                 N'Accredited',                 N'Approved', N'Full',        CAST(0 AS BIT), 1),
    (N'accredited-with-conditions', N'Accredited with conditions', N'Approved', N'Conditional', CAST(1 AS BIT), 2),
    (N'probation',                  N'Accredited on probation',    N'Approved', N'Probation',   CAST(1 AS BIT), 3),
    (N'deferred',                   N'Deferred',                   N'Deferred', NULL,           CAST(0 AS BIT), 4),
    (N'denied',                     N'Denied',                     N'Denied',   NULL,           CAST(0 AS BIT), 5)
) v([Code], [Label], [Disposition], [Standing], [RequiresConditions], [Sequence])
WHERE p.[ProgramType] = N'Accreditation';

INSERT INTO ${flyway:defaultSchema}.[ProgramOutcome] ([ProgramID], [Code], [Label], [Disposition], [Standing], [RequiresConditions], [Sequence], [IsActive])
SELECT p.[ID], v.[Code], v.[Label], v.[Disposition], NULL, CAST(0 AS BIT), v.[Sequence], 1
FROM ${flyway:defaultSchema}.[Program] p
CROSS APPLY (VALUES
    (
        N'approved',
        CASE p.[ProgramType]
            WHEN N'Certification' THEN N'Certified'
            WHEN N'Recognition'   THEN N'Recognized'
            WHEN N'License'       THEN N'Licensed'
        END,
        N'Approved',
        1
    ),
    (N'deferred', N'Deferred', N'Deferred', 2),
    (N'denied',   N'Denied',   N'Denied',   3)
) v([Code], [Label], [Disposition], [Sequence])
WHERE p.[ProgramType] <> N'Accreditation';

-- 19. Backfill Decision.ProgramOutcomeID to the plain default outcome matching Decision.Outcome
UPDATE d
SET d.[ProgramOutcomeID] = po.[ID]
FROM ${flyway:defaultSchema}.[Decision] d
INNER JOIN ${flyway:defaultSchema}.[Application] a ON a.[ID] = d.[ApplicationID]
INNER JOIN ${flyway:defaultSchema}.[ProgramVersion] pv ON pv.[ID] = a.[ProgramVersionID]
INNER JOIN ${flyway:defaultSchema}.[Program] p ON p.[ID] = pv.[ProgramID]
INNER JOIN ${flyway:defaultSchema}.[ProgramOutcome] po ON po.[ProgramID] = p.[ID]
    AND po.[Code] = CASE d.[Outcome]
        WHEN N'Approved' THEN CASE WHEN p.[ProgramType] = N'Accreditation' THEN N'accredited' ELSE N'approved' END
        WHEN N'Deferred' THEN N'deferred'
        WHEN N'Denied' THEN N'denied'
    END
WHERE d.[Outcome] IS NOT NULL;
GO



















































/* ============================================================================================
   ==== CODEGEN OUTPUT — DO NOT EDIT BELOW THIS LINE ====
   Generated by MemberJunction CodeGen (includeSchemas: ['__mj_BizAppsCredentialing']).
   Contains entity/field/relationship metadata, system columns, FK indexes, base views,
   and CRUD stored procedures.
   ============================================================================================ */

/* SQL generated to create new entity MJ_BizApps_Credentialing: Team Report Findings */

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
         '513dab70-8c52-43cd-9a6d-e66175ecc64b',
         'MJ_BizApps_Credentialing: Team Report Findings',
         'Team Report Findings',
         'An ordered review observation selected for inclusion in a team report.',
         NULL,
         'TeamReportFinding',
         'vwTeamReportFindings',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Team Report Findings to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '513dab70-8c52-43cd-9a6d-e66175ecc64b', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Team Report Findings for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('513dab70-8c52-43cd-9a6d-e66175ecc64b' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('513dab70-8c52-43cd-9a6d-e66175ecc64b' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Team Report Findings for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('513dab70-8c52-43cd-9a6d-e66175ecc64b' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('513dab70-8c52-43cd-9a6d-e66175ecc64b' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Report Responses */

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
         '39e3e435-9717-4f92-b945-8adad5ab73b1',
         'MJ_BizApps_Credentialing: Report Responses',
         'Report Responses',
         'An applicant''s written response to a released team report.',
         NULL,
         'ReportResponse',
         'vwReportResponses',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Report Responses to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '39e3e435-9717-4f92-b945-8adad5ab73b1', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Report Responses for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('39e3e435-9717-4f92-b945-8adad5ab73b1' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('39e3e435-9717-4f92-b945-8adad5ab73b1' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Report Responses for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('39e3e435-9717-4f92-b945-8adad5ab73b1' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('39e3e435-9717-4f92-b945-8adad5ab73b1' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Program Outcomes */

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
         '17172aed-f1aa-49ff-a96f-07b1fb7eec31',
         'MJ_BizApps_Credentialing: Program Outcomes',
         'Program Outcomes',
         'A program-specific decision outcome vocabulary entry mapping display label to disposition and credential standing.',
         NULL,
         'ProgramOutcome',
         'vwProgramOutcomes',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Program Outcomes to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '17172aed-f1aa-49ff-a96f-07b1fb7eec31', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Program Outcomes for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('17172aed-f1aa-49ff-a96f-07b1fb7eec31' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('17172aed-f1aa-49ff-a96f-07b1fb7eec31' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Program Outcomes for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('17172aed-f1aa-49ff-a96f-07b1fb7eec31' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('17172aed-f1aa-49ff-a96f-07b1fb7eec31' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Decision Conditions */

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
         'b2ec1070-7a0e-44ed-86bb-a8926da42bd4',
         'MJ_BizApps_Credentialing: Decision Conditions',
         'Decision Conditions',
         'A structured condition attached to a decision, with due date and monitoring resolution state.',
         NULL,
         'DecisionCondition',
         'vwDecisionConditions',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Decision Conditions to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', 'b2ec1070-7a0e-44ed-86bb-a8926da42bd4', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Decision Conditions for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('b2ec1070-7a0e-44ed-86bb-a8926da42bd4' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('b2ec1070-7a0e-44ed-86bb-a8926da42bd4' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Decision Conditions for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('b2ec1070-7a0e-44ed-86bb-a8926da42bd4' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('b2ec1070-7a0e-44ed-86bb-a8926da42bd4' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Decision Condition Standards */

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
         '1b1dd5ac-979e-4e57-93a8-c491ac4ac96b',
         'MJ_BizApps_Credentialing: Decision Condition Standards',
         'Decision Condition Standards',
         'Links a decision condition to a standard lineage key used to scope monitoring follow-up applications.',
         NULL,
         'DecisionConditionStandard',
         'vwDecisionConditionStandards',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Decision Condition Standards to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '1b1dd5ac-979e-4e57-93a8-c491ac4ac96b', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Decision Condition Standards for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('1b1dd5ac-979e-4e57-93a8-c491ac4ac96b' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('1b1dd5ac-979e-4e57-93a8-c491ac4ac96b' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Decision Condition Standards for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('1b1dd5ac-979e-4e57-93a8-c491ac4ac96b' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('1b1dd5ac-979e-4e57-93a8-c491ac4ac96b' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Application Standard Scopes */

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
         'dc494920-bad2-4603-ab85-880e145ebae1',
         'MJ_BizApps_Credentialing: Application Standard Scopes',
         'Application Standard Scopes',
         'Subset of a version''s standards included in a follow-up application.',
         NULL,
         'ApplicationStandardScope',
         'vwApplicationStandardScopes',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Application Standard Scopes to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', 'dc494920-bad2-4603-ab85-880e145ebae1', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Application Standard Scopes for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('dc494920-bad2-4603-ab85-880e145ebae1' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('dc494920-bad2-4603-ab85-880e145ebae1' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Application Standard Scopes for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('dc494920-bad2-4603-ab85-880e145ebae1' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('dc494920-bad2-4603-ab85-880e145ebae1' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Decision Scopes */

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
         '9a014981-385c-416b-a7ea-8467352036df',
         'MJ_BizApps_Credentialing: Decision Scopes',
         'Decision Scopes',
         'A site or child organization selected on a decision as covered by the accreditation.',
         NULL,
         'DecisionScope',
         'vwDecisionScopes',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Decision Scopes to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '9a014981-385c-416b-a7ea-8467352036df', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Decision Scopes for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('9a014981-385c-416b-a7ea-8467352036df' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('9a014981-385c-416b-a7ea-8467352036df' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Decision Scopes for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('9a014981-385c-416b-a7ea-8467352036df' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('9a014981-385c-416b-a7ea-8467352036df' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Credential Scopes */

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
         '71b98a0d-502c-4d6d-950e-73f3e0c1f1d3',
         'MJ_BizApps_Credentialing: Credential Scopes',
         'Credential Scopes',
         'A site or child organization covered by an issued credential.',
         NULL,
         'CredentialScope',
         'vwCredentialScopes',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Credential Scopes to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '71b98a0d-502c-4d6d-950e-73f3e0c1f1d3', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Credential Scopes for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('71b98a0d-502c-4d6d-950e-73f3e0c1f1d3' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('71b98a0d-502c-4d6d-950e-73f3e0c1f1d3' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Credential Scopes for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('71b98a0d-502c-4d6d-950e-73f3e0c1f1d3' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('71b98a0d-502c-4d6d-950e-73f3e0c1f1d3' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Review Teams */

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
         '42fc18d4-3ad0-4116-8524-cb22e6cc0d1a',
         'MJ_BizApps_Credentialing: Review Teams',
         'Review Teams',
         'A named team of reviewers assigned to an application for a desk review, site visit, or oral board.',
         NULL,
         'ReviewTeam',
         'vwReviewTeams',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Review Teams to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '42fc18d4-3ad0-4116-8524-cb22e6cc0d1a', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Review Teams for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('42fc18d4-3ad0-4116-8524-cb22e6cc0d1a' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('42fc18d4-3ad0-4116-8524-cb22e6cc0d1a' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Review Teams for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('42fc18d4-3ad0-4116-8524-cb22e6cc0d1a' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('42fc18d4-3ad0-4116-8524-cb22e6cc0d1a' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Site Visits */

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
         '3fa67dcc-fe48-4341-9c9b-edfb7eb081aa',
         'MJ_BizApps_Credentialing: Site Visits',
         'Site Visits',
         'A scheduled site visit conducted by a Site Visit review team for an application.',
         NULL,
         'SiteVisit',
         'vwSiteVisits',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Site Visits to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '3fa67dcc-fe48-4341-9c9b-edfb7eb081aa', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Site Visits for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('3fa67dcc-fe48-4341-9c9b-edfb7eb081aa' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('3fa67dcc-fe48-4341-9c9b-edfb7eb081aa' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Site Visits for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('3fa67dcc-fe48-4341-9c9b-edfb7eb081aa' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('3fa67dcc-fe48-4341-9c9b-edfb7eb081aa' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Credentialing: Team Reports */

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
         '2b59d830-65ad-465b-9cea-511ac2e9f51b',
         'MJ_BizApps_Credentialing: Team Reports',
         'Team Reports',
         'Formal report authored by a review team chair and released by staff to the applicant.',
         NULL,
         'TeamReport',
         'vwTeamReports',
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

/* SQL generated to add entity MJ_BizApps_Credentialing: Team Reports to application ID: '033B686A-9C78-434B-9BE9-8CC7798AD299' */
INSERT INTO [${mjSchema}].[ApplicationEntity]
                                    ([ApplicationID], [EntityID], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt]) VALUES
                                    ('033B686A-9C78-434B-9BE9-8CC7798AD299', '2b59d830-65ad-465b-9cea-511ac2e9f51b', (SELECT COALESCE(MAX([Sequence]),0)+1 FROM [${mjSchema}].[ApplicationEntity] WHERE [ApplicationID] = '033B686A-9C78-434B-9BE9-8CC7798AD299'), GETUTCDATE(), GETUTCDATE());

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Team Reports for role Developer */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('2b59d830-65ad-465b-9cea-511ac2e9f51b' AS uniqueidentifier), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('2b59d830-65ad-465b-9cea-511ac2e9f51b' AS uniqueidentifier) AND [RoleID] = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Credentialing: Team Reports for role Integration */
INSERT INTO [${mjSchema}].[EntityPermission]
                ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [__mj_CreatedAt], [__mj_UpdatedAt])
              SELECT CAST('2b59d830-65ad-465b-9cea-511ac2e9f51b' AS uniqueidentifier), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier), 'Allow', 1, 1, 1, 1, GETUTCDATE(), GETUTCDATE()
              WHERE NOT EXISTS (
                SELECT 1 FROM [${mjSchema}].[EntityPermission]
                WHERE [EntityID] = CAST('2b59d830-65ad-465b-9cea-511ac2e9f51b' AS uniqueidentifier) AND [RoleID] = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS uniqueidentifier) AND [Type] = 'Allow'
              );

/* SQL text to update existing entities from schema */

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
ALTER TABLE [${flyway:defaultSchema}].[ProgramOutcome] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
UPDATE [${flyway:defaultSchema}].[ProgramOutcome] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
ALTER TABLE [${flyway:defaultSchema}].[ProgramOutcome] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
ALTER TABLE [${flyway:defaultSchema}].[ProgramOutcome] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ProgramOutcome___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
ALTER TABLE [${flyway:defaultSchema}].[ProgramOutcome] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
UPDATE [${flyway:defaultSchema}].[ProgramOutcome] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
ALTER TABLE [${flyway:defaultSchema}].[ProgramOutcome] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ProgramOutcome */
ALTER TABLE [${flyway:defaultSchema}].[ProgramOutcome] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ProgramOutcome___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReport */
ALTER TABLE [${flyway:defaultSchema}].[TeamReport] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReport */
UPDATE [${flyway:defaultSchema}].[TeamReport] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReport */
ALTER TABLE [${flyway:defaultSchema}].[TeamReport] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReport */
ALTER TABLE [${flyway:defaultSchema}].[TeamReport] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_TeamReport___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReport */
ALTER TABLE [${flyway:defaultSchema}].[TeamReport] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReport */
UPDATE [${flyway:defaultSchema}].[TeamReport] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReport */
ALTER TABLE [${flyway:defaultSchema}].[TeamReport] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReport */
ALTER TABLE [${flyway:defaultSchema}].[TeamReport] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_TeamReport___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.CredentialScope */
ALTER TABLE [${flyway:defaultSchema}].[CredentialScope] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.CredentialScope */
UPDATE [${flyway:defaultSchema}].[CredentialScope] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.CredentialScope */
ALTER TABLE [${flyway:defaultSchema}].[CredentialScope] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.CredentialScope */
ALTER TABLE [${flyway:defaultSchema}].[CredentialScope] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_CredentialScope___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.CredentialScope */
ALTER TABLE [${flyway:defaultSchema}].[CredentialScope] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.CredentialScope */
UPDATE [${flyway:defaultSchema}].[CredentialScope] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.CredentialScope */
ALTER TABLE [${flyway:defaultSchema}].[CredentialScope] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.CredentialScope */
ALTER TABLE [${flyway:defaultSchema}].[CredentialScope] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_CredentialScope___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionScope */
ALTER TABLE [${flyway:defaultSchema}].[DecisionScope] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionScope */
UPDATE [${flyway:defaultSchema}].[DecisionScope] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionScope */
ALTER TABLE [${flyway:defaultSchema}].[DecisionScope] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionScope */
ALTER TABLE [${flyway:defaultSchema}].[DecisionScope] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_DecisionScope___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionScope */
ALTER TABLE [${flyway:defaultSchema}].[DecisionScope] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionScope */
UPDATE [${flyway:defaultSchema}].[DecisionScope] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionScope */
ALTER TABLE [${flyway:defaultSchema}].[DecisionScope] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionScope */
ALTER TABLE [${flyway:defaultSchema}].[DecisionScope] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_DecisionScope___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationStandardScope] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
UPDATE [${flyway:defaultSchema}].[ApplicationStandardScope] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationStandardScope] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationStandardScope] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ApplicationStandardScope___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationStandardScope] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
UPDATE [${flyway:defaultSchema}].[ApplicationStandardScope] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationStandardScope] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ApplicationStandardScope */
ALTER TABLE [${flyway:defaultSchema}].[ApplicationStandardScope] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ApplicationStandardScope___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReportResponse */
ALTER TABLE [${flyway:defaultSchema}].[ReportResponse] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReportResponse */
UPDATE [${flyway:defaultSchema}].[ReportResponse] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReportResponse */
ALTER TABLE [${flyway:defaultSchema}].[ReportResponse] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReportResponse */
ALTER TABLE [${flyway:defaultSchema}].[ReportResponse] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ReportResponse___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReportResponse */
ALTER TABLE [${flyway:defaultSchema}].[ReportResponse] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReportResponse */
UPDATE [${flyway:defaultSchema}].[ReportResponse] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReportResponse */
ALTER TABLE [${flyway:defaultSchema}].[ReportResponse] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReportResponse */
ALTER TABLE [${flyway:defaultSchema}].[ReportResponse] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ReportResponse___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
ALTER TABLE [${flyway:defaultSchema}].[DecisionCondition] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
UPDATE [${flyway:defaultSchema}].[DecisionCondition] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
ALTER TABLE [${flyway:defaultSchema}].[DecisionCondition] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
ALTER TABLE [${flyway:defaultSchema}].[DecisionCondition] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_DecisionCondition___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
ALTER TABLE [${flyway:defaultSchema}].[DecisionCondition] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
UPDATE [${flyway:defaultSchema}].[DecisionCondition] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
ALTER TABLE [${flyway:defaultSchema}].[DecisionCondition] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionCondition */
ALTER TABLE [${flyway:defaultSchema}].[DecisionCondition] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_DecisionCondition___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
ALTER TABLE [${flyway:defaultSchema}].[DecisionConditionStandard] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
UPDATE [${flyway:defaultSchema}].[DecisionConditionStandard] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
ALTER TABLE [${flyway:defaultSchema}].[DecisionConditionStandard] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
ALTER TABLE [${flyway:defaultSchema}].[DecisionConditionStandard] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_DecisionConditionStandard___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
ALTER TABLE [${flyway:defaultSchema}].[DecisionConditionStandard] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
UPDATE [${flyway:defaultSchema}].[DecisionConditionStandard] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
ALTER TABLE [${flyway:defaultSchema}].[DecisionConditionStandard] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.DecisionConditionStandard */
ALTER TABLE [${flyway:defaultSchema}].[DecisionConditionStandard] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_DecisionConditionStandard___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
UPDATE [${flyway:defaultSchema}].[ReviewTeam] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ReviewTeam___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
UPDATE [${flyway:defaultSchema}].[ReviewTeam] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.ReviewTeam */
ALTER TABLE [${flyway:defaultSchema}].[ReviewTeam] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_ReviewTeam___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
ALTER TABLE [${flyway:defaultSchema}].[TeamReportFinding] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
UPDATE [${flyway:defaultSchema}].[TeamReportFinding] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
ALTER TABLE [${flyway:defaultSchema}].[TeamReportFinding] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
ALTER TABLE [${flyway:defaultSchema}].[TeamReportFinding] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_TeamReportFinding___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
ALTER TABLE [${flyway:defaultSchema}].[TeamReportFinding] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
UPDATE [${flyway:defaultSchema}].[TeamReportFinding] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
ALTER TABLE [${flyway:defaultSchema}].[TeamReportFinding] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.TeamReportFinding */
ALTER TABLE [${flyway:defaultSchema}].[TeamReportFinding] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_TeamReportFinding___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisit */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisit] ADD [__mj_CreatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisit */
UPDATE [${flyway:defaultSchema}].[SiteVisit] SET [__mj_CreatedAt] = GETUTCDATE() WHERE [__mj_CreatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisit */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisit] ALTER COLUMN [__mj_CreatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_CreatedAt to entity ${flyway:defaultSchema}.SiteVisit */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisit] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_SiteVisit___mj_CreatedAt] DEFAULT GETUTCDATE() FOR [__mj_CreatedAt];
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisit */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisit] ADD [__mj_UpdatedAt] DATETIMEOFFSET NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisit */
UPDATE [${flyway:defaultSchema}].[SiteVisit] SET [__mj_UpdatedAt] = GETUTCDATE() WHERE [__mj_UpdatedAt] IS NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisit */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisit] ALTER COLUMN [__mj_UpdatedAt] DATETIMEOFFSET NOT NULL;
GO

/* SQL text to add special date field __mj_UpdatedAt to entity ${flyway:defaultSchema}.SiteVisit */
ALTER TABLE [${flyway:defaultSchema}].[SiteVisit] ADD CONSTRAINT [DF___mj_BizAppsCredentialing_SiteVisit___mj_UpdatedAt] DEFAULT GETUTCDATE() FOR [__mj_UpdatedAt];
GO

/* SQL text to insert 107 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7b8b86b2-51a7-4eed-904f-8f4ff9d401b5' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'ID')) BEGIN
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
            '7b8b86b2-51a7-4eed-904f-8f4ff9d401b5',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'ID',
            'ID',
            'Unique identifier for the program outcome.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2cb48a96-6e91-4d22-9f83-d9796fa504f6' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'ProgramID')) BEGIN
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
            '2cb48a96-6e91-4d22-9f83-d9796fa504f6',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'ProgramID',
            'Program ID',
            'The program that defines this outcome option.',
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
            'C57CD8EC-7A87-4B99-AAF3-9B71DF863571',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'f9fda64d-ce9e-4510-8155-f5465efb73df' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'Code')) BEGIN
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
            'f9fda64d-ce9e-4510-8155-f5465efb73df',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'Code',
            'Code',
            'Stable program-unique outcome code.',
            'nvarchar',
            100,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd0dce082-56d1-49a0-befe-2fcb870fdde0' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'Label')) BEGIN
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
            'd0dce082-56d1-49a0-befe-2fcb870fdde0',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'Label',
            'Label',
            'Human-readable label shown to staff, committees, and applicants.',
            'nvarchar',
            200,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3de5b68d-2ea4-4b3e-8886-5223b8cec6c4' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'Disposition')) BEGIN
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
            '3de5b68d-2ea4-4b3e-8886-5223b8cec6c4',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'Disposition',
            'Disposition',
            'Underlying decision disposition: Approved, Deferred, or Denied.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5716683d-39ef-4008-91f7-8ba93413cdb4' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'Standing')) BEGIN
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
            '5716683d-39ef-4008-91f7-8ba93413cdb4',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'Standing',
            'Standing',
            'Credential standing conferred when Approved (Full, Conditional, or Probation), or NULL.',
            'nvarchar',
            40,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '34c031fc-6ab0-434d-b9a9-e4ee53815f3e' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'RequiresConditions')) BEGIN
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
            '34c031fc-6ab0-434d-b9a9-e4ee53815f3e',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'RequiresConditions',
            'Requires Conditions',
            'Whether a decision using this outcome must specify at least one condition before leaving Draft.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e883b5ed-730a-4f02-ae01-eaadfc9dcf85' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'Sequence')) BEGIN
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
            'e883b5ed-730a-4f02-ae01-eaadfc9dcf85',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'Sequence',
            'Sequence',
            'Display ordering within the program''s outcome list.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cf63a467-b301-47bf-8d1f-f0b12bb84f25' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'IsActive')) BEGIN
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
            'cf63a467-b301-47bf-8d1f-f0b12bb84f25',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'IsActive',
            'Is Active',
            'Whether this outcome option is active for new decisions.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2af22eb3-71c5-4375-a249-d11100c19e27' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = '__mj_CreatedAt')) BEGIN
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
            '2af22eb3-71c5-4375-a249-d11100c19e27',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9dfacdec-fad7-4887-b6c1-3bc8d05981b3' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '9dfacdec-fad7-4887-b6c1-3bc8d05981b3',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8f0ecd85-cccc-4968-a335-c6dafc235a28' OR (EntityID = '02F0D154-9852-4DB0-82C5-18820344019C' AND Name = 'Standing')) BEGIN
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
            '8f0ecd85-cccc-4968-a335-c6dafc235a28',
            '02F0D154-9852-4DB0-82C5-18820344019C', -- Entity: MJ_BizApps_Credentialing: Credentials
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '02F0D154-9852-4DB0-82C5-18820344019C'),
            'Standing',
            'Standing',
            'Current accreditation standing of the credential: Full, Conditional, or Probation.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Full',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '6d91ae70-bebd-4fa7-aece-ab354740d4e5' OR (EntityID = '156F729F-E8E5-408F-902F-3F723E5FF735' AND Name = 'ProgramOutcomeID')) BEGIN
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
            '6d91ae70-bebd-4fa7-aece-ab354740d4e5',
            '156F729F-E8E5-408F-902F-3F723E5FF735', -- Entity: MJ_BizApps_Credentialing: Decisions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '156F729F-E8E5-408F-902F-3F723E5FF735'),
            'ProgramOutcomeID',
            'Program Outcome ID',
            'Program outcome chosen for this decision, supplying its wording and credential standing.',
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
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c83a2683-615f-4425-b4df-076156361e12' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ID')) BEGIN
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
            'c83a2683-615f-4425-b4df-076156361e12',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ID',
            'ID',
            'Unique identifier for the team report.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3fbada66-a5a4-4189-9e7e-1fe039cca904' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ApplicationID')) BEGIN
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
            '3fbada66-a5a4-4189-9e7e-1fe039cca904',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ApplicationID',
            'Application ID',
            'The application this team report covers.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1aebef69-6359-4ea9-ad20-620ac95426d2' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'SubjectID')) BEGIN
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
            '1aebef69-6359-4ea9-ad20-620ac95426d2',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'abdef188-b4dd-4129-973d-ffed5ba7c715' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ReviewTeamID')) BEGIN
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
            'abdef188-b4dd-4129-973d-ffed5ba7c715',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ReviewTeamID',
            'Review Team ID',
            'The review team that authored this report (at most one report per team).',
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
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A',
            'ID',
            0,
            0,
            1,
            0,
            0,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd20c18ce-f3e3-4761-a5ca-08b7c953ff58' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'Body')) BEGIN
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
            'd20c18ce-f3e3-4761-a5ca-08b7c953ff58',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'Body',
            'Body',
            'Narrative body of the team report.',
            'nvarchar',
            -1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '380001f5-cd83-4cf1-8f27-c515e6a5bb7f' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'Status')) BEGIN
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
            '380001f5-cd83-4cf1-8f27-c515e6a5bb7f',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'Status',
            'Status',
            'Workflow state of the report: Draft, Submitted, or Released.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Draft',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4e2886d4-3318-491f-8ab2-50a2190b797a' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'SubmittedByUserID')) BEGIN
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
            '4e2886d4-3318-491f-8ab2-50a2190b797a',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'SubmittedByUserID',
            'Submitted By User ID',
            'Team chair user who submitted the report, or NULL while Draft.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e6c636a9-7671-4ca0-afbe-4369dfa665dc' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'SubmittedAt')) BEGIN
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
            'e6c636a9-7671-4ca0-afbe-4369dfa665dc',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'SubmittedAt',
            'Submitted At',
            'Timestamp when the chair submitted the report.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5e8679a3-4b9b-4428-9973-ce8aae2db4fe' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ReleasedByUserID')) BEGIN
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
            '5e8679a3-4b9b-4428-9973-ce8aae2db4fe',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ReleasedByUserID',
            'Released By User ID',
            'Staff user who released the report to the applicant, or NULL before release.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fd1d5721-f883-4f2f-85b5-3c6ef053a902' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ReleasedAt')) BEGIN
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
            'fd1d5721-f883-4f2f-85b5-3c6ef053a902',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ReleasedAt',
            'Released At',
            'Timestamp when staff released the report to the applicant.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '87f55cf9-1b9d-4712-889f-04f7a54013c3' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = '__mj_CreatedAt')) BEGIN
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
            '87f55cf9-1b9d-4712-889f-04f7a54013c3',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9c46d520-ed9e-40ac-bc5f-e249c34d26e1' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '9c46d520-ed9e-40ac-bc5f-e249c34d26e1',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '98370302-6045-4d57-aae5-faa8b8334306' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'ID')) BEGIN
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
            '98370302-6045-4d57-aae5-faa8b8334306',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'ID',
            'ID',
            'Unique identifier for the credential scope entry.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fed5440c-039a-42f7-bca8-caf288d92ca6' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'CredentialID')) BEGIN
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
            'fed5440c-039a-42f7-bca8-caf288d92ca6',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'CredentialID',
            'Credential ID',
            'The credential covering this organization site.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cb093274-07c9-494f-8779-247e64c61a83' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'SubjectID')) BEGIN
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
            'cb093274-07c9-494f-8779-247e64c61a83',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'SubjectID',
            'Subject ID',
            'The subject holding the credential, server-set.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e9c86bd9-ddaa-4cfe-a840-2a77fc2d1ab0' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'OrganizationID')) BEGIN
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
            'e9c86bd9-ddaa-4cfe-a840-2a77fc2d1ab0',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'OrganizationID',
            'Organization ID',
            'The BizApps Common organization representing the covered site.',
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
            'C70448F9-9792-41D7-A82C-784B66429D54',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '65a58c90-aba8-4388-8368-9fdfb5d94cce' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'Label')) BEGIN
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
            '65a58c90-aba8-4388-8368-9fdfb5d94cce',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'Label',
            'Label',
            'Display label of the covered site copied at issuance.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'eac63ad5-1cb6-4a39-a314-8052d7986a1f' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'RemovedOn')) BEGIN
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
            'eac63ad5-1cb6-4a39-a314-8052d7986a1f',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'RemovedOn',
            'Removed On',
            'Date the site was removed from credential scope, or NULL while covered.',
            'date',
            3,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '51f32327-a0b6-4300-bb8c-fee69f0be271' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = '__mj_CreatedAt')) BEGIN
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
            '51f32327-a0b6-4300-bb8c-fee69f0be271',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b92ace03-099c-4c8d-830c-d4832766266d' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = '__mj_UpdatedAt')) BEGIN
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
            'b92ace03-099c-4c8d-830c-d4832766266d',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'd000a3f4-04f8-419f-bb02-4cf30c7ddc4b' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = 'ID')) BEGIN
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
            'd000a3f4-04f8-419f-bb02-4cf30c7ddc4b',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
            'ID',
            'ID',
            'Unique identifier for the decision scope entry.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '19106b29-7c4b-4483-bae8-7ba2cfa57b18' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = 'DecisionID')) BEGIN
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
            '19106b29-7c4b-4483-bae8-7ba2cfa57b18',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
            'DecisionID',
            'Decision ID',
            'The decision that covers this organization site.',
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
            '156F729F-E8E5-408F-902F-3F723E5FF735',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ee41c9dd-68f3-431e-9c6b-aeba95d07f70' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = 'SubjectID')) BEGIN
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
            'ee41c9dd-68f3-431e-9c6b-aeba95d07f70',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
            'SubjectID',
            'Subject ID',
            'The subject of the decision, server-set.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '600aaf4c-ae80-406e-b790-ef8f9f82ead5' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = 'OrganizationID')) BEGIN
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
            '600aaf4c-ae80-406e-b790-ef8f9f82ead5',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
            'OrganizationID',
            'Organization ID',
            'The BizApps Common organization representing the covered site.',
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
            'C70448F9-9792-41D7-A82C-784B66429D54',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ad639736-d391-4cea-8497-2a9e9cfa8c88' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = 'Label')) BEGIN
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
            'ad639736-d391-4cea-8497-2a9e9cfa8c88',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
            'Label',
            'Label',
            'Snapshot display label of the covered site at decision time.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '21ec324a-8435-44ca-b41e-527a3ccee6d0' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = '__mj_CreatedAt')) BEGIN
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
            '21ec324a-8435-44ca-b41e-527a3ccee6d0',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c2ee297e-f13a-4ffe-84ef-7950c72ee906' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = '__mj_UpdatedAt')) BEGIN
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
            'c2ee297e-f13a-4ffe-84ef-7950c72ee906',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '724e20e6-52b3-4a28-b974-50e976c29ed7' OR (EntityID = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND Name = 'ID')) BEGIN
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
            '724e20e6-52b3-4a28-b974-50e976c29ed7',
            'DC494920-BAD2-4603-AB85-880E145EBAE1', -- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1'),
            'ID',
            'ID',
            'Unique identifier for the application standard scope entry.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '887842d7-cca3-467e-83c2-c76e1f4e94b7' OR (EntityID = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND Name = 'ApplicationID')) BEGIN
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
            '887842d7-cca3-467e-83c2-c76e1f4e94b7',
            'DC494920-BAD2-4603-AB85-880E145EBAE1', -- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1'),
            'ApplicationID',
            'Application ID',
            'The follow-up application whose scope includes this standard.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b26405dc-36df-48af-b75b-3ac682aba314' OR (EntityID = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND Name = 'SubjectID')) BEGIN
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
            'b26405dc-36df-48af-b75b-3ac682aba314',
            'DC494920-BAD2-4603-AB85-880E145EBAE1', -- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '093943e1-6366-4dc8-a3d8-cf238679f65d' OR (EntityID = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND Name = 'StandardID')) BEGIN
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
            '093943e1-6366-4dc8-a3d8-cf238679f65d',
            'DC494920-BAD2-4603-AB85-880E145EBAE1', -- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1'),
            'StandardID',
            'Standard ID',
            'The version standard included in this follow-up application.',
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
            '82E1DFB0-3B46-4F20-A613-1CD624A71720',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5966cced-7a81-4aeb-a355-9d445f3a3e65' OR (EntityID = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND Name = '__mj_CreatedAt')) BEGIN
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
            '5966cced-7a81-4aeb-a355-9d445f3a3e65',
            'DC494920-BAD2-4603-AB85-880E145EBAE1', -- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '55f92702-539d-437b-8ed0-9e03e212bdb1' OR (EntityID = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '55f92702-539d-437b-8ed0-9e03e212bdb1',
            'DC494920-BAD2-4603-AB85-880E145EBAE1', -- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '98cb99e0-db81-41ff-bdbb-82cfb6d119fc' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'ID')) BEGIN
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
            '98cb99e0-db81-41ff-bdbb-82cfb6d119fc',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'ID',
            'ID',
            'Unique identifier for the report response.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '033806f1-5137-4340-a358-ae868b415091' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'TeamReportID')) BEGIN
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
            '033806f1-5137-4340-a358-ae868b415091',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'TeamReportID',
            'Team Report ID',
            'The released team report this response answers.',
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
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B',
            'ID',
            0,
            0,
            1,
            0,
            0,
            1,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a32aeae2-4597-4f6a-9321-e1b3950fc7f7' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'ApplicationID')) BEGIN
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
            'a32aeae2-4597-4f6a-9321-e1b3950fc7f7',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'ApplicationID',
            'Application ID',
            'The application the report and response belong to.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '34df3625-e225-4155-af52-e035e0f6ffc1' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'SubjectID')) BEGIN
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
            '34df3625-e225-4155-af52-e035e0f6ffc1',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7153c729-f8ba-42fc-a4b8-67fbdc9347f7' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'Body')) BEGIN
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
            '7153c729-f8ba-42fc-a4b8-67fbdc9347f7',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'Body',
            'Body',
            'Text of the applicant''s response to the team report.',
            'nvarchar',
            -1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'f7d55f52-362c-4793-af6d-c0446b07f634' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'SubmittedByUserID')) BEGIN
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
            'f7d55f52-362c-4793-af6d-c0446b07f634',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'SubmittedByUserID',
            'Submitted By User ID',
            'Applicant user who submitted this response.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8d619f31-934b-4da0-a395-1b163fd4a7bf' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'SubmittedAt')) BEGIN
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
            '8d619f31-934b-4da0-a395-1b163fd4a7bf',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'SubmittedAt',
            'Submitted At',
            'Timestamp when the response was submitted.',
            'datetimeoffset',
            10,
            34,
            7,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '37350a8e-b545-4da5-a8c2-74c050966cdd' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = '__mj_CreatedAt')) BEGIN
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
            '37350a8e-b545-4da5-a8c2-74c050966cdd',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b81fcc8f-cb09-431b-815c-5f252f3d8cad' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = '__mj_UpdatedAt')) BEGIN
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
            'b81fcc8f-cb09-431b-815c-5f252f3d8cad',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '99d54b1c-0686-43dd-9fea-797354ec5bce' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'ID')) BEGIN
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
            '99d54b1c-0686-43dd-9fea-797354ec5bce',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'ID',
            'ID',
            'Unique identifier for the decision condition.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '50dfdecf-4d89-44b4-89dc-904319400596' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'DecisionID')) BEGIN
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
            '50dfdecf-4d89-44b4-89dc-904319400596',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'DecisionID',
            'Decision ID',
            'The decision this condition belongs to.',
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
            '156F729F-E8E5-408F-902F-3F723E5FF735',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8c40a728-fb64-40fb-966a-92c3ce78d75d' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'SubjectID')) BEGIN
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
            '8c40a728-fb64-40fb-966a-92c3ce78d75d',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'SubjectID',
            'Subject ID',
            'The subject of the decision, server-set.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ff5b5cd0-4717-4055-aa29-bf08c5a3233f' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'Sequence')) BEGIN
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
            'ff5b5cd0-4717-4055-aa29-bf08c5a3233f',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'Sequence',
            'Sequence',
            'Display ordering within the decision.',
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1a2f17c1-1b32-4c1a-96eb-224f473f6397' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'Body')) BEGIN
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
            '1a2f17c1-1b32-4c1a-96eb-224f473f6397',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'Body',
            'Body',
            'Text of the condition the subject must satisfy.',
            'nvarchar',
            -1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cb7a9642-61bf-4b51-97b5-b60ed8367af1' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'DueOn')) BEGIN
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
            'cb7a9642-61bf-4b51-97b5-b60ed8367af1',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'DueOn',
            'Due On',
            'Calendar date by which the condition is due.',
            'date',
            3,
            10,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '666ba98a-4d8a-457e-b70b-b6e16c62a363' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'Status')) BEGIN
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
            '666ba98a-4d8a-457e-b70b-b6e16c62a363',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'Status',
            'Status',
            'Fulfillment status: Open, Submitted, Met, Not Met, or Waived.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5f5f85d5-3e0a-450d-926a-24099f9332e8' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'MonitoringApplicationID')) BEGIN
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
            '5f5f85d5-3e0a-450d-926a-24099f9332e8',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'MonitoringApplicationID',
            'Monitoring Application ID',
            'Live or completed Monitoring Report follow-up application addressing this condition, or NULL.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '897cd173-78a3-4dab-b3ed-1cd33ef19ca4' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'ResolvedByUserID')) BEGIN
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
            '897cd173-78a3-4dab-b3ed-1cd33ef19ca4',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'ResolvedByUserID',
            'Resolved By User ID',
            'Staff user who resolved or waived this condition, or NULL while unresolved.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '50e52806-41d1-4bd1-9fd9-093e5e73f64b' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'ResolvedAt')) BEGIN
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
            '50e52806-41d1-4bd1-9fd9-093e5e73f64b',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'ResolvedAt',
            'Resolved At',
            'Timestamp when the condition was resolved or waived.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '04d6d1ed-859b-4b6d-8da2-232201e0b66f' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'ResolutionNote')) BEGIN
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
            '04d6d1ed-859b-4b6d-8da2-232201e0b66f',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'ResolutionNote',
            'Resolution Note',
            'Optional staff explanation recorded when resolving or waiving the condition.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5adfff4a-a682-46c9-bffd-23db011e9beb' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = '__mj_CreatedAt')) BEGIN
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
            '5adfff4a-a682-46c9-bffd-23db011e9beb',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '282ed9f4-1464-422a-8505-3d194381e7da' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '282ed9f4-1464-422a-8505-3d194381e7da',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7e3394b8-d2aa-4164-8eb3-59d66a8b4278' OR (EntityID = 'E3F6DEB2-D124-478D-A88C-AE856162B461' AND Name = 'ReportResponseID')) BEGIN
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
            '7e3394b8-d2aa-4164-8eb3-59d66a8b4278',
            'E3F6DEB2-D124-478D-A88C-AE856162B461', -- Entity: MJ_BizApps_Credentialing: Application Documents
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'E3F6DEB2-D124-478D-A88C-AE856162B461'),
            'ReportResponseID',
            'Report Response ID',
            'The report response that froze this document link, or NULL when frozen at initial submission.',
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
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '229aac6f-e5fa-4aef-94a5-55661d42d70c' OR (EntityID = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF' AND Name = 'FollowUpRequiresCommittee')) BEGIN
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
            '229aac6f-e5fa-4aef-94a5-55661d42d70c',
            '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF', -- Entity: MJ_BizApps_Credentialing: Program Versions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '169F7DB5-6191-4DAA-9DD2-BC5BF2015DBF'),
            'FollowUpRequiresCommittee',
            'Follow Up Requires Committee',
            'Whether follow-up applications on this version route through Committee instead of direct staff resolution.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '27eff31e-109a-451c-9ccd-c8d9b8f372e2' OR (EntityID = '45C64DC0-9E86-4AE8-AE51-C3FE87A13458' AND Name = 'ChangeKind')) BEGIN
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
            '27eff31e-109a-451c-9ccd-c8d9b8f372e2',
            '45C64DC0-9E86-4AE8-AE51-C3FE87A13458', -- Entity: MJ_BizApps_Credentialing: Credential Status Changes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '45C64DC0-9E86-4AE8-AE51-C3FE87A13458'),
            'ChangeKind',
            'Change Kind',
            'Whether this audit entry records a lifecycle Status change or a Standing change.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Status',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '448a5c87-a594-4c86-99b9-ed3274524f56' OR (EntityID = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND Name = 'ID')) BEGIN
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
            '448a5c87-a594-4c86-99b9-ed3274524f56',
            '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', -- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B'),
            'ID',
            'ID',
            'Unique identifier for the condition standard link.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cba06225-3b3f-4c42-901b-98c09d0c24d1' OR (EntityID = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND Name = 'DecisionConditionID')) BEGIN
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
            'cba06225-3b3f-4c42-901b-98c09d0c24d1',
            '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', -- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B'),
            'DecisionConditionID',
            'Decision Condition ID',
            'The decision condition that references this standard lineage.',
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
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '31bb7e8b-d8e4-477d-ab7e-ec5f45226dc2' OR (EntityID = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND Name = 'SubjectID')) BEGIN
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
            '31bb7e8b-d8e4-477d-ab7e-ec5f45226dc2',
            '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', -- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B'),
            'SubjectID',
            'Subject ID',
            'The subject of the decision condition, server-set.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5e0eabd4-0c52-474a-91f5-7fd94233d319' OR (EntityID = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND Name = 'StandardLineageKey')) BEGIN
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
            '5e0eabd4-0c52-474a-91f5-7fd94233d319',
            '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', -- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B'),
            'StandardLineageKey',
            'Standard Lineage Key',
            'Stable lineage key of the standard to include in a monitoring follow-up.',
            'nvarchar',
            200,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b91c9ce7-8409-493f-b328-11c29bb56a3e' OR (EntityID = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND Name = '__mj_CreatedAt')) BEGIN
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
            'b91c9ce7-8409-493f-b328-11c29bb56a3e',
            '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', -- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '952580fe-bc65-4d58-b4a6-471f01191347' OR (EntityID = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '952580fe-bc65-4d58-b4a6-471f01191347',
            '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', -- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '44cbcba2-4faa-4a81-801c-57a4fc7064ab' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = 'ID')) BEGIN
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
            '44cbcba2-4faa-4a81-801c-57a4fc7064ab',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
            'ID',
            'ID',
            'Unique identifier for the review team.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5cf1d97d-e411-4f76-baca-a061acff0a39' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = 'ApplicationID')) BEGIN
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
            '5cf1d97d-e411-4f76-baca-a061acff0a39',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
            'ApplicationID',
            'Application ID',
            'The application this review team evaluates.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '9d5a5664-d3db-412e-8026-36ca99aba57a' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = 'SubjectID')) BEGIN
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
            '9d5a5664-d3db-412e-8026-36ca99aba57a',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ed547815-e64f-4093-8cf1-1c3fb87842ca' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = 'Kind')) BEGIN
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
            'ed547815-e64f-4093-8cf1-1c3fb87842ca',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
            'Kind',
            'Kind',
            'Kind of team: Desk Review, Site Visit, or Oral Board.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '986323a9-3399-4265-955d-9868dc854da9' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = 'Name')) BEGIN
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
            '986323a9-3399-4265-955d-9868dc854da9',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
            'Name',
            'Name',
            'Display name of the review team.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4049d284-f02a-4f8e-bed0-69075b4ead58' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = 'Status')) BEGIN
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
            '4049d284-f02a-4f8e-bed0-69075b4ead58',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
            'Status',
            'Status',
            'Lifecycle state of the team: Active, Complete, or Dissolved.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Active',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '85050676-666c-471c-9619-e917327e6be4' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = '__mj_CreatedAt')) BEGIN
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
            '85050676-666c-471c-9619-e917327e6be4',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'bb5d213f-edc7-449e-8440-df068847190e' OR (EntityID = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND Name = '__mj_UpdatedAt')) BEGIN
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
            'bb5d213f-edc7-449e-8440-df068847190e',
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', -- Entity: MJ_BizApps_Credentialing: Review Teams
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a7e03422-a9b5-4af1-8576-a02ce9fa056e' OR (EntityID = '34F56991-F529-4384-9CA4-DB5D3910D9CE' AND Name = 'ReviewTeamID')) BEGIN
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
            'a7e03422-a9b5-4af1-8576-a02ce9fa056e',
            '34F56991-F529-4384-9CA4-DB5D3910D9CE', -- Entity: MJ_BizApps_Credentialing: Review Assignments
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '34F56991-F529-4384-9CA4-DB5D3910D9CE'),
            'ReviewTeamID',
            'Review Team ID',
            'Optional review team this assignment belongs to.',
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
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'acdfa122-c7e7-46b0-a2a3-380839f44c93' OR (EntityID = '34F56991-F529-4384-9CA4-DB5D3910D9CE' AND Name = 'Role')) BEGIN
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
            'acdfa122-c7e7-46b0-a2a3-380839f44c93',
            '34F56991-F529-4384-9CA4-DB5D3910D9CE', -- Entity: MJ_BizApps_Credentialing: Review Assignments
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '34F56991-F529-4384-9CA4-DB5D3910D9CE'),
            'Role',
            'Role',
            'Reviewer role within a team: Chair, Member, Observer, or Trainee.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Member',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'efde7c0a-5e62-4348-a338-08ff6b98b298' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = 'ID')) BEGIN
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
            'efde7c0a-5e62-4348-a338-08ff6b98b298',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
            'ID',
            'ID',
            'Unique identifier for the team report finding link.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'bd2c3e5d-a19a-4cdd-a88d-36d10abeed94' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = 'TeamReportID')) BEGIN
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
            'bd2c3e5d-a19a-4cdd-a88d-36d10abeed94',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
            'TeamReportID',
            'Team Report ID',
            'The team report that includes this observation.',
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
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '7c88bc24-fd3c-450e-b221-74ce7f6549b4' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = 'SubjectID')) BEGIN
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
            '7c88bc24-fd3c-450e-b221-74ce7f6549b4',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
            'SubjectID',
            'Subject ID',
            'The subject of the team report, server-set.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cb54c045-b9ae-49c1-820b-deaee1ad7348' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = 'ReviewObservationID')) BEGIN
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
            'cb54c045-b9ae-49c1-820b-deaee1ad7348',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
            'ReviewObservationID',
            'Review Observation ID',
            'The review observation included in the report.',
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
            'A4559BC6-9D1C-4750-A54C-C185F92BD89E',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '713a390d-1f4a-4725-9dde-030371f1ca91' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = 'Sequence')) BEGIN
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
            '713a390d-1f4a-4725-9dde-030371f1ca91',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
            'Sequence',
            'Sequence',
            'Display order of this finding within the report.',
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
            1,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4e595b17-86c7-48c7-b80a-4e4b79bb56ea' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = '__mj_CreatedAt')) BEGIN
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
            '4e595b17-86c7-48c7-b80a-4e4b79bb56ea',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '26456e62-02e4-4301-898f-ab548f0b5328' OR (EntityID = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '26456e62-02e4-4301-898f-ab548f0b5328',
            '513DAB70-8C52-43CD-9A6D-E66175ECC64B', -- Entity: MJ_BizApps_Credentialing: Team Report Findings
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '10cadb2a-e3bd-4a69-a398-6bf793fa6508' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'ID')) BEGIN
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
            '10cadb2a-e3bd-4a69-a398-6bf793fa6508',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'ID',
            'ID',
            'Unique identifier for the site visit.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'f5a86c75-4e9f-42e7-b03f-1283dfffe345' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'ApplicationID')) BEGIN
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
            'f5a86c75-4e9f-42e7-b03f-1283dfffe345',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'ApplicationID',
            'Application ID',
            'The application being visited.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '97627ee8-b0d3-479c-b603-25b645cf4dda' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'SubjectID')) BEGIN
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
            '97627ee8-b0d3-479c-b603-25b645cf4dda',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '05bf2f00-daea-4b1e-8608-cc4aeed912ae' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'ReviewTeamID')) BEGIN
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
            '05bf2f00-daea-4b1e-8608-cc4aeed912ae',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'ReviewTeamID',
            'Review Team ID',
            'The Site Visit review team conducting this visit.',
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
            '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4b3cb4f7-27b3-4f3a-a7d3-1eb7260ac37f' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'StartsAt')) BEGIN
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
            '4b3cb4f7-27b3-4f3a-a7d3-1eb7260ac37f',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'StartsAt',
            'Starts At',
            'Scheduled start timestamp of the site visit.',
            'datetimeoffset',
            10,
            34,
            7,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'fb4cc166-9547-4d5a-b3f5-a0d177631533' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'EndsAt')) BEGIN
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
            'fb4cc166-9547-4d5a-b3f5-a0d177631533',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'EndsAt',
            'Ends At',
            'Scheduled end timestamp of the site visit.',
            'datetimeoffset',
            10,
            34,
            7,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '6b76c55a-4628-43ff-919f-d3805d619326' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'Format')) BEGIN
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
            '6b76c55a-4628-43ff-919f-d3805d619326',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'Format',
            'Format',
            'Visit format: On Site, Virtual, or Hybrid.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cbb82387-d252-47a5-8a03-ce4235ce9eb3' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'Location')) BEGIN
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
            'cbb82387-d252-47a5-8a03-ce4235ce9eb3',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'Location',
            'Location',
            'Physical address or meeting location details for the site visit.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2b8a40a8-dfa2-4e16-8478-33c60aca3191' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'Agenda')) BEGIN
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
            '2b8a40a8-dfa2-4e16-8478-33c60aca3191',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'Agenda',
            'Agenda',
            'Optional itinerary or agenda for the site visit.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '5233aec7-9d83-4f0c-a4ed-c5ed0dc97af5' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'Status')) BEGIN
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
            '5233aec7-9d83-4f0c-a4ed-c5ed0dc97af5',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'Status',
            'Status',
            'Lifecycle status of the site visit: Planned, Confirmed, Completed, or Cancelled.',
            'nvarchar',
            40,
            0,
            0,
            0,
            'Planned',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '71f81458-1eb6-414a-ba95-39a81129153c' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'CompletedAt')) BEGIN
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
            '71f81458-1eb6-414a-ba95-39a81129153c',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'CompletedAt',
            'Completed At',
            'Timestamp when the site visit was marked Completed.',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '51350578-6f91-41c2-aa7f-29baf07bb46b' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = '__mj_CreatedAt')) BEGIN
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
            '51350578-6f91-41c2-aa7f-29baf07bb46b',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '47c2443f-9acc-4d1a-9abc-90bb1691a50e' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = '__mj_UpdatedAt')) BEGIN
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
            '47c2443f-9acc-4d1a-9abc-90bb1691a50e',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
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

/* SQL text to sync entity unique keys (9 added, 0 updated, 0 removed) */
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('94b12379-2578-4d44-a31f-011dbe3ddfd0', '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', 'UQ_ProgramOutcome_ProgramID_Code', 'ProgramID,Code', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('a68fabb9-72bf-4417-a51a-60ac1f1a14df', '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', 'UQ_DecisionConditionStandard_DecisionConditionID_StandardLineageKey', 'DecisionConditionID,StandardLineageKey', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('8f87d6ed-9903-4e51-ae05-500ba6890777', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', 'UQ_TeamReport_ReviewTeamID', 'ReviewTeamID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('16a1b285-fcc6-4ba8-8b9f-b18fc9de41b1', '34F56991-F529-4384-9CA4-DB5D3910D9CE', 'UQ_ReviewAssignment_OneActiveChair', 'ReviewTeamID', '([Role]=N''Chair'' AND [Status]<>N''Withdrawn'' AND [ReviewTeamID] IS NOT NULL)');
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('2a7457fc-2894-4bd4-9f6c-30dc77f57c31', '39E3E435-9717-4F92-B945-8ADAD5AB73B1', 'UQ_ReportResponse_TeamReportID', 'TeamReportID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('e4b82182-1324-47b0-8ebd-76894e64577c', '513DAB70-8C52-43CD-9A6D-E66175ECC64B', 'UQ_TeamReportFinding_TeamReportID_ReviewObservationID', 'TeamReportID,ReviewObservationID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('81a11380-c7f4-409e-9b7a-4cc509a6419b', '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', 'UQ_CredentialScope_CredentialID_OrganizationID', 'CredentialID,OrganizationID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('be63feb3-c9c8-4e8f-aea3-8bbf009a5eae', '9A014981-385C-416B-A7EA-8467352036DF', 'UQ_DecisionScope_DecisionID_OrganizationID', 'DecisionID,OrganizationID', NULL);
INSERT INTO [${mjSchema}].[EntityUniqueKey] ([ID], [EntityID], [Name], [FieldNames], [FilterDefinition]) VALUES ('814febcb-5201-42f1-8aee-6c41bdefb7d1', 'DC494920-BAD2-4603-AB85-880E145EBAE1', 'UQ_ApplicationStandardScope_ApplicationID_StandardID', 'ApplicationID,StandardID', NULL);

/* SQL text to set default column width where needed */

/* SQL text to sync 3 entity field value row(s) for entity field ID 3DE5B68D-2EA4-4B3E-8886-5223B8CEC6C4 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('6da240cc-9e0e-4ed5-8469-c32c899b98e1', '3DE5B68D-2EA4-4B3E-8886-5223B8CEC6C4', 1, 'Approved', 'Approved', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('361060e7-94c2-42d5-8e93-0d5264dbf0a3', '3DE5B68D-2EA4-4B3E-8886-5223B8CEC6C4', 2, 'Deferred', 'Deferred', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('c552ce78-07a6-4e07-bf10-5a09d513547a', '3DE5B68D-2EA4-4B3E-8886-5223B8CEC6C4', 3, 'Denied', 'Denied', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 3DE5B68D-2EA4-4B3E-8886-5223B8CEC6C4 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='3DE5B68D-2EA4-4B3E-8886-5223B8CEC6C4';

/* SQL text to sync 3 entity field value row(s) for entity field ID 5716683D-39EF-4008-91F7-8BA93413CDB4 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('81dda2ac-1caf-40ef-9390-a212fbdb655f', '5716683D-39EF-4008-91F7-8BA93413CDB4', 1, 'Conditional', 'Conditional', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d70e0712-ec75-428f-b25a-b5a186bb49cd', '5716683D-39EF-4008-91F7-8BA93413CDB4', 2, 'Full', 'Full', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a1550034-dc39-4f1c-873f-1bf73f557b06', '5716683D-39EF-4008-91F7-8BA93413CDB4', 3, 'Probation', 'Probation', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 5716683D-39EF-4008-91F7-8BA93413CDB4 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='5716683D-39EF-4008-91F7-8BA93413CDB4';

/* SQL text to sync 3 entity field value row(s) for entity field ID 8F0ECD85-CCCC-4968-A335-C6DAFC235A28 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('2180ffe8-f3aa-471e-ad3a-2de8dd7a03ec', '8F0ECD85-CCCC-4968-A335-C6DAFC235A28', 1, 'Conditional', 'Conditional', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('7745c547-0463-468e-8dcd-752252175323', '8F0ECD85-CCCC-4968-A335-C6DAFC235A28', 2, 'Full', 'Full', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d76071b3-0f3a-43bd-8531-ffb2721504d1', '8F0ECD85-CCCC-4968-A335-C6DAFC235A28', 3, 'Probation', 'Probation', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 8F0ECD85-CCCC-4968-A335-C6DAFC235A28 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='8F0ECD85-CCCC-4968-A335-C6DAFC235A28';

/* SQL text to sync 3 entity field value row(s) for entity field ID 380001F5-CD83-4CF1-8F27-C515E6A5BB7F */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('7aabcb1e-6761-4c8b-a571-925f0f636f96', '380001F5-CD83-4CF1-8F27-C515E6A5BB7F', 1, 'Draft', 'Draft', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('63cb8823-483d-44a5-811f-4aea608fe034', '380001F5-CD83-4CF1-8F27-C515E6A5BB7F', 2, 'Released', 'Released', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('6690052e-dc89-4807-9504-6366890512e2', '380001F5-CD83-4CF1-8F27-C515E6A5BB7F', 3, 'Submitted', 'Submitted', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 380001F5-CD83-4CF1-8F27-C515E6A5BB7F */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='380001F5-CD83-4CF1-8F27-C515E6A5BB7F';

/* SQL text to sync 5 entity field value row(s) for entity field ID 666BA98A-4D8A-457E-B70B-B6E16C62A363 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('ffe6fa2d-9cd1-4388-906d-b1c5a645ee4f', '666BA98A-4D8A-457E-B70B-B6E16C62A363', 1, 'Met', 'Met', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('88d8d8dd-d6a9-47da-91f6-b6a2fbf7062d', '666BA98A-4D8A-457E-B70B-B6E16C62A363', 2, 'Not Met', 'Not Met', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('29fa8a9a-cb2a-409d-a9a9-40ad6c1d3167', '666BA98A-4D8A-457E-B70B-B6E16C62A363', 3, 'Open', 'Open', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('97f9f9e4-0974-4605-b8e2-f1c24de3b557', '666BA98A-4D8A-457E-B70B-B6E16C62A363', 4, 'Submitted', 'Submitted', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('904bc941-3bf3-416b-8eda-c6428abc5e12', '666BA98A-4D8A-457E-B70B-B6E16C62A363', 5, 'Waived', 'Waived', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 666BA98A-4D8A-457E-B70B-B6E16C62A363 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='666BA98A-4D8A-457E-B70B-B6E16C62A363';

/* SQL text to sync 2 entity field value row(s) for entity field ID 27EFF31E-109A-451C-9CCD-C8D9B8F372E2 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('efdb2fff-637d-4213-804e-4c83a1ee6cfd', '27EFF31E-109A-451C-9CCD-C8D9B8F372E2', 1, 'Standing', 'Standing', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('60c1cce7-bd6f-4f94-8ec2-1212116d51eb', '27EFF31E-109A-451C-9CCD-C8D9B8F372E2', 2, 'Status', 'Status', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 27EFF31E-109A-451C-9CCD-C8D9B8F372E2 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='27EFF31E-109A-451C-9CCD-C8D9B8F372E2';

/* SQL text to sync 3 entity field value row(s) for entity field ID ED547815-E64F-4093-8CF1-1C3FB87842CA */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('96172516-61cd-4ed6-a9dc-8d0f47bb51ff', 'ED547815-E64F-4093-8CF1-1C3FB87842CA', 1, 'Desk Review', 'Desk Review', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('24a66a94-9c59-4e06-9595-012436bf3043', 'ED547815-E64F-4093-8CF1-1C3FB87842CA', 2, 'Oral Board', 'Oral Board', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('aec5d033-9e9f-46cc-907e-6234a54e47d7', 'ED547815-E64F-4093-8CF1-1C3FB87842CA', 3, 'Site Visit', 'Site Visit', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID ED547815-E64F-4093-8CF1-1C3FB87842CA */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='ED547815-E64F-4093-8CF1-1C3FB87842CA';

/* SQL text to sync 3 entity field value row(s) for entity field ID 4049D284-F02A-4F8E-BED0-69075B4EAD58 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('999b7d26-78aa-4d96-a708-b1c27dedf2ad', '4049D284-F02A-4F8E-BED0-69075B4EAD58', 1, 'Active', 'Active', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('f6a11a58-93f0-447c-9e2d-6dd9972b927c', '4049D284-F02A-4F8E-BED0-69075B4EAD58', 2, 'Complete', 'Complete', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('8070f299-b545-45e9-abde-28ba632ccbd4', '4049D284-F02A-4F8E-BED0-69075B4EAD58', 3, 'Dissolved', 'Dissolved', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 4049D284-F02A-4F8E-BED0-69075B4EAD58 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='4049D284-F02A-4F8E-BED0-69075B4EAD58';

/* SQL text to sync 4 entity field value row(s) for entity field ID ACDFA122-C7E7-46B0-A2A3-380839F44C93 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('f300b0da-f516-48e8-952e-f7c13ea47757', 'ACDFA122-C7E7-46B0-A2A3-380839F44C93', 1, 'Chair', 'Chair', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('66056afa-21b2-438c-a11e-7643627ce734', 'ACDFA122-C7E7-46B0-A2A3-380839F44C93', 2, 'Member', 'Member', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('dab7039b-3036-40e3-975e-d381de1b30ca', 'ACDFA122-C7E7-46B0-A2A3-380839F44C93', 3, 'Observer', 'Observer', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('d888dd2c-0a50-4677-bc81-5596bed7a93f', 'ACDFA122-C7E7-46B0-A2A3-380839F44C93', 4, 'Trainee', 'Trainee', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID ACDFA122-C7E7-46B0-A2A3-380839F44C93 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='ACDFA122-C7E7-46B0-A2A3-380839F44C93';

/* SQL text to sync 3 entity field value row(s) for entity field ID 6B76C55A-4628-43FF-919F-D3805D619326 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('53444c33-b878-4b07-9ec0-ea0c02ee7a15', '6B76C55A-4628-43FF-919F-D3805D619326', 1, 'Hybrid', 'Hybrid', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('61bfb952-aa50-49d5-916d-abc2c755ebad', '6B76C55A-4628-43FF-919F-D3805D619326', 2, 'On Site', 'On Site', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('7c27f4f5-a385-44d4-9788-08e14634e992', '6B76C55A-4628-43FF-919F-D3805D619326', 3, 'Virtual', 'Virtual', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 6B76C55A-4628-43FF-919F-D3805D619326 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='6B76C55A-4628-43FF-919F-D3805D619326';

/* SQL text to sync 4 entity field value row(s) for entity field ID 5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('6c9df569-b281-4565-94fa-0de37ff081c3', '5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5', 1, 'Cancelled', 'Cancelled', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('a5055e4c-dd67-4340-8c2c-4cc63566f0ad', '5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5', 2, 'Completed', 'Completed', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('e458f8b6-b3f3-4195-8a6e-6bf63e0b3223', '5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5', 3, 'Confirmed', 'Confirmed', 'Check', GETUTCDATE(), GETUTCDATE());
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('3a98e43a-6eee-4e90-aa4a-72741ecd697f', '5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5', 4, 'Planned', 'Planned', 'Check', GETUTCDATE(), GETUTCDATE());

/* SQL text to update ValueListType for entity field ID 5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5 */
UPDATE [${mjSchema}].[EntityField] SET ValueListType='List' WHERE ID='5233AEC7-9D83-4F0C-A4ED-C5ED0DC97AF5';

/* Deterministic search-flag hygiene — seed name fields */

         UPDATE [${mjSchema}].[EntityField]
         SET [IncludeInUserSearchAPI] = 1,
             [UserSearchPredicateAPI] = 'BeginsWith'
         WHERE [ID] IN (
            SELECT ranked.[ID] FROM (
               SELECT f.[ID],
                      ROW_NUMBER() OVER (
                         PARTITION BY f.[EntityID]
                         ORDER BY f.[Sequence], f.[Name]
                      ) AS rn
               FROM [${mjSchema}].[EntityField] f
               INNER JOIN [${mjSchema}].[Entity] e ON e.[ID] = f.[EntityID]
               WHERE LOWER(f.[Name]) IN ('name','title','firstname','lastname','middlename','displayname','fullname','label')
                 AND f.[AutoUpdateIncludeInUserSearchAPI] = 1
                 AND f.[IncludeInUserSearchAPI] = 0
                 AND ISNULL(f.[IsPrimaryKey], 0) = 0
                 AND ISNULL(f.[IsVirtual], 0) = 0
                 AND LOWER(f.[Type]) IN ('nvarchar','varchar','char','nchar')
                 AND ISNULL(f.[Length], 0) <> -1
                 AND e.[VirtualEntity] = 0
                 AND e.[AllowUserSearchAPI] = 1
                 AND ISNULL(e.[FullTextSearchEnabled], 0) = 0
                 AND NOT ((e.[Name] = 'Logs' OR e.[Name] LIKE '% Logs') OR (e.[Name] = 'Log' OR e.[Name] LIKE '% Log') OR (e.[Name] = 'Runs' OR e.[Name] LIKE '% Runs') OR (e.[Name] = 'Run' OR e.[Name] LIKE '% Run') OR (e.[Name] = 'Run History' OR e.[Name] LIKE '% Run History') OR (e.[Name] = 'Run Steps' OR e.[Name] LIKE '% Run Steps') OR (e.[Name] = 'Run Messages' OR e.[Name] LIKE '% Run Messages') OR (e.[Name] = 'Execution Logs' OR e.[Name] LIKE '% Execution Logs') OR (e.[Name] = 'Details' OR e.[Name] LIKE '% Details') OR (e.[Name] = 'Detail' OR e.[Name] LIKE '% Detail') OR (e.[Name] = 'Lines' OR e.[Name] LIKE '% Lines') OR (e.[Name] = 'Line' OR e.[Name] LIKE '% Line') OR (e.[Name] = 'Items' OR e.[Name] LIKE '% Items') OR (e.[Name] = 'Item' OR e.[Name] LIKE '% Item') OR (e.[Name] = 'Steps' OR e.[Name] LIKE '% Steps') OR (e.[Name] = 'Step' OR e.[Name] LIKE '% Step') OR (e.[Name] = 'Params' OR e.[Name] LIKE '% Params') OR (e.[Name] = 'Param' OR e.[Name] LIKE '% Param') OR (e.[Name] = 'Mappings' OR e.[Name] LIKE '% Mappings') OR (e.[Name] = 'Mapping' OR e.[Name] LIKE '% Mapping') OR (e.[Name] = 'Audit' OR e.[Name] LIKE 'Audit %' OR e.[Name] LIKE '% Audit' OR e.[Name] LIKE '% Audit %') OR (e.[Name] = 'Record Change' OR e.[Name] LIKE 'Record Change %' OR e.[Name] LIKE '% Record Change' OR e.[Name] LIKE '% Record Change %'))
                 AND e.[SchemaName] IN ('${flyway:defaultSchema}')
                 AND e.[SchemaName] NOT IN ('sys','staging','dbo','${mjSchema}','__mj_BizAppsCommon','__mj_BizAppsTasks','__mj_BizAppsCommittees','__mj_BizAppsCollaboration')
                 AND NOT EXISTS (
               SELECT 1 FROM [${mjSchema}].[EntityField] f2
               WHERE f2.[EntityID] = e.[ID]
                 AND f2.[IncludeInUserSearchAPI] = 1
            )
            ) ranked
            WHERE ranked.rn <= 3
         );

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
                 AND e.[SchemaName] NOT IN ('sys','staging','dbo','${mjSchema}','__mj_BizAppsCommon','__mj_BizAppsTasks','__mj_BizAppsCommittees','__mj_BizAppsCollaboration')
              AND NOT EXISTS (
               SELECT 1 FROM [${mjSchema}].[EntityField] f2
               WHERE f2.[EntityID] = e.[ID]
                 AND f2.[IncludeInUserSearchAPI] = 1
            )
         );


/* Create Entity Relationship: MJ_BizApps_Credentialing: Program Outcomes -> MJ_BizApps_Credentialing: Decisions (One To Many via ProgramOutcomeID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'c7e4a691-be09-4e7c-a3ea-786f25c3c526' OR ([EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND [RelatedEntityID] = '156F729F-E8E5-408F-902F-3F723E5FF735' AND [RelatedEntityJoinField] = 'ProgramOutcomeID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('c7e4a691-be09-4e7c-a3ea-786f25c3c526', '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', '156F729F-E8E5-408F-902F-3F723E5FF735', 'ProgramOutcomeID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Credentials -> MJ_BizApps_Credentialing: Credential Scopes (One To Many via CredentialID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '8bd18b17-7af0-4cdd-8202-ba48cec5599d' OR ([EntityID] = '02F0D154-9852-4DB0-82C5-18820344019C' AND [RelatedEntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND [RelatedEntityJoinField] = 'CredentialID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('8bd18b17-7af0-4cdd-8202-ba48cec5599d', '02F0D154-9852-4DB0-82C5-18820344019C', '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', 'CredentialID', 'One To Many', 1, 1, 4, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Standards -> MJ_BizApps_Credentialing: Application Standard Scopes (One To Many via StandardID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '7ed9aafc-3cd4-4dab-bbac-8771e9be119d' OR ([EntityID] = '82E1DFB0-3B46-4F20-A613-1CD624A71720' AND [RelatedEntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND [RelatedEntityJoinField] = 'StandardID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('7ed9aafc-3cd4-4dab-bbac-8771e9be119d', '82E1DFB0-3B46-4F20-A613-1CD624A71720', 'DC494920-BAD2-4603-AB85-880E145EBAE1', 'StandardID', 'One To Many', 1, 1, 8, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Decisions -> MJ_BizApps_Credentialing: Decision Scopes (One To Many via DecisionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '204427a3-3293-4585-b279-0cb658ec4f06' OR ([EntityID] = '156F729F-E8E5-408F-902F-3F723E5FF735' AND [RelatedEntityID] = '9A014981-385C-416B-A7EA-8467352036DF' AND [RelatedEntityJoinField] = 'DecisionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('204427a3-3293-4585-b279-0cb658ec4f06', '156F729F-E8E5-408F-902F-3F723E5FF735', '9A014981-385C-416B-A7EA-8467352036DF', 'DecisionID', 'One To Many', 1, 1, 3, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Decisions -> MJ_BizApps_Credentialing: Decision Conditions (One To Many via DecisionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '81f5ce4d-5350-468c-826b-d08d0a6ac810' OR ([EntityID] = '156F729F-E8E5-408F-902F-3F723E5FF735' AND [RelatedEntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND [RelatedEntityJoinField] = 'DecisionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('81f5ce4d-5350-468c-826b-d08d0a6ac810', '156F729F-E8E5-408F-902F-3F723E5FF735', 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', 'DecisionID', 'One To Many', 1, 1, 4, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Team Reports -> MJ_BizApps_Credentialing: Report Responses (One To Many via TeamReportID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '0fbd6ae3-6443-4e57-a84f-1e6b6ee0ad73' OR ([EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND [RelatedEntityJoinField] = 'TeamReportID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('0fbd6ae3-6443-4e57-a84f-1e6b6ee0ad73', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', '39E3E435-9717-4F92-B945-8ADAD5AB73B1', 'TeamReportID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Team Reports -> MJ_BizApps_Credentialing: Team Report Findings (One To Many via TeamReportID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '458c60e3-9b74-4090-9afb-1942afd65871' OR ([EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND [RelatedEntityJoinField] = 'TeamReportID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('458c60e3-9b74-4090-9afb-1942afd65871', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', '513DAB70-8C52-43CD-9A6D-E66175ECC64B', 'TeamReportID', 'One To Many', 1, 1, 2, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Team Reports (One To Many via SubmittedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '064bc236-8036-4724-9ff7-43c2fd686a1d' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityJoinField] = 'SubmittedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('064bc236-8036-4724-9ff7-43c2fd686a1d', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', 'SubmittedByUserID', 'One To Many', 1, 1, 181, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Team Reports (One To Many via ReleasedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'b9a7abea-09a3-4880-90b8-8ab27b298038' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityJoinField] = 'ReleasedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('b9a7abea-09a3-4880-90b8-8ab27b298038', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', 'ReleasedByUserID', 'One To Many', 1, 1, 182, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Report Responses (One To Many via SubmittedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '33cdc083-957c-4a6d-b7ae-fb62a2d3c68a' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND [RelatedEntityJoinField] = 'SubmittedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('33cdc083-957c-4a6d-b7ae-fb62a2d3c68a', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '39E3E435-9717-4F92-B945-8ADAD5AB73B1', 'SubmittedByUserID', 'One To Many', 1, 1, 183, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Credentialing: Decision Conditions (One To Many via ResolvedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '66b1cb4d-2cd9-4820-a4a8-76d3a0ab223d' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND [RelatedEntityJoinField] = 'ResolvedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('66b1cb4d-2cd9-4820-a4a8-76d3a0ab223d', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', 'ResolvedByUserID', 'One To Many', 1, 1, 184, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Common: Organizations -> MJ_BizApps_Credentialing: Credential Scopes (One To Many via OrganizationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'e310cdbd-2b76-4f60-b76c-5d53f3bc9205' OR ([EntityID] = 'C70448F9-9792-41D7-A82C-784B66429D54' AND [RelatedEntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND [RelatedEntityJoinField] = 'OrganizationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('e310cdbd-2b76-4f60-b76c-5d53f3bc9205', 'C70448F9-9792-41D7-A82C-784B66429D54', '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', 'OrganizationID', 'One To Many', 1, 1, 8, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Common: Organizations -> MJ_BizApps_Credentialing: Decision Scopes (One To Many via OrganizationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '27e4d15c-1195-4c58-ba4f-30e6cbcf53db' OR ([EntityID] = 'C70448F9-9792-41D7-A82C-784B66429D54' AND [RelatedEntityID] = '9A014981-385C-416B-A7EA-8467352036DF' AND [RelatedEntityJoinField] = 'OrganizationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('27e4d15c-1195-4c58-ba4f-30e6cbcf53db', 'C70448F9-9792-41D7-A82C-784B66429D54', '9A014981-385C-416B-A7EA-8467352036DF', 'OrganizationID', 'One To Many', 1, 1, 9, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Team Reports (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '59ecec55-791b-4902-afb3-3b9a817076d0' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('59ecec55-791b-4902-afb3-3b9a817076d0', '32C23034-191B-412A-98DA-837F13525AAA', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', 'ApplicationID', 'One To Many', 1, 1, 15, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Application Standard Scopes (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'f18412af-931b-41b4-b38a-41c432aa9b58' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('f18412af-931b-41b4-b38a-41c432aa9b58', '32C23034-191B-412A-98DA-837F13525AAA', 'DC494920-BAD2-4603-AB85-880E145EBAE1', 'ApplicationID', 'One To Many', 1, 1, 16, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Report Responses (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '4089f73a-164c-445b-93a2-5b7402f635a4' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('4089f73a-164c-445b-93a2-5b7402f635a4', '32C23034-191B-412A-98DA-837F13525AAA', '39E3E435-9717-4F92-B945-8ADAD5AB73B1', 'ApplicationID', 'One To Many', 1, 1, 17, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Decision Conditions (One To Many via MonitoringApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'ed141b9c-4e63-487f-8164-53c81fd392f0' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND [RelatedEntityJoinField] = 'MonitoringApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('ed141b9c-4e63-487f-8164-53c81fd392f0', '32C23034-191B-412A-98DA-837F13525AAA', 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', 'MonitoringApplicationID', 'One To Many', 1, 1, 18, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Review Teams (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '2c5aaf98-8124-46ed-8fe3-7be5d30d1978' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('2c5aaf98-8124-46ed-8fe3-7be5d30d1978', '32C23034-191B-412A-98DA-837F13525AAA', '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', 'ApplicationID', 'One To Many', 1, 1, 19, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Applications -> MJ_BizApps_Credentialing: Site Visits (One To Many via ApplicationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'db9e7aa3-2426-4705-bdc5-6cdd805e0fdf' OR ([EntityID] = '32C23034-191B-412A-98DA-837F13525AAA' AND [RelatedEntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND [RelatedEntityJoinField] = 'ApplicationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('db9e7aa3-2426-4705-bdc5-6cdd805e0fdf', '32C23034-191B-412A-98DA-837F13525AAA', '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', 'ApplicationID', 'One To Many', 1, 1, 20, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Report Responses -> MJ_BizApps_Credentialing: Application Documents (One To Many via ReportResponseID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'd3a56bac-ec2b-451e-8295-5a66ca5a737a' OR ([EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND [RelatedEntityID] = 'E3F6DEB2-D124-478D-A88C-AE856162B461' AND [RelatedEntityJoinField] = 'ReportResponseID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('d3a56bac-ec2b-451e-8295-5a66ca5a737a', '39E3E435-9717-4F92-B945-8ADAD5AB73B1', 'E3F6DEB2-D124-478D-A88C-AE856162B461', 'ReportResponseID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Programs -> MJ_BizApps_Credentialing: Program Outcomes (One To Many via ProgramID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '6726d98e-d9a7-4bb7-a266-0f8331e7e8fa' OR ([EntityID] = 'C57CD8EC-7A87-4B99-AAF3-9B71DF863571' AND [RelatedEntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND [RelatedEntityJoinField] = 'ProgramID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('6726d98e-d9a7-4bb7-a266-0f8331e7e8fa', 'C57CD8EC-7A87-4B99-AAF3-9B71DF863571', '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', 'ProgramID', 'One To Many', 1, 1, 4, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Decision Conditions -> MJ_BizApps_Credentialing: Decision Condition Standards (One To Many via DecisionConditionID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '2db8e95d-d8fd-4dd4-856f-456c4ea65d7a' OR ([EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND [RelatedEntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND [RelatedEntityJoinField] = 'DecisionConditionID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('2db8e95d-d8fd-4dd4-856f-456c4ea65d7a', 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', 'DecisionConditionID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Review Observations -> MJ_BizApps_Credentialing: Team Report Findings (One To Many via ReviewObservationID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'd9ba3662-be7c-4972-b321-8d3cdf3b9632' OR ([EntityID] = 'A4559BC6-9D1C-4750-A54C-C185F92BD89E' AND [RelatedEntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND [RelatedEntityJoinField] = 'ReviewObservationID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('d9ba3662-be7c-4972-b321-8d3cdf3b9632', 'A4559BC6-9D1C-4750-A54C-C185F92BD89E', '513DAB70-8C52-43CD-9A6D-E66175ECC64B', 'ReviewObservationID', 'One To Many', 1, 1, 7, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Review Teams -> MJ_BizApps_Credentialing: Team Reports (One To Many via ReviewTeamID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '4aa5a626-98fe-4080-92e6-877fefac488b' OR ([EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND [RelatedEntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityJoinField] = 'ReviewTeamID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('4aa5a626-98fe-4080-92e6-877fefac488b', '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', 'ReviewTeamID', 'One To Many', 1, 1, 1, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Review Teams -> MJ_BizApps_Credentialing: Review Assignments (One To Many via ReviewTeamID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '8798c59d-3443-4e00-83f4-d520534bf477' OR ([EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND [RelatedEntityID] = '34F56991-F529-4384-9CA4-DB5D3910D9CE' AND [RelatedEntityJoinField] = 'ReviewTeamID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('8798c59d-3443-4e00-83f4-d520534bf477', '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', '34F56991-F529-4384-9CA4-DB5D3910D9CE', 'ReviewTeamID', 'One To Many', 1, 1, 2, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Review Teams -> MJ_BizApps_Credentialing: Site Visits (One To Many via ReviewTeamID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = 'd5e83828-4bb5-42e8-a9a0-c06da01a4849' OR ([EntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND [RelatedEntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND [RelatedEntityJoinField] = 'ReviewTeamID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('d5e83828-4bb5-42e8-a9a0-c06da01a4849', '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', 'ReviewTeamID', 'One To Many', 1, 1, 3, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Team Reports (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '9f54fcaf-8055-4893-8c80-35187e8153a5' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('9f54fcaf-8055-4893-8c80-35187e8153a5', '208290B3-A754-4C7A-94E7-E7279A8529F1', '2B59D830-65AD-465B-9CEA-511AC2E9F51B', 'SubjectID', 'One To Many', 1, 1, 28, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Credential Scopes (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '5ed1ddb6-d434-4dfb-ac1f-29ae2a03ac2d' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('5ed1ddb6-d434-4dfb-ac1f-29ae2a03ac2d', '208290B3-A754-4C7A-94E7-E7279A8529F1', '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', 'SubjectID', 'One To Many', 1, 1, 29, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Decision Scopes (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '1bd4d0d0-0a53-4880-9513-a56a5591465d' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '9A014981-385C-416B-A7EA-8467352036DF' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('1bd4d0d0-0a53-4880-9513-a56a5591465d', '208290B3-A754-4C7A-94E7-E7279A8529F1', '9A014981-385C-416B-A7EA-8467352036DF', 'SubjectID', 'One To Many', 1, 1, 30, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Application Standard Scopes (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '6cfe359d-3ba6-42e5-9b40-9d415f2fb1b8' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = 'DC494920-BAD2-4603-AB85-880E145EBAE1' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('6cfe359d-3ba6-42e5-9b40-9d415f2fb1b8', '208290B3-A754-4C7A-94E7-E7279A8529F1', 'DC494920-BAD2-4603-AB85-880E145EBAE1', 'SubjectID', 'One To Many', 1, 1, 31, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Report Responses (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '00826393-392d-4d80-a8ef-4c58ed1b41af' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('00826393-392d-4d80-a8ef-4c58ed1b41af', '208290B3-A754-4C7A-94E7-E7279A8529F1', '39E3E435-9717-4F92-B945-8ADAD5AB73B1', 'SubjectID', 'One To Many', 1, 1, 32, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Decision Conditions (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '59a3a261-2612-48c9-9bc7-1e6ced19f3db' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('59a3a261-2612-48c9-9bc7-1e6ced19f3db', '208290B3-A754-4C7A-94E7-E7279A8529F1', 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', 'SubjectID', 'One To Many', 1, 1, 33, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Decision Condition Standards (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '998682bd-71cd-480e-bc7b-3a2da82c4355' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('998682bd-71cd-480e-bc7b-3a2da82c4355', '208290B3-A754-4C7A-94E7-E7279A8529F1', '1B1DD5AC-979E-4E57-93A8-C491AC4AC96B', 'SubjectID', 'One To Many', 1, 1, 34, GETUTCDATE(), GETUTCDATE())
   END;
                    
/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Review Teams (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '6e259dad-b242-4191-b644-761bb45b9546' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('6e259dad-b242-4191-b644-761bb45b9546', '208290B3-A754-4C7A-94E7-E7279A8529F1', '42FC18D4-3AD0-4116-8524-CB22E6CC0D1A', 'SubjectID', 'One To Many', 1, 1, 35, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Team Report Findings (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '6c39f3f0-491e-4477-8a71-6187094c4896' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '513DAB70-8C52-43CD-9A6D-E66175ECC64B' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('6c39f3f0-491e-4477-8a71-6187094c4896', '208290B3-A754-4C7A-94E7-E7279A8529F1', '513DAB70-8C52-43CD-9A6D-E66175ECC64B', 'SubjectID', 'One To Many', 1, 1, 36, GETUTCDATE(), GETUTCDATE())
   END;


/* Create Entity Relationship: MJ_BizApps_Credentialing: Subjects -> MJ_BizApps_Credentialing: Site Visits (One To Many via SubjectID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '2babccd1-7893-4e5f-a166-af4449a57c15' OR ([EntityID] = '208290B3-A754-4C7A-94E7-E7279A8529F1' AND [RelatedEntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND [RelatedEntityJoinField] = 'SubjectID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('2babccd1-7893-4e5f-a166-af4449a57c15', '208290B3-A754-4C7A-94E7-E7279A8529F1', '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', 'SubjectID', 'One To Many', 1, 1, 37, GETUTCDATE(), GETUTCDATE())
   END;

/* SQL text to sync schema info from database schemas */

/* Index for Foreign Keys for ApplicationDocument */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Documents
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table ApplicationDocument
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationDocument_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationDocument_ApplicationID ON [${flyway:defaultSchema}].[ApplicationDocument] ([ApplicationID]);

-- Index for foreign key SubjectID in table ApplicationDocument
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationDocument_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationDocument_SubjectID ON [${flyway:defaultSchema}].[ApplicationDocument] ([SubjectID]);

-- Index for foreign key EvidenceDocumentID in table ApplicationDocument
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationDocument_EvidenceDocumentID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationDocument_EvidenceDocumentID ON [${flyway:defaultSchema}].[ApplicationDocument] ([EvidenceDocumentID]);

-- Index for foreign key DocumentAttestationID in table ApplicationDocument
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationDocument_DocumentAttestationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'DocumentAttestationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationDocument_DocumentAttestationID ON [${flyway:defaultSchema}].[ApplicationDocument] ([DocumentAttestationID]);

-- Index for foreign key ReportResponseID in table ApplicationDocument
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationDocument_ReportResponseID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationDocument]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReportResponseID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationDocument_ReportResponseID ON [${flyway:defaultSchema}].[ApplicationDocument] ([ReportResponseID]);

/* Base View SQL for MJ_BizApps_Credentialing: Application Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Documents
-- Item: vwApplicationDocuments
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Application Documents
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ApplicationDocument
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwApplicationDocuments]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwApplicationDocuments];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwApplicationDocuments]
AS
SELECT
    a.*
FROM
    [${flyway:defaultSchema}].[ApplicationDocument] AS a
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationDocuments] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationDocuments] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationDocuments] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Application Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Documents
-- Item: Permissions for vwApplicationDocuments
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationDocuments] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwApplicationDocuments] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationDocuments] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Application Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Documents
-- Item: spCreateApplicationDocument
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ApplicationDocument
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateApplicationDocument]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationDocument];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationDocument]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @EvidenceDocumentID_Clear bit = 0,
    @EvidenceDocumentID uniqueidentifier = NULL,
    @DocumentAttestationID_Clear bit = 0,
    @DocumentAttestationID uniqueidentifier = NULL,
    @FrozenAt datetimeoffset,
    @ReportResponseID_Clear bit = 0,
    @ReportResponseID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ApplicationDocument]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [EvidenceDocumentID],
                [DocumentAttestationID],
                [FrozenAt],
                [ReportResponseID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, NULL) END,
                CASE WHEN @DocumentAttestationID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentAttestationID, NULL) END,
                @FrozenAt,
                CASE WHEN @ReportResponseID_Clear = 1 THEN NULL ELSE ISNULL(@ReportResponseID, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ApplicationDocument]
            (
                [ApplicationID],
                [SubjectID],
                [EvidenceDocumentID],
                [DocumentAttestationID],
                [FrozenAt],
                [ReportResponseID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                CASE WHEN @EvidenceDocumentID_Clear = 1 THEN NULL ELSE ISNULL(@EvidenceDocumentID, NULL) END,
                CASE WHEN @DocumentAttestationID_Clear = 1 THEN NULL ELSE ISNULL(@DocumentAttestationID, NULL) END,
                @FrozenAt,
                CASE WHEN @ReportResponseID_Clear = 1 THEN NULL ELSE ISNULL(@ReportResponseID, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwApplicationDocuments] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationDocument] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Application Documents */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationDocument] TO [cdp_Developer], [cdp_Integration];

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
    @FrozenAt datetimeoffset = NULL,
    @ReportResponseID_Clear bit = 0,
    @ReportResponseID uniqueidentifier = NULL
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
        [ReportResponseID] = CASE WHEN @ReportResponseID_Clear = 1 THEN NULL ELSE ISNULL(@ReportResponseID, [ReportResponseID]) END,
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

/* spDelete SQL for MJ_BizApps_Credentialing: Application Documents */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Documents
-- Item: spDeleteApplicationDocument
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ApplicationDocument
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteApplicationDocument]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationDocument];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationDocument]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ApplicationDocument]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationDocument] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Application Documents */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationDocument] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationDocument] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationDocument] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for ApplicationStandardScope */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table ApplicationStandardScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationStandardScope_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationStandardScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationStandardScope]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationStandardScope_ApplicationID ON [${flyway:defaultSchema}].[ApplicationStandardScope] ([ApplicationID]);

-- Index for foreign key SubjectID in table ApplicationStandardScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationStandardScope_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationStandardScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationStandardScope]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationStandardScope_SubjectID ON [${flyway:defaultSchema}].[ApplicationStandardScope] ([SubjectID]);

-- Index for foreign key StandardID in table ApplicationStandardScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ApplicationStandardScope_StandardID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationStandardScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ApplicationStandardScope]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'StandardID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ApplicationStandardScope_StandardID ON [${flyway:defaultSchema}].[ApplicationStandardScope] ([StandardID]);

/* Base View SQL for MJ_BizApps_Credentialing: Application Standard Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
-- Item: vwApplicationStandardScopes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Application Standard Scopes
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ApplicationStandardScope
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwApplicationStandardScopes]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwApplicationStandardScopes];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwApplicationStandardScopes]
AS
SELECT
    a.*
FROM
    [${flyway:defaultSchema}].[ApplicationStandardScope] AS a
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationStandardScopes] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Application Standard Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
-- Item: Permissions for vwApplicationStandardScopes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwApplicationStandardScopes] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Application Standard Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
-- Item: spCreateApplicationStandardScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ApplicationStandardScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateApplicationStandardScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationStandardScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateApplicationStandardScope]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @StandardID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ApplicationStandardScope]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [StandardID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @StandardID
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ApplicationStandardScope]
            (
                [ApplicationID],
                [SubjectID],
                [StandardID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @StandardID
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwApplicationStandardScopes] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationStandardScope] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Application Standard Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateApplicationStandardScope] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Application Standard Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
-- Item: spUpdateApplicationStandardScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ApplicationStandardScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateApplicationStandardScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationStandardScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateApplicationStandardScope]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @StandardID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ApplicationStandardScope]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [StandardID] = ISNULL(@StandardID, [StandardID]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwApplicationStandardScopes] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwApplicationStandardScopes]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStandardScope] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ApplicationStandardScope table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateApplicationStandardScope]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateApplicationStandardScope];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateApplicationStandardScope
ON [${flyway:defaultSchema}].[ApplicationStandardScope]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ApplicationStandardScope]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ApplicationStandardScope] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Application Standard Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateApplicationStandardScope] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Application Standard Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Application Standard Scopes
-- Item: spDeleteApplicationStandardScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ApplicationStandardScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteApplicationStandardScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationStandardScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteApplicationStandardScope]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ApplicationStandardScope]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationStandardScope] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Application Standard Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteApplicationStandardScope] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID E9C86BD9-DDAA-4CFE-A840-2A77FC2D1AB0 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='E9C86BD9-DDAA-4CFE-A840-2A77FC2D1AB0', @RelatedEntityNameFieldMap='Organization';

/* SQL text to update entity field related entity name field map for entity field ID 897CD173-78A3-4DAB-B3ED-1CD33EF19CA4 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='897CD173-78A3-4DAB-B3ED-1CD33EF19CA4', @RelatedEntityNameFieldMap='ResolvedByUser';

/* SQL text to update entity field related entity name field map for entity field ID 600AAF4C-AE80-406E-B790-EF8F9F82EAD5 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='600AAF4C-AE80-406E-B790-EF8F9F82EAD5', @RelatedEntityNameFieldMap='Organization';

/* Index for Foreign Keys for CredentialScope */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Scopes
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key CredentialID in table CredentialScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_CredentialScope_CredentialID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialScope]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_CredentialScope_CredentialID ON [${flyway:defaultSchema}].[CredentialScope] ([CredentialID]);

-- Index for foreign key SubjectID in table CredentialScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_CredentialScope_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialScope]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_CredentialScope_SubjectID ON [${flyway:defaultSchema}].[CredentialScope] ([SubjectID]);

-- Index for foreign key OrganizationID in table CredentialScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_CredentialScope_OrganizationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialScope]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'OrganizationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_CredentialScope_OrganizationID ON [${flyway:defaultSchema}].[CredentialScope] ([OrganizationID]);

/* Base View SQL for MJ_BizApps_Credentialing: Credential Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Scopes
-- Item: vwCredentialScopes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Credential Scopes
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  CredentialScope
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwCredentialScopes]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwCredentialScopes];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwCredentialScopes]
AS
SELECT
    c.*,
    mjBizAppsCommonOrganization_OrganizationID.[Name] AS [Organization]
FROM
    [${flyway:defaultSchema}].[CredentialScope] AS c
LEFT OUTER JOIN
    [__mj_BizAppsCommon].[Organization] AS mjBizAppsCommonOrganization_OrganizationID
  ON
    [c].[OrganizationID] = mjBizAppsCommonOrganization_OrganizationID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentialScopes] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Credential Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Scopes
-- Item: Permissions for vwCredentialScopes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentialScopes] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Credential Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Scopes
-- Item: spCreateCredentialScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR CredentialScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateCredentialScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateCredentialScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateCredentialScope]
    @ID uniqueidentifier = NULL,
    @CredentialID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @OrganizationID uniqueidentifier,
    @Label nvarchar(255),
    @RemovedOn_Clear bit = 0,
    @RemovedOn date = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[CredentialScope]
            (
                [ID],
                [CredentialID],
                [SubjectID],
                [OrganizationID],
                [Label],
                [RemovedOn]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @CredentialID,
                @SubjectID,
                @OrganizationID,
                @Label,
                CASE WHEN @RemovedOn_Clear = 1 THEN NULL ELSE ISNULL(@RemovedOn, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[CredentialScope]
            (
                [CredentialID],
                [SubjectID],
                [OrganizationID],
                [Label],
                [RemovedOn]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @CredentialID,
                @SubjectID,
                @OrganizationID,
                @Label,
                CASE WHEN @RemovedOn_Clear = 1 THEN NULL ELSE ISNULL(@RemovedOn, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwCredentialScopes] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialScope] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Credential Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialScope] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Credential Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Scopes
-- Item: spUpdateCredentialScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR CredentialScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateCredentialScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateCredentialScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateCredentialScope]
    @ID uniqueidentifier,
    @CredentialID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @OrganizationID uniqueidentifier = NULL,
    @Label nvarchar(255) = NULL,
    @RemovedOn_Clear bit = 0,
    @RemovedOn date = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[CredentialScope]
    SET
        [CredentialID] = ISNULL(@CredentialID, [CredentialID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [OrganizationID] = ISNULL(@OrganizationID, [OrganizationID]),
        [Label] = ISNULL(@Label, [Label]),
        [RemovedOn] = CASE WHEN @RemovedOn_Clear = 1 THEN NULL ELSE ISNULL(@RemovedOn, [RemovedOn]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwCredentialScopes] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwCredentialScopes]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialScope] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the CredentialScope table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateCredentialScope]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateCredentialScope];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateCredentialScope
ON [${flyway:defaultSchema}].[CredentialScope]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[CredentialScope]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[CredentialScope] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Credential Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateCredentialScope] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Credential Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Scopes
-- Item: spDeleteCredentialScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR CredentialScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteCredentialScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteCredentialScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteCredentialScope]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[CredentialScope]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialScope] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Credential Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialScope] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for CredentialStatusChange */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Status Changes
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key CredentialID in table CredentialStatusChange
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_CredentialStatusChange_CredentialID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialStatusChange]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialStatusChange]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_CredentialStatusChange_CredentialID ON [${flyway:defaultSchema}].[CredentialStatusChange] ([CredentialID]);

-- Index for foreign key SubjectID in table CredentialStatusChange
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_CredentialStatusChange_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialStatusChange]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialStatusChange]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_CredentialStatusChange_SubjectID ON [${flyway:defaultSchema}].[CredentialStatusChange] ([SubjectID]);

-- Index for foreign key ChangedByUserID in table CredentialStatusChange
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_CredentialStatusChange_ChangedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialStatusChange]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[CredentialStatusChange]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ChangedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_CredentialStatusChange_ChangedByUserID ON [${flyway:defaultSchema}].[CredentialStatusChange] ([ChangedByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Credential Status Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Status Changes
-- Item: vwCredentialStatusChanges
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Credential Status Changes
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  CredentialStatusChange
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwCredentialStatusChanges]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwCredentialStatusChanges];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwCredentialStatusChanges]
AS
SELECT
    c.*,
    MJUser_ChangedByUserID.[Name] AS [ChangedByUser]
FROM
    [${flyway:defaultSchema}].[CredentialStatusChange] AS c
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ChangedByUserID
  ON
    [c].[ChangedByUserID] = MJUser_ChangedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentialStatusChanges] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentialStatusChanges] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentialStatusChanges] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Credential Status Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Status Changes
-- Item: Permissions for vwCredentialStatusChanges
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentialStatusChanges] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwCredentialStatusChanges] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwCredentialStatusChanges] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Credential Status Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Status Changes
-- Item: spCreateCredentialStatusChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR CredentialStatusChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateCredentialStatusChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateCredentialStatusChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateCredentialStatusChange]
    @ID uniqueidentifier = NULL,
    @CredentialID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @FromStatus nvarchar(20),
    @ToStatus nvarchar(20),
    @Reason nvarchar(MAX),
    @ChangedByUserID_Clear bit = 0,
    @ChangedByUserID uniqueidentifier = NULL,
    @ChangedAt datetimeoffset,
    @ChangeKind nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[CredentialStatusChange]
            (
                [ID],
                [CredentialID],
                [SubjectID],
                [FromStatus],
                [ToStatus],
                [Reason],
                [ChangedByUserID],
                [ChangedAt],
                [ChangeKind]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @CredentialID,
                @SubjectID,
                @FromStatus,
                @ToStatus,
                @Reason,
                CASE WHEN @ChangedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ChangedByUserID, NULL) END,
                @ChangedAt,
                ISNULL(@ChangeKind, 'Status')
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[CredentialStatusChange]
            (
                [CredentialID],
                [SubjectID],
                [FromStatus],
                [ToStatus],
                [Reason],
                [ChangedByUserID],
                [ChangedAt],
                [ChangeKind]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @CredentialID,
                @SubjectID,
                @FromStatus,
                @ToStatus,
                @Reason,
                CASE WHEN @ChangedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ChangedByUserID, NULL) END,
                @ChangedAt,
                ISNULL(@ChangeKind, 'Status')
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwCredentialStatusChanges] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialStatusChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialStatusChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialStatusChange] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Credential Status Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialStatusChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialStatusChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateCredentialStatusChange] TO [cdp_Developer], [cdp_Integration];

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
    @ChangedAt datetimeoffset = NULL,
    @ChangeKind nvarchar(20) = NULL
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
        [ChangeKind] = ISNULL(@ChangeKind, [ChangeKind]),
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

/* spDelete SQL for MJ_BizApps_Credentialing: Credential Status Changes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credential Status Changes
-- Item: spDeleteCredentialStatusChange
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR CredentialStatusChange
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteCredentialStatusChange]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteCredentialStatusChange];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteCredentialStatusChange]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[CredentialStatusChange]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialStatusChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialStatusChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialStatusChange] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Credential Status Changes */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialStatusChange] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialStatusChange] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteCredentialStatusChange] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for Credential */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Credentials
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key SubjectID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_SubjectID ON [${flyway:defaultSchema}].[Credential] ([SubjectID]);

-- Index for foreign key ProgramID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_ProgramID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_ProgramID ON [${flyway:defaultSchema}].[Credential] ([ProgramID]);

-- Index for foreign key IssuingApplicationID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_IssuingApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'IssuingApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_IssuingApplicationID ON [${flyway:defaultSchema}].[Credential] ([IssuingApplicationID]);

-- Index for foreign key ImportBatchID in table Credential
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Credential_ImportBatchID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Credential]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_Credential_ImportBatchID ON [${flyway:defaultSchema}].[Credential] ([ImportBatchID]);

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
    @ImportKey nvarchar(200) = NULL,
    @Standing nvarchar(20) = NULL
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
                [ImportKey],
                [Standing]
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
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END,
                ISNULL(@Standing, 'Full')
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
                [ImportKey],
                [Standing]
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
                CASE WHEN @ImportKey_Clear = 1 THEN NULL ELSE ISNULL(@ImportKey, NULL) END,
                ISNULL(@Standing, 'Full')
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
    @ImportKey nvarchar(200) = NULL,
    @Standing nvarchar(20) = NULL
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
        [Standing] = ISNULL(@Standing, [Standing]),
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

/* Index for Foreign Keys for DecisionConditionStandard */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key DecisionConditionID in table DecisionConditionStandard
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionConditionStandard_DecisionConditionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionConditionStandard]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionConditionStandard]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'DecisionConditionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionConditionStandard_DecisionConditionID ON [${flyway:defaultSchema}].[DecisionConditionStandard] ([DecisionConditionID]);

-- Index for foreign key SubjectID in table DecisionConditionStandard
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionConditionStandard_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionConditionStandard]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionConditionStandard]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionConditionStandard_SubjectID ON [${flyway:defaultSchema}].[DecisionConditionStandard] ([SubjectID]);

/* Base View SQL for MJ_BizApps_Credentialing: Decision Condition Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
-- Item: vwDecisionConditionStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Decision Condition Standards
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  DecisionConditionStandard
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwDecisionConditionStandards]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwDecisionConditionStandards];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwDecisionConditionStandards]
AS
SELECT
    d.*
FROM
    [${flyway:defaultSchema}].[DecisionConditionStandard] AS d
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisionConditionStandards] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Decision Condition Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
-- Item: Permissions for vwDecisionConditionStandards
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisionConditionStandards] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Decision Condition Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
-- Item: spCreateDecisionConditionStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR DecisionConditionStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateDecisionConditionStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateDecisionConditionStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateDecisionConditionStandard]
    @ID uniqueidentifier = NULL,
    @DecisionConditionID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @StandardLineageKey nvarchar(100)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[DecisionConditionStandard]
            (
                [ID],
                [DecisionConditionID],
                [SubjectID],
                [StandardLineageKey]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @DecisionConditionID,
                @SubjectID,
                @StandardLineageKey
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[DecisionConditionStandard]
            (
                [DecisionConditionID],
                [SubjectID],
                [StandardLineageKey]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @DecisionConditionID,
                @SubjectID,
                @StandardLineageKey
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwDecisionConditionStandards] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecisionConditionStandard] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Decision Condition Standards */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecisionConditionStandard] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Decision Condition Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
-- Item: spUpdateDecisionConditionStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR DecisionConditionStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateDecisionConditionStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateDecisionConditionStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateDecisionConditionStandard]
    @ID uniqueidentifier,
    @DecisionConditionID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @StandardLineageKey nvarchar(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[DecisionConditionStandard]
    SET
        [DecisionConditionID] = ISNULL(@DecisionConditionID, [DecisionConditionID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [StandardLineageKey] = ISNULL(@StandardLineageKey, [StandardLineageKey]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwDecisionConditionStandards] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwDecisionConditionStandards]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecisionConditionStandard] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the DecisionConditionStandard table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateDecisionConditionStandard]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateDecisionConditionStandard];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateDecisionConditionStandard
ON [${flyway:defaultSchema}].[DecisionConditionStandard]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[DecisionConditionStandard]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[DecisionConditionStandard] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Decision Condition Standards */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecisionConditionStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Decision Condition Standards */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Condition Standards
-- Item: spDeleteDecisionConditionStandard
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR DecisionConditionStandard
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteDecisionConditionStandard]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteDecisionConditionStandard];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteDecisionConditionStandard]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[DecisionConditionStandard]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecisionConditionStandard] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Decision Condition Standards */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecisionConditionStandard] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for DecisionCondition */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Conditions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key DecisionID in table DecisionCondition
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionCondition_DecisionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'DecisionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionCondition_DecisionID ON [${flyway:defaultSchema}].[DecisionCondition] ([DecisionID]);

-- Index for foreign key SubjectID in table DecisionCondition
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionCondition_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionCondition_SubjectID ON [${flyway:defaultSchema}].[DecisionCondition] ([SubjectID]);

-- Index for foreign key MonitoringApplicationID in table DecisionCondition
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionCondition_MonitoringApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'MonitoringApplicationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionCondition_MonitoringApplicationID ON [${flyway:defaultSchema}].[DecisionCondition] ([MonitoringApplicationID]);

-- Index for foreign key ResolvedByUserID in table DecisionCondition
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionCondition_ResolvedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionCondition]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ResolvedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionCondition_ResolvedByUserID ON [${flyway:defaultSchema}].[DecisionCondition] ([ResolvedByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Decision Conditions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Conditions
-- Item: vwDecisionConditions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Decision Conditions
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  DecisionCondition
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwDecisionConditions]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwDecisionConditions];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwDecisionConditions]
AS
SELECT
    d.*,
    MJUser_ResolvedByUserID.[Name] AS [ResolvedByUser]
FROM
    [${flyway:defaultSchema}].[DecisionCondition] AS d
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ResolvedByUserID
  ON
    [d].[ResolvedByUserID] = MJUser_ResolvedByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisionConditions] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Decision Conditions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Conditions
-- Item: Permissions for vwDecisionConditions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisionConditions] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Decision Conditions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Conditions
-- Item: spCreateDecisionCondition
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR DecisionCondition
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateDecisionCondition]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateDecisionCondition];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateDecisionCondition]
    @ID uniqueidentifier = NULL,
    @DecisionID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @Sequence int = NULL,
    @Body nvarchar(MAX),
    @DueOn date,
    @Status nvarchar(20) = NULL,
    @MonitoringApplicationID_Clear bit = 0,
    @MonitoringApplicationID uniqueidentifier = NULL,
    @ResolvedByUserID_Clear bit = 0,
    @ResolvedByUserID uniqueidentifier = NULL,
    @ResolvedAt_Clear bit = 0,
    @ResolvedAt datetimeoffset = NULL,
    @ResolutionNote_Clear bit = 0,
    @ResolutionNote nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[DecisionCondition]
            (
                [ID],
                [DecisionID],
                [SubjectID],
                [Sequence],
                [Body],
                [DueOn],
                [Status],
                [MonitoringApplicationID],
                [ResolvedByUserID],
                [ResolvedAt],
                [ResolutionNote]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @DecisionID,
                @SubjectID,
                ISNULL(@Sequence, 0),
                @Body,
                @DueOn,
                ISNULL(@Status, 'Open'),
                CASE WHEN @MonitoringApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@MonitoringApplicationID, NULL) END,
                CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, NULL) END,
                CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, NULL) END,
                CASE WHEN @ResolutionNote_Clear = 1 THEN NULL ELSE ISNULL(@ResolutionNote, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[DecisionCondition]
            (
                [DecisionID],
                [SubjectID],
                [Sequence],
                [Body],
                [DueOn],
                [Status],
                [MonitoringApplicationID],
                [ResolvedByUserID],
                [ResolvedAt],
                [ResolutionNote]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @DecisionID,
                @SubjectID,
                ISNULL(@Sequence, 0),
                @Body,
                @DueOn,
                ISNULL(@Status, 'Open'),
                CASE WHEN @MonitoringApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@MonitoringApplicationID, NULL) END,
                CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, NULL) END,
                CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, NULL) END,
                CASE WHEN @ResolutionNote_Clear = 1 THEN NULL ELSE ISNULL(@ResolutionNote, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwDecisionConditions] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecisionCondition] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Decision Conditions */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecisionCondition] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Decision Conditions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Conditions
-- Item: spUpdateDecisionCondition
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR DecisionCondition
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateDecisionCondition]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateDecisionCondition];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateDecisionCondition]
    @ID uniqueidentifier,
    @DecisionID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Sequence int = NULL,
    @Body nvarchar(MAX) = NULL,
    @DueOn date = NULL,
    @Status nvarchar(20) = NULL,
    @MonitoringApplicationID_Clear bit = 0,
    @MonitoringApplicationID uniqueidentifier = NULL,
    @ResolvedByUserID_Clear bit = 0,
    @ResolvedByUserID uniqueidentifier = NULL,
    @ResolvedAt_Clear bit = 0,
    @ResolvedAt datetimeoffset = NULL,
    @ResolutionNote_Clear bit = 0,
    @ResolutionNote nvarchar(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[DecisionCondition]
    SET
        [DecisionID] = ISNULL(@DecisionID, [DecisionID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [Body] = ISNULL(@Body, [Body]),
        [DueOn] = ISNULL(@DueOn, [DueOn]),
        [Status] = ISNULL(@Status, [Status]),
        [MonitoringApplicationID] = CASE WHEN @MonitoringApplicationID_Clear = 1 THEN NULL ELSE ISNULL(@MonitoringApplicationID, [MonitoringApplicationID]) END,
        [ResolvedByUserID] = CASE WHEN @ResolvedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedByUserID, [ResolvedByUserID]) END,
        [ResolvedAt] = CASE WHEN @ResolvedAt_Clear = 1 THEN NULL ELSE ISNULL(@ResolvedAt, [ResolvedAt]) END,
        [ResolutionNote] = CASE WHEN @ResolutionNote_Clear = 1 THEN NULL ELSE ISNULL(@ResolutionNote, [ResolutionNote]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwDecisionConditions] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwDecisionConditions]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecisionCondition] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the DecisionCondition table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateDecisionCondition]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateDecisionCondition];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateDecisionCondition
ON [${flyway:defaultSchema}].[DecisionCondition]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[DecisionCondition]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[DecisionCondition] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Decision Conditions */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecisionCondition] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Decision Conditions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Conditions
-- Item: spDeleteDecisionCondition
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR DecisionCondition
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteDecisionCondition]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteDecisionCondition];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteDecisionCondition]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[DecisionCondition]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecisionCondition] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Decision Conditions */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecisionCondition] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for DecisionScope */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Scopes
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key DecisionID in table DecisionScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionScope_DecisionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionScope]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'DecisionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionScope_DecisionID ON [${flyway:defaultSchema}].[DecisionScope] ([DecisionID]);

-- Index for foreign key SubjectID in table DecisionScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionScope_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionScope]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionScope_SubjectID ON [${flyway:defaultSchema}].[DecisionScope] ([SubjectID]);

-- Index for foreign key OrganizationID in table DecisionScope
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_DecisionScope_OrganizationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionScope]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[DecisionScope]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'OrganizationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_DecisionScope_OrganizationID ON [${flyway:defaultSchema}].[DecisionScope] ([OrganizationID]);

/* Base View SQL for MJ_BizApps_Credentialing: Decision Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Scopes
-- Item: vwDecisionScopes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Decision Scopes
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  DecisionScope
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwDecisionScopes]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwDecisionScopes];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwDecisionScopes]
AS
SELECT
    d.*,
    mjBizAppsCommonOrganization_OrganizationID.[Name] AS [Organization]
FROM
    [${flyway:defaultSchema}].[DecisionScope] AS d
LEFT OUTER JOIN
    [__mj_BizAppsCommon].[Organization] AS mjBizAppsCommonOrganization_OrganizationID
  ON
    [d].[OrganizationID] = mjBizAppsCommonOrganization_OrganizationID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisionScopes] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Decision Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Scopes
-- Item: Permissions for vwDecisionScopes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisionScopes] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Decision Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Scopes
-- Item: spCreateDecisionScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR DecisionScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateDecisionScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateDecisionScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateDecisionScope]
    @ID uniqueidentifier = NULL,
    @DecisionID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @OrganizationID uniqueidentifier,
    @Label nvarchar(255)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[DecisionScope]
            (
                [ID],
                [DecisionID],
                [SubjectID],
                [OrganizationID],
                [Label]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @DecisionID,
                @SubjectID,
                @OrganizationID,
                @Label
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[DecisionScope]
            (
                [DecisionID],
                [SubjectID],
                [OrganizationID],
                [Label]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @DecisionID,
                @SubjectID,
                @OrganizationID,
                @Label
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwDecisionScopes] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecisionScope] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Decision Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecisionScope] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Decision Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Scopes
-- Item: spUpdateDecisionScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR DecisionScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateDecisionScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateDecisionScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateDecisionScope]
    @ID uniqueidentifier,
    @DecisionID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @OrganizationID uniqueidentifier = NULL,
    @Label nvarchar(255) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[DecisionScope]
    SET
        [DecisionID] = ISNULL(@DecisionID, [DecisionID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [OrganizationID] = ISNULL(@OrganizationID, [OrganizationID]),
        [Label] = ISNULL(@Label, [Label]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwDecisionScopes] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwDecisionScopes]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecisionScope] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the DecisionScope table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateDecisionScope]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateDecisionScope];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateDecisionScope
ON [${flyway:defaultSchema}].[DecisionScope]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[DecisionScope]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[DecisionScope] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Decision Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateDecisionScope] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Decision Scopes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decision Scopes
-- Item: spDeleteDecisionScope
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR DecisionScope
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteDecisionScope]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteDecisionScope];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteDecisionScope]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[DecisionScope]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecisionScope] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Decision Scopes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecisionScope] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for Decision */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decisions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table Decision
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Decision_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_Decision_ApplicationID ON [${flyway:defaultSchema}].[Decision] ([ApplicationID]);

-- Index for foreign key SubjectID in table Decision
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Decision_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_Decision_SubjectID ON [${flyway:defaultSchema}].[Decision] ([SubjectID]);

-- Index for foreign key LetterFileID in table Decision
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Decision_LetterFileID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'LetterFileID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Decision_LetterFileID ON [${flyway:defaultSchema}].[Decision] ([LetterFileID]);

-- Index for foreign key SignedByUserID in table Decision
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Decision_SignedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SignedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Decision_SignedByUserID ON [${flyway:defaultSchema}].[Decision] ([SignedByUserID]);

-- Index for foreign key SupersedesDecisionID in table Decision
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Decision_SupersedesDecisionID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'SupersedesDecisionID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Decision_SupersedesDecisionID ON [${flyway:defaultSchema}].[Decision] ([SupersedesDecisionID]);

-- Index for foreign key ProgramOutcomeID in table Decision
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_Decision_ProgramOutcomeID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[Decision]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ProgramOutcomeID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_Decision_ProgramOutcomeID ON [${flyway:defaultSchema}].[Decision] ([ProgramOutcomeID]);

/* Base View SQL for MJ_BizApps_Credentialing: Decisions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decisions
-- Item: vwDecisions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Decisions
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  Decision
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwDecisions]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwDecisions];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwDecisions]
AS
SELECT
    d.*,
    MJFile_LetterFileID.[Name] AS [LetterFile],
    MJUser_SignedByUserID.[Name] AS [SignedByUser]
FROM
    [${flyway:defaultSchema}].[Decision] AS d
LEFT OUTER JOIN
    [${mjSchema}].[File] AS MJFile_LetterFileID
  ON
    [d].[LetterFileID] = MJFile_LetterFileID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_SignedByUserID
  ON
    [d].[SignedByUserID] = MJUser_SignedByUserID.[ID]
GO
REVOKE SELECT ON [${flyway:defaultSchema}].[vwDecisions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwDecisions] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisions] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Decisions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decisions
-- Item: Permissions for vwDecisions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

REVOKE SELECT ON [${flyway:defaultSchema}].[vwDecisions] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwDecisions] FROM [cdp_Integration]
GRANT SELECT ON [${flyway:defaultSchema}].[vwDecisions] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Decisions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decisions
-- Item: spCreateDecision
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR Decision
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateDecision]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateDecision];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateDecision]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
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
    @SupersedesDecisionID uniqueidentifier = NULL,
    @ProgramOutcomeID_Clear bit = 0,
    @ProgramOutcomeID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[Decision]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [Outcome],
                [Conditions],
                [EffectiveDate],
                [LetterText],
                [LetterFileID],
                [LetterHash],
                [Status],
                [SignedByUserID],
                [SignedAt],
                [SignerName],
                [SignerTitle],
                [ReturnedAt],
                [ReturnNote],
                [IsImported],
                [SupersedesDecisionID],
                [ProgramOutcomeID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, NULL) END,
                CASE WHEN @Conditions_Clear = 1 THEN NULL ELSE ISNULL(@Conditions, NULL) END,
                CASE WHEN @EffectiveDate_Clear = 1 THEN NULL ELSE ISNULL(@EffectiveDate, NULL) END,
                CASE WHEN @LetterText_Clear = 1 THEN NULL ELSE ISNULL(@LetterText, NULL) END,
                CASE WHEN @LetterFileID_Clear = 1 THEN NULL ELSE ISNULL(@LetterFileID, NULL) END,
                CASE WHEN @LetterHash_Clear = 1 THEN NULL ELSE ISNULL(@LetterHash, NULL) END,
                ISNULL(@Status, 'Draft'),
                CASE WHEN @SignedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SignedByUserID, NULL) END,
                CASE WHEN @SignedAt_Clear = 1 THEN NULL ELSE ISNULL(@SignedAt, NULL) END,
                CASE WHEN @SignerName_Clear = 1 THEN NULL ELSE ISNULL(@SignerName, NULL) END,
                CASE WHEN @SignerTitle_Clear = 1 THEN NULL ELSE ISNULL(@SignerTitle, NULL) END,
                CASE WHEN @ReturnedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReturnedAt, NULL) END,
                CASE WHEN @ReturnNote_Clear = 1 THEN NULL ELSE ISNULL(@ReturnNote, NULL) END,
                ISNULL(@IsImported, 0),
                CASE WHEN @SupersedesDecisionID_Clear = 1 THEN NULL ELSE ISNULL(@SupersedesDecisionID, NULL) END,
                CASE WHEN @ProgramOutcomeID_Clear = 1 THEN NULL ELSE ISNULL(@ProgramOutcomeID, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[Decision]
            (
                [ApplicationID],
                [SubjectID],
                [Outcome],
                [Conditions],
                [EffectiveDate],
                [LetterText],
                [LetterFileID],
                [LetterHash],
                [Status],
                [SignedByUserID],
                [SignedAt],
                [SignerName],
                [SignerTitle],
                [ReturnedAt],
                [ReturnNote],
                [IsImported],
                [SupersedesDecisionID],
                [ProgramOutcomeID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                CASE WHEN @Outcome_Clear = 1 THEN NULL ELSE ISNULL(@Outcome, NULL) END,
                CASE WHEN @Conditions_Clear = 1 THEN NULL ELSE ISNULL(@Conditions, NULL) END,
                CASE WHEN @EffectiveDate_Clear = 1 THEN NULL ELSE ISNULL(@EffectiveDate, NULL) END,
                CASE WHEN @LetterText_Clear = 1 THEN NULL ELSE ISNULL(@LetterText, NULL) END,
                CASE WHEN @LetterFileID_Clear = 1 THEN NULL ELSE ISNULL(@LetterFileID, NULL) END,
                CASE WHEN @LetterHash_Clear = 1 THEN NULL ELSE ISNULL(@LetterHash, NULL) END,
                ISNULL(@Status, 'Draft'),
                CASE WHEN @SignedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SignedByUserID, NULL) END,
                CASE WHEN @SignedAt_Clear = 1 THEN NULL ELSE ISNULL(@SignedAt, NULL) END,
                CASE WHEN @SignerName_Clear = 1 THEN NULL ELSE ISNULL(@SignerName, NULL) END,
                CASE WHEN @SignerTitle_Clear = 1 THEN NULL ELSE ISNULL(@SignerTitle, NULL) END,
                CASE WHEN @ReturnedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReturnedAt, NULL) END,
                CASE WHEN @ReturnNote_Clear = 1 THEN NULL ELSE ISNULL(@ReturnNote, NULL) END,
                ISNULL(@IsImported, 0),
                CASE WHEN @SupersedesDecisionID_Clear = 1 THEN NULL ELSE ISNULL(@SupersedesDecisionID, NULL) END,
                CASE WHEN @ProgramOutcomeID_Clear = 1 THEN NULL ELSE ISNULL(@ProgramOutcomeID, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwDecisions] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDecision] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDecision] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecision] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Decisions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDecision] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateDecision] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateDecision] TO [cdp_Developer], [cdp_Integration];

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
    @SupersedesDecisionID uniqueidentifier = NULL,
    @ProgramOutcomeID_Clear bit = 0,
    @ProgramOutcomeID uniqueidentifier = NULL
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
        [ProgramOutcomeID] = CASE WHEN @ProgramOutcomeID_Clear = 1 THEN NULL ELSE ISNULL(@ProgramOutcomeID, [ProgramOutcomeID]) END,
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

/* spDelete SQL for MJ_BizApps_Credentialing: Decisions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Decisions
-- Item: spDeleteDecision
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR Decision
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteDecision]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteDecision];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteDecision]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[Decision]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecision] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecision] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecision] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Decisions */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecision] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecision] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteDecision] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID 2CB48A96-6E91-4D22-9F83-D9796FA504F6 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='2CB48A96-6E91-4D22-9F83-D9796FA504F6', @RelatedEntityNameFieldMap='Program';

/* SQL text to update entity field related entity name field map for entity field ID F7D55F52-362C-4793-AF6D-C0446B07F634 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='F7D55F52-362C-4793-AF6D-C0446B07F634', @RelatedEntityNameFieldMap='SubmittedByUser';

/* Index for Foreign Keys for ProgramOutcome */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Outcomes
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ProgramID in table ProgramOutcome
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ProgramOutcome_ProgramID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramOutcome]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ProgramOutcome]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ProgramOutcome_ProgramID ON [${flyway:defaultSchema}].[ProgramOutcome] ([ProgramID]);

/* Base View SQL for MJ_BizApps_Credentialing: Program Outcomes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Outcomes
-- Item: vwProgramOutcomes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Program Outcomes
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ProgramOutcome
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwProgramOutcomes]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwProgramOutcomes];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwProgramOutcomes]
AS
SELECT
    p.*,
    mjBizAppsCredentialingProgram_ProgramID.[Name] AS [Program]
FROM
    [${flyway:defaultSchema}].[ProgramOutcome] AS p
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[Program] AS mjBizAppsCredentialingProgram_ProgramID
  ON
    [p].[ProgramID] = mjBizAppsCredentialingProgram_ProgramID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramOutcomes] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Program Outcomes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Outcomes
-- Item: Permissions for vwProgramOutcomes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwProgramOutcomes] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Program Outcomes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Outcomes
-- Item: spCreateProgramOutcome
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ProgramOutcome
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateProgramOutcome]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateProgramOutcome];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateProgramOutcome]
    @ID uniqueidentifier = NULL,
    @ProgramID uniqueidentifier,
    @Code nvarchar(50),
    @Label nvarchar(100),
    @Disposition nvarchar(20),
    @Standing_Clear bit = 0,
    @Standing nvarchar(20) = NULL,
    @RequiresConditions bit = NULL,
    @Sequence int = NULL,
    @IsActive bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ProgramOutcome]
            (
                [ID],
                [ProgramID],
                [Code],
                [Label],
                [Disposition],
                [Standing],
                [RequiresConditions],
                [Sequence],
                [IsActive]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ProgramID,
                @Code,
                @Label,
                @Disposition,
                CASE WHEN @Standing_Clear = 1 THEN NULL ELSE ISNULL(@Standing, NULL) END,
                ISNULL(@RequiresConditions, 0),
                ISNULL(@Sequence, 0),
                ISNULL(@IsActive, 1)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ProgramOutcome]
            (
                [ProgramID],
                [Code],
                [Label],
                [Disposition],
                [Standing],
                [RequiresConditions],
                [Sequence],
                [IsActive]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ProgramID,
                @Code,
                @Label,
                @Disposition,
                CASE WHEN @Standing_Clear = 1 THEN NULL ELSE ISNULL(@Standing, NULL) END,
                ISNULL(@RequiresConditions, 0),
                ISNULL(@Sequence, 0),
                ISNULL(@IsActive, 1)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwProgramOutcomes] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramOutcome] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Program Outcomes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateProgramOutcome] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Program Outcomes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Outcomes
-- Item: spUpdateProgramOutcome
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ProgramOutcome
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateProgramOutcome]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramOutcome];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateProgramOutcome]
    @ID uniqueidentifier,
    @ProgramID uniqueidentifier = NULL,
    @Code nvarchar(50) = NULL,
    @Label nvarchar(100) = NULL,
    @Disposition nvarchar(20) = NULL,
    @Standing_Clear bit = 0,
    @Standing nvarchar(20) = NULL,
    @RequiresConditions bit = NULL,
    @Sequence int = NULL,
    @IsActive bit = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ProgramOutcome]
    SET
        [ProgramID] = ISNULL(@ProgramID, [ProgramID]),
        [Code] = ISNULL(@Code, [Code]),
        [Label] = ISNULL(@Label, [Label]),
        [Disposition] = ISNULL(@Disposition, [Disposition]),
        [Standing] = CASE WHEN @Standing_Clear = 1 THEN NULL ELSE ISNULL(@Standing, [Standing]) END,
        [RequiresConditions] = ISNULL(@RequiresConditions, [RequiresConditions]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [IsActive] = ISNULL(@IsActive, [IsActive]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwProgramOutcomes] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwProgramOutcomes]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramOutcome] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ProgramOutcome table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateProgramOutcome]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateProgramOutcome];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateProgramOutcome
ON [${flyway:defaultSchema}].[ProgramOutcome]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ProgramOutcome]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ProgramOutcome] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Program Outcomes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateProgramOutcome] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Program Outcomes */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Program Outcomes
-- Item: spDeleteProgramOutcome
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ProgramOutcome
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteProgramOutcome]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramOutcome];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteProgramOutcome]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ProgramOutcome]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramOutcome] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Program Outcomes */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteProgramOutcome] TO [cdp_Developer], [cdp_Integration];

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
    @AIPreReviewOnSubmit bit = NULL,
    @FollowUpRequiresCommittee bit = NULL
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
                [AIPreReviewOnSubmit],
                [FollowUpRequiresCommittee]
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
                ISNULL(@AIPreReviewOnSubmit, 1),
                ISNULL(@FollowUpRequiresCommittee, 0)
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
                [AIPreReviewOnSubmit],
                [FollowUpRequiresCommittee]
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
                ISNULL(@AIPreReviewOnSubmit, 1),
                ISNULL(@FollowUpRequiresCommittee, 0)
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
    @AIPreReviewOnSubmit bit = NULL,
    @FollowUpRequiresCommittee bit = NULL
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
        [FollowUpRequiresCommittee] = ISNULL(@FollowUpRequiresCommittee, [FollowUpRequiresCommittee]),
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

/* Index for Foreign Keys for ReportResponse */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Report Responses
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key TeamReportID in table ReportResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReportResponse_TeamReportID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'TeamReportID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ReportResponse_TeamReportID ON [${flyway:defaultSchema}].[ReportResponse] ([TeamReportID]);

-- Index for foreign key ApplicationID in table ReportResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReportResponse_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReportResponse_ApplicationID ON [${flyway:defaultSchema}].[ReportResponse] ([ApplicationID]);

-- Index for foreign key SubjectID in table ReportResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReportResponse_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReportResponse_SubjectID ON [${flyway:defaultSchema}].[ReportResponse] ([SubjectID]);

-- Index for foreign key SubmittedByUserID in table ReportResponse
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReportResponse_SubmittedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReportResponse]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReportResponse_SubmittedByUserID ON [${flyway:defaultSchema}].[ReportResponse] ([SubmittedByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Report Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Report Responses
-- Item: vwReportResponses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Report Responses
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ReportResponse
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwReportResponses]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwReportResponses];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwReportResponses]
AS
SELECT
    r.*,
    MJUser_SubmittedByUserID.[Name] AS [SubmittedByUser]
FROM
    [${flyway:defaultSchema}].[ReportResponse] AS r
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_SubmittedByUserID
  ON
    [r].[SubmittedByUserID] = MJUser_SubmittedByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwReportResponses] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Report Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Report Responses
-- Item: Permissions for vwReportResponses
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwReportResponses] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Report Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Report Responses
-- Item: spCreateReportResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ReportResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateReportResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateReportResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateReportResponse]
    @ID uniqueidentifier = NULL,
    @TeamReportID uniqueidentifier,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @Body nvarchar(MAX),
    @SubmittedByUserID uniqueidentifier,
    @SubmittedAt datetimeoffset
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ReportResponse]
            (
                [ID],
                [TeamReportID],
                [ApplicationID],
                [SubjectID],
                [Body],
                [SubmittedByUserID],
                [SubmittedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @TeamReportID,
                @ApplicationID,
                @SubjectID,
                @Body,
                @SubmittedByUserID,
                @SubmittedAt
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ReportResponse]
            (
                [TeamReportID],
                [ApplicationID],
                [SubjectID],
                [Body],
                [SubmittedByUserID],
                [SubmittedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @TeamReportID,
                @ApplicationID,
                @SubjectID,
                @Body,
                @SubmittedByUserID,
                @SubmittedAt
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwReportResponses] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReportResponse] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Report Responses */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReportResponse] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Report Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Report Responses
-- Item: spUpdateReportResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReportResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReportResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReportResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReportResponse]
    @ID uniqueidentifier,
    @TeamReportID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Body nvarchar(MAX) = NULL,
    @SubmittedByUserID uniqueidentifier = NULL,
    @SubmittedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReportResponse]
    SET
        [TeamReportID] = ISNULL(@TeamReportID, [TeamReportID]),
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Body] = ISNULL(@Body, [Body]),
        [SubmittedByUserID] = ISNULL(@SubmittedByUserID, [SubmittedByUserID]),
        [SubmittedAt] = ISNULL(@SubmittedAt, [SubmittedAt]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReportResponses] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReportResponses]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReportResponse] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReportResponse table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReportResponse]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReportResponse];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReportResponse
ON [${flyway:defaultSchema}].[ReportResponse]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReportResponse]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReportResponse] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Report Responses */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReportResponse] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Report Responses */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Report Responses
-- Item: spDeleteReportResponse
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ReportResponse
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteReportResponse]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteReportResponse];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteReportResponse]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ReportResponse]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReportResponse] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Report Responses */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReportResponse] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID A7E03422-A9B5-4AF1-8576-A02CE9FA056E */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='A7E03422-A9B5-4AF1-8576-A02CE9FA056E', @RelatedEntityNameFieldMap='ReviewTeam';

/* Index for Foreign Keys for ReviewAssignment */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Assignments
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table ReviewAssignment
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewAssignment_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewAssignment_ApplicationID ON [${flyway:defaultSchema}].[ReviewAssignment] ([ApplicationID]);

-- Index for foreign key SubjectID in table ReviewAssignment
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewAssignment_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewAssignment_SubjectID ON [${flyway:defaultSchema}].[ReviewAssignment] ([SubjectID]);

-- Index for foreign key ReviewerUserID in table ReviewAssignment
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewAssignment_ReviewerUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewerUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewAssignment_ReviewerUserID ON [${flyway:defaultSchema}].[ReviewAssignment] ([ReviewerUserID]);

-- Index for foreign key AssignedByUserID in table ReviewAssignment
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewAssignment_AssignedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'AssignedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewAssignment_AssignedByUserID ON [${flyway:defaultSchema}].[ReviewAssignment] ([AssignedByUserID]);

-- Index for foreign key ReviewTeamID in table ReviewAssignment
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewAssignment_ReviewTeamID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewAssignment]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewTeamID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewAssignment_ReviewTeamID ON [${flyway:defaultSchema}].[ReviewAssignment] ([ReviewTeamID]);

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
    MJUser_AssignedByUserID.[Name] AS [AssignedByUser],
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam]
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
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[ReviewTeam] AS mjBizAppsCredentialingReviewTeam_ReviewTeamID
  ON
    [r].[ReviewTeamID] = mjBizAppsCredentialingReviewTeam_ReviewTeamID.[ID]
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
    @ReviewerNumber int,
    @ReviewTeamID_Clear bit = 0,
    @ReviewTeamID uniqueidentifier = NULL,
    @Role nvarchar(20) = NULL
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
                [ReviewerNumber],
                [ReviewTeamID],
                [Role]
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
                @ReviewerNumber,
                CASE WHEN @ReviewTeamID_Clear = 1 THEN NULL ELSE ISNULL(@ReviewTeamID, NULL) END,
                ISNULL(@Role, 'Member')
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
                [ReviewerNumber],
                [ReviewTeamID],
                [Role]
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
                @ReviewerNumber,
                CASE WHEN @ReviewTeamID_Clear = 1 THEN NULL ELSE ISNULL(@ReviewTeamID, NULL) END,
                ISNULL(@Role, 'Member')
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
    @ReviewerNumber int = NULL,
    @ReviewTeamID_Clear bit = 0,
    @ReviewTeamID uniqueidentifier = NULL,
    @Role nvarchar(20) = NULL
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
        [ReviewTeamID] = CASE WHEN @ReviewTeamID_Clear = 1 THEN NULL ELSE ISNULL(@ReviewTeamID, [ReviewTeamID]) END,
        [Role] = ISNULL(@Role, [Role]),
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

/* SQL text to update entity field related entity name field map for entity field ID 05BF2F00-DAEA-4B1E-8608-CC4AEED912AE */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='05BF2F00-DAEA-4B1E-8608-CC4AEED912AE', @RelatedEntityNameFieldMap='ReviewTeam';

/* Index for Foreign Keys for ReviewTeam */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Teams
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table ReviewTeam
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewTeam_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewTeam]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewTeam]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewTeam_ApplicationID ON [${flyway:defaultSchema}].[ReviewTeam] ([ApplicationID]);

-- Index for foreign key SubjectID in table ReviewTeam
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_ReviewTeam_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewTeam]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[ReviewTeam]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_ReviewTeam_SubjectID ON [${flyway:defaultSchema}].[ReviewTeam] ([SubjectID]);

/* Base View SQL for MJ_BizApps_Credentialing: Review Teams */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Teams
-- Item: vwReviewTeams
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Review Teams
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  ReviewTeam
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwReviewTeams]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwReviewTeams];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwReviewTeams]
AS
SELECT
    r.*
FROM
    [${flyway:defaultSchema}].[ReviewTeam] AS r
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwReviewTeams] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Review Teams */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Teams
-- Item: Permissions for vwReviewTeams
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwReviewTeams] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Review Teams */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Teams
-- Item: spCreateReviewTeam
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR ReviewTeam
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateReviewTeam]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateReviewTeam];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateReviewTeam]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @Kind nvarchar(20),
    @Name nvarchar(255),
    @Status nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[ReviewTeam]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [Kind],
                [Name],
                [Status]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @Kind,
                @Name,
                ISNULL(@Status, 'Active')
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[ReviewTeam]
            (
                [ApplicationID],
                [SubjectID],
                [Kind],
                [Name],
                [Status]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @Kind,
                @Name,
                ISNULL(@Status, 'Active')
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwReviewTeams] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewTeam] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Review Teams */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateReviewTeam] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Review Teams */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Teams
-- Item: spUpdateReviewTeam
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR ReviewTeam
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateReviewTeam]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewTeam];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateReviewTeam]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @Kind nvarchar(20) = NULL,
    @Name nvarchar(255) = NULL,
    @Status nvarchar(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[ReviewTeam]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [Kind] = ISNULL(@Kind, [Kind]),
        [Name] = ISNULL(@Name, [Name]),
        [Status] = ISNULL(@Status, [Status]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwReviewTeams] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwReviewTeams]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewTeam] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the ReviewTeam table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateReviewTeam]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateReviewTeam];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateReviewTeam
ON [${flyway:defaultSchema}].[ReviewTeam]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[ReviewTeam]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[ReviewTeam] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Review Teams */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateReviewTeam] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Review Teams */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Review Teams
-- Item: spDeleteReviewTeam
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR ReviewTeam
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteReviewTeam]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteReviewTeam];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteReviewTeam]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[ReviewTeam]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewTeam] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Review Teams */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteReviewTeam] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for SiteVisit */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table SiteVisit
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisit_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisit_ApplicationID ON [${flyway:defaultSchema}].[SiteVisit] ([ApplicationID]);

-- Index for foreign key SubjectID in table SiteVisit
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisit_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisit_SubjectID ON [${flyway:defaultSchema}].[SiteVisit] ([SubjectID]);

-- Index for foreign key ReviewTeamID in table SiteVisit
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_SiteVisit_ReviewTeamID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[SiteVisit]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewTeamID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_SiteVisit_ReviewTeamID ON [${flyway:defaultSchema}].[SiteVisit] ([ReviewTeamID]);

/* Base View SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: vwSiteVisits
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Site Visits
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  SiteVisit
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwSiteVisits]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwSiteVisits];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwSiteVisits]
AS
SELECT
    s.*,
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam]
FROM
    [${flyway:defaultSchema}].[SiteVisit] AS s
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[ReviewTeam] AS mjBizAppsCredentialingReviewTeam_ReviewTeamID
  ON
    [s].[ReviewTeamID] = mjBizAppsCredentialingReviewTeam_ReviewTeamID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: Permissions for vwSiteVisits
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwSiteVisits] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: spCreateSiteVisit
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR SiteVisit
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateSiteVisit]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisit];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateSiteVisit]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewTeamID uniqueidentifier,
    @StartsAt datetimeoffset,
    @EndsAt datetimeoffset,
    @Format nvarchar(20),
    @Location_Clear bit = 0,
    @Location nvarchar(500) = NULL,
    @Agenda_Clear bit = 0,
    @Agenda nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[SiteVisit]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StartsAt],
                [EndsAt],
                [Format],
                [Location],
                [Agenda],
                [Status],
                [CompletedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StartsAt,
                @EndsAt,
                @Format,
                CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, NULL) END,
                CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, NULL) END,
                ISNULL(@Status, 'Planned'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[SiteVisit]
            (
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [StartsAt],
                [EndsAt],
                [Format],
                [Location],
                [Agenda],
                [Status],
                [CompletedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @StartsAt,
                @EndsAt,
                @Format,
                CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, NULL) END,
                CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, NULL) END,
                ISNULL(@Status, 'Planned'),
                CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Site Visits */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: spUpdateSiteVisit
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR SiteVisit
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateSiteVisit]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisit];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateSiteVisit]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewTeamID uniqueidentifier = NULL,
    @StartsAt datetimeoffset = NULL,
    @EndsAt datetimeoffset = NULL,
    @Format nvarchar(20) = NULL,
    @Location_Clear bit = 0,
    @Location nvarchar(500) = NULL,
    @Agenda_Clear bit = 0,
    @Agenda nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @CompletedAt_Clear bit = 0,
    @CompletedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[SiteVisit]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewTeamID] = ISNULL(@ReviewTeamID, [ReviewTeamID]),
        [StartsAt] = ISNULL(@StartsAt, [StartsAt]),
        [EndsAt] = ISNULL(@EndsAt, [EndsAt]),
        [Format] = ISNULL(@Format, [Format]),
        [Location] = CASE WHEN @Location_Clear = 1 THEN NULL ELSE ISNULL(@Location, [Location]) END,
        [Agenda] = CASE WHEN @Agenda_Clear = 1 THEN NULL ELSE ISNULL(@Agenda, [Agenda]) END,
        [Status] = ISNULL(@Status, [Status]),
        [CompletedAt] = CASE WHEN @CompletedAt_Clear = 1 THEN NULL ELSE ISNULL(@CompletedAt, [CompletedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwSiteVisits] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwSiteVisits]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the SiteVisit table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateSiteVisit]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateSiteVisit];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateSiteVisit
ON [${flyway:defaultSchema}].[SiteVisit]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[SiteVisit]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[SiteVisit] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Site Visits */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Site Visits */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Site Visits
-- Item: spDeleteSiteVisit
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR SiteVisit
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteSiteVisit]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteSiteVisit];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteSiteVisit]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[SiteVisit]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Site Visits */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteSiteVisit] TO [cdp_Developer], [cdp_Integration];

/* SQL text to update entity field related entity name field map for entity field ID ABDEF188-B4DD-4129-973D-FFED5BA7C715 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='ABDEF188-B4DD-4129-973D-FFED5BA7C715', @RelatedEntityNameFieldMap='ReviewTeam';

/* SQL text to update entity field related entity name field map for entity field ID 4E2886D4-3318-491F-8AB2-50A2190B797A */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='4E2886D4-3318-491F-8AB2-50A2190B797A', @RelatedEntityNameFieldMap='SubmittedByUser';

/* SQL text to update entity field related entity name field map for entity field ID 5E8679A3-4B9B-4428-9973-CE8AAE2DB4FE */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='5E8679A3-4B9B-4428-9973-CE8AAE2DB4FE', @RelatedEntityNameFieldMap='ReleasedByUser';

/* Index for Foreign Keys for TeamReportFinding */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Report Findings
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key TeamReportID in table TeamReportFinding
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReportFinding_TeamReportID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReportFinding]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReportFinding]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'TeamReportID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReportFinding_TeamReportID ON [${flyway:defaultSchema}].[TeamReportFinding] ([TeamReportID]);

-- Index for foreign key SubjectID in table TeamReportFinding
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReportFinding_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReportFinding]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReportFinding]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReportFinding_SubjectID ON [${flyway:defaultSchema}].[TeamReportFinding] ([SubjectID]);

-- Index for foreign key ReviewObservationID in table TeamReportFinding
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReportFinding_ReviewObservationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReportFinding]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReportFinding]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewObservationID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReportFinding_ReviewObservationID ON [${flyway:defaultSchema}].[TeamReportFinding] ([ReviewObservationID]);

/* Base View SQL for MJ_BizApps_Credentialing: Team Report Findings */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Report Findings
-- Item: vwTeamReportFindings
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Team Report Findings
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  TeamReportFinding
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwTeamReportFindings]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwTeamReportFindings];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwTeamReportFindings]
AS
SELECT
    t.*
FROM
    [${flyway:defaultSchema}].[TeamReportFinding] AS t
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwTeamReportFindings] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Team Report Findings */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Report Findings
-- Item: Permissions for vwTeamReportFindings
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwTeamReportFindings] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Team Report Findings */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Report Findings
-- Item: spCreateTeamReportFinding
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR TeamReportFinding
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateTeamReportFinding]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateTeamReportFinding];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateTeamReportFinding]
    @ID uniqueidentifier = NULL,
    @TeamReportID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewObservationID uniqueidentifier,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[TeamReportFinding]
            (
                [ID],
                [TeamReportID],
                [SubjectID],
                [ReviewObservationID],
                [Sequence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @TeamReportID,
                @SubjectID,
                @ReviewObservationID,
                ISNULL(@Sequence, 0)
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[TeamReportFinding]
            (
                [TeamReportID],
                [SubjectID],
                [ReviewObservationID],
                [Sequence]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @TeamReportID,
                @SubjectID,
                @ReviewObservationID,
                ISNULL(@Sequence, 0)
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwTeamReportFindings] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateTeamReportFinding] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Team Report Findings */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateTeamReportFinding] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Team Report Findings */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Report Findings
-- Item: spUpdateTeamReportFinding
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR TeamReportFinding
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateTeamReportFinding]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateTeamReportFinding];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateTeamReportFinding]
    @ID uniqueidentifier,
    @TeamReportID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewObservationID uniqueidentifier = NULL,
    @Sequence int = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[TeamReportFinding]
    SET
        [TeamReportID] = ISNULL(@TeamReportID, [TeamReportID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewObservationID] = ISNULL(@ReviewObservationID, [ReviewObservationID]),
        [Sequence] = ISNULL(@Sequence, [Sequence]),
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwTeamReportFindings] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwTeamReportFindings]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateTeamReportFinding] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the TeamReportFinding table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateTeamReportFinding]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateTeamReportFinding];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateTeamReportFinding
ON [${flyway:defaultSchema}].[TeamReportFinding]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[TeamReportFinding]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[TeamReportFinding] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Team Report Findings */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateTeamReportFinding] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Team Report Findings */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Report Findings
-- Item: spDeleteTeamReportFinding
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR TeamReportFinding
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteTeamReportFinding]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteTeamReportFinding];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteTeamReportFinding]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[TeamReportFinding]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteTeamReportFinding] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Team Report Findings */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteTeamReportFinding] TO [cdp_Developer], [cdp_Integration];

/* Index for Foreign Keys for TeamReport */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Reports
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key ApplicationID in table TeamReport
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReport_ApplicationID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReport_ApplicationID ON [${flyway:defaultSchema}].[TeamReport] ([ApplicationID]);

-- Index for foreign key SubjectID in table TeamReport
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReport_SubjectID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReport_SubjectID ON [${flyway:defaultSchema}].[TeamReport] ([SubjectID]);

-- Index for foreign key ReviewTeamID in table TeamReport
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReport_ReviewTeamID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReviewTeamID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReport_ReviewTeamID ON [${flyway:defaultSchema}].[TeamReport] ([ReviewTeamID]);

-- Index for foreign key SubmittedByUserID in table TeamReport
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReport_SubmittedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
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
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReport_SubmittedByUserID ON [${flyway:defaultSchema}].[TeamReport] ([SubmittedByUserID]);

-- Index for foreign key ReleasedByUserID in table TeamReport
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_TeamReport_ReleasedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[TeamReport]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'ReleasedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_TeamReport_ReleasedByUserID ON [${flyway:defaultSchema}].[TeamReport] ([ReleasedByUserID]);

/* Base View SQL for MJ_BizApps_Credentialing: Team Reports */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Reports
-- Item: vwTeamReports
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Credentialing: Team Reports
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  TeamReport
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwTeamReports]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwTeamReports];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwTeamReports]
AS
SELECT
    t.*,
    mjBizAppsCredentialingReviewTeam_ReviewTeamID.[Name] AS [ReviewTeam],
    MJUser_SubmittedByUserID.[Name] AS [SubmittedByUser],
    MJUser_ReleasedByUserID.[Name] AS [ReleasedByUser]
FROM
    [${flyway:defaultSchema}].[TeamReport] AS t
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[ReviewTeam] AS mjBizAppsCredentialingReviewTeam_ReviewTeamID
  ON
    [t].[ReviewTeamID] = mjBizAppsCredentialingReviewTeam_ReviewTeamID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_SubmittedByUserID
  ON
    [t].[SubmittedByUserID] = MJUser_SubmittedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ReleasedByUserID
  ON
    [t].[ReleasedByUserID] = MJUser_ReleasedByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwTeamReports] TO [cdp_Developer], [cdp_Integration];

/* Base View Permissions SQL for MJ_BizApps_Credentialing: Team Reports */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Reports
-- Item: Permissions for vwTeamReports
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

GRANT SELECT ON [${flyway:defaultSchema}].[vwTeamReports] TO [cdp_Developer], [cdp_Integration];

/* spCreate SQL for MJ_BizApps_Credentialing: Team Reports */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Reports
-- Item: spCreateTeamReport
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR TeamReport
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateTeamReport]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateTeamReport];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateTeamReport]
    @ID uniqueidentifier = NULL,
    @ApplicationID uniqueidentifier,
    @SubjectID uniqueidentifier,
    @ReviewTeamID uniqueidentifier,
    @Body nvarchar(MAX),
    @Status nvarchar(20) = NULL,
    @SubmittedByUserID_Clear bit = 0,
    @SubmittedByUserID uniqueidentifier = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @ReleasedByUserID_Clear bit = 0,
    @ReleasedByUserID uniqueidentifier = NULL,
    @ReleasedAt_Clear bit = 0,
    @ReleasedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[TeamReport]
            (
                [ID],
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [Body],
                [Status],
                [SubmittedByUserID],
                [SubmittedAt],
                [ReleasedByUserID],
                [ReleasedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @Body,
                ISNULL(@Status, 'Draft'),
                CASE WHEN @SubmittedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedByUserID, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @ReleasedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ReleasedByUserID, NULL) END,
                CASE WHEN @ReleasedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReleasedAt, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[TeamReport]
            (
                [ApplicationID],
                [SubjectID],
                [ReviewTeamID],
                [Body],
                [Status],
                [SubmittedByUserID],
                [SubmittedAt],
                [ReleasedByUserID],
                [ReleasedAt]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ApplicationID,
                @SubjectID,
                @ReviewTeamID,
                @Body,
                ISNULL(@Status, 'Draft'),
                CASE WHEN @SubmittedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedByUserID, NULL) END,
                CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, NULL) END,
                CASE WHEN @ReleasedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ReleasedByUserID, NULL) END,
                CASE WHEN @ReleasedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReleasedAt, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwTeamReports] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateTeamReport] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Credentialing: Team Reports */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateTeamReport] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Credentialing: Team Reports */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Reports
-- Item: spUpdateTeamReport
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR TeamReport
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateTeamReport]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateTeamReport];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateTeamReport]
    @ID uniqueidentifier,
    @ApplicationID uniqueidentifier = NULL,
    @SubjectID uniqueidentifier = NULL,
    @ReviewTeamID uniqueidentifier = NULL,
    @Body nvarchar(MAX) = NULL,
    @Status nvarchar(20) = NULL,
    @SubmittedByUserID_Clear bit = 0,
    @SubmittedByUserID uniqueidentifier = NULL,
    @SubmittedAt_Clear bit = 0,
    @SubmittedAt datetimeoffset = NULL,
    @ReleasedByUserID_Clear bit = 0,
    @ReleasedByUserID uniqueidentifier = NULL,
    @ReleasedAt_Clear bit = 0,
    @ReleasedAt datetimeoffset = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[TeamReport]
    SET
        [ApplicationID] = ISNULL(@ApplicationID, [ApplicationID]),
        [SubjectID] = ISNULL(@SubjectID, [SubjectID]),
        [ReviewTeamID] = ISNULL(@ReviewTeamID, [ReviewTeamID]),
        [Body] = ISNULL(@Body, [Body]),
        [Status] = ISNULL(@Status, [Status]),
        [SubmittedByUserID] = CASE WHEN @SubmittedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedByUserID, [SubmittedByUserID]) END,
        [SubmittedAt] = CASE WHEN @SubmittedAt_Clear = 1 THEN NULL ELSE ISNULL(@SubmittedAt, [SubmittedAt]) END,
        [ReleasedByUserID] = CASE WHEN @ReleasedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ReleasedByUserID, [ReleasedByUserID]) END,
        [ReleasedAt] = CASE WHEN @ReleasedAt_Clear = 1 THEN NULL ELSE ISNULL(@ReleasedAt, [ReleasedAt]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwTeamReports] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwTeamReports]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateTeamReport] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the TeamReport table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateTeamReport]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateTeamReport];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateTeamReport
ON [${flyway:defaultSchema}].[TeamReport]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[TeamReport]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[TeamReport] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Credentialing: Team Reports */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateTeamReport] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Credentialing: Team Reports */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Credentialing: Team Reports
-- Item: spDeleteTeamReport
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR TeamReport
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteTeamReport]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteTeamReport];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteTeamReport]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[TeamReport]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteTeamReport] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Credentialing: Team Reports */

GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteTeamReport] TO [cdp_Developer], [cdp_Integration];

/* SQL text to delete unneeded entity fields */

/* SQL text to insert 10 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '39b57867-ce62-4ba3-941f-25313a34bd5d' OR (EntityID = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31' AND Name = 'Program')) BEGIN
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
            '39b57867-ce62-4ba3-941f-25313a34bd5d',
            '17172AED-F1AA-49FF-A96F-07B1FB7EEC31', -- Entity: MJ_BizApps_Credentialing: Program Outcomes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '17172AED-F1AA-49FF-A96F-07B1FB7EEC31'),
            'Program',
            'Program',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1a991c86-9fe1-4559-ad7a-96aa7b56ab6d' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ReviewTeam')) BEGIN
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
            '1a991c86-9fe1-4559-ad7a-96aa7b56ab6d',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ReviewTeam',
            'Review Team',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'a46f6c5a-08c3-4ccd-9533-c799c37f27fc' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'SubmittedByUser')) BEGIN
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
            'a46f6c5a-08c3-4ccd-9533-c799c37f27fc',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'SubmittedByUser',
            'Submitted By User',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '83f2221e-6a2a-4919-8f62-781c22812635' OR (EntityID = '2B59D830-65AD-465B-9CEA-511AC2E9F51B' AND Name = 'ReleasedByUser')) BEGIN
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
            '83f2221e-6a2a-4919-8f62-781c22812635',
            '2B59D830-65AD-465B-9CEA-511AC2E9F51B', -- Entity: MJ_BizApps_Credentialing: Team Reports
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '2B59D830-65AD-465B-9CEA-511AC2E9F51B'),
            'ReleasedByUser',
            'Released By User',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8a05586a-bbec-45ae-bb3a-32f5f7c71ab4' OR (EntityID = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3' AND Name = 'Organization')) BEGIN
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
            '8a05586a-bbec-45ae-bb3a-32f5f7c71ab4',
            '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3', -- Entity: MJ_BizApps_Credentialing: Credential Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '71B98A0D-502C-4D6D-950E-73F3E0C1F1D3'),
            'Organization',
            'Organization',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e9991c4a-07dc-4e8a-86ee-3383f138110e' OR (EntityID = '9A014981-385C-416B-A7EA-8467352036DF' AND Name = 'Organization')) BEGIN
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
            'e9991c4a-07dc-4e8a-86ee-3383f138110e',
            '9A014981-385C-416B-A7EA-8467352036DF', -- Entity: MJ_BizApps_Credentialing: Decision Scopes
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '9A014981-385C-416B-A7EA-8467352036DF'),
            'Organization',
            'Organization',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '1dd16920-003e-4e55-bd67-44d71f96fca8' OR (EntityID = '39E3E435-9717-4F92-B945-8ADAD5AB73B1' AND Name = 'SubmittedByUser')) BEGIN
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
            '1dd16920-003e-4e55-bd67-44d71f96fca8',
            '39E3E435-9717-4F92-B945-8ADAD5AB73B1', -- Entity: MJ_BizApps_Credentialing: Report Responses
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '39E3E435-9717-4F92-B945-8ADAD5AB73B1'),
            'SubmittedByUser',
            'Submitted By User',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'cf225779-5392-4834-9180-e766d885ada2' OR (EntityID = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4' AND Name = 'ResolvedByUser')) BEGIN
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
            'cf225779-5392-4834-9180-e766d885ada2',
            'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4', -- Entity: MJ_BizApps_Credentialing: Decision Conditions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'B2EC1070-7A0E-44ED-86BB-A8926DA42BD4'),
            'ResolvedByUser',
            'Resolved By User',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '53fc8168-63b5-4c33-9478-400bb6888687' OR (EntityID = '34F56991-F529-4384-9CA4-DB5D3910D9CE' AND Name = 'ReviewTeam')) BEGIN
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
            '53fc8168-63b5-4c33-9478-400bb6888687',
            '34F56991-F529-4384-9CA4-DB5D3910D9CE', -- Entity: MJ_BizApps_Credentialing: Review Assignments
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '34F56991-F529-4384-9CA4-DB5D3910D9CE'),
            'ReviewTeam',
            'Review Team',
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '78df0040-7cea-4b52-bc6a-60f96fd94efa' OR (EntityID = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA' AND Name = 'ReviewTeam')) BEGIN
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
            '78df0040-7cea-4b52-bc6a-60f96fd94efa',
            '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA', -- Entity: MJ_BizApps_Credentialing: Site Visits
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '3FA67DCC-FE48-4341-9C9B-EDFB7EB081AA'),
            'ReviewTeam',
            'Review Team',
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

/* SQL text to update existing entity fields from schema (17 scoped entities) */

/* SQL text to set default column width where needed */
