---
name: refresh-readme-screenshots
description: Re-seed the Credentialing showcase world, verify it over the wire, capture the 8 README screenshots at 1440x900 @2x with zero console errors and every PNG under 500 KB, and run the visual QA checklist.
---

# Refresh README screenshots (`bizapps-credentialing`)

The canonical instructions are in
[`.claude/skills/refresh-readme-screenshots/SKILL.md`](../../../.claude/skills/refresh-readme-screenshots/SKILL.md)
and [`docs/README_SCREENSHOTS_PLAYBOOK.md`](../../../docs/README_SCREENSHOTS_PLAYBOOK.md).

## Quick sequence

```sh
pnpm run seed:showcase                    # idempotent showcase world
pnpm run test:integration:live            # L1-L4, R1-R4, AI1 (--skip-llm without an LLM key)
pnpm run screenshots:refresh              # 8 shots into docs/images/readme/
```

Then open every PNG in `docs/images/readme/` and run the 7-point visual QA in the canonical skill
before committing.
