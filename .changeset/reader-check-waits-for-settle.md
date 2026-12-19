---
"@mj-biz-apps/credentialing-integration-tests": patch
---

`cred-reader.13` waits up to 30 s for MJAPI's work-queue host to settle the reading delivery before asserting it `Completed`: the host settles a delivery after its handler returns, so the document can read `Complete` first.
