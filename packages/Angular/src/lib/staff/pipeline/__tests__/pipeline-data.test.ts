import { describe, expect, it, vi, afterEach } from 'vitest';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { SampleApplicationDetail } from '../../../__tests__/support/Fixtures';
import {
    GetApplicationDetailOperation,
    GetPipelineOperation,
    type GetPipelineOutput,
    type PipelineRenewalRow,
} from '@mj-biz-apps/credentialing-core';
import {
    ApplyDetailResponseUpdate,
    CanAssignRow,
    CanPauseRow,
    CanResumeRow,
    CanWithdrawRow,
    ComputePageBounds,
    FormatClockSummary,
    FormatDays,
    FormatPauseEntry,
    PIPELINE_APPLICATION_CONFIG_KEY,
    PIPELINE_PAGE_SIZE,
    PipelineData,
    PrimaryActionTargetStatus,
    RenewalLikelihoodBadgeClass,
    RenewalLikelihoodText,
    RequestedPipelineApplicationID,
} from '../pipeline-data';

const PROVIDER = new EntitiesOnlyProvider([]);
const ORG_A = 'A1111111-1111-1111-1111-111111111111';
const APP_1 = 'C1111111-1111-1111-1111-111111111111';

describe('PipelineData', () => {
    afterEach(() => vi.restoreAllMocks());

    it('loads pipeline KPIs and paged rows through GetPipelineOperation', async () => {
        const expected: GetPipelineOutput = {
            Kpis: {
                Active: 3,
                InCommitteeWindow: 1,
                ClocksPaused: 1,
                MedianCycleDays: 12,
                MedianCycleDaysPriorYear: 15,
                CredentialsExpiringIn90Days: 2,
                OpenCyclesWithoutApplication: 0,
            },
            Rows: [],
            Total: 0,
            Programs: [{ ID: 'P1', Name: 'Sample Program' }],
            Notices: [],
            Renewals: [],
            LikelihoodUnavailable: false,
        };
        const spy = vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: expected,
        });

        const output = await PipelineData.FromProvider(PROVIDER).LoadPipeline({
            AccreditingOrganizationID: ORG_A,
            Page: 1,
        });
        expect(spy).toHaveBeenCalledWith({ AccreditingOrganizationID: ORG_A, Page: 1 }, { provider: PROVIDER });
        expect(output).toEqual(expected);
    });

    it('throws when GetPipelineOperation fails', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Record not found.',
        });

        await expect(
            PipelineData.FromProvider(PROVIDER).LoadPipeline({ AccreditingOrganizationID: ORG_A, Page: 1 }),
        ).rejects.toThrow('Record not found.');
    });

    it('loads application detail through GetApplicationDetailOperation', async () => {
        const detail = SampleApplicationDetail(APP_1);
        const spy = vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: detail,
        });

        const output = await PipelineData.FromProvider(PROVIDER).LoadDetail(APP_1);
        expect(spy).toHaveBeenCalledWith({ ApplicationID: APP_1 }, { provider: PROVIDER });
        expect(output.Application.ApplicationID).toBe(APP_1);
    });
});

describe('Pipeline display and paging helpers', () => {
    it('computes 1-based page bounds at 50 rows per page', () => {
        expect(PIPELINE_PAGE_SIZE).toBe(50);
        expect(ComputePageBounds(120, 1)).toEqual({
            Page: 1,
            TotalPages: 3,
            TotalCount: 120,
            StartIndex: 1,
            EndIndex: 50,
        });
        expect(ComputePageBounds(120, 3)).toEqual({
            Page: 3,
            TotalPages: 3,
            TotalCount: 120,
            StartIndex: 101,
            EndIndex: 120,
        });
        expect(ComputePageBounds(120, 99).Page).toBe(3);
        expect(ComputePageBounds(0, 1)).toEqual({
            Page: 1,
            TotalPages: 1,
            TotalCount: 0,
            StartIndex: 0,
            EndIndex: 0,
        });
    });

    it('formats clock summaries and pauses cleanly', () => {
        expect(FormatDays(1)).toBe('1 day');
        expect(FormatDays(6)).toBe('6 days');
        expect(FormatClockSummary(null, 0)).toBe('Not submitted');
        expect(FormatClockSummary(9, 0)).toBe('9 days running');
        expect(FormatClockSummary(9, 5)).toBe('9 days running · 5 days paused');
        expect(FormatPauseEntry({ PausedDays: 6, Reason: 'Need board minutes.' })).toBe(
            'Paused 6 days: Need board minutes.',
        );
    });

    it('resolves overflow actions and primary advance targets', () => {
        expect(CanPauseRow('In Review')).toBe(true);
        expect(CanPauseRow('Submitted')).toBe(false);
        expect(CanResumeRow('Info Requested')).toBe(true);
        expect(CanResumeRow('In Review')).toBe(false);
        expect(CanWithdrawRow('Committee')).toBe(true);
        expect(CanWithdrawRow('Decided')).toBe(false);
        expect(CanAssignRow('Submitted')).toBe(true);
        expect(CanAssignRow('Screening')).toBe(true);
        expect(CanAssignRow('In Review')).toBe(true);
        expect(CanAssignRow('Info Requested')).toBe(true);
        expect(CanAssignRow('Draft')).toBe(false);
        expect(CanAssignRow('Committee')).toBe(false);
        expect(PrimaryActionTargetStatus({ Status: 'Submitted', RequiresScreening: true })).toBe('Screening');
        expect(PrimaryActionTargetStatus({ Status: 'Submitted', RequiresScreening: false })).toBe('In Review');
        expect(PrimaryActionTargetStatus({ Status: 'Screening', RequiresScreening: true })).toBe('In Review');
        expect(PrimaryActionTargetStatus({ Status: 'In Review', RequiresScreening: false })).toBe('Committee');
        expect(PrimaryActionTargetStatus({ Status: 'Decided', RequiresScreening: false })).toBeNull();
    });

    it('updates a reopened response inside ApplicationDetail', () => {
        const detail = SampleApplicationDetail();

        const updated = ApplyDetailResponseUpdate(detail, {
            ...detail.Sections[0].Standards[0].Response,
            Status: 'Drafted',
            ConfirmedByName: null,
            ConfirmedAt: null,
            ReopenReason: 'Clarify scope',
        });
        expect(updated.Application.ConfirmedCount).toBe(0);
        expect(updated.Sections[0].Standards[0].Response.Status).toBe('Drafted');
        expect(updated.Sections[0].Standards[0].Response.ReopenReason).toBe('Clarify scope');
    });
});

describe('RequestedPipelineApplicationID', () => {
    const CREDENTIALING_APP = 'D72F9280-EAFE-4DB4-A80C-8E2092B89DD5';
    const APPLICATION = 'FFD1C514-16BB-4FC5-A9CC-15B41592F05D';

    it("ignores Explorer's own applicationId (the MJ app) in the tab configuration", () => {
        expect(RequestedPipelineApplicationID({}, { applicationId: CREDENTIALING_APP, navItemName: 'Pipeline' })).toBeNull();
    });

    it('takes the URL first, then the credentialing key the notification redirect sets', () => {
        expect(RequestedPipelineApplicationID({ applicationId: ` ${APPLICATION} ` }, { applicationId: CREDENTIALING_APP })).toBe(APPLICATION);
        expect(RequestedPipelineApplicationID({}, { applicationId: CREDENTIALING_APP, [PIPELINE_APPLICATION_CONFIG_KEY]: APPLICATION })).toBe(APPLICATION);
        expect(RequestedPipelineApplicationID({}, null)).toBeNull();
    });
});

function sampleRenewal(overrides: Partial<PipelineRenewalRow> = {}): PipelineRenewalRow {
    return {
        CredentialID: 'CRED-1',
        SubjectID: 'SUB-1',
        SubjectName: 'Sample Applicant One',
        ProgramName: 'Sample Program',
        CredentialNumber: 'SP-2026-0001',
        CredentialStatus: 'Active',
        ExpiresOn: '2027-02-01',
        CycleStatus: 'Open',
        WindowOpensOn: '2026-11-01',
        WindowClosesOn: '2027-02-01',
        State: 'Renewal in progress',
        Note: null,
        RenewalApplicationID: 'APP-R1',
        RenewalApplicationStatus: 'Draft',
        Likelihood: null,
        ...overrides,
    };
}

describe('RenewalLikelihoodText and RenewalLikelihoodBadgeClass', () => {
    const scored = { Score: 70, Label: 'Likely', ScoredAt: '2026-12-26T05:30:00.000Z' };

    it('formats the four renewal likelihood states in the defined rule order', () => {
        expect(RenewalLikelihoodText(sampleRenewal({ Likelihood: scored }), false)).toBe('70 · Likely');
        expect(RenewalLikelihoodText(sampleRenewal({ Likelihood: scored }), true)).toBe('70 · Likely');
        expect(RenewalLikelihoodText(sampleRenewal({ Likelihood: null }), false)).toBe('Not scored yet');
        expect(RenewalLikelihoodText(sampleRenewal({ Likelihood: null }), true)).toBe('Unavailable');
        expect(RenewalLikelihoodText(sampleRenewal({ CycleStatus: null, RenewalApplicationID: null, Likelihood: null }), true)).toBe('—');
        expect(RenewalLikelihoodText(sampleRenewal({ CycleStatus: 'Closed', Likelihood: scored }), true)).toBe('—');
        expect(RenewalLikelihoodText(sampleRenewal({ CycleStatus: 'Open', RenewalApplicationID: null, Likelihood: scored }), true)).toBe('—');
    });

    it('maps band labels to badge modifier classes and returns empty string for unknown labels', () => {
        expect(RenewalLikelihoodBadgeClass('Likely')).toBe('cred-pipeline__badge--success');
        expect(RenewalLikelihoodBadgeClass('Uncertain')).toBe('cred-pipeline__badge--warning');
        expect(RenewalLikelihoodBadgeClass('Unlikely')).toBe('cred-pipeline__badge--overdue');
        expect(RenewalLikelihoodBadgeClass('Unknown')).toBe('');
        expect(RenewalLikelihoodBadgeClass('')).toBe('');
        expect(RenewalLikelihoodBadgeClass('toString')).toBe('');
    });
});
