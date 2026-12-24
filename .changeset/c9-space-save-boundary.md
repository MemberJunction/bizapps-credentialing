---
"@mj-biz-apps/credentialing-core-entities-server": patch
---

Applications and review teams save their space as the system user. `ApplicationEntityServer` and `ReviewTeamEntityServer` fill the Space columns of a new record (type, system owner, no inherited membership, name, the application's Common organization, a team's review panel parent, created once under the application lock by `ReviewPanelSpace.Ensure`), run the Space leg of every save and delete as the system user (`SpaceParentAsSystem`), and seat a new record's space in its creating transaction: the system user's owner seat (`SpaceOwnerSeat`) and the organization's staff and, for an application, the subject's contacts (`InitialReaderSeats`). The importer creates a closed historical application open and closes it in a second save.
