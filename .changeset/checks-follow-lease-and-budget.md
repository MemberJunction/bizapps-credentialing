---
"@mj-biz-apps/credentialing-core-entities-server": minor
"@mj-biz-apps/credentialing-integration-tests": minor
---

Integration checks follow the review fixes. `cred-submission.15` stores a claim older than the step lease, and `cred-issue.6` holds back the Complete Letter step and moves the clock past the safety net's grace (`SignAndIssue.Seams.LiveLetterSteps`, for checks only, lets it report the held step as live). `CRD-36 - Hooks` gets a 600 s budget (`metadata-tests`) and expects MJ's current step-timeout message.
