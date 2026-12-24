---
"@mj-biz-apps/credentialing-core-entities-server": patch
---

A Program Version whose number setting is out of range is now refused once, with the sentence that names the setting by its label. CodeGen generates a validator from each setting's CHECK constraint, so `VersionSettingsRules` and the generated validator both refused the same value in two wordings. `ProgramVersionEntityServer.Validate` and `ValidateAsync` now drop the generated validators' errors on the number settings (`WithoutGeneratedRangeErrors`).
