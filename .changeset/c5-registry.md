---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
---

Registry view, external credential recording, and registry CSV export (Layering Phase 5):

- **Read-only registry view (section 7 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: add `Credential.ExternalIssuerName` and `Credential.ExternalReference`, expand `CK_Credential_IssuingSource` with `'External Issuer'`, create `[__mj_BizAppsCredentialing].[vwCredentialRegistry]` (person subjects' credentials in every status, with no organization and no verification link) and the read-only virtual entity `MJ_BizApps_Credentialing: Accredited Credentials` for `Referrals` lookup, readable by `Credentialing Staff` for its own organizations' programs and by no other application role, and update `probe:isolation` `P27` to verify read-only entities have no GraphQL write path.
- **Record external credentials (`RecordExternalCredentialOperation`, `RecordExternalCredentialServerOperation`, `CredentialsPanelComponent`)**: record externally issued credentials with `IssuingApplicationID = null`, reusing `CredentialNumbers.Next`, `RenewalCycles.CreatePending`, and `CredentialEntityServer` verification token minting, exposed in the staff Pipeline Credentials panel via **Record an external credential**.
- **Registry export (`RegistryExportRoute`, `GET /credentialing/registry/export`)**: export CSV filtered by `programId` and `status`, authenticated by an MJ API key carrying the `registry:export` scope (`CheckAPIKeyScopeAndLog` allow/deny audit logging) and scoped strictly to the caller's organizations.
