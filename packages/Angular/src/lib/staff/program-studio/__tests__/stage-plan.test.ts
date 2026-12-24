import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import type { mjBizAppsCredentialingProgramVersionEntity } from '@mj-biz-apps/credentialing-entities';
import {
    PANEL_VOTE_DISABLED_REASON,
    STAGE_CATALOGUE_ITEMS,
    StagePlanComponent,
    StagePlanModel,
} from '../stage-plan.component';

function createComponent(): StagePlanComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new StagePlanComponent());
}

describe('StagePlanModel', () => {
    it('lists the full stage catalogue in order, marking required stages locked and optional stages toggleable', () => {
        expect(STAGE_CATALOGUE_ITEMS.map((s) => s.Code)).toEqual([
            'Draft',
            'Submitted',
            'Screening',
            'In Review',
            'Site Visit',
            'Team Report',
            'Response to Report',
            'Committee',
            'Executive Sign-Off',
            'Decided',
            'Closed',
        ]);
        expect(STAGE_CATALOGUE_ITEMS.filter((s) => s.Optional).map((s) => s.Code)).toEqual([
            'Screening',
            'Site Visit',
            'Team Report',
            'Response to Report',
            'Executive Sign-Off',
        ]);
    });

    it('toggling Response to Report on turns Team Report on', () => {
        const initial = StagePlanModel.From([], { DecisionMode: 'Passive Window', AIPreReviewOnSubmit: true });
        const next = initial.Toggle('Response to Report');
        expect(next.IsEnabled('Response to Report')).toBe(true);
        expect(next.IsEnabled('Team Report')).toBe(true);
    });

    it('turning Team Report off turns Response to Report off', () => {
        const initial = StagePlanModel.From(
            [
                { StageCode: 'Team Report', WindowDays: null },
                { StageCode: 'Response to Report', WindowDays: 14 },
            ],
            { DecisionMode: 'Passive Window', AIPreReviewOnSubmit: true },
        );
        const next = initial.Toggle('Team Report');
        expect(next.IsEnabled('Team Report')).toBe(false);
        expect(next.IsEnabled('Response to Report')).toBe(false);
        expect(next.ResponseWindowDays).toBeNull();
    });

    it('a response window is required while Response to Report is on', () => {
        const initial = StagePlanModel.From([], { DecisionMode: 'Passive Window', AIPreReviewOnSubmit: true });
        const withResponse = initial.Toggle('Response to Report');
        expect(withResponse.Errors()).toEqual([
            'Give the number of days the applicant has to respond to the report.',
        ]);

        const invalidDays = withResponse.WithResponseWindow(0);
        expect(invalidDays.Errors()).toEqual([
            'The applicant response window must be at least 1 whole day.',
        ]);

        const valid = withResponse.WithResponseWindow(14);
        expect(valid.Errors()).toEqual([]);
    });

    it('serializes enabled stages in catalogue order and tracks dirty equality', () => {
        const base = StagePlanModel.From(
            [
                { StageCode: 'Executive Sign-Off', WindowDays: null },
                { StageCode: 'Screening', WindowDays: null },
            ],
            { DecisionMode: 'Passive Window', AIPreReviewOnSubmit: true },
        );
        const sameOrder = StagePlanModel.From(
            [
                { StageCode: 'Screening', WindowDays: null },
                { StageCode: 'Executive Sign-Off', WindowDays: null },
            ],
            { DecisionMode: 'Passive Window', AIPreReviewOnSubmit: true },
        );
        expect(base.Equals(sameOrder)).toBe(true);
        expect(base.ToInput('v1')).toEqual({
            ProgramVersionID: 'v1',
            Stages: [
                { StageCode: 'Screening', WindowDays: null },
                { StageCode: 'Executive Sign-Off', WindowDays: null },
            ],
            DecisionMode: 'Passive Window',
            AIPreReviewOnSubmit: true,
        });

        const modified = base.Toggle('Site Visit').WithAIPreReviewOnSubmit(false);
        expect(base.Equals(modified)).toBe(false);
    });
});

describe('StagePlanComponent', () => {
    it('disables Panel Vote with the reason and allows editing only on Draft', () => {
        const component = createComponent();
        expect(PANEL_VOTE_DISABLED_REASON).toBe('Panel voting is not available on this server. Ask an administrator to check that BizApps Voting is installed and loaded.');
        expect(component.PanelVoteDisabledReason).toBe('Panel voting is not available on this server. Ask an administrator to check that BizApps Voting is installed and loaded.');

        component.Version = {
            ID: 'v1',
            Status: 'Draft',
            DecisionMode: 'Passive Window',
            AIPreReviewOnSubmit: true,
        } as mjBizAppsCredentialingProgramVersionEntity;
        component.Stages = [];
        expect(component.CanEdit).toBe(true);

        component.Version = {
            ID: 'v2',
            Status: 'Active',
            DecisionMode: 'Passive Window',
            AIPreReviewOnSubmit: true,
        } as mjBizAppsCredentialingProgramVersionEntity;
        expect(component.CanEdit).toBe(false);
    });

    it('refuses Save locally when Response to Report has no window and resets on Discard', async () => {
        const component = createComponent();
        component.Version = {
            ID: 'v1',
            Status: 'Draft',
            DecisionMode: 'Passive Window',
            AIPreReviewOnSubmit: true,
        } as mjBizAppsCredentialingProgramVersionEntity;
        component.Stages = [];

        component.OnToggleStage('Response to Report');
        expect(component.Dirty).toBe(true);
        expect(component.CanSave).toBe(true);

        await component.Save();
        expect(component.ErrorMessage).toBe(
            'Give the number of days the applicant has to respond to the report.',
        );

        component.Discard();
        expect(component.Dirty).toBe(false);
        expect(component.ErrorMessage).toBe('');
        expect(component.Model.IsEnabled('Response to Report')).toBe(false);
    });

    it('keeps SavedMessage when the same version reloads, and clears it when switching versions', () => {
        const component = createComponent();
        const v1 = {
            ID: 'v1',
            Status: 'Draft',
            DecisionMode: 'Passive Window',
            AIPreReviewOnSubmit: true,
        } as mjBizAppsCredentialingProgramVersionEntity;
        component.Version = v1;
        component.Stages = [];
        component.SavedMessage = 'Stage plan saved.';

        component.Version = { ...v1 } as mjBizAppsCredentialingProgramVersionEntity;
        component.Stages = [];
        expect(component.SavedMessage).toBe('Stage plan saved.');

        component.Version = { ...v1, ID: 'v2' } as mjBizAppsCredentialingProgramVersionEntity;
        expect(component.SavedMessage).toBe('');
    });

    it('enables Panel Vote when GetDecisionModes reports a registered provider and keeps it disabled when none is registered', () => {
        const component = createComponent();
        component.Version = {
            ID: 'v1',
            Status: 'Draft',
            DecisionMode: 'Passive Window',
            AIPreReviewOnSubmit: true,
        } as mjBizAppsCredentialingProgramVersionEntity;
        component.Stages = [];

        component.ApplyDecisionModes([
            { Mode: 'Passive Window', Enabled: true, DisabledReason: null },
            { Mode: 'Panel Vote', Enabled: false, DisabledReason: 'Panel voting is not available on this server. Ask an administrator to check that BizApps Voting is installed and loaded.' },
        ]);
        expect(component.PanelVoteEnabled).toBe(false);
        component.OnDecisionModeChange('Panel Vote');
        expect(component.Model.DecisionMode).toBe('Passive Window');

        component.ApplyDecisionModes([
            { Mode: 'Passive Window', Enabled: true, DisabledReason: null },
            { Mode: 'Panel Vote', Enabled: true, DisabledReason: null },
        ]);
        expect(component.PanelVoteEnabled).toBe(true);
        expect(component.PanelVoteDisabledReason).toBe('');
        component.OnDecisionModeChange('Panel Vote');
        expect(component.Model.DecisionMode).toBe('Panel Vote');
    });
});
