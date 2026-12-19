import { randomUUID } from 'node:crypto';
import { GetTaskGraphSubmitter, type TaskGraphSubmitOutcome, type TaskGraphSubmitRequest } from '@memberjunction/ai-core-plus';
import { DurableSteps } from '@mj-biz-apps/credentialing-core-entities-server';

/** The action input of a durable step a check held back. */
export type CapturedStepInput = Readonly<Record<string, unknown>>;

/** Steps held back by {@link CaptureDurableSteps}, in the order they were enqueued. */
export interface DurableStepCapture {
    /** The inputs of the held-back steps whose input `field` equals `value` (compared case-insensitively). */
    Matching(field: string, value: string): CapturedStepInput[];
    /** Puts the previous submit seam back. */
    Restore(): void;
}

/**
 * Holds back the durable steps whose workflow name starts with `workflowPrefix` instead of handing them to the
 * server's dispatcher, and passes every other step to the real submitter. A check then runs the held step here,
 * as the dispatcher would, where its subscribers and seams are; on the server, nothing the check registers
 * could see it, and the server's run would race what the check asserts.
 */
export function CaptureDurableSteps(workflowPrefix: string): DurableStepCapture {
    const previous = DurableSteps.Seams.Submit;
    const held: { Name: string; Input: CapturedStepInput }[] = [];
    DurableSteps.Seams.Submit = async (request: TaskGraphSubmitRequest): Promise<TaskGraphSubmitOutcome> => {
        const input = request.Spec.tasks[0]?.inputPayload;
        if (request.Spec.workflowName.startsWith(workflowPrefix) && input != null) {
            held.push({ Name: request.Spec.workflowName, Input: input });
            return { Success: true, ParentTaskID: randomUUID().toUpperCase() };
        }
        const submitter = GetTaskGraphSubmitter();
        if (submitter == null) {
            return { Success: false, ErrorMessage: 'No task-graph submitter is registered in this process.' };
        }
        return submitter.Submit(request);
    };
    return {
        Matching: (field, value) =>
            held.map((h) => h.Input).filter((input) => typeof input[field] === 'string' && (input[field] as string).toLowerCase() === value.toLowerCase()),
        Restore: () => {
            DurableSteps.Seams.Submit = previous;
        },
    };
}
