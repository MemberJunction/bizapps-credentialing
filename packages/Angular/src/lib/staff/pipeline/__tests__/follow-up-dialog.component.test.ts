import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import type { StaffCredentialView } from '@mj-biz-apps/credentialing-core';
import { FollowUpDialogComponent } from '../follow-up-dialog.component';

function createDialog(): FollowUpDialogComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new FollowUpDialogComponent());
}

const ACTIVE_CREDENTIAL: StaffCredentialView = {
    CredentialID: 'cred-1',
    SubjectID: 'sub-1',
    SubjectName: 'Acme Clinic',
    ProgramName: 'Quality Accreditation',
    CredentialNumber: 'QA-2026-0001',
    VersionLabel: '2026',
    Status: 'Active',
    Standing: 'Full',
    IssuedOn: '2026-01-01',
    ExpiresOn: '2029-01-01',
    IssuingApplicationID: 'app-1',
    AllowedChanges: ['Suspended', 'Revoked'],
    AllowedStandingChanges: ['Probation'],
    History: [],
};

describe('FollowUpDialogComponent', () => {
    it('toggles condition and section selections and formats the dialog title', () => {
        const dlg = createDialog();
        dlg.Credential = ACTIVE_CREDENTIAL;
        expect(dlg.DialogTitle).toBe('Request follow-up — QA-2026-0001');

        dlg.ToggleCondition('COND-1');
        expect(dlg.IsConditionSelected('cond-1')).toBe(true);
        dlg.ToggleCondition('cond-1');
        expect(dlg.IsConditionSelected('COND-1')).toBe(false);

        dlg.SelectKind('Interim Report');
        expect(dlg.SelectedKind).toBe('Interim Report');
        dlg.ToggleSection('SEC-1');
        expect(dlg.IsSectionSelected('sec-1')).toBe(true);
    });

    it('surfaces FollowUpRules validation message without submitting when empty', async () => {
        const dlg = createDialog();
        dlg.Mode = 'start';
        dlg.Credential = ACTIVE_CREDENTIAL;

        await dlg.Submit();
        expect(dlg.ErrorMessage).toBe('Choose at least one condition.');

        dlg.SelectKind('Substantive Change');
        await dlg.Submit();
        expect(dlg.ErrorMessage).toBe('Choose at least one section.');
    });

    it('uses Resolve follow-up as title in resolve mode', () => {
        const dlg = createDialog();
        dlg.Mode = 'resolve';
        expect(dlg.DialogTitle).toBe('Resolve follow-up');
    });
});
