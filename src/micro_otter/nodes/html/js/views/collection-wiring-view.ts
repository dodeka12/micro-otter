// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The Wiring tab: every pin slot of a collection as one table, with a note per slot.
 *
 * The view owns nothing but the derived rows. It re-derives with `deriveWiringPins()` on
 * activation and on every collection or graph event that can change a row, renders the result
 * through the shared `DataTableView`, and writes a note through `Collection#setWiringNote()` — the
 * single write path, which persists text against the node and its pin control and never against a
 * pin number. Nothing else is stored, so reassigning a pin in a graph keeps the text and the next
 * refresh simply reads the new pin.
 *
 * Two guards keep the table from fighting the user: a half-typed note survives an unrelated graph
 * event (the refresh is deferred until focus leaves the table), and a refresh whose derived rows
 * are unchanged does not touch the DOM, so the view's own save cannot steal the caret.
 *
 * A target or runtime switch is deliberately not a trigger: `Collection#setTargetId()` and
 * `setDeviceRuntimeId()` emit no event, and the Settings pane lives in the other tab strip, so the
 * new target is picked up on the next activation or the next graph edit, exactly like the graph
 * panel's pin pickers.
 */

import { assertAppEventPayloadType } from '../core/app-event.js';
import type { AppEvent } from '../core/app-event.js';
import { resolveCollectionRuntime } from '../data/collection-runtime.js';
import { deriveWiringPins } from '../data/wiring-pin-derivation.js';
import type {
    DeriveWiringPinsResult,
    WiringPinRow,
} from '../data/wiring-pin-derivation.js';
import type { WiringCollectionLike as DeriveCollectionLike } from '../data/wiring-pin-derivation.js';
import { CollapsibleView } from './collapsible-view.js';
import { CollectionDiagramView } from './collection-diagram-view.js';
import type { DiagramViewManagerLike } from './collection-diagram-view.js';
import { DataTableView } from './data-table-view.js';
import type { DataTableCell, DataTableColumn, DataTableRow } from './data-table-view.js';
import { MessageView } from './message-view.js';
import { SplitView } from './split-view.js';
import { StackView } from './stack-view.js';
import { ViewBase } from './view-base.js';

type ViewBaseOptions = NonNullable<ConstructorParameters<typeof ViewBase>[0]>;

/**
 * A collection as far as the wiring view is concerned.
 *
 * The derivation inputs plus the write path and the two change feeds. Structural rather than the
 * `Collection` class, so a test can hand in a plain object and the view never reaches for a member
 * it did not declare.
 */
export interface WiringCollectionLike extends DeriveCollectionLike {
    /** Set or clear one note; the only write path. */
    setWiringNote?: (graphId: string, nodeId: string, controlId: string, text: string) => void;
    /** Device runtime id, used to pick the runtime this collection is described with. */
    getDeviceRuntimeId?: () => string | null;
    /** Collection change feed (`'*'` listener); returns an unsubscribe function. */
    on?: (eventName: string, listener: (event: unknown) => void) => (() => void) | void;
    /** Graph change feed; returns an unsubscribe function. */
    onGraphChange?: (listener: (event: unknown) => void) => (() => void) | void;
}

/** The runtime members the wiring view reads. */
export interface WiringRuntimeLike {
    /** Node-type lookup, keyed by the node's package-prefixed type id. */
    getNodeType?: (typeId: string) => unknown;
    /** Device-target lookup, keyed by the collection's target id. */
    getDeviceTarget?: (targetId: unknown) => unknown;
}

/** A workspace as far as the wiring view is concerned. */
export interface WiringWorkspaceLike {
    /** Runtime collection the collection's runtime is resolved from. */
    runtimeCollection?: {
        getRuntime?: (runtimeId: string) => WiringRuntimeLike | null;
        getActiveRuntime?: () => WiringRuntimeLike | null;
    } | null;
}

/** Options accepted by {@link CollectionWiringView}. */
export interface CollectionWiringViewOptions {
    /** Collection to describe; `null` renders the empty state. */
    collection?: WiringCollectionLike | null;
    /** Workspace that owns the runtime collection. */
    workspace?: WiringWorkspaceLike | null;
    /**
     * View manager the diagram pane shows its dialogs through.
     *
     * The wiring view never shows a dialog itself; it only hands the manager to
     * `CollectionDiagramView`, which is the pane that imports, downloads and removes a picture.
     */
    viewManager?: DiagramViewManagerLike | null;
    /** View title, used by the tab strip. */
    title?: string;
    /** View icon, used by the tab strip. */
    icon?: string | null;
    /** View id; the collection view supplies its own. */
    id?: string | null;
    /** i18n service used for every label and message. */
    i18nService?: ViewBaseOptions['i18nService'];
    /** Logger handed to the child views and to `ViewBase`. */
    logger?: ViewBaseOptions['logger'];
    /**
     * Test-only seam: replaces the derivation.
     *
     * Production code never passes it, so the view always derives from the live collection; a test
     * can inject a fixed result without a runtime, a real `Collection` or a device target.
     */
    derive?: typeof deriveWiringPins;
}

/**
 * Fields of a derived row, in the order they are compared and rendered.
 *
 * The list is exhaustive so a new row field cannot be forgotten by the equality check that keeps a
 * refresh from re-rendering unchanged content.
 */
const WIRING_ROW_FIELDS: (keyof WiringPinRow)[] = [
    'graphId',
    'graphName',
    'nodeId',
    'nodeName',
    'nodeTypeId',
    'controlId',
    'slotLabel',
    'slotDescription',
    'capability',
    'optional',
    'pin',
    'pinLabel',
    'pinAvailable',
    'note',
];

/**
 * Smallest usable pane height in the tab, in pixels: a section header plus the table header and a
 * couple of rows. Used as the split's `minPaneSize` and as the table section's `minExpandedHeight`, so
 * neither a splitter drag nor an unfold can leave a section that shows only its header.
 */
const WIRING_MIN_PANE_HEIGHT = 120;

/** Graph events that can change a row; a pin change arrives as `node-updated`. */
const WIRING_GRAPH_EVENT_NAMES = new Set([
    'node-added',
    'node-removed',
    'node-updated',
    'graph-updated',
]);

/** Collection events that can change a row. */
const WIRING_COLLECTION_EVENT_NAMES = new Set(['wiring', 'graph']);

/**
 * One table of every pin slot in a collection, with an editable Note column.
 *
 * The rows come from `deriveWiringPins()` and are rendered verbatim, in graph → node → control
 * order; the view neither sorts nor filters them. An empty derivation shows a muted status line
 * instead of the table.
 */
export class CollectionWiringView extends ViewBase {
    private _collection: WiringCollectionLike | null;
    private _workspace: WiringWorkspaceLike | null;
    private _viewManager: DiagramViewManagerLike | null;
    private _derive: typeof deriveWiringPins;

    private _messageView: MessageView | null;
    private _tableView: DataTableView | null;
    private _messageHost: HTMLDivElement | null;
    private _tableHost: HTMLDivElement | null;

    private _splitView: SplitView | null;
    private _tableStack: StackView | null;
    private _tableSection: CollapsibleView | null;
    private _diagramView: CollectionDiagramView | null;
    private _diagramSection: CollapsibleView | null;

    private _unsubscribeCollection: (() => void) | null;
    private _unsubscribeGraph: (() => void) | null;

    private _rows: WiringPinRow[];
    private _refreshPending: boolean;

    /**
     * @param options Collection, workspace, view metadata and the test-only derivation seam.
     */
    constructor({
        collection = null,
        workspace = null,
        viewManager = null,
        title = 'Wiring',
        icon = null,
        id = null,
        i18nService = null,
        logger = null,
        derive = deriveWiringPins,
    }: CollectionWiringViewOptions = {}) {
        super({ title, icon, id, logger, i18nService });

        this._collection = collection || null;
        this._workspace = workspace || null;
        this._viewManager = viewManager || null;
        this._derive = typeof derive === 'function' ? derive : deriveWiringPins;

        this._messageView = null;
        this._tableView = null;
        this._messageHost = null;
        this._tableHost = null;

        this._splitView = null;
        this._tableStack = null;
        this._tableSection = null;
        this._diagramView = null;
        this._diagramSection = null;

        this._unsubscribeCollection = null;
        this._unsubscribeGraph = null;

        this._rows = [];
        this._refreshPending = false;
    }

    /**
     * Point the view at another collection.
     *
     * The previous subscriptions are dropped with the previous collection, and the rows are
     * discarded so the next refresh cannot compare against another collection's slots. Passing
     * `null` leaves the view subscribed to nothing and renders the empty state.
     *
     * @param collection Collection to describe, or `null`.
     */
    setCollection(collection: WiringCollectionLike | null | undefined): void {
        this._unsubscribeCollection?.();
        this._unsubscribeCollection = null;
        this._unsubscribeGraph?.();
        this._unsubscribeGraph = null;

        this._collection = collection || null;
        this._rows = [];
        this._subscribeCollection();
        this.refresh();

        // Both panes describe the same collection. The diagram keeps its own subscription, its zoom
        // and its fit; this view never subscribes to `diagram`, or an import would re-derive the table.
        this._diagramView?.setCollection(this._collection);
    }

    /**
     * Point the view at another workspace.
     *
     * Only the runtime lookup is affected: a new workspace means new runtimes, so the next refresh
     * re-derives the node types instead of reusing the previous answer.
     *
     * @param workspace Workspace that owns the runtime collection, or `null`.
     */
    setWorkspace(workspace: WiringWorkspaceLike | null | undefined): void {
        this._workspace = workspace || null;
        this.refresh();
    }

    /**
     * Re-derive the rows and update the table and the empty state.
     *
     * Called on every activation and on every trigger the view subscribes to. It returns without
     * rebuilding while the user is typing in a note field, setting a pending flag that the
     * table's `focusout` listener flushes; and it leaves the DOM alone when the derived rows are
     * unchanged, so an event caused by the view's own save cannot steal the caret.
     */
    refresh(): void {
        if (this._isNoteFieldFocused()) {
            this._refreshPending = true;
            return;
        }

        const rows = this._deriveRows();
        const changed = !rowsEqual(this._rows, rows);
        this._rows = rows;

        if (this._tableView && changed) {
            this._tableView.setRows(this._buildRows());
        }
        this._updateEmptyState();
    }

    /**
     * React to the tab becoming visible or hidden.
     *
     * `TabbedView` calls this on every tab switch and never re-attaches the view, so this is the
     * only hook a hidden tab gets; becoming visible refreshes, becoming hidden does nothing.
     *
     * The diagram pane is refreshed here as well, and not by an activation hook of its own:
     * `TabbedView` activates *this* view and never its children, so a child pane would otherwise
     * never hear that it is on screen again.
     *
     * @param visible Whether this view is now the active tab.
     */
    applyVisibilityState(visible: boolean): void {
        if (visible) {
            this.refresh();
            this._diagramView?.refresh();
        }
    }

    /** Subscribe to the collection and to the graph change feed, then render the rows. */
    override afterAttach(): void {
        super.afterAttach();
        this._subscribeCollection();
        this.refresh();
    }

    /** Drop every subscription and every child view; the collection may outlive this view. */
    override beforeDetach(): void {
        this._unsubscribeCollection?.();
        this._unsubscribeCollection = null;
        this._unsubscribeGraph?.();
        this._unsubscribeGraph = null;

        // The split detaches both sections, each section detaches the view it owns, and the table
        // section's stack stops owning the two hosts. The table and the message are attached to those
        // raw hosts, which the stack does not own, so they still have to be detached here.
        this._splitView?.detach();
        this._splitView = null;
        this._tableSection = null;
        this._diagramSection = null;
        this._diagramView = null;
        this._tableStack = null;

        this._tableView?.detach();
        this._tableView = null;
        this._messageView?.detach();
        this._messageView = null;
        this._messageHost = null;
        this._tableHost = null;
        this._refreshPending = false;

        super.beforeDetach();
    }


    /**
     * Build the two panes of the tab: the table above, the diagram below.
     *
     * The two hosts and their child views are the ones this view always built; what changed is what
     * holds them. Each pane is a `CollapsibleView` inside one vertical `SplitView`, so the table can be
     * collapsed to its header while a large drawing has the room, and the table section is
     * `sizeToContent` so it takes exactly the table's height and the diagram takes the rest. That
     * section also passes `minExpandedHeight`, so unfolding it can never leave the table at its header
     * alone: below `WIRING_MIN_PANE_HEIGHT` the pane would show a header and nothing else.
     *
     * The tab strip's container is a plain block of a definite height, so the split is reached through
     * a root element and a split host that pass that height down as flex items. Without that chain the
     * split's `height: 100%` has nothing to resolve against: the panes would fall back to their minimum
     * and `.split-view`'s own `overflow: hidden` would clip the table away.
     *
     * @param container Container the tab strip handed to this view.
     */
    render(container: HTMLElement): void {
        const messageHost = document.createElement('div');
        messageHost.className = 'collection-wiring-view__message';

        const tableHost = document.createElement('div');
        tableHost.className = 'collection-wiring-view__host';

        this._messageHost = messageHost;
        this._tableHost = tableHost;

        this._messageView = new MessageView({
            text: this.t('collection.wiring.empty'),
            tone: 'muted',
            role: 'status',
            hidden: true,
            i18nService: this._i18nService,
            logger: this._logger,
        });
        this._messageView.attachTo(messageHost);

        this._tableView = new DataTableView({
            columns: this._buildColumns(),
            rows: this._buildRows(),
            header: true,
            dense: true,
            striped: true,
            caption: null,
            sortKey: null,
            onSortChange: null,
            title: 'Wiring',
            logger: this._logger,
        });
        this._tableView.attachTo(tableHost);

        // One listener for the whole table: rows are rebuilt on every refresh, so per-row
        // listeners would leak with every graph event.
        tableHost.addEventListener('change', (event) => this._onTableChange(event));
        tableHost.addEventListener('keydown', (event) =>
            this._onTableKeydown(event as KeyboardEvent)
        );
        tableHost.addEventListener('focusout', () => this._flushPendingRefresh());

        // A content-sized stack, not a filling one: the section is `sizeToContent`, so what it measures
        // has to be the table's own height. A filling stack declares `height: 100%` and reports the
        // space the pane happens to have, which is the height the section is trying to derive.
        this._tableStack = new StackView({
            orientation: 'vertical',
            fill: false,
            gap: 0,
            logger: this._logger,
            i18nService: this._i18nService,
        });
        this._tableStack.addElement(messageHost, { itemId: 'message' });
        this._tableStack.addElement(tableHost, { itemId: 'table', grow: true });

        this._tableSection = new CollapsibleView({
            headerTitle: this.t('collection.wiring.tabTitle'),
            contentView: this._tableStack,
            sizeToContent: true,
            minExpandedHeight: WIRING_MIN_PANE_HEIGHT,
            logger: this._logger,
            i18nService: this._i18nService,
        });

        this._diagramView = new CollectionDiagramView({
            collection: this._collection,
            viewManager: this._viewManager,
            title: this.t('collection.wiring.diagram.title'),
            i18nService: this._i18nService,
            logger: this._logger,
        });

        this._diagramSection = new CollapsibleView({
            headerTitle: this.t('collection.wiring.diagram.title'),
            contentView: this._diagramView,
            logger: this._logger,
            i18nService: this._i18nService,
        });

        this._splitView = new SplitView({
            orientation: 'vertical',
            minPaneSize: WIRING_MIN_PANE_HEIGHT,
            views: [this._tableSection, this._diagramSection],
            logger: this._logger,
            i18nService: this._i18nService,
        });

        const splitHost = document.createElement('div');
        splitHost.className = 'collection-wiring-view__split-host';

        const root = document.createElement('div');
        root.className = 'collection-wiring-view';
        root.appendChild(splitHost);

        container.replaceChildren(root);
        this._splitView.attachTo(splitHost);

        this._updateEmptyState();
    }

    /**
     * Build the five columns.
     *
     * No column is sortable: the row order is the graph → node → control order the derivation
     * guarantees, and a sort header that reports a request nobody applies would lie in the UI.
     *
     * @returns The column definitions in render order.
     */
    private _buildColumns(): DataTableColumn[] {
        return [
            { key: 'graph', label: this.t('collection.wiring.column.graph') },
            { key: 'node', label: this.t('collection.wiring.column.node') },
            { key: 'pin', label: this.t('collection.wiring.column.pin') },
            { key: 'capability', label: this.t('collection.wiring.column.capability') },
            { key: 'note', label: this.t('collection.wiring.column.note') },
        ];
    }

    /**
     * Build the table rows from the current derived rows.
     *
     * @returns One row of five cells per pin slot.
     */
    private _buildRows(): DataTableRow[] {
        return this._rows.map((row) => ({
            cells: [
                { text: row.graphName },
                { text: row.nodeName },
                this._buildPinCell(row),
                this._buildCapabilityCell(row),
                { node: this._buildNoteInput(row) },
            ],
        }));
    }

    /**
     * Build the pin cell: the target's label for the stored pin, or `not set`.
     *
     * A pin the loaded target does not offer keeps its number and gains a warning class and a
     * title naming the capability, so an off-target pin is visible instead of hidden.
     *
     * @param row Derived row.
     * @returns The pin cell.
     */
    private _buildPinCell(row: WiringPinRow): DataTableCell {
        if (row.pin === null) {
            return {
                text: this.t('collection.wiring.unassigned'),
                className: 'collection-wiring-view__pin--unassigned',
            };
        }

        const cell: DataTableCell = { text: row.pinLabel || String(row.pin) };
        if (!row.pinAvailable) {
            cell.className = 'collection-wiring-view__pin--off-target';
            cell.title = this.t('collection.wiring.offTargetPin', {
                pin: row.pin,
                capability: row.capability,
            });
        }
        return cell;
    }


    /**
     * Build the capability cell, marked as optional when the picker offers `None`.
     *
     * @param row Derived row.
     * @returns The capability cell.
     */
    private _buildCapabilityCell(row: WiringPinRow): DataTableCell {
        const cell: DataTableCell = { text: row.capability };
        if (row.optional) {
            cell.title = this.t('collection.wiring.optional');
        }
        return cell;
    }

    /**
     * Build the note field of one row.
     *
     * A plain input carrying the three ids as data attributes and the stored text in
     * `data-wiring-note`, so the commit handler can tell a real edit from a blur. No pin, label,
     * capability or node name is written back: the ids are the whole record of what the field
     * belongs to, and everything else is re-derived on the next refresh.
     *
     * @param row Derived row.
     * @returns The input element of the Note column.
     */
    private _buildNoteInput(row: WiringPinRow): HTMLInputElement {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'collection-wiring-view__note-input';
        input.value = row.note;
        input.placeholder = this.t('collection.wiring.notePlaceholder');
        input.dataset.wiringGraph = row.graphId;
        input.dataset.wiringNode = row.nodeId;
        input.dataset.wiringControl = row.controlId;
        input.dataset.wiringNote = row.note;
        input.setAttribute(
            'aria-label',
            [row.graphName, row.nodeName, row.slotLabel].filter((part) => part).join(' · ')
        );
        return input;
    }

    /**
     * Commit a note when the user leaves a field.
     *
     * Typing produces no write: only `change` reaches this handler. A value equal to the stored
     * text writes nothing, so a blur without an edit is silent; a real edit writes once through
     * the collection and updates the in-memory row so the resulting `wiring` event re-derives
     * identical rows and leaves the table alone.
     *
     * @param event Delegated `change` event from the table host.
     */
    private _onTableChange(event: Event): void {
        const input = asNoteInput(event.target);
        if (!input) {
            return;
        }

        const graphId = input.dataset.wiringGraph || '';
        const nodeId = input.dataset.wiringNode || '';
        const controlId = input.dataset.wiringControl || '';
        if (!graphId || !nodeId || !controlId) {
            return;
        }

        const stored = input.dataset.wiringNote || '';
        const text = input.value.trim();
        if (text === stored) {
            return;
        }

        this._collection?.setWiringNote?.(graphId, nodeId, controlId, text);
        input.dataset.wiringNote = text;
        input.value = text;
        this._applyNoteToRows(graphId, nodeId, controlId, text);
    }

    /**
     * Handle `Escape` and `Enter` in a note field.
     *
     * `Escape` restores the stored text and leaves the field without committing; `Enter` leaves
     * the field, which commits through `change` like any other blur.
     *
     * @param event Delegated `keydown` event from the table host.
     */
    private _onTableKeydown(event: KeyboardEvent): void {
        const input = asNoteInput(event.target);
        if (!input) {
            return;
        }

        if (event.key === 'Escape') {
            event.preventDefault();
            input.value = input.dataset.wiringNote || '';
            input.blur();
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            input.blur();
        }
    }

    /**
     * Write one committed note into the in-memory rows.
     *
     * The derived rows are the only state this view keeps, so keeping them in step with the write
     * is what makes the following `wiring` event a no-op for the DOM.
     *
     * @param graphId Graph that holds the node.
     * @param nodeId Node that carries the pin control.
     * @param controlId Pin control id.
     * @param text Committed note text.
     */
    private _applyNoteToRows(
        graphId: string,
        nodeId: string,
        controlId: string,
        text: string
    ): void {
        const row = this._rows.find(
            (candidate) =>
                candidate.graphId === graphId &&
                candidate.nodeId === nodeId &&
                candidate.controlId === controlId
        );
        if (row) {
            row.note = text;
        }
    }


    /**
     * Record every collection event that can change a row.
     *
     * The `wiring` payload is asserted before it is accepted, so a listener that fires with the
     * wrong contract fails loudly instead of silently refreshing on nothing.
     *
     * @param event Collection event.
     */
    private _onCollectionEvent(event: unknown): void {
        const name = (event as AppEvent | null | undefined)?.name;
        if (!name || !WIRING_COLLECTION_EVENT_NAMES.has(name)) {
            return;
        }

        if (name === 'wiring') {
            assertAppEventPayloadType(
                event,
                'Collection.WiringChanged.v1',
                'CollectionWiringView collection listener'
            );
        } else {
            assertAppEventPayloadType(
                event,
                'Collection.GraphEvent.v1',
                'CollectionWiringView collection listener'
            );
        }

        this.refresh();
    }

    /**
     * Record every graph event that can change a row; a pin change arrives as `node-updated`.
     *
     * @param event Graph event forwarded by the collection.
     */
    private _onGraphEvent(event: unknown): void {
        const name = (event as AppEvent | null | undefined)?.name;
        if (!name || !WIRING_GRAPH_EVENT_NAMES.has(name)) {
            return;
        }
        this.refresh();
    }

    /**
     * Subscribe to the current collection's two change feeds.
     *
     * Both feeds are optional and both unsubscribers are kept, so detaching and switching
     * collections leave no listener behind on a collection that outlives this view.
     */
    private _subscribeCollection(): void {
        const collection = this._collection;
        if (!collection) {
            return;
        }

        if (typeof collection.on === 'function') {
            const unsubscribe = collection.on('*', (event) => this._onCollectionEvent(event));
            this._unsubscribeCollection =
                typeof unsubscribe === 'function' ? unsubscribe : null;
        }

        if (typeof collection.onGraphChange === 'function') {
            const unsubscribe = collection.onGraphChange((event) => this._onGraphEvent(event));
            this._unsubscribeGraph = typeof unsubscribe === 'function' ? unsubscribe : null;
        }
    }


    /**
     * Derive the rows from the live collection.
     *
     * The runtime is resolved on every call rather than cached: a target or runtime switch emits no
     * event, so the next activation has to see the new one.
     *
     * @returns The derived rows, or an empty list when the derivation returned nothing usable.
     */
    private _deriveRows(): WiringPinRow[] {
        const runtime = this._getRuntime();
        const getNodeType =
            typeof runtime?.getNodeType === 'function'
                ? (typeId: string) => runtime.getNodeType?.(typeId)
                : undefined;
        const getDeviceTarget =
            typeof runtime?.getDeviceTarget === 'function'
                ? (targetId: unknown) => runtime.getDeviceTarget?.(targetId)
                : undefined;

        const result: DeriveWiringPinsResult | null = this._derive({
            collection: this._collection,
            getNodeType,
            getDeviceTarget,
        });

        return result && Array.isArray(result.rows) ? result.rows : [];
    }

    /**
     * Resolve the runtime that describes the current collection.
     *
     * @returns The collection's runtime, or `null` when no runtime is loaded.
     */
    private _getRuntime(): WiringRuntimeLike | null {
        return resolveCollectionRuntime<WiringRuntimeLike>(this._workspace, this._collection);
    }

    /**
     * Whether a note field of this view currently has focus.
     *
     * @returns True while the user is typing in the table.
     */
    private _isNoteFieldFocused(): boolean {
        const host = this._tableHost;
        const active = host?.ownerDocument?.activeElement as HTMLElement | null;
        if (!host || !active || !host.contains(active)) {
            return false;
        }
        return Boolean(active.dataset?.wiringControl);
    }

    /**
     * Run a refresh that was deferred because the user was typing.
     *
     * Called from the table's `focusout` listener, which fires once focus leaves the table; the
     * flag makes it run exactly once per deferral.
     */
    private _flushPendingRefresh(): void {
        if (!this._refreshPending) {
            return;
        }
        this._refreshPending = false;
        this.refresh();
    }

    /**
     * Show the empty-state message or the table, never both.
     *
     * A node whose type the runtime does not know is not an error: it contributes no rows, so the
     * message appears only when the derivation produced no rows at all.
     */
    private _updateEmptyState(): void {
        const empty = this._rows.length === 0;

        if (this._messageHost) {
            this._messageHost.hidden = !empty;
        }
        if (this._tableHost) {
            this._tableHost.hidden = empty;
        }
        if (this._messageView) {
            this._messageView.setText(this.t('collection.wiring.empty'));
            this._messageView.setHidden(!empty);
        }
    }
}

/**
 * Read a note field out of an event target.
 *
 * Duck-typed on the `data-wiring-control` attribute rather than `instanceof`, so the check works
 * with the same element classes the view created and does not depend on a global constructor.
 *
 * @param target Event target.
 * @returns The note input, or `null` when the target is not one.
 */
function asNoteInput(target: EventTarget | null): HTMLInputElement | null {
    const element = target as HTMLElement | null;
    if (!element || !element.dataset || !element.dataset.wiringControl) {
        return null;
    }
    return element as HTMLInputElement;
}

/**
 * Compare two derived row lists field by field.
 *
 * Every field of a row is a string, a number, a boolean or `null`, so identity comparison of each
 * field is exact. Used to skip a re-render when a refresh produced the same content.
 *
 * @param current Rows currently rendered.
 * @param next Rows just derived.
 * @returns True when both lists describe the same table.
 */
function rowsEqual(current: WiringPinRow[], next: WiringPinRow[]): boolean {
    if (current.length !== next.length) {
        return false;
    }

    return current.every((row, index) => {
        const other = next[index];
        return WIRING_ROW_FIELDS.every((field) => row[field] === other[field]);
    });
}

