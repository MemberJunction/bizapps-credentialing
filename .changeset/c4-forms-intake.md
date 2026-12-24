---
"@mj-biz-apps/credentialing-actions": minor
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-ng": minor
"@mj-biz-apps/credentialing-server": minor
---

Integrate BizApps Forms anonymous eligibility intake (Layering Phase 4):

- **Forms dependency & intake schema (section 6 of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql`)**: declare hard dependency on `mj-bizapps-forms >=1.0.0 <2.0.0`, add nullable `ProgramVersion.IntakeFormID` (`FK` to `__mj_BizAppsForms.Form`) and `Application.IntakeFormResponseID` (`FK` to `__mj_BizAppsForms.FormResponse` with filtered unique index `WHERE IntakeFormResponseID IS NOT NULL`), and enforce published non-template intake form validation in `ProgramVersionEntityServer` and `CloneVersionToDraftServerOperation`.
- **Intake application creation & invitation (`IntakeApplication.Create`, `CreateApplicationFromIntakeAction`, `SendIntakeInvitationAction`)**: add `Credentialing: Create Application From Intake` and `Credentialing: Send Intake Invitation` actions, `AuthoringLock.ForPartyPerson` serialization per `(AccreditingOrganizationID, PersonID)`, idempotent creation keyed on `IntakeFormResponseID`, Common `Person`-based `Subject` matching/creation with display-name disambiguation, and post-commit magic-link invitation delivery queued via `DurableSteps.Enqueue`.
- **Isolation & Program Studio UI (`Forms Automation Runner`, `VersionSettingsComponent`, `StudioData`)**: add row-filtered permissions and RLS filters (`CredIntakeFormProgramVersions`, `CredIntakeFormPrograms`, `CredIntakeFormSubjects`, `CredIntakeFormSubjectContacts`, `CredIntakeFormApplications`) for `Forms Automation Runner`, add negative probes (`cred-isolation` and `probe:isolation` `P33-*`), and add the Draft-only **Intake form** picker in Program Studio version settings.
