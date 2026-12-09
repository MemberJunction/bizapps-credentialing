import { BaseEntity, type UserInfo } from '@memberjunction/core';
import { describe, expect, it, vi } from 'vitest';
import { MakeEntityInfo, MakeUser } from './support/TestDoubles.js';

const SYSTEM = MakeUser('5E000000-0000-0000-0000-000000000001', 'system@example.test');
const CALLER = MakeUser('CA000000-0000-0000-0000-000000000001', 'applicant@example.test');

vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: (): UserInfo => SYSTEM } }));

const { SpaceParentAsSystem } = await import('../collaboration/SpaceParentAsSystem.js');

/** The Space leg: records the user each save runs as. */
class SpaceLeg extends BaseEntity {
    public readonly SavedAs: string[] = [];

    public override async Save(): Promise<boolean> {
        this.SavedAs.push(this.ContextCurrentUser.ID);
        return true;
    }
}

/** A subtype whose IS-A parent is `leg`. */
class Subtype extends BaseEntity {
    public constructor(private readonly leg: SpaceLeg) {
        super(MakeEntityInfo('MJ_BizApps_Credentialing: Applications'));
    }

    public override get ISAParent(): BaseEntity | null {
        return this.leg;
    }
}

function world(): { leg: SpaceLeg; child: Subtype } {
    const leg = new SpaceLeg(MakeEntityInfo('MJ_BizApps_Collaboration: Spaces'));
    leg.ContextCurrentUser = CALLER;
    const child = new Subtype(leg);
    child.ContextCurrentUser = CALLER;
    return { leg, child };
}

describe('SpaceParentAsSystem', () => {
    it('space leg runs as the system user and the caller is restored', async () => {
        const { leg, child } = world();
        const childUsersDuringWork: string[] = [];

        const saved = await SpaceParentAsSystem.Run(child, 'Saving an application space', async () => {
            childUsersDuringWork.push(child.ContextCurrentUser.ID);
            return leg.Save();
        });

        expect(saved).toBe(true);
        expect(leg.SavedAs).toEqual([SYSTEM.ID]);
        expect(childUsersDuringWork).toEqual([CALLER.ID]);
        expect(child.ContextCurrentUser).toBe(CALLER);
        expect(leg.ContextCurrentUser).toBe(CALLER);
    });

    it('restores the caller after the work throws, and never changes the subtype user', async () => {
        const { leg, child } = world();

        await expect(
            SpaceParentAsSystem.Run(child, 'Saving an application space', async () => {
                await leg.Save();
                throw new Error('refused');
            }),
        ).rejects.toThrow('refused');

        expect(leg.SavedAs).toEqual([SYSTEM.ID]);
        expect(leg.ContextCurrentUser).toBe(CALLER);
        expect(child.ContextCurrentUser).toBe(CALLER);
    });

    it('refuses an entity with no space parent', async () => {
        const plain = new SpaceLeg(MakeEntityInfo('MJ_BizApps_Credentialing: Applications'));
        plain.ContextCurrentUser = CALLER;
        const work = vi.fn(async () => true);

        await expect(SpaceParentAsSystem.Run(plain, 'Saving an application space', work)).rejects.toThrow(/no Space parent/);
        expect(work).not.toHaveBeenCalled();
    });
});
