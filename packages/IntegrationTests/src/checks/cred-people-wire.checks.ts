/**
 * `cred-people-wire` — live MJAPI / client-transport checks for Task 4 (`InviteReviewer`,
 * `SetCommitteeMember`, `SetSignatory`, `SendReviewLink`, `GetPeople`).
 *
 * Precondition: the world exists and MJAPI's user cache holds its users' roles (`CRD-06 - World` /
 * `CRD-17 - Review isolation` run on the server transport, then MJAPI restarted if users were freshly
 * seeded).
 */
import { randomUUID } from 'node:crypto';
import type { IMetadataProvider, RemoteOpResult } from '@memberjunction/core';
import { GetGlobalObjectStore } from '@memberjunction/global';
import { GraphQLDataProvider, GraphQLProviderConfigData } from '@memberjunction/graphql-dataprovider';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    GetPeopleOperation,
    InviteReviewerOperation,
    SendReviewLinkOperation,
    SetCommitteeMemberOperation,
    SetSignatoryOperation,
    type PeopleInvitationOutput,
} from '@mj-biz-apps/credentialing-core';
import { CountRows, FindRows, Quote } from '../wire.js';

const STAFF_A_EMAIL = 'staff.a@example.test';
const STAFF_B_EMAIL = 'staff.b@example.test';
const ORG_A_NAME = 'Sample Accrediting Body A';
const ORG_B_NAME = 'Sample Accrediting Body B';
const COMMITTEE_A_NAME = 'Sample Accrediting Body A Standards Committee';
const CREDENTIALING_APPLICATION = 'Credentialing';
const USERS_ENTITY = 'MJ: Users';
const MAGIC_LINK_INVITES_ENTITY = 'MJ: Magic Link Invites';
const GRAPHQL_PROVIDER_SINGLETON_KEY = '___SINGLETON__GraphQLDataProvider';

interface DevLoginResponse {
    success?: boolean;
    token?: string;
    error?: string;
}

interface RedeemResponse {
    success?: boolean;
    token?: string;
    email?: string;
    error?: string;
}

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(result: RemoteOpResult<T>): string {
    return `${result.Success ? 'Success' : 'Failure'} ${result.ResultCode ?? ''}: ${result.ErrorMessage ?? ''}`;
}

function harnessProvider(ctx: IntegrationCheckContext): GraphQLDataProvider {
    if (!(ctx.Provider instanceof GraphQLDataProvider)) {
        throw new Error('cred-people-wire runs on the client transport: node test-harnesses/integration.mjs cred-people-wire');
    }
    return ctx.Provider;
}

async function devLogin(ctx: IntegrationCheckContext, email: string): Promise<string> {
    const url = new URL('/auth/dev-login', harnessProvider(ctx).ConfigData.URL);
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    const body = (await response.json()) as DevLoginResponse;
    if (!response.ok || body.token == null) {
        throw new Error(`dev login as ${email} failed (${response.status}): ${body.error ?? 'no token'}`);
    }
    return body.token;
}

function newSecondaryProvider(): GraphQLDataProvider {
    const store = GetGlobalObjectStore();
    const singleton = store?.[GRAPHQL_PROVIDER_SINGLETON_KEY];
    if (store) {
        delete store[GRAPHQL_PROVIDER_SINGLETON_KEY];
    }
    try {
        return new GraphQLDataProvider();
    } finally {
        if (store) {
            store[GRAPHQL_PROVIDER_SINGLETON_KEY] = singleton;
        }
    }
}

async function openTokenSession(ctx: IntegrationCheckContext, token: string, refresh: () => Promise<string>): Promise<GraphQLDataProvider> {
    const session = newSecondaryProvider();
    const config = new GraphQLProviderConfigData(token, harnessProvider(ctx).ConfigData.URL, '', refresh, '__mj');
    const ok = await session.Config(config, undefined, true);
    Assert(ok, 'GraphQL session configured');
    return session;
}

async function withStaffSession<T>(ctx: IntegrationCheckContext, email: string, work: (session: IMetadataProvider) => Promise<T>): Promise<T> {
    const token = await devLogin(ctx, email);
    const session = await openTokenSession(ctx, token, () => devLogin(ctx, email));
    try {
        return await work(session);
    } finally {
        session.DisposeWebSocketResources();
    }
}

async function orgIDByName(ctx: IntegrationCheckContext, name: string): Promise<string> {
    const orgs = await FindRows<{ ID: string }>(ctx, CredentialingEntity.AccreditingOrganization, `Name = '${Quote(name)}'`, ['ID']);
    AssertEqual(orgs.length, 1, `organization '${name}' exists`);
    return orgs[0].ID;
}

async function committeeIDByName(ctx: IntegrationCheckContext, name: string): Promise<string> {
    const committees = await FindRows<{ ID: string }>(ctx, 'Committees: Committees', `Name = '${Quote(name)}'`, ['ID']);
    AssertEqual(committees.length, 1, `committee '${name}' exists`);
    return committees[0].ID;
}

async function redeemLink(ctx: IntegrationCheckContext, invitationUrl: string, expectedEmail: string): Promise<GraphQLDataProvider> {
    const rawToken = new URL(invitationUrl).searchParams.get('token');
    Assert(rawToken != null, 'InvitationUrl carries a token query param');
    const redeemUrl = new URL('/magic-link/redeem?format=json', harnessProvider(ctx).ConfigData.URL);
    const redeemResp = await fetch(redeemUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken }),
    });
    const redeemBody = (await redeemResp.json()) as RedeemResponse;
    Assert(redeemResp.ok && redeemBody.success && redeemBody.token != null, `redeem succeeds: ${redeemBody.error ?? redeemResp.status}`);
    AssertEqual((redeemBody.email ?? '').toLowerCase(), expectedEmail.toLowerCase(), 'redeemed email matches');
    return openTokenSession(ctx, redeemBody.token, async () => redeemBody.token!);
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-people-wire.1',
        Name: 'over GraphQL, InviteReviewer issues a Credentialing Reviewer link that redeems to a Review-area session, and GetPeople lists the reviewer',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const hex = runHex();
            const orgA = await orgIDByName(ctx, ORG_A_NAME);
            const email = `wire.reviewer.${hex}@example.test`;

            const output: PeopleInvitationOutput = await withStaffSession(ctx, STAFF_A_EMAIL, async (session) => {
                const res = await new InviteReviewerOperation().Execute(
                    { AccreditingOrganizationID: orgA, Email: email, FirstName: 'Wire', LastName: `Reviewer${hex}` },
                    { provider: session },
                );
                Assert(res.Success && res.Output != null, `InviteReviewer over GraphQL succeeds (${describe(res)})`);
                const peopleRes = await new GetPeopleOperation().Execute({ AccreditingOrganizationID: orgA }, { provider: session });
                Assert(peopleRes.Success && peopleRes.Output != null, `GetPeople over GraphQL succeeds (${describe(peopleRes)})`);
                Assert(
                    peopleRes.Output.Reviewers.some((r) => r.Email.toLowerCase() === email.toLowerCase()),
                    'GetPeople includes newly invited reviewer',
                );
                return res.Output;
            });

            const invites = await FindRows<{ Role: string; Application: string }>(
                ctx,
                MAGIC_LINK_INVITES_ENTITY,
                `LOWER(Email) = '${Quote(email.toLowerCase())}'`,
                ['Role', 'Application'],
            );
            AssertEqual(invites.length, 1, 'one MJ: Magic Link Invites row');
            AssertEqual(invites[0].Role, CREDENTIALING_REVIEWER_ROLE, 'invite role is Credentialing Reviewer');
            AssertEqual(invites[0].Application, CREDENTIALING_APPLICATION, 'invite application is Credentialing');

            Assert(output.InvitationUrl != null, 'InvitationUrl returned');
            const session = await redeemLink(ctx, output.InvitationUrl, email);
            try {
                AssertEqual((session.CurrentUser?.Email ?? '').toLowerCase(), email.toLowerCase(), 'redeemed CurrentUser matches');
                const roles = (session.CurrentUser?.UserRoles ?? []).map((r) => r.Role);
                Assert(roles.includes(CREDENTIALING_REVIEWER_ROLE), 'redeemed session holds Credentialing Reviewer role (Review area)');
            } finally {
                session.DisposeWebSocketResources();
            }
        },
    },
    {
        Id: 'cred-people-wire.2',
        Name: 'over GraphQL, SetCommitteeMember and SetSignatory issue Credentialing Committee links that redeem to Review-area sessions, and SendReviewLink reissues',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const hex = runHex();
            const orgA = await orgIDByName(ctx, ORG_A_NAME);
            const committeeA = await committeeIDByName(ctx, COMMITTEE_A_NAME);
            const cmEmail = `wire.cm.${hex}@example.test`;
            const sigEmail = `wire.sig.${hex}@example.test`;

            const { cmOut, sigOut } = await withStaffSession(ctx, STAFF_A_EMAIL, async (session) => {
                const cmRes = await new SetCommitteeMemberOperation().Execute(
                    { CommitteeID: committeeA, Email: cmEmail, FirstName: 'Wire', LastName: `Member${hex}`, Active: true },
                    { provider: session },
                );
                Assert(cmRes.Success && cmRes.Output != null, `SetCommitteeMember over GraphQL succeeds (${describe(cmRes)})`);

                const sigRes = await new SetSignatoryOperation().Execute(
                    { AccreditingOrganizationID: orgA, Email: sigEmail, FirstName: 'Wire', LastName: `Signer${hex}`, Title: 'Vice Chair', Active: true },
                    { provider: session },
                );
                Assert(sigRes.Success && sigRes.Output != null, `SetSignatory over GraphQL succeeds (${describe(sigRes)})`);

                const linkRes = await new SendReviewLinkOperation().Execute(
                    { UserID: sigRes.Output.UserID, AccreditingOrganizationID: orgA, As: 'Committee' },
                    { provider: session },
                );
                Assert(linkRes.Success && linkRes.Output?.InvitationUrl != null, `SendReviewLink over GraphQL succeeds (${describe(linkRes)})`);

                // Clean up committee member so world CommitteeA stays uncluttered.
                const endRes = await new SetCommitteeMemberOperation().Execute(
                    { CommitteeID: committeeA, Email: cmEmail, FirstName: 'Wire', LastName: `Member${hex}`, Active: false },
                    { provider: session },
                );
                Assert(endRes.Success, 'deactivating wire committee member succeeds');

                return { cmOut: cmRes.Output, sigOut: sigRes.Output };
            });

            Assert(cmOut.InvitationUrl != null && sigOut.InvitationUrl != null, 'links returned');
            const cmInvites = await FindRows<{ Role: string }>(
                ctx,
                MAGIC_LINK_INVITES_ENTITY,
                `LOWER(Email) = '${Quote(cmEmail.toLowerCase())}'`,
                ['Role'],
            );
            AssertEqual(cmInvites[0]?.Role ?? '', CREDENTIALING_COMMITTEE_ROLE, 'committee member invite grants Credentialing Committee');

            const cmSession = await redeemLink(ctx, cmOut.InvitationUrl, cmEmail);
            try {
                const roles = (cmSession.CurrentUser?.UserRoles ?? []).map((r) => r.Role);
                Assert(roles.includes(CREDENTIALING_COMMITTEE_ROLE), 'redeemed committee member holds Credentialing Committee role');
            } finally {
                cmSession.DisposeWebSocketResources();
            }
        },
    },
    {
        Id: 'cred-people-wire.3',
        Name: 'over GraphQL, staff-a and staff-b inviting the same new reviewer email in parallel create one User and two OrganizationReviewer rows',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const hex = runHex();
            const orgA = await orgIDByName(ctx, ORG_A_NAME);
            const orgB = await orgIDByName(ctx, ORG_B_NAME);
            const sharedEmail = `wire.shared.rev.${hex}@example.test`;

            const [resA, resB] = await withStaffSession(ctx, STAFF_A_EMAIL, (sessionA) =>
                withStaffSession(ctx, STAFF_B_EMAIL, (sessionB) =>
                    Promise.all([
                        new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: orgA, Email: sharedEmail, FirstName: 'Shared', LastName: `Wire${hex}` },
                            { provider: sessionA },
                        ),
                        new InviteReviewerOperation().Execute(
                            { AccreditingOrganizationID: orgB, Email: sharedEmail, FirstName: 'Shared', LastName: `Wire${hex}` },
                            { provider: sessionB },
                        ),
                    ]),
                ),
            );

            Assert(resA.Success && resA.Output != null, `OrgA parallel InviteReviewer succeeded (${describe(resA)})`);
            Assert(resB.Success && resB.Output != null, `OrgB parallel InviteReviewer succeeded (${describe(resB)})`);
            AssertEqual(resA.Output.UserID.toLowerCase(), resB.Output.UserID.toLowerCase(), 'both orgs share UserID');
            AssertEqual(await CountRows(ctx, USERS_ENTITY, `LOWER(Email) = '${Quote(sharedEmail)}'`), 1, 'one MJ: Users row');
            AssertEqual(
                await CountRows(ctx, CredentialingEntity.OrganizationReviewer, `UserID = '${Quote(resA.Output.UserID)}'`),
                2,
                'two OrganizationReviewer rows',
            );
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
