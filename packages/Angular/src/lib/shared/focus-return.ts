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
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        this.opener = active instanceof HTMLElement && active !== document.body ? active : null;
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

    /** Cancels all pending focus timers and drops the stored opener reference. */
    public Dispose(): void {
        for (const timer of this.timers) {
            clearTimeout(timer);
        }
        this.timers.clear();
        this.opener = null;
    }
}
