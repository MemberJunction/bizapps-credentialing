---
"@mj-biz-apps/credentialing-core-entities-server": patch
---

The change history of an application records every status change with the right values. An application and a review team are Collaboration spaces, and a space has a read-only `Status` of its own; MemberJunction's `BaseEntity.GetAll` lets that value replace the record's, so Record Changes missed or misreported their status changes. `ApplicationEntityServer` and `ReviewTeamEntityServer` now give their own `Status`.
