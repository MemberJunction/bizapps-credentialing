/** Shared CSS ruleset for Credentialing compiled widgets using --mj-* semantic design tokens only. */
export const CREDENTIALING_WIDGET_SHARED_STYLES = `
    :host {
        display: block;
        width: 100%;
        height: 100%;
        box-sizing: border-box;
        font-family: var(--mj-font-family, inherit);
        color: var(--mj-text-primary);
    }

    .cw-surface {
        display: block;
        width: 100%;
        height: 100%;
    }

    .cw-card {
        width: 100%;
        height: 100%;
    }

    .cw-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--mj-space-2, 0.5rem);
    }

    .cw-title-group {
        display: flex;
        flex-direction: column;
        gap: var(--mj-space-1, 0.25rem);
        min-width: 0;
    }

    .cw-title-row {
        display: flex;
        align-items: center;
        gap: var(--mj-space-2, 0.4rem);
    }

    .cw-title-icon {
        color: var(--mj-brand-primary);
        font-size: var(--mj-text-sm, 0.875rem);
        flex-shrink: 0;
    }

    .cw-title {
        margin: 0;
        font-size: var(--mj-text-sm, 0.875rem);
        font-weight: var(--mj-font-semibold, 600);
        color: var(--mj-text-primary);
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .cw-subtitle {
        font-size: var(--mj-text-xs, 0.75rem);
        color: var(--mj-text-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .cw-header-actions {
        display: flex;
        align-items: center;
        gap: var(--mj-space-2, 0.35rem);
        flex-shrink: 0;
    }

    .cw-body {
        display: flex;
        flex-direction: column;
        gap: var(--mj-space-3, 0.75rem);
    }

    .widget-compact .cw-body {
        gap: var(--mj-space-2, 0.5rem);
    }
`;
