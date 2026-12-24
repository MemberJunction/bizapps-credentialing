---
"@mj-biz-apps/credentialing-ng": patch
---

`NavigateToTeamSpace`, `NavigateToPipelineSection` and `NavigateBackToCredentialing` return `false` when Explorer reports that it did not make the switch (`NavigationService.SwitchToApp` answers `false` on MemberJunction `next`), so the applicant home's fall-back to the Standards page runs in that case too. On MemberJunction releases whose `SwitchToApp` answers nothing, they return `true` as before.
