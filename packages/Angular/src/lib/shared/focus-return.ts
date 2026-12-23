/**
 * Coordinates deferred focus movement and restoration for inline forms.
 *
 * Uses `setTimeout(..., 0)` so Angular finishes rendering the toggled form or button before focus
 * is looked up, matching `FocusPanelDirective` and `StandardCardComponent`.
 */
export class FocusReturn {
    private opener: HTMLElement | null = null;
    private readonly timers = new Set<ReturnType<typeof setTimeout>>();

    /** Records the control that triggered an open/action so focus can return to it afterwards. */
    public Capture(event?: Event): void {
        if (event?.currentTarget instanceof HTMLElement) {
            this.opener = event.currentTarget;
            return;
        }
        this.opener = FocusReturn.focused();
    }

    /** Moves focus to the element returned by `resolve` after the next macrotask render tick. */
    public Schedule(resolve: () => HTMLElement | null): void {
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            resolve()?.focus();
        }, 0);
        this.timers.add(timer);
    }

    /**
     * Returns focus to the captured opener if it is still connected and enabled; otherwise focuses
     * the element returned by `fallback`.
     */
    public Restore(fallback?: () => HTMLElement | null): void {
        const opener = this.opener;
        this.opener = null;
        this.Schedule(() => {
            if (opener != null && opener.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) {
                return opener;
            }
            return fallback?.() ?? null;
        });
    }

    /**
     * Remembers the focused control before a request disables it. Call the returned function when the
     * request ends: if nothing holds focus by then, it goes back to that control, or to the element
     * returned by `fallback` when the control is gone or still disabled.
     */
    public Hold(): (fallback?: () => HTMLElement | null) => void {
        const held = FocusReturn.focused();
        return (fallback) =>
            this.Schedule(() => {
                if (FocusReturn.focused()?.matches(':enabled, [tabindex]')) {
                    return null;
                }
                return held != null && held.isConnected && !held.matches(':disabled') ? held : (fallback?.() ?? null);
            });
    }

    /** Cancels all pending focus timers and drops the stored opener reference. */
    public Dispose(): void {
        for (const timer of this.timers) {
            clearTimeout(timer);
        }
        this.timers.clear();
        this.opener = null;
    }

    private static focused(): HTMLElement | null {
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        return active instanceof HTMLElement && active !== document.body ? active : null;
    }
}
