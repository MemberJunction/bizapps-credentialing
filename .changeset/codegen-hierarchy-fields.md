---
"@mj-biz-apps/credentialing-entities": patch
"@mj-biz-apps/credentialing-server": patch
"@mj-biz-apps/credentialing-ng": patch
"@mj-biz-apps/credentialing-core": patch
---

Regenerated entities, GraphQL types and forms for the hierarchy fields (`Root<FK>`, `<FK>Depth`, `<FK>Path`, `<FK>IsLeaf`, `<FK>ChildCount`) MJ CodeGen added to the views of Program Versions, Decisions, Evidence Documents, Review Messages and Review Observations. Without them every client save of those entities failed GraphQL validation. The version-settings coverage test leaves those virtual fields out.
