import { AfterViewInit, Directive, ElementRef, HostListener, OnDestroy } from '@angular/core';

/** What can take keyboard focus inside a panel. */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour for MJ's `mj-slide-panel`, which has none of its own: on open, the panel is
 * announced as a modal dialog named by its title, its close button gets a name, and focus moves to
 * the first control in it; Tab and Shift+Tab stay inside it; when it closes, focus returns to the
 * control that was focused when it opened (the button that opened it).
 *
 * Usage: `<mj-slide-panel credFocusPanel ...>`.
 */
@Directive({
    selector: '[credFocusPanel]',
    standalone: true,
})
export class FocusPanelDirective implements AfterViewInit, OnDestroy {
    private readonly opener: HTMLElement | null;
    private focusTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(private readonly host: ElementRef<HTMLElement>) {
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        this.opener = active instanceof HTMLElement && active !== document.body ? active : null;
    }

    /** The panel element (MJ's `.sp-panel`, or `.sp-dialog` in its dialog mode). */
    public get Panel(): HTMLElement | null {
        return this.host.nativeElement.querySelector<HTMLElement>('.sp-panel, .sp-dialog');
    }

    public ngAfterViewInit(): void {
        // MJ renders the panel content in its own view; wait a tick for it before moving focus.
        this.focusTimer = setTimeout(() => this.Prepare(), 0);
    }

    /** Names the panel and its close button, and moves focus to its first control. */
    public Prepare(): void {
        const panel = this.Panel;
        if (panel == null) {
            return;
        }
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        const title = panel.querySelector<HTMLElement>('.sp-title');
        if (title != null) {
            title.id ||= `cred-panel-title-${Math.random().toString(36).slice(2, 10)}`;
            panel.setAttribute('aria-labelledby', title.id);
        }
        panel.querySelector<HTMLElement>('.sp-close-btn')?.setAttribute('aria-label', 'Close');
        const first = this.focusables(panel).find((el) => !el.classList.contains('sp-close-btn')) ?? this.focusables(panel)[0];
        first?.focus();
    }

    /** Keeps Tab and Shift+Tab inside the panel. */
    @HostListener('document:keydown', ['$event'])
    public OnKeydown(event: KeyboardEvent): void {
        if (event.key !== 'Tab') {
            return;
        }
        const panel = this.Panel;
        if (panel == null) {
            return;
        }
        const items = this.focusables(panel);
        if (items.length === 0) {
            return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        const inside = active instanceof HTMLElement && panel.contains(active);
        if (!inside) {
            event.preventDefault();
            first.focus();
        } else if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    }

    public ngOnDestroy(): void {
        if (this.focusTimer != null) {
            clearTimeout(this.focusTimer);
        }
        if (this.opener != null && this.opener.isConnected) {
            this.opener.focus();
        }
    }

    private focusables(panel: HTMLElement): HTMLElement[] {
        return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.closest('[hidden]') == null);
    }
}
