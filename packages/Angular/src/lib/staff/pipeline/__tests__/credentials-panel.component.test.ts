import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import type { StaffCredentialView } from '@mj-biz-apps/credentialing-core';
import { CredentialsPanelComponent } from '../credentials-panel.component';
import type { CredentialRowAction } from '../credentials-panel.model';

function createPanel(): CredentialsPanelComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new CredentialsPanelComponent());
}

const CREDENTIAL: StaffCredentialView = {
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

/** Runs the action of that name from the credential's row, wherever the row shows it. */
function run(panel: CredentialsPanelComponent, label: string): void {
    const { Primary, More } = panel.RowActions(CREDENTIAL);
    const action: CredentialRowAction | undefined = [Primary, ...More].find((candidate) => candidate.Label === label);
    if (action == null) {
        throw new Error(`The row does not offer "${label}".`);
    }
    panel.RunAction(CREDENTIAL, action);
}

describe('CredentialsPanelComponent row actions', () => {
    it('opens the status dialog for a revocation, still asking for a reason first', () => {
        const panel = createPanel();
        run(panel, 'Revoke');
        expect(panel.Pending).toEqual({ Credential: CREDENTIAL, To: 'Revoked', Reason: '', Confirming: false });
    });

    it('opens the standing dialog for a standing change', () => {
        const panel = createPanel();
        run(panel, 'Place on Probation');
        expect(panel.PendingStanding).toEqual({ Credential: CREDENTIAL, To: 'Probation', Reason: '' });
        expect(panel.Pending).toBeNull();
    });

    it('opens the follow-up dialog and the history for the credential', () => {
        const panel = createPanel();
        run(panel, 'Request follow-up');
        expect(panel.FollowUpCredential).toBe(CREDENTIAL);
        run(panel, 'History');
        expect(panel.HistoryCredential).toBe(CREDENTIAL);
    });

    it('downloads the certificate, and shows only that action as busy while it does', () => {
        const panel = createPanel();
        const download = vi.spyOn(panel, 'DownloadCertificate').mockResolvedValue();
        const { Primary, More } = panel.RowActions(CREDENTIAL);
        run(panel, 'Download certificate');
        expect(download).toHaveBeenCalledWith(CREDENTIAL);

        expect(panel.IsActionDisabled(Primary)).toBe(false);
        panel.DownloadingID = CREDENTIAL.CredentialID;
        expect(panel.IsActionDisabled(Primary)).toBe(true);
        expect(panel.RowActionLabel(CREDENTIAL, Primary)).toBe('Downloading...');
        expect(More.some((action) => panel.IsActionDisabled(action))).toBe(false);
    });
});
