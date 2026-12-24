---
"@mj-biz-apps/credentialing-core": minor
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-ng": patch
"@mj-biz-apps/credentialing-integration-tests": patch
---

Staff get the committees of their organization from a new operation, `Credentialing.GetCommittees` (input `{ AccreditingOrganizationID }`, output the ID, name and status of each committee, by name), and no Credentialing role holds a permission on `Committees: Committees`. A committee is a subtype of a Collaboration space, and Collaboration lets a role read a subtype only under the row filter it reads spaces under; `Credentialing Staff` read spaces under `Collaboration: Visible Spaces`, so the `Credentialing: Staff Committees` filter and the staff read grant that used it are removed from the metadata. The operation requires `Credentialing Staff`, reads the accrediting organization as the caller (another organization answers `Record not found.`) and then reads the committees its Common organization owns as the system user. `Credentialing.SetCommitteeMember`, `Credentialing.SendReviewLink` and `Credentialing.GetPeople` read committees the same way, after the caller's own read of the accrediting organization. Program Studio loads the deciding-committee list through the operation, beside its second view call. `COMMITTEE_ENTITY` is no longer exported from `@mj-biz-apps/credentialing-ng`.

The My Applications widget shows the `Site Visit`, `Team Report` and `Response to Report` statuses: the first two as in progress, the third as needing the applicant's action.
