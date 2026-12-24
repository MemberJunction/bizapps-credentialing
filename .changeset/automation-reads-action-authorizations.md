---
"@mj-biz-apps/credentialing-actions": patch
---

Action hooks start on MemberJunction versions that check action authorizations when a task graph is submitted. The `Credentialing Automation` role reads `MJ: Action Authorizations` for the actions it may read, and nothing else (`Credentialing: Automation Action Authorizations`). Those actions now include the ones a bound agent uses, in its steps or as agent actions, so a workflow agent with actions of its own can run as a hook.
