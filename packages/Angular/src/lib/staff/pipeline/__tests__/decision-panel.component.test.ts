import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ComposeLetterOperation,
    GetDecisionOperation,
    GetScopeCandidatesOperation,
    ReturnDecisionOperation,
    SaveConditionsOperation,
    SaveDecisionOperation,
    SaveDecisionScopeOperation,
    SaveRecommendationsOperation,
    SendToExecutiveOperation,
    WaiveConditionOperation,
    type DecisionView,
    type GetDecisionOutput,
} from '@mj-biz-apps/credentialing-core';
import { DecisionPanelComponent } from '../decision-panel.component';

function createPanel(): DecisionPanelComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new DecisionPanelComponent());
}

function sampleDecision(overrides: Partial<DecisionView> = {}): DecisionView {
    return {
        DecisionID: 'DEC-1',
        ApplicationID: 'APP-1',
        Status: 'Draft',
        ProgramOutcomeID: 'OUT-APPROVED',
        Outcome: 'Approved',
        OutcomeWord: 'Recognized',
        Conditions: 'Annual report required.',
        EffectiveDate: '2026-12-15',
        LetterText: 'Dear Subject, Recognized.',
        HasLetterFile: false,
        SignedAt: null,
        SignerName: null,
        SignerTitle: null,
        ReturnedAt: null,
        ReturnNote: null,
        UpdatedAt: '2026-11-18T12:00:00.000Z',
        CanEdit: true,
        CannotEditReason: null,
        Recommendations: [
            {
                RecommendationID: 'REC-1',
                Body: 'Adopt formal charter review.',
                SourceObservationID: 'OBS-1',
                SourceStandardCode: '1.1',
                SourceRunID: 'RUN-1',
                IsIncluded: true,
                Sequence: 0,
            },
        ],
        ...overrides,
    };
}

function sampleLoaded(overrides: Partial<GetDecisionOutput> = {}): GetDecisionOutput {
    return {
        Decision: sampleDecision(),
        Candidates: [
            { ObservationID: 'OBS-1', StandardCode: '1.1', Body: 'Adopt formal charter review.', RunID: 'RUN-1' },
            { ObservationID: 'OBS-2', StandardCode: '1.2', Body: 'Clarify quorum count.', RunID: null },
        ],
        OutcomeWords: { Approved: 'Recognized', Deferred: 'Deferred', Denied: 'Denied' },
        ProgramOutcomes: [
            { OutcomeID: 'OUT-APPROVED', Code: 'recognized', Label: 'Recognized', Disposition: 'Approved', Standing: 'Full', RequiresConditions: false, IsActive: true },
            { OutcomeID: 'OUT-CONDITIONAL', Code: 'accredited-with-conditions', Label: 'Accredited with conditions', Disposition: 'Approved', Standing: 'Conditional', RequiresConditions: true, IsActive: true },
            { OutcomeID: 'OUT-DEFERRED', Code: 'deferred', Label: 'Deferred', Disposition: 'Deferred', Standing: null, RequiresConditions: false, IsActive: true },
            { OutcomeID: 'OUT-DENIED', Code: 'denied', Label: 'Denied', Disposition: 'Denied', Standing: null, RequiresConditions: false, IsActive: true },
        ],
        NextStep: 'Send to executive',
        BlockedReason: null,
        ...overrides,
    };
}

describe('DecisionPanelComponent', () => {
    beforeEach(() => {
        vi.spyOn(GetScopeCandidatesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Sites: [] },
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads decision state, filters already-added candidate observations, and supports reordering/adding notes', async () => {
        vi.spyOn(GetDecisionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: sampleLoaded(),
        });

        const panel = createPanel();
        panel.ApplicationID = 'APP-1';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));
        expect(panel.Data?.Decision?.DecisionID).toBe('DEC-1');
        expect(panel.AvailableCandidateList.map((c) => c.ObservationID)).toEqual(['OBS-2']);

        panel.AddCandidate(panel.AvailableCandidateList[0]);
        expect(panel.Recommendations).toHaveLength(2);
        expect(panel.AvailableCandidateList).toHaveLength(0);

        panel.NewNoteBody = 'Staff follow-up item.';
        panel.AddStaffNote();
        expect(panel.Recommendations).toHaveLength(3);
        expect(panel.Recommendations[2].SourceObservationID).toBeNull();

        panel.MoveRecommendation(2, -1);
        expect(panel.Recommendations[1].Body).toBe('Staff follow-up item.');
        expect(panel.IsRecommendationsDirty).toBe(true);
    });

    it('saves recommendations before ComposeLetter and puts composed text into the editor without saving draft', async () => {
        const loadSpy = vi.spyOn(GetDecisionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: sampleLoaded(),
        });
        const saveRecsSpy = vi.spyOn(SaveRecommendationsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: sampleDecision({
                Recommendations: [
                    {
                        RecommendationID: 'REC-1',
                        Body: 'Adopt formal charter review.',
                        SourceObservationID: 'OBS-1',
                        SourceStandardCode: '1.1',
                        SourceRunID: 'RUN-1',
                        IsIncluded: true,
                        Sequence: 0,
                    },
                    {
                        RecommendationID: 'REC-2',
                        Body: 'New staff note.',
                        SourceObservationID: null,
                        SourceStandardCode: null,
                        SourceRunID: null,
                        IsIncluded: true,
                        Sequence: 1,
                    },
                ],
            }),
        });
        const composeSpy = vi.spyOn(ComposeLetterOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { LetterText: 'Harbor & Co.\nRecognized\n1. Adopt formal charter review.\n2. New staff note.' },
        });
        const saveDecisionSpy = vi.spyOn(SaveDecisionOperation.prototype, 'Execute');

        const panel = createPanel();
        panel.ApplicationID = 'APP-1';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));

        panel.NewNoteBody = 'New staff note.';
        panel.AddStaffNote();
        await panel.ComposeLetter();

        expect(saveRecsSpy).toHaveBeenCalledTimes(1);
        expect(composeSpy).toHaveBeenCalledWith({ DecisionID: 'DEC-1' }, expect.anything());
        expect(saveDecisionSpy).not.toHaveBeenCalled();
        expect(panel.Form.LetterText).toContain('Harbor & Co.');
        expect(panel.LetterPreviewPendingSave).toBe(true);
        expect(loadSpy).toHaveBeenCalledTimes(1);
    });

    it('saves dirty draft on SendToExecutive, executes SendToExecutive, and supports ReturnDecision', async () => {
        const loadedWithExec = sampleLoaded({
            Decision: sampleDecision({
                Status: 'With Executive',
                CanEdit: false,
                CannotEditReason: 'This decision has been sent to executive sign-off and cannot be edited.',
            }),
            NextStep: null,
        });
        const loadedReturned = sampleLoaded({
            Decision: sampleDecision({
                Status: 'Draft',
                CanEdit: true,
                ReturnedAt: '2026-11-18T14:00:00.000Z',
                ReturnNote: 'Clarify date.',
            }),
        });
        vi.spyOn(GetDecisionOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, Output: sampleLoaded() })
            .mockResolvedValueOnce({ Success: true, Output: loadedWithExec })
            .mockResolvedValueOnce({ Success: true, Output: loadedReturned });
        vi.spyOn(SaveDecisionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: sampleDecision({ Conditions: 'Updated conditions.' }),
        });
        const sendSpy = vi.spyOn(SendToExecutiveOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: loadedWithExec.Decision!,
        });
        const returnSpy = vi.spyOn(ReturnDecisionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: loadedReturned.Decision!,
        });

        const panel = createPanel();
        const changedSpy = vi.fn();
        panel.DecisionChanged.subscribe(changedSpy);

        panel.ApplicationID = 'APP-1';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));

        panel.Form.Conditions = 'Updated conditions.';
        await panel.SendToExecutive();
        expect(sendSpy).toHaveBeenCalledWith({ DecisionID: 'DEC-1' }, expect.anything());
        expect(panel.Data?.Decision?.Status).toBe('With Executive');
        expect(panel.CanEdit).toBe(false);
        expect(changedSpy).toHaveBeenCalledTimes(1);

        panel.ToggleReturnForm(true);
        panel.ReturnNote = 'Clarify date.';
        await panel.SubmitReturnToDraft();
        expect(returnSpy).toHaveBeenCalledWith({ DecisionID: 'DEC-1', Note: 'Clarify date.' }, expect.anything());
        expect(panel.Data?.Decision?.Status).toBe('Draft');
        expect(panel.Data?.Decision?.ReturnNote).toBe('Clarify date.');
        expect(changedSpy).toHaveBeenCalledTimes(2);
    });

    it('lets staff pick a program outcome option by ProgramOutcomeID, displays its label, and sends ProgramOutcomeID when saving', async () => {
        vi.spyOn(GetDecisionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: sampleLoaded(),
        });
        const saveSpy = vi.spyOn(SaveDecisionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: sampleDecision({
                ProgramOutcomeID: 'OUT-CONDITIONAL',
                Outcome: 'Approved',
                OutcomeWord: 'Accredited with conditions',
            }),
        });

        const panel = createPanel();
        panel.ApplicationID = 'APP-1';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));

        expect(panel.ProgramOutcomeOptions.map((o) => o.Label)).toContain('Accredited with conditions');
        panel.OnProgramOutcomeSelected('OUT-CONDITIONAL');
        expect(panel.Form.ProgramOutcomeID).toBe('OUT-CONDITIONAL');
        expect(panel.Form.Outcome).toBe('Approved');
        expect(panel.IsFormDirty).toBe(true);

        await panel.SaveDraft();
        expect(saveSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                ApplicationID: 'APP-1',
                ProgramOutcomeID: 'OUT-CONDITIONAL',
                Outcome: 'Approved',
            }),
            expect.anything(),
        );
    });

    it('adds, edits, and saves structured conditions and waives signed conditions with a reason', async () => {
        const savedCondition = {
            ConditionID: 'COND-1',
            DecisionID: 'DEC-1',
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            SubjectName: 'Org',
            ProgramName: 'Accreditation',
            CredentialID: null,
            CredentialNumber: null,
            Sequence: 1,
            Body: 'Submit staffing plan.',
            DueOn: '2027-02-01',
            Status: 'Open' as const,
            IsOverdue: false,
            MonitoringApplicationID: null,
            ResolvedByName: null,
            ResolvedAt: null,
            ResolutionNote: null,
            StandardLineageKeys: ['LK-1'],
            StandardCodes: ['1.1'],
        };
        const baseLoaded = sampleLoaded({
            VersionStandards: [{ LineageKey: 'LK-1', Code: '1.1', Statement: 'Governance' }],
        });
        const reloadedLoaded = sampleLoaded({
            VersionStandards: [{ LineageKey: 'LK-1', Code: '1.1', Statement: 'Governance' }],
        });
        reloadedLoaded.Decision = {
            ...reloadedLoaded.Decision!,
            Status: 'Signed',
            DecisionConditions: [savedCondition],
        };
        vi.spyOn(GetDecisionOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, Output: baseLoaded })
            .mockResolvedValue({ Success: true, Output: reloadedLoaded });
        const saveCondSpy = vi.spyOn(SaveConditionsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Conditions: [savedCondition],
            },
        });

        const panel = createPanel();
        panel.ApplicationID = 'APP-1';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));

        panel.AddCondition();
        expect(panel.Conditions).toHaveLength(1);
        panel.Conditions[0].Body = 'Submit staffing plan.';
        panel.Conditions[0].DueOn = '2027-02-01';
        panel.ToggleConditionStandard(0, 'LK-1');
        expect(panel.IsConditionsDirty).toBe(true);

        await panel.SaveConditions();
        expect(saveCondSpy).toHaveBeenCalledWith(
            {
                DecisionID: 'DEC-1',
                Conditions: [{ ID: null, Body: 'Submit staffing plan.', DueOn: '2027-02-01', StandardLineageKeys: ['LK-1'] }],
            },
            expect.anything(),
        );

        const waiveSpy = vi.spyOn(WaiveConditionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Condition: {
                    ...panel.Data!.Decision!.DecisionConditions![0],
                    Status: 'Waived',
                    ResolutionNote: 'Superseded by state license.',
                },
            },
        });
        panel.StartWaiveCondition('COND-1');
        panel.WaiveReason = '  ';
        await panel.SubmitWaiveCondition();
        expect(waiveSpy).not.toHaveBeenCalled();
        expect(panel.ErrorMessage).toContain('reason');

        panel.WaiveReason = 'Superseded by state license.';
        await panel.SubmitWaiveCondition();
        expect(waiveSpy).toHaveBeenCalledWith(
            { ConditionID: 'COND-1', Reason: 'Superseded by state license.' },
            expect.anything(),
        );
    });

    it('loads scope candidates, tracks dirty site selections, and saves DecisionScope via SaveDecisionScopeOperation', async () => {
        const loaded = sampleLoaded({
            Decision: sampleDecision({
                ScopeSites: [{ ScopeID: 'SCOPE-1', OrganizationID: 'SITE-1', Label: 'North Clinic' }],
            }),
        });
        const reloaded = sampleLoaded({
            Decision: sampleDecision({
                ScopeSites: [
                    { ScopeID: 'SCOPE-1', OrganizationID: 'SITE-1', Label: 'North Clinic' },
                    { ScopeID: 'SCOPE-2', OrganizationID: 'SITE-2', Label: 'South Lab' },
                ],
            }),
        });
        vi.spyOn(GetDecisionOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, Output: loaded })
            .mockResolvedValue({ Success: true, Output: reloaded });
        vi.spyOn(GetScopeCandidatesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Sites: [
                    { OrganizationID: 'SITE-1', Name: 'North Clinic' },
                    { OrganizationID: 'SITE-2', Name: 'South Lab' },
                ],
            },
        });
        const saveScopeSpy = vi.spyOn(SaveDecisionScopeOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Sites: [
                    { ScopeID: 'SCOPE-1', OrganizationID: 'SITE-1', Label: 'North Clinic' },
                    { ScopeID: 'SCOPE-2', OrganizationID: 'SITE-2', Label: 'South Lab' },
                ],
            },
        });

        const panel = createPanel();
        panel.ApplicationID = 'APP-1';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));

        expect(panel.ScopeCandidates).toHaveLength(2);
        expect(panel.IsSiteSelected('site-1')).toBe(true);
        expect(panel.IsSiteSelected('SITE-2')).toBe(false);
        expect(panel.IsScopeDirty).toBe(false);

        panel.ToggleSite('SITE-2');
        expect(panel.IsSiteSelected('SITE-2')).toBe(true);
        expect(panel.IsScopeDirty).toBe(true);

        const ok = await panel.SaveScope();
        expect(ok).toBe(true);
        expect(saveScopeSpy).toHaveBeenCalledWith(
            { DecisionID: 'DEC-1', OrganizationIDs: ['SITE-1', 'SITE-2'] },
            expect.anything(),
        );
        expect(panel.IsScopeDirty).toBe(false);
    });
});
