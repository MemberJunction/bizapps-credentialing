---
"@mj-biz-apps/credentialing-core": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
---

A hook's time limit now holds. The limit was passed to MemberJunction, which stores a step's timeout but does not enforce it, so a hung hook ran until staff ended it. The server's five-minute sweep now ends a run that has passed its hook's `TimeoutHours`: the run is marked Failed with the reason, the hook's failure policy (Hold, Fail or Pass With Flag) is applied, and its task graph is cancelled.
