---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
---

Registry view, external credential recording, and registry CSV export (Layering Phase 5):

- **Read-only registry view (`V202611270900__v0.6.x__Registry_And_External_Credentials.sql`)**: add `Credential.ExternalIssuerName` and `Credential.ExternalReference`, expand `CK_Credential_IssuingSource` with `'External Issuer'`, create `[__mj_BizAppsCredentialing].[vwActiveCredentialRegistry]` and the read-only virtual entity `MJ_BizApps_Credentialing: Accredited Credentials` for `Referrals` lookup, and update `probe:isolation` `P27` to verify read-only entities have no GraphQL write path.
- **Record external credentials (`RecordExternalCredentialOperation`, `RecordExternalCredentialServerOperation`, `CredentialsPanelComponent`)**: record externally issued credentials with `IssuingApplicationID = null`, reusing `CredentialNumbers.Next`, `RenewalCycles.CreatePending`, and `CredentialEntityServer` verification token minting, exposed in the staff Pipeline Credentials panel via **Record an external credential**.
- **Registry export (`RegistryExportRoute`, `GET /credentialing/registry/export`)**: export CSV filtered by `programId` and `status`, authenticated by an MJ API key carrying the `registry:export` scope (`CheckAPIKeyScopeAndLog` allow/deny audit logging) and scoped strictly to the caller's organizations.
