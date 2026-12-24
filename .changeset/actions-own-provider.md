---
"@mj-biz-apps/credentialing-actions": patch
---

An action run without a provider works on one of its own (`OwnProviderAction`). MemberJunction's task-graph dispatcher runs several actions at once and gives them none, so they shared the process's provider: overlapping hook runs and team-space steps joined each other's transactions, and one's rollback could undo another's writes. `HookActionSupport.ProviderFor`, which fell back to the shared provider, is removed.
