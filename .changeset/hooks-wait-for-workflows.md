---
"@mj-biz-apps/credentialing-actions": patch
"@mj-biz-apps/credentialing-core": patch
"@mj-biz-apps/credentialing-core-entities-server": patch
---

A hook bound to a workflow (a Flow agent) now ends when the workflow does. MemberJunction completes an agent step as soon as it has handed a workflow to its dispatcher, so the hook run was marked Complete, and a blocking gate passed, while the workflow was still running or after it had failed. Such a hook now runs the workflow in place through the new action `Credentialing: Run Workflow Agent`, and the hook's time limit covers it. A workflow with a step that pauses (a person's task, a wait, an external step or a queued loop) is still handed to the dispatcher, and its hook ends when it has started. The actions package now depends on `@memberjunction/ai-agents` and `@memberjunction/aiengine`.
