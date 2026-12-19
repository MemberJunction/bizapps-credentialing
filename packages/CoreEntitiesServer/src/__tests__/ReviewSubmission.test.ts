import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunView, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { ReviewRunQueue } from '../review/ReviewRunQueue.js';
import { EnqueueSubmissionReview } from '../review/ReviewSubmission.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { MakeUser } from './support/TestDoubles.js';

const VERSION = 'A0000000-0000-4000-8000-000000000010';
const APP = 'A0000000-0000-4000-8000-000000000011';
const SUBJECT = '50000000-0000-4000-8000-000000000012';
const STANDARD = '51000000-0000-4000-8000-000000000013';

interface VersionRow {
    ID: string;
    DecisionMode: 'Passive Window' | 'Panel Vote';
    AIPreReviewOnSubmit: boolean | number;
}

const db = {
    versions: [] as VersionRow[],
    standards: [] as { ID: string }[],
};

const systemUser = MakeUser('SYS-1', 'system@example.test');

describe('EnqueueSubmissionReview', () => {
    const fakeProvider = new EntitiesOnlyProvider([]);
    let enqueueSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        db.versions = [];
        db.standards = [];
        CredentialingServices.Register({
            Providers: {
                Create: async () => fakeProvider,
                Release: async () => {},
            },
        });
        vi.spyOn(SystemUser, 'Get').mockReturnValue(systemUser);
        const ok = <T>(Results: T[]): RunViewResult<T> => ({
            Success: true,
            Results,
            RowCount: Results.length,
            TotalRowCount: Results.length,
            ExecutionTime: 0,
            ErrorMessage: '',
        });
        vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(
            async (params: RunViewParams[]) =>
                params.map((p) => {
                    const filter = (typeof p.ExtraFilter === 'string' ? p.ExtraFilter : '').toLowerCase();
                    if (p.EntityName === CredentialingEntity.ProgramVersion) {
                        return ok(db.versions.filter((v) => filter.includes(v.ID.toLowerCase())));
                    }
                    if (p.EntityName === CredentialingEntity.ProgramVersionStage) {
                        return ok([]);
                    }
                    if (p.EntityName === CredentialingEntity.Application) {
                        return ok([{ ID: APP, Kind: 'Initial' }]);
                    }
                    if (p.EntityName === CredentialingEntity.ApplicationStandardScope) {
                        return ok([]);
                    }
                    if (p.EntityName === CredentialingEntity.Standard) {
                        return ok(db.standards);
                    }
                    return {
                        Success: false,
                        Results: [],
                        RowCount: 0,
                        ExecutionTime: 0,
                        ErrorMessage: `unexpected entity ${p.EntityName}`,
                    };
                }),
        );
        enqueueSpy = vi
            .spyOn(ReviewRunQueue, 'Enqueue')
            .mockResolvedValue({ ReviewRunID: 'RUN-1', AlreadyQueued: false });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a submission on a version with AIPreReviewOnSubmit off queues no submission run', async () => {
        db.versions = [{ ID: VERSION, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: 0 }];
        db.standards = [{ ID: STANDARD }];

        await EnqueueSubmissionReview({
            ApplicationID: APP,
            SubjectID: SUBJECT,
            ProgramVersionID: VERSION,
            SubmittedAt: new Date('2026-11-19T12:00:00Z'),
        });

        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    it('a submission on a version with AIPreReviewOnSubmit on queues the submission runs (unchanged)', async () => {
        db.versions = [{ ID: VERSION, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: 1 }];
        db.standards = [{ ID: STANDARD }];

        await EnqueueSubmissionReview({
            ApplicationID: APP,
            SubjectID: SUBJECT,
            ProgramVersionID: VERSION,
            SubmittedAt: new Date('2026-11-19T12:00:00Z'),
        });

        expect(enqueueSpy).toHaveBeenCalledTimes(2);
        expect(enqueueSpy).toHaveBeenNthCalledWith(
            1,
            { ApplicationID: APP, Kind: 'Verify', IsSubmissionRun: true },
            fakeProvider,
            systemUser,
        );
        expect(enqueueSpy).toHaveBeenNthCalledWith(
            2,
            { ApplicationID: APP, Kind: 'Review', IsSubmissionRun: true },
            fakeProvider,
            systemUser,
        );
    });

    it('a submission on a version with AIPreReviewOnSubmit on and only Human Only standards queues only the Verify run (unchanged)', async () => {
        db.versions = [{ ID: VERSION, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: 1 }];
        db.standards = [];

        await EnqueueSubmissionReview({
            ApplicationID: APP,
            SubjectID: SUBJECT,
            ProgramVersionID: VERSION,
            SubmittedAt: new Date('2026-11-19T12:00:00Z'),
        });

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith(
            { ApplicationID: APP, Kind: 'Verify', IsSubmissionRun: true },
            fakeProvider,
            systemUser,
        );
    });
});
