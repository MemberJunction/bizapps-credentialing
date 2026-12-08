---
"@mj-biz-apps/credentialing-core-entities-server": patch
"@mj-biz-apps/credentialing-ng": patch
"@mj-biz-apps/credentialing-integration-tests": patch
---

The last `as unknown as` casts are gone. The space driver narrows its context's provider with a guard, AdvanceApplication's assessment gate filters its two batched views with type guards, the checks use `GetEntityObject<T>` and the `UserInfo` constructor, and the document viewer types `DialogRef` as the dialog members it calls (`ViewerDialogElement`), finding the focus trap's root from the keydown's target.
