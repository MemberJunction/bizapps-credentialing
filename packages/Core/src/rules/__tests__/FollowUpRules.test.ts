import { describe, expect, it } from 'vitest';
import { FollowUpRules } from '../FollowUpRules.js';

describe('FollowUpRules', () => {
    describe('IsFollowUpKind', () => {
        it('returns true only for follow-up kinds', () => {
            expect(FollowUpRules.IsFollowUpKind('Monitoring Report')).toBe(true);
            expect(FollowUpRules.IsFollowUpKind('Interim Report')).toBe(true);
            expect(FollowUpRules.IsFollowUpKind('Substantive Change')).toBe(true);
            expect(FollowUpRules.IsFollowUpKind('Initial')).toBe(false);
            expect(FollowUpRules.IsFollowUpKind('Renewal')).toBe(false);
        });
    });

    describe('ScopeStandards', () => {
        const standards = [
            { ID: 'std-1', SectionID: 'sec-a', LineageKey: 'lin-1' },
            { ID: 'std-2', SectionID: 'sec-a', LineageKey: 'lin-2' },
            { ID: 'std-3', SectionID: 'sec-b', LineageKey: 'lin-3' },
            { ID: 'std-4', SectionID: 'sec-c', LineageKey: 'lin-4' },
        ];

        it('scopes Monitoring Report to standards matching condition lineages', () => {
            expect(
                FollowUpRules.ScopeStandards('Monitoring Report', ['lin-1', 'lin-3'], ['sec-c'], standards),
            ).toEqual(['std-1', 'std-3']);
        });

        it('scopes Interim Report and Substantive Change to chosen sections', () => {
            expect(
                FollowUpRules.ScopeStandards('Interim Report', ['lin-1'], ['sec-b', 'sec-c'], standards),
            ).toEqual(['std-3', 'std-4']);
            expect(
                FollowUpRules.ScopeStandards('Substantive Change', [], ['sec-a'], standards),
            ).toEqual(['std-1', 'std-2']);
        });

        it('deduplicates repeated IDs while preserving standard order', () => {
            expect(
                FollowUpRules.ScopeStandards('Monitoring Report', ['lin-2', 'lin-2'], [], standards),
            ).toEqual(['std-2']);
            expect(
                FollowUpRules.ScopeStandards('Interim Report', [], ['sec-a', 'sec-a'], standards),
            ).toEqual(['std-1', 'std-2']);
        });
    });

    describe('ValidateStart', () => {
        it('refuses when the credential is not active', () => {
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Expired',
                    Kind: 'Monitoring Report',
                    ConditionIDs: ['cond-1'],
                    SectionIDs: [],
                    Conditions: [{ ID: 'cond-1', MonitoringApplicationID: null, Status: 'Open' }],
                }),
            ).toBe('This credential is not active.');
        });

        it('refuses Monitoring Report with no conditions', () => {
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Monitoring Report',
                    ConditionIDs: [],
                    SectionIDs: [],
                    Conditions: [],
                }),
            ).toBe('Choose at least one condition.');
        });

        it('refuses Interim Report or Substantive Change with no sections', () => {
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Interim Report',
                    ConditionIDs: [],
                    SectionIDs: [],
                    Conditions: [],
                }),
            ).toBe('Choose at least one section.');
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Substantive Change',
                    ConditionIDs: [],
                    SectionIDs: [],
                    Conditions: [],
                }),
            ).toBe('Choose at least one section.');
        });

        it('refuses a condition already linked to a live follow-up', () => {
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Monitoring Report',
                    ConditionIDs: ['cond-1'],
                    SectionIDs: [],
                    Conditions: [{ ID: 'cond-1', MonitoringApplicationID: 'app-existing', Status: 'Open' }],
                }),
            ).toBe('This condition already has a monitoring report in progress.');
        });

        it('refuses a condition that is no longer open', () => {
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Monitoring Report',
                    ConditionIDs: ['cond-1'],
                    SectionIDs: [],
                    Conditions: [{ ID: 'cond-1', MonitoringApplicationID: null, Status: 'Met' }],
                }),
            ).toBe('Only open conditions can be selected for a monitoring report.');
        });

        it('accepts valid Monitoring Report and Interim Report inputs', () => {
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Monitoring Report',
                    ConditionIDs: ['cond-1'],
                    SectionIDs: [],
                    Conditions: [{ ID: 'cond-1', MonitoringApplicationID: null, Status: 'Open' }],
                }),
            ).toBeNull();
            expect(
                FollowUpRules.ValidateStart({
                    CredentialStatus: 'Active',
                    Kind: 'Interim Report',
                    ConditionIDs: [],
                    SectionIDs: ['sec-1'],
                    Conditions: [],
                }),
            ).toBeNull();
        });
    });

    describe('ValidateResolve', () => {
        it('refuses non-follow-up applications or versions requiring committee', () => {
            expect(
                FollowUpRules.ValidateResolve({
                    Kind: 'Initial',
                    Status: 'In Review',
                    FollowUpRequiresCommittee: false,
                    LinkedConditionIDs: [],
                    Resolutions: [],
                }),
            ).toBe('Only follow-up applications can be resolved directly.');

            expect(
                FollowUpRules.ValidateResolve({
                    Kind: 'Monitoring Report',
                    Status: 'In Review',
                    FollowUpRequiresCommittee: true,
                    LinkedConditionIDs: ['cond-1'],
                    Resolutions: [{ ConditionID: 'cond-1' }],
                }),
            ).toBe('Follow-up applications on this program version require a committee decision.');
        });

        it('refuses when application is not In Review or linked condition resolutions are incomplete', () => {
            expect(
                FollowUpRules.ValidateResolve({
                    Kind: 'Monitoring Report',
                    Status: 'Submitted',
                    FollowUpRequiresCommittee: false,
                    LinkedConditionIDs: ['cond-1'],
                    Resolutions: [{ ConditionID: 'cond-1' }],
                }),
            ).toBe('Only applications in review can be resolved directly.');

            expect(
                FollowUpRules.ValidateResolve({
                    Kind: 'Monitoring Report',
                    Status: 'In Review',
                    FollowUpRequiresCommittee: false,
                    LinkedConditionIDs: ['cond-1', 'cond-2'],
                    Resolutions: [{ ConditionID: 'cond-1' }],
                }),
            ).toBe('Resolve every linked condition before closing the follow-up.');
        });

        it('accepts a valid resolution for Monitoring Report and Interim Report', () => {
            expect(
                FollowUpRules.ValidateResolve({
                    Kind: 'Monitoring Report',
                    Status: 'In Review',
                    FollowUpRequiresCommittee: false,
                    LinkedConditionIDs: ['cond-1'],
                    Resolutions: [{ ConditionID: 'cond-1' }],
                }),
            ).toBeNull();
            expect(
                FollowUpRules.ValidateResolve({
                    Kind: 'Interim Report',
                    Status: 'In Review',
                    FollowUpRequiresCommittee: false,
                    LinkedConditionIDs: [],
                    Resolutions: [],
                }),
            ).toBeNull();
        });
    });

    describe('Banner', () => {
        it('formats the monitoring report banner for a credential number', () => {
            expect(FollowUpRules.Banner('Monitoring Report', 'CRD-2026-0001')).toBe(
                'This is a monitoring report for the conditions of CRD-2026-0001.',
            );
            expect(FollowUpRules.Banner('Initial', 'CRD-2026-0001')).toBeNull();
        });
    });
});
