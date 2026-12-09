---
"@mj-biz-apps/credentialing-core": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
---

`OPERATION_ONLY_REASON` moves to `@mj-biz-apps/credentialing-core`, so client-side code can name the refusal without loading the server package, whose barrel registers the server entity subclasses in that process. `@mj-biz-apps/credentialing-core-entities-server` no longer exports it.
