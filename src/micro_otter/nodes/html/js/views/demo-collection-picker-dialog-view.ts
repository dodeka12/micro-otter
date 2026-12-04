// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file DemoCollectionPickerDialogView - the shelf dialog behind the hamburger menu's
 * *Collection → Browse demos* leaf.
 *
 * The dialog is presentational: `Workspace.listDemoCollections()` has already fetched, parsed and
 * compatibility-checked every demo, so the view opens no I/O and knows nothing about `fetch`,
 * runtimes or collections. It filters and sorts the rows it was given, greys out the ones the loaded
 * runtime cannot host, and exposes the chosen demo's file name. The workspace performs the insert
 * and reports a refusal.
 */

import { ModalDialogView } from './modal-dialog-view.js';
import { DataTableView, type DataTableColumn, type DataTableRow } from './data-table-view.js';
import { MessageView } from './message-view.js';
import { IconProvider } from './icon-provider.js';
import type { DemoCollectionListItem } from '../core/demo-collection-inserter.js';
import type { DemoCompatibilityIssue } from '../data/demo-collection-library.js';

type ModalDialogViewOptions = ConstructorParameters<typeof ModalDialogView>[0];
type LoggerLike = ModalDialogViewOptions extends { logger?: infer T } ? T : unknown;
type I18nServiceLike = ModalDialogViewOptions extends { i18nService?: infer T } ? T : unknown;

/** Translator the issue formatter interpolates through. */
export type DemoTextTranslator = (key: string, params?: Record<string, unknown>) => string;

/** Options accepted by {@link DemoCollectionPickerDialogView}. */
export interface DemoCollectionPickerDialogOptions {
    /** Shelf rows produced by `Workspace.listDemoCollections()`. */
    items?: DemoCollectionListItem[];
    /** Dialog title; defaults to `demo.picker.title`. */
    title?: string;
    /** Header icon; defaults to the open-file glyph. */
    icon?: string;
    /** Confirm label; defaults to `demo.picker.confirm`. */
    confirmLabel?: string;
    /** Cancel label; defaults to `demo.picker.cancel`. */
    cancelLabel?: string;
    i18nService?: I18nServiceLike;
    logger?: LoggerLike;
    id?: string | null;
}

/**
 * Translate a list of compatibility issues into one sentence per issue.
 *
 * This is the single translation table for `DemoCompatibilityIssue.code`, shared by the picker's
 * Status column and the workspace's refusal dialog, so a demo the runtime cannot host reads the
 * same in both places.
 *
 * @param issues - Issues reported by the demo library.
 * @param t - Translator, usually `(key, params) => this.t(key, params)`.
 * @returns The joined reasons, or `''` when the demo is insertable.
 */
export function formatDemoIssues(
    issues: readonly DemoCompatibilityIssue[] | null | undefined,
    t: DemoTextTranslator
): string {
    if (!Array.isArray(issues) || issues.length === 0) {
        return '';
    }

    return issues
        .map((issue) => {
            switch (issue.code) {
                case 'runtime-missing':
                    return t('demo.issue.runtime-missing', { detail: issue.detail });
                case 'target-missing':
                    return t('demo.issue.target-missing', { detail: issue.detail });
                case 'node-type-missing':
                    return t('demo.issue.node-type-missing', {
                        types: issue.nodeTypes?.join(', ') ?? issue.detail,
                    });
                case 'document-invalid':
                default:
                    return t('demo.issue.document-invalid', { detail: issue.detail });
            }
        })
        .join(' ');
}


/**
 * Modal dialog that lists the shipped demos and reports which one the user picked.
 *
 * It owns no persistence: the caller reads {@link getSelectedDemoFile} after a `confirm` event and
 * calls `Workspace.insertDemoCollection()`.
 */
export class DemoCollectionPickerDialogView extends ModalDialogView {
    /** Shelf rows the dialog filters and sorts. */
    items: DemoCollectionListItem[];

    private _searchText: string;
    private _sortKey: string;
    private _sortDirection: 'asc' | 'desc';
    private _selectedDemoFile: string | null;
    private _tableView: DataTableView | null;
    private _messageView: MessageView | null;
    private _confirmBtn: HTMLButtonElement | null;

    /**
     * @param options - Shelf rows and localisation.
     */
    constructor({
        items = [],
        title = null,
        icon = IconProvider.fileOpen,
        confirmLabel = null,
        cancelLabel = null,
        i18nService = null,
        logger = null,
        id = 'demo-collection-picker',
    }: DemoCollectionPickerDialogOptions = {}) {
        super({
            title: title ?? 'Demo Collections',
            icon,
            id,
            confirmLabel: confirmLabel ?? 'Insert Demo',
            cancelLabel: cancelLabel ?? 'Cancel',
            i18nService,
            logger,
        });

        this.items = Array.isArray(items) ? items : [];
        this.title = title ?? this.t('demo.picker.title');
        this.confirmLabel = confirmLabel ?? this.t('demo.picker.confirm');
        this.cancelLabel = cancelLabel ?? this.t('demo.picker.cancel');

        this._searchText = '';
        this._sortKey = 'title';
        this._sortDirection = 'asc';
        this._selectedDemoFile = null;
        this._tableView = null;
        this._messageView = null;
        this._confirmBtn = null;
    }

    /**
     * Demo file name the user picked, or `null` while nothing selectable is chosen.
     *
     * @returns The chosen file name, or `null`.
     */
    getSelectedDemoFile(): string | null {
        return this._selectedDemoFile;
    }

    /**
     * Confirm only once a selectable row is chosen.
     *
     * The base class always emits `confirm` after `_onConfirm()`, so the guard has to sit here;
     * the button is also disabled, and this protects the programmatic path.
     */
    override confirm(): void {
        if (this.getSelectedDemoFile() === null) {
            return;
        }
        super.confirm();
    }

    override beforeDetach(): void {
        this._tableView?.detach();
        this._tableView = null;
        this._messageView?.detach();
        this._messageView = null;
        this._confirmBtn = null;
        super.beforeDetach();
    }

    protected override _onConfirm(): Record<string, unknown> {
        return { demoFile: this.getSelectedDemoFile() };
    }

    protected override _buildBody(): HTMLElement {
        const body = document.createElement('div');
        body.className = 'modal-dialog__body demo-picker';

        const filterRow = document.createElement('div');
        filterRow.className = 'demo-picker__filter';
        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'demo-picker__search-input';
        searchInput.placeholder = this.t('demo.picker.search');
        searchInput.value = this._searchText;
        searchInput.addEventListener('input', () => {
            this._searchText = searchInput.value;
            this._renderItems();
        });
        filterRow.appendChild(searchInput);
        body.appendChild(filterRow);

        const messageHost = document.createElement('div');
        messageHost.className = 'demo-picker__message';
        body.appendChild(messageHost);
        this._messageView = new MessageView({
            text: '',
            tone: 'muted',
            role: 'status',
            hidden: true,
            i18nService: this._i18nService,
            logger: this._logger,
        });
        this._messageView.attachTo(messageHost);

        const tableHost = document.createElement('div');
        tableHost.className = 'demo-picker__table';
        body.appendChild(tableHost);
        this._tableView = new DataTableView({
            columns: this._buildColumns(),
            header: true,
            dense: true,
            striped: true,
            sortKey: this._sortKey,
            sortDirection: this._sortDirection,
            onSortChange: (sort) => {
                this._sortKey = sort.key;
                this._sortDirection = sort.direction;
                this._renderItems();
            },
            title: 'Demo Collections',
            logger: this._logger,
        });
        this._tableView.attachTo(tableHost);

        // One delegated listener for the whole table: rows are rebuilt on every filter keystroke,
        // so per-row listeners would leak with every keystroke.
        body.addEventListener('change', (event) => this._onChoiceChange(event));

        this._renderItems();
        return body;
    }

    protected override _buildFooter(): HTMLElement {
        const footer = super._buildFooter();
        this._confirmBtn = footer.querySelector<HTMLButtonElement>('.modal-dialog__btn--primary');
        if (this._confirmBtn) {
            this._confirmBtn.disabled = this._selectedDemoFile === null;
        }
        return footer;
    }


    /** Columns of the shelf table; Status is the only non-sortable one. */
    private _buildColumns(): DataTableColumn[] {
        return [
            { key: 'select', label: '', align: 'center' },
            { key: 'title', label: this.t('demo.picker.column.title'), sortable: true },
            { key: 'tags', label: this.t('demo.picker.column.tags'), sortable: true },
            { key: 'author', label: this.t('demo.picker.column.author'), sortable: true },
            { key: 'status', label: this.t('demo.picker.column.status') },
        ];
    }

    /** Re-filter, re-sort and re-render the table, and set the empty-state message. */
    private _renderItems(): void {
        const visible = this._visibleItems();
        const rows = visible.map((item) => this._buildRow(item));

        this._tableView?.setRows(rows);

        const empty = this.items.length === 0;
        const noMatch = !empty && visible.length === 0;
        if (this._messageView) {
            this._messageView.setText(
                empty ? this.t('demo.picker.empty') : noMatch ? this.t('demo.picker.noMatch') : ''
            );
            this._messageView.setHidden(!empty && !noMatch);
        }
    }

    /** Items that match the filter, in the current sort order. */
    private _visibleItems(): DemoCollectionListItem[] {
        const needle = this._searchText.trim().toLowerCase();
        const visible = needle
            ? this.items.filter((item) => this._matchesFilter(item, needle))
            : this.items.slice();

        const factor = this._sortDirection === 'desc' ? -1 : 1;
        // `Array.prototype.sort` is stable, so items that compare equal keep catalogue order.
        return visible.sort((left, right) => factor * this._compareItems(left, right));
    }

    /**
     * Whether a row matches the filter text.
     *
     * @param item - Shelf row.
     * @param needle - Lower-cased, trimmed filter text.
     * @returns True when the title, a tag or the author contains `needle`.
     */
    private _matchesFilter(item: DemoCollectionListItem, needle: string): boolean {
        const haystacks = [item.title, item.attribution.author, ...(item.tags ?? [])];
        return haystacks.some((value) => String(value ?? '').toLowerCase().includes(needle));
    }

    /**
     * Compare two rows by the active sort key.
     *
     * @param left - First row.
     * @param right - Second row.
     * @returns Negative, zero or positive, as `Array.prototype.sort` expects.
     */
    private _compareItems(left: DemoCollectionListItem, right: DemoCollectionListItem): number {
        switch (this._sortKey) {
            case 'tags':
                return String(left.tags?.[0] ?? '').localeCompare(String(right.tags?.[0] ?? ''));
            case 'author':
                return String(left.attribution.author ?? '').localeCompare(
                    String(right.attribution.author ?? '')
                );
            case 'title':
            default:
                return String(left.title ?? '').localeCompare(String(right.title ?? ''));
        }
    }


    /**
     * Build one table row.
     *
     * Tags and the author are shown as the demo's author wrote them: the shelf carries no
     * translation table, so every language reads the same tag the demo declared.
     *
     * @param item - Shelf row.
     * @returns The row handed to the table.
     */
    private _buildRow(item: DemoCollectionListItem): DataTableRow {
        const demoFile = item.file;
        const blocked = item.issues.length > 0;
        const reason = formatDemoIssues(item.issues, (key, params) => this.t(key, params));

        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'demo-collection-choice';
        radio.className = 'demo-picker__choice';
        radio.dataset.demoFile = demoFile;
        radio.checked = this._selectedDemoFile === demoFile;
        radio.disabled = blocked;
        radio.setAttribute('aria-label', this.t('demo.picker.selectAria', { title: item.title }));

        return {
            className: blocked ? 'demo-picker__row demo-picker__row--disabled' : 'demo-picker__row',
            cells: [
                { node: radio },
                { text: item.title },
                { text: (item.tags ?? []).join(', ') },
                { text: item.attribution.author },
                {
                    text: reason,
                    className: blocked
                        ? 'demo-picker__status demo-picker__status--blocked'
                        : 'demo-picker__status',
                },
            ],
        };
    }

    /**
     * Track a radio change and enable or disable the confirm button.
     *
     * @param event - Delegated `change` event from the dialog body.
     */
    private _onChoiceChange(event: Event): void {
        const target = event.target as HTMLInputElement | null;
        if (!target || target.type !== 'radio' || !target.dataset?.demoFile) {
            return;
        }
        // A blocked row's radio is disabled, and a disabled control never reports a change in a
        // browser; the explicit guard keeps a synthetic event from selecting it too.
        if (target.disabled || !target.checked) {
            return;
        }

        this._selectedDemoFile = target.dataset.demoFile;
        if (this._confirmBtn) {
            this._confirmBtn.disabled = false;
        }
    }
}
