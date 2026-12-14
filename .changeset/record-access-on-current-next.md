---
"@mj-biz-apps/credentialing-entities": minor
"@mj-biz-apps/credentialing-server": patch
"@mj-biz-apps/credentialing-ng": patch
"@mj-biz-apps/credentialing-integration-tests": patch
---

Run on MJ `next` with Record Access. The generated block of `V202612140900__v6.3.x__Review_To_Credential_And_Spaces.sql` is the CodeGen output MJ `next` produces for the credentialing schema, with the matching generated entity, resolver and form code. The staff Conversations row filter no longer names `vwConversations`, which made that view reference itself under native row-level security. Entity permissions add the reads Record Access now checks. `cred-chief-of-staff.1` asserts the Chief of Staff agent may activate skills before it asks the model.
