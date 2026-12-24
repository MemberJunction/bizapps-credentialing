// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FocusReturn } from '../focus-return';

describe('FocusReturn', () => {
    afterEach(() => {
        vi.useRealTimers();
        document.body.innerHTML = '';
    });

    it('defers focus lookup until the timer runs, not on microtasks', async () => {
        vi.useFakeTimers();
        const focus = new FocusReturn();
        const resolve = vi.fn(() => document.querySelector<HTMLInputElement>('#late-input'));

        focus.Schedule(resolve);
        await Promise.resolve();
        expect(resolve).not.toHaveBeenCalled();

        const input = document.createElement('input');
        input.id = 'late-input';
        document.body.append(input);

        vi.runAllTimers();
        expect(resolve).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(input);
    });

    it('captures opener from event target and restores focus after timer', () => {
        vi.useFakeTimers();
        const button = document.createElement('button');
        document.body.append(button);
        const focus = new FocusReturn();
        focus.Capture({ currentTarget: button } as unknown as Event);

        button.blur();
        focus.Restore();
        vi.runAllTimers();
        expect(document.activeElement).toBe(button);
    });

    it('falls back when opener is disconnected or disabled', () => {
        vi.useFakeTimers();
        const button = document.createElement('button');
        button.disabled = true;
        const heading = document.createElement('h4');
        heading.tabIndex = -1;
        document.body.append(button, heading);

        const focus = new FocusReturn();
        focus.Capture({ currentTarget: button } as unknown as Event);
        focus.Restore(() => heading);
        vi.runAllTimers();
        expect(document.activeElement).toBe(heading);
    });

    it('clears pending timers on Dispose', () => {
        vi.useFakeTimers();
        const input = document.createElement('input');
        document.body.append(input);
        const focus = new FocusReturn();
        const resolve = vi.fn(() => input);

        focus.Schedule(resolve);
        focus.Dispose();
        vi.runAllTimers();
        expect(resolve).not.toHaveBeenCalled();
    });

    describe('Hold', () => {
        function focusedButton(): HTMLButtonElement {
            const button = document.createElement('button');
            document.body.append(button);
            button.focus();
            return button;
        }

        it('gives focus back to the control a request disabled', () => {
            vi.useFakeTimers();
            const button = focusedButton();
            const refocus = new FocusReturn().Hold();
            button.blur();
            refocus();
            vi.runAllTimers();
            expect(document.activeElement).toBe(button);
        });

        it('leaves focus alone when something else took it meanwhile', () => {
            vi.useFakeTimers();
            focusedButton();
            const refocus = new FocusReturn().Hold();
            const other = focusedButton();
            refocus();
            vi.runAllTimers();
            expect(document.activeElement).toBe(other);
        });

        it('uses the fallback when the control is gone', () => {
            vi.useFakeTimers();
            const button = focusedButton();
            const refocus = new FocusReturn().Hold();
            button.remove();
            const other = document.createElement('button');
            document.body.append(other);
            refocus(() => other);
            vi.runAllTimers();
            expect(document.activeElement).toBe(other);
        });
    });
});
