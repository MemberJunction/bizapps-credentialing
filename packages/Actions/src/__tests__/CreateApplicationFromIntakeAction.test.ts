import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionParam, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import type { FormResponseContextResult } from '@mj-biz-apps/forms-core-entities-server';
import { CanonicalAnswers, mjBizAppsFormsFormEntity, mjBizAppsFormsFormResponseEntity } from '@mj-biz-apps/forms-entities';
import { ActionParamsFor, LoadedEntity, TestUser, ViewResult } from './support/TestDoubles.js';

const SYSTEM = TestUser('00000000-0000-4000-8000-000000000001', 'system@example.test');
const FORMS_AUTOMATION = TestUser('9F2B7C41-6E8D-4A53-B1F0-3C7D5E9A2B84', 'forms-automation@localhost.invalid', ['Forms Automation Runner']);

vi.mock('@mj-biz-apps/credentialing-core-entities-server', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@mj-biz-apps/credentialing-core-entities-server')>();
    return {
        ...actual,
        SystemUser: { Get: () => SYSTEM },
    };
});

const { CreateApplicationFromIntakeAction, SendIntakeInvitationAction } = await import('../CreateApplicationFromIntakeAction.js');

function makeParams(entries: Record<string, unknown>, caller?: UserInfo, provider: IMetadataProvider = new EntitiesOnlyProvider([])): RunActionParams {
    const Params: ActionParam[] = Object.entries(entries).map(([Name, Value]) => ({
        Name,
        Type: 'Input',
        Value,
    }));
    return ActionParamsFor(caller ?? FORMS_AUTOMATION, Params, provider);
}

/** The loaded context of a response with these columns: real Forms entities, no answers. */
function loadedResponse(response: {
    ID: string;
    FormID: string;
    Status: mjBizAppsFormsFormResponseEntity['Status'];
    RespondentPersonID: string | null;
}): FormResponseContextResult {
    return {
        status: 'loaded',
        context: {
            response: LoadedEntity(mjBizAppsFormsFormResponseEntity, 'MJ_BizApps_Forms: Form Responses', response),
            form: LoadedEntity(mjBizAppsFormsFormEntity, 'MJ_BizApps_Forms: Forms', { ID: response.FormID }),
            answers: [],
            canonicalAnswers: new CanonicalAnswers([]),
        },
    };
}

/** A provider whose RunView answers each entity name with `rowsFor`. */
function providerAnswering(rowsFor: (entityName: string) => object[]): EntitiesOnlyProvider {
    const provider = new EntitiesOnlyProvider([]);
    vi.spyOn(provider, 'RunView').mockImplementation(async (p) => ViewResult(rowsFor(p.EntityName ?? '')));
    return provider;
}

function outputValue(params: RunActionParams, name: string): unknown {
    return params.Params.find((p) => p.Name.toLowerCase() === name.toLowerCase())?.Value;
}

describe('CreateApplicationFromIntakeAction', () => {
    beforeEach(() => {
        CreateApplicationFromIntakeAction.Seams.LoadContext = undefined;
        CreateApplicationFromIntakeAction.Seams.CreateApplication = undefined;
    });

    it('refuses missing or invalid FormResponseID or FormID', async () => {
        const action = new CreateApplicationFromIntakeAction();

        const missingResponse = await action.Run(makeParams({ FormID: '11111111-1111-1111-1111-111111111111' }));
        expect(missingResponse.Success).toBe(false);
        expect(missingResponse.ResultCode).toBe('REFUSED');

        const badResponse = await action.Run(
            makeParams({ FormResponseID: 'not-a-uuid', FormID: '11111111-1111-1111-1111-111111111111' }),
        );
        expect(badResponse.Success).toBe(false);
        expect(badResponse.ResultCode).toBe('REFUSED');

        const missingForm = await action.Run(
            makeParams({ FormResponseID: '11111111-1111-1111-1111-111111111111' }),
        );
        expect(missingForm.Success).toBe(false);
        expect(missingForm.ResultCode).toBe('REFUSED');
    });

    it('refuses a response that did not complete the form (Disqualified or Partial)', async () => {
        const responseID = '11111111-1111-1111-1111-111111111111';
        const formID = '22222222-2222-2222-2222-222222222222';
        CreateApplicationFromIntakeAction.Seams.LoadContext = async () => loadedResponse({ ID: responseID, FormID: formID, Status: 'Disqualified', RespondentPersonID: '33333333-3333-3333-3333-333333333333' });

        const res = await new CreateApplicationFromIntakeAction().Run(makeParams({ FormResponseID: responseID, FormID: formID }));
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
        expect(res.Message).toBe('This response did not complete the form.');
    });

    it('refuses a response without RespondentPersonID with the Upsert Respondent Person guidance', async () => {
        const responseID = '11111111-1111-1111-1111-111111111111';
        const formID = '22222222-2222-2222-2222-222222222222';
        CreateApplicationFromIntakeAction.Seams.LoadContext = async () => loadedResponse({ ID: responseID, FormID: formID, Status: 'Complete', RespondentPersonID: null });

        const res = await new CreateApplicationFromIntakeAction().Run(makeParams({ FormResponseID: responseID, FormID: formID }));
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
        expect(res.Message).toBe("The respondent has no person record. Put 'Upsert Respondent Person' before this step.");
    });

    it('refuses when no active program version uses the form', async () => {
        const responseID = '11111111-1111-1111-1111-111111111111';
        const formID = '22222222-2222-2222-2222-222222222222';
        const personID = '33333333-3333-3333-3333-333333333333';
        CreateApplicationFromIntakeAction.Seams.LoadContext = async () => loadedResponse({ ID: responseID, FormID: formID, Status: 'Complete', RespondentPersonID: personID });

        const fakeProvider = providerAnswering((entityName) => {
            if (entityName === 'MJ_BizApps_Common: People') {
                return [{ ID: personID, FirstName: 'Alex', LastName: 'Rivera', Email: 'alex@example.test' }];
            }
            return [];
        });

        const res = await new CreateApplicationFromIntakeAction().Run(
            makeParams({ FormResponseID: responseID, FormID: formID }, undefined, fakeProvider),
        );
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
        expect(res.Message).toBe('No program takes applications from this form.');
    });

    it('calls IntakeApplication.Create and writes ApplicationID and Created output params', async () => {
        const responseID = '11111111-1111-1111-1111-111111111111';
        const formID = '22222222-2222-2222-2222-222222222222';
        const personID = '33333333-3333-3333-3333-333333333333';
        const versionID = '44444444-4444-4444-4444-444444444444';
        const appID = '55555555-5555-5555-5555-555555555555';

        CreateApplicationFromIntakeAction.Seams.LoadContext = async () => loadedResponse({ ID: responseID, FormID: formID, Status: 'Complete', RespondentPersonID: personID });
        const createSpy = vi.fn(async () => ({ ApplicationID: appID, Created: true }));
        CreateApplicationFromIntakeAction.Seams.CreateApplication = createSpy;

        const fakeProvider = providerAnswering((entityName) => {
            if (entityName === 'MJ_BizApps_Common: People') {
                return [{ ID: personID, FirstName: 'Alex', LastName: 'Rivera', Email: 'Alex@Example.Test' }];
            }
            if (entityName === 'MJ_BizApps_Credentialing: Program Versions') {
                return [{ ID: versionID }];
            }
            return [];
        });

        const params = makeParams({ FormResponseID: responseID, FormID: formID }, undefined, fakeProvider);
        const res = await new CreateApplicationFromIntakeAction().Run(params);
        expect(res.Success).toBe(true);
        expect(res.ResultCode).toBe('SUCCESS');
        expect(createSpy).toHaveBeenCalledWith(
            {
                FormResponseID: responseID,
                PersonID: personID,
                Email: 'alex@example.test',
                DisplayName: 'Alex Rivera',
                VersionID: versionID,
            },
            fakeProvider,
            params.ContextUser,
        );
        expect(outputValue(params, 'ApplicationID')).toBe(appID);
        expect(outputValue(params, 'Created')).toBe(true);
    });

    it('SendIntakeInvitationAction requires system or Developer caller', async () => {
        const res = await new SendIntakeInvitationAction().Run(
            makeParams(
                { FormResponseID: '11111111-1111-1111-1111-111111111111', Email: 'a@example.test' },
                TestUser('USER-1', 'user@example.test', ['Credentialing Staff']),
            ),
        );
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
    });
});
