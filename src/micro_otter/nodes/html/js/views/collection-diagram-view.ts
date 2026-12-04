// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * The wiring-diagram pane: the collection's picture, its small toolbar, its caption and its zoom.
 *
 * The view owns no picture of its own. It reads the stored block through
 * `Collection#getDiagram()`, writes it back through `Collection#setDiagram()` — the single write path,
 * which normalises, compares and persists — and re-reads on the `diagram` event the collection emits.
 * Nothing else is kept: no copy of the markup to edit, no dirty flag, no undo entry, no remembered
 * zoom. `_userAdjustedTransform` is the one piece of state, and it only decides whether a resize may
 * re-fit the picture the user has zoomed by hand.
 *
 * The markup is never inserted as HTML. It reaches the pane as a `data:image/svg+xml` URL in an
 * `<img>`, which the browser treats as a separate document: no script runs and no handler fires into
 * this page. The sanitiser runs once on import and again before the stored markup is shown, so a
 * collection imported from someone else is as safe as a file the user picked.
 */

import { assertAppEventPayloadType } from '../core/app-event.js';
import type { AppEvent } from '../core/app-event.js';
import { DIAGRAM_MAX_SVG_CHARS, createEmptyCollectionDiagram, isCollectionDiagramEmpty } from '../data/collection-diagram.js';
import type { CollectionDiagram } from '../data/collection-diagram.js';
import {
    formatDiagramDataUrl,
    formatDiagramDownloadName,
    sanitizeDiagramSvg,
} from '../data/diagram-svg.js';
import type { DiagramSvgBox, DiagramSvgRejection, DiagramSvgResult } from '../data/diagram-svg.js';
import { ButtonControl } from './controls/custom-runtime-controls.js';
import {
    DIAGRAM_MAX_SCALE,
    DIAGRAM_MIN_SCALE,
    computeDiagramFit,
    diagramTransformStyle,
    translateDiagram,
    zoomDiagramAt,
} from './diagram-viewport.js';
import type { DiagramTransform } from './diagram-viewport.js';
import { ErrorDialogView } from './error-dialog-view.js';
import { IconProvider } from './icon-provider.js';
import { MessageView } from './message-view.js';
import { ToolbarView } from './toolbar-view.js';
import { ViewBase } from './view-base.js';

type ViewBaseOptions = NonNullable<ConstructorParameters<typeof ViewBase>[0]>;

/** A collection as far as the diagram view is concerned. */
export interface DiagramCollectionLike {
    /** Read the stored block; a copy, so the view cannot edit the collection by mutating it. */
    getDiagram?: () => CollectionDiagram | null;
    /** Collection title, used for the download name. */
    getTitle?: () => string;
    /** Replace or clear the block; the only write path. */
    setDiagram?: (value: unknown) => void;
    /** Collection change feed (`'*'` listener); returns an unsubscribe function. */
    on?: (eventName: string, listener: (event: unknown) => void) => (() => void) | void;
}

/** The modal surface the view needs from `ViewManager`. */
export interface DiagramViewManagerLike {
    /** Show a dialog; the view awaits its `confirm`/`cancel`/`close` events. */
    showModal?: (view: unknown) => unknown;
    /** Ask the user to confirm; resolves `true` when they did. */
    showConfirmation?: (options: Record<string, unknown>) => Promise<boolean>;
}

/** Options accepted by {@link CollectionDiagramView}. */
export interface CollectionDiagramViewOptions {
    /** Collection that owns the picture; `null` renders the empty state. */
    collection?: DiagramCollectionLike | null;
    /** View manager used for the import, error and confirmation dialogs. */
    viewManager?: DiagramViewManagerLike | null;
    /** View title, used by a section header or a tab strip. */
    title?: string;
    /** View icon, used by a section header or a tab strip. */
    icon?: string | null;
    /** View id. */
    id?: string | null;
    /** i18n service used for every label and message. */
    i18nService?: ViewBaseOptions['i18nService'];
    /** Logger handed to the child views and to `ViewBase`. */
    logger?: ViewBaseOptions['logger'];
    /**
     * Test-only seam: replaces the sanitiser.
     *
     * Production code never passes it, so an imported file is always sanitised; a test can inject a
     * refusal without crafting hostile markup.
     */
    sanitize?: typeof sanitizeDiagramSvg;
}

/** Factor the wheel multiplies the scale by, per pixel of `deltaY`. */
const WHEEL_ZOOM_DIVISOR = 300;

/** Class the hidden `<input type="file">` carries, so one import host exists per pane. */
const FILE_INPUT_CLASS = 'collection-diagram-view__file-input';

/** Most bytes one UTF-8 character can occupy, used to refuse an oversized file unread. */
const MAX_BYTES_PER_CHAR = 4;

/** Collection events that can change the picture. */
const DIAGRAM_COLLECTION_EVENT_NAMES = new Set(['diagram']);

/**
 * One pane that shows a collection's wiring diagram and lets the user replace, download, remove,
 * zoom and pan it.
 *
 * The picture is drawn as an `<img>` with a `data:` URL and transformed by one CSS `transform`, so
 * the pane holds no drawing state of its own. The toolbar is a `ToolbarView` of `ButtonControl`s
 * that are created once and re-labelled or disabled in place, the empty state and the import errors
 * are a `MessageView`, the file chooser is the browser's own — opened from the button itself, with
 * no dialog in between — and a refusal and the remove confirmation are the shared `ViewManager`
 * dialogs.
 */
export class CollectionDiagramView extends ViewBase {
    private _collection: DiagramCollectionLike | null;
    private _viewManager: DiagramViewManagerLike | null;
    private _sanitize: typeof sanitizeDiagramSvg;

    private _toolbar: ToolbarView | null;
    private _messageView: MessageView | null;
    private _addButton: ButtonControl | null;
    private _downloadButton: ButtonControl | null;
    private _removeButton: ButtonControl | null;
    private _fitButton: ButtonControl | null;

    private _toolbarHost: HTMLDivElement | null;
    private _captionHost: HTMLDivElement | null;
    private _messageHost: HTMLDivElement | null;
    private _canvas: HTMLDivElement | null;
    private _captionInput: HTMLInputElement | null;
    private _image: HTMLImageElement | null;

    /** The hidden input the operating system's file chooser is requested from; built on demand. */
    private _fileInput: HTMLInputElement | null;

    private _unsubscribe: (() => void) | null;
    private _drag: { pointerId: number; x: number; y: number } | null;

    private _diagram: CollectionDiagram;
    private _renderedSvg: string;
    private _box: DiagramSvgBox | null;
    private _transform: DiagramTransform;
    private _userAdjustedTransform: boolean;

    /**
     * @param options Collection, view manager, view metadata and the test-only sanitiser seam.
     */
    constructor({
        collection = null,
        viewManager = null,
        title = 'Wiring diagram',
        icon = null,
        id = null,
        i18nService = null,
        logger = null,
        sanitize = sanitizeDiagramSvg,
    }: CollectionDiagramViewOptions = {}) {
        super({ title, icon, id, logger, i18nService });

        this._collection = collection || null;
        this._viewManager = viewManager || null;
        this._sanitize = typeof sanitize === 'function' ? sanitize : sanitizeDiagramSvg;

        this._toolbar = null;
        this._messageView = null;
        this._addButton = null;
        this._downloadButton = null;
        this._removeButton = null;
        this._fitButton = null;

        this._toolbarHost = null;
        this._captionHost = null;
        this._messageHost = null;
        this._canvas = null;
        this._captionInput = null;
        this._image = null;
        this._fileInput = null;

        this._unsubscribe = null;
        this._drag = null;

        this._diagram = createEmptyCollectionDiagram();
        this._renderedSvg = '';
        this._box = null;
        this._transform = { scale: 1, x: 0, y: 0 };
        this._userAdjustedTransform = false;
    }

    /**
     * Point the view at another collection.
     *
     * The previous subscription goes with the previous collection, and the picture, its box and the
     * zoom are dropped so the next refresh cannot show another collection's drawing.
     *
     * @param collection Collection that owns the picture, or `null`.
     */
    setCollection(collection: DiagramCollectionLike | null | undefined): void {
        this._unsubscribe?.();
        this._unsubscribe = null;

        this._collection = collection || null;
        this._renderedSvg = '';
        this._box = null;
        this._transform = { scale: 1, x: 0, y: 0 };
        this._userAdjustedTransform = false;

        this._subscribeCollection();
        this.refresh();
    }

    /**
     * Point the view at the view manager that owns the modal layer.
     *
     * @param viewManager View manager, or `null` when dialogs are unavailable.
     */
    setViewManager(viewManager: DiagramViewManagerLike | null | undefined): void {
        this._viewManager = viewManager || null;
    }

    /**
     * Re-read the stored block and update the picture, the caption and the buttons.
     *
     * The canvas element is never rebuilt, so a zoom survives a refresh caused by anything else. The
     * picture is re-fitted only when its markup changed and the user has not zoomed or panned by hand.
     */
    refresh(): void {
        const diagram = this._readDiagram();
        const pictureChanged = diagram.svg !== this._renderedSvg;

        this._diagram = diagram;
        if (pictureChanged) {
            this._renderedSvg = diagram.svg;
            this._userAdjustedTransform = false;
        }

        this._applyPicture(pictureChanged);
    }

    /**
     * React to the pane becoming visible or hidden.
     *
     * `TabbedView` activates the Wiring view and never its children, so a child pane gets no
     * activation hook of its own: the parent has to call this. Becoming visible refreshes, becoming
     * hidden does nothing.
     *
     * @param visible Whether the pane is now on screen.
     */
    applyVisibilityState(visible: boolean): void {
        if (visible) {
            this.refresh();
        }
    }

    /** Subscribe to the collection and draw the current picture. */
    override afterAttach(): void {
        super.afterAttach();
        this._subscribeCollection();
        this.refresh();
        // ViewBase observes the container it was attached to; the pane needs the canvas rect, so the
        // observer is moved onto the canvas itself.
        this._setupResizeObserver(this._canvas);
    }

    /** Drop every subscription, the resize observer and every child view. */
    override beforeDetach(): void {
        this._unsubscribe?.();
        this._unsubscribe = null;


        this._toolbar?.detach();
        this._toolbar = null;
        this._messageView?.detach();
        this._messageView = null;

        this._toolbarHost = null;
        this._captionHost = null;
        this._messageHost = null;
        this._canvas = null;
        this._captionInput = null;
        this._image = null;

        this._addButton = null;
        this._downloadButton = null;
        this._removeButton = null;
        this._fitButton = null;
        this._drag = null;
        this._fileInput?.remove();
        this._fileInput = null;

        super.beforeDetach();
    }

    /**
     * Build the four hosts, the toolbar, the caption field, the empty-state message and the canvas.
     *
     * The children are attached with `attachTo()` and never mounted, because mounting would replace
     * the container's children and drop the other hosts.
     *
     * @param container Host the parent view handed to this view.
     */
    render(container: HTMLElement): void {
        const toolbarHost = document.createElement('div');
        toolbarHost.className = 'collection-diagram-view__toolbar';

        const captionHost = document.createElement('div');
        captionHost.className = 'collection-diagram-view__caption';

        const messageHost = document.createElement('div');
        messageHost.className = 'collection-diagram-view__message';

        const canvas = document.createElement('div');
        canvas.className = 'collection-diagram-view__canvas';
        // The wheel has to be reachable from the keyboard, so the canvas is a focus stop.
        canvas.tabIndex = 0;

        const image = document.createElement('img');
        image.className = 'collection-diagram-view__image';
        image.draggable = false;
        image.hidden = true;
        canvas.appendChild(image);

        // The pane's own class goes on the host the parent handed in, so the stylesheet can size the
        // pane without a wrapper element around the four hosts.
        container.classList.add('collection-diagram-view');
        container.replaceChildren(toolbarHost, captionHost, messageHost, canvas);

        this._toolbarHost = toolbarHost;
        this._captionHost = captionHost;
        this._messageHost = messageHost;
        this._canvas = canvas;
        this._image = image;

        this._buildToolbar(toolbarHost);
        this._buildCaption(captionHost);

        this._messageView = new MessageView({
            text: this.t('collection.wiring.diagram.empty'),
            tone: 'muted',
            role: 'status',
            hidden: true,
            i18nService: this._i18nService,
            logger: this._logger,
        });
        this._messageView.attachTo(messageHost);

        canvas.addEventListener('wheel', (event) => this._onWheel(event as WheelEvent), {
            passive: false,
        });
        canvas.addEventListener('pointerdown', (event) =>
            this._onPointerDown(event as PointerEvent)
        );
        canvas.addEventListener('pointermove', (event) =>
            this._onPointerMove(event as PointerEvent)
        );
        canvas.addEventListener('pointerup', (event) => this._onPointerUp(event as PointerEvent));
        canvas.addEventListener('pointercancel', (event) =>
            this._onPointerUp(event as PointerEvent)
        );

        this.refresh();
    }

    /**
     * Build the toolbar and its four buttons.
     *
     * Every button is created once and then re-labelled or disabled in place, so a refresh never
     * steals focus from the toolbar or from the caption field.
     *
     * @param host Element the toolbar renders into.
     */
    private _buildToolbar(host: HTMLElement): void {
        const toolbar = new ToolbarView({
            i18nService: this._i18nService,
            logger: this._logger,
        });
        toolbar.attachTo(host);
        this._toolbar = toolbar;

        this._addButton = this._addToolbarButton(toolbar, {
            label: this.t('collection.wiring.diagram.add'),
            icon: IconProvider.uploadFile,
            className: 'collection-diagram-view__action--add',
            onClick: () => {
                this._openFilePicker();
            },
        });

        this._downloadButton = this._addToolbarButton(toolbar, {
            label: this.t('collection.wiring.diagram.download'),
            icon: IconProvider.download,
            className: 'collection-diagram-view__action--download',
            onClick: () => this._download(),
        });

        this._removeButton = this._addToolbarButton(toolbar, {
            label: this.t('collection.wiring.diagram.remove'),
            icon: IconProvider.delete,
            className: 'collection-diagram-view__action--remove',
            onClick: () => {
                void this._confirmRemove();
            },
        });

        this._fitButton = this._addToolbarButton(toolbar, {
            label: this.t('collection.wiring.diagram.fit'),
            icon: IconProvider.formatSize,
            className: 'collection-diagram-view__action--fit',
            onClick: () => this._fitToView(),
        });
    }

    /**
     * Create one toolbar button and add it to the toolbar.
     *
     * @param toolbar Toolbar that owns the button.
     * @param options Label, icon, wrapper class and click handler.
     * @returns The created button, so the view can re-label or disable it later.
     */
    private _addToolbarButton(
        toolbar: ToolbarView,
        {
            label,
            icon,
            className,
            onClick,
        }: { label: string; icon: string; className?: string; onClick: () => void }
    ): ButtonControl {
        const button = new ButtonControl({
            label,
            style: 'secondary',
            icon,
            iconOnly: true,
        });
        button.onClick(onClick);
        toolbar.addControl(button, className ? { className } : {});
        return button;
    }

    /**
     * Build the caption field.
     *
     * The field commits on `change` only, so typing never writes and never touches the collection.
     *
     * @param host Host element of the caption field.
     */
    private _buildCaption(host: HTMLElement): void {
        const label = this.t('collection.wiring.diagram.captionPlaceholder');
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'collection-diagram-view__caption-input';
        input.placeholder = label;
        input.setAttribute('aria-label', this.t('collection.wiring.diagram.title'));
        input.dataset.diagramCaption = '';
        input.addEventListener('change', () => this._onCaptionChange());
        input.addEventListener('keydown', (event) =>
            this._onCaptionKeydown(event as KeyboardEvent)
        );

        host.replaceChildren(input);
        this._captionInput = input;
    }

    /**
     * Read the stored block, falling back to the empty block.
     *
     * The block is only read, never normalised here: the collection normalises on the way in and out,
     * so a shape the loader accepted is the shape this view may draw.
     *
     * @returns The stored block, or an empty one when the collection has none.
     */
    private _readDiagram(): CollectionDiagram {
        const stored = this._collection?.getDiagram?.();
        return stored && typeof stored === 'object' ? stored : createEmptyCollectionDiagram();
    }

    /**
     * Show the current block: the picture, the caption, the message and the button states.
     *
     * The stored markup is sanitised again here, because a collection can arrive from someone else.
     * A stored block the sanitiser refuses is shown as the empty state rather than as markup.
     *
     * @param pictureChanged Whether the markup differs from what is already on screen.
     */
    private _applyPicture(pictureChanged: boolean): void {
        const sanitized: DiagramSvgResult = isCollectionDiagramEmpty(this._diagram)
            ? { ok: false, reason: 'empty' }
            : this._sanitize(this._diagram.svg);
        const accepted = isRejectedDiagramSvg(sanitized) ? null : sanitized;
        const drawable = accepted !== null && accepted.svg.trim() !== '';

        this._messageView?.setText(this.t('collection.wiring.diagram.empty'));
        this._messageView?.setHidden(drawable);
        if (this._messageHost) {
            this._messageHost.hidden = drawable;
        }

        const image = this._image;
        if (image) {
            image.hidden = !drawable;
            if (!accepted) {
                image.removeAttribute('src');
                image.removeAttribute('alt');
                image.style.removeProperty('width');
                image.style.removeProperty('height');
            } else {
                image.src = formatDiagramDataUrl(accepted.svg);
                image.alt =
                    this._diagram.caption ||
                    this._diagram.fileName ||
                    this.t('collection.wiring.diagram.title');
                if (accepted.box) {
                    // The picture is drawn at its own size so the transform's scale is the only
                    // thing between the drawing's units and canvas pixels.
                    image.style.width = `${accepted.box.width}px`;
                    image.style.height = `${accepted.box.height}px`;
                } else {
                    image.style.removeProperty('width');
                    image.style.removeProperty('height');
                }
            }
        }

        this._box = accepted?.box ?? null;
        this._applyCaption(drawable);
        this._applyButtonStates(drawable);

        if (pictureChanged) {
            this._applyTransform();
        }

        this._refitIfAllowed();
    }

    /**
     * Put the stored caption into the field without firing a write.
     *
     * @param drawable Whether the pane currently shows a picture.
     */
    private _applyCaption(drawable: boolean): void {
        const input = this._captionInput;
        if (!input) {
            return;
        }

        input.disabled = !drawable;
        if (input.value !== this._diagram.caption) {
            input.value = this._diagram.caption;
        }
        input.dataset.diagramCaption = this._diagram.caption;
    }

    /**
     * Label and enable the buttons for the current state.
     *
     * @param drawable Whether the pane currently shows a picture.
     */
    private _applyButtonStates(drawable: boolean): void {
        const addLabel = drawable
            ? this.t('collection.wiring.diagram.replace')
            : this.t('collection.wiring.diagram.add');
        this._addButton?.setLabel(addLabel);
        this._addButton?.setDisabled(false);

        for (const button of [this._downloadButton, this._removeButton, this._fitButton]) {
            button?.setDisabled(!drawable);
        }
    }

    /**
     * Write the current transform into the picture's inline style.
     */
    private _applyTransform(): void {
        if (this._image) {
            this._image.style.transform = diagramTransformStyle(this._transform);
        }
    }

    /**
     * Show the whole picture, centred, in the pane.
     *
     * The fit is computed from the `viewBox` the sanitiser read, never from a measured image: an empty
     * or unmeasured pane would otherwise need a second pass once the picture loaded, and a test could
     * never trigger it. The origin of the drawing's own coordinate system is subtracted here.
     */
    private _fitToView(): void {
        const canvas = this._canvas;
        const box = this._box;
        if (!canvas) {
            return;
        }

        const fit = computeDiagramFit({
            box,
            container: { width: canvas.clientWidth, height: canvas.clientHeight },
            min: DIAGRAM_MIN_SCALE,
            max: DIAGRAM_MAX_SCALE,
        });

        this._transform = box
            ? { scale: fit.scale, x: fit.x - box.x * fit.scale, y: fit.y - box.y * fit.scale }
            : fit;
        this._userAdjustedTransform = false;
        this._applyTransform();
    }

    /**
     * Re-fit when the pane first reports a size.
     *
     * `ViewBase` reports the first non-zero measurement of whatever it observes; the diagram only has
     * to answer it, and only while the user has not taken over the zoom.
     */
    override onInitialSize(): void {
        this._refitIfAllowed();
    }

    /**
     * Re-fit when the pane changes size.
     *
     * A pane splitter, a collapsed section header or a window resize all land here. A picture the user
     * has zoomed or panned by hand keeps its transform.
     */
    override onResized(): void {
        this._refitIfAllowed();
    }

    /** Fit the picture unless the user has taken over the zoom. */
    private _refitIfAllowed(): void {
        if (this._userAdjustedTransform || isCollectionDiagramEmpty(this._diagram)) {
            return;
        }
        this._fitToView();
    }

    /**
     * Zoom about the pointer.
     *
     * The wheel is consumed (`preventDefault()`), so the pane zooms instead of scrolling the tab.
     *
     * @param event Wheel event on the canvas.
     */
    private _onWheel(event: WheelEvent): void {
        const canvas = this._canvas;
        if (!canvas) {
            return;
        }

        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const factor = Math.exp(-(event.deltaY || 0) / WHEEL_ZOOM_DIVISOR);
        this._transform = zoomDiagramAt(
            this._transform,
            factor,
            { x: event.clientX - rect.left, y: event.clientY - rect.top },
            { min: DIAGRAM_MIN_SCALE, max: DIAGRAM_MAX_SCALE }
        );
        this._userAdjustedTransform = true;
        this._applyTransform();
    }

    /**
     * Start a drag.
     *
     * Pointer capture is taken only when the method exists: jsdom has none, and a document without
     * pointer events must still be able to pan.
     *
     * @param event Pointer-down event on the canvas.
     */
    private _onPointerDown(event: PointerEvent): void {
        const canvas = this._canvas;
        if (!canvas) {
            return;
        }

        this._drag = {
            pointerId: typeof event.pointerId === 'number' ? event.pointerId : 0,
            x: event.clientX,
            y: event.clientY,
        };

        if (typeof canvas.setPointerCapture === 'function') {
            try {
                canvas.setPointerCapture(this._drag.pointerId);
            } catch {
                // A document without an active pointer cannot capture; dragging still works.
            }
        }
    }

    /**
     * Pan while dragging.
     *
     * @param event Pointer-move event on the canvas.
     */
    private _onPointerMove(event: PointerEvent): void {
        const drag = this._drag;
        if (!drag) {
            return;
        }

        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (dx === 0 && dy === 0) {
            return;
        }

        drag.x = event.clientX;
        drag.y = event.clientY;
        this._transform = translateDiagram(this._transform, dx, dy);
        this._userAdjustedTransform = true;
        this._applyTransform();
    }

    /**
     * End a drag and release the pointer capture.
     *
     * @param _event Pointer-up or pointer-cancel event on the canvas; only its arrival matters.
     */
    private _onPointerUp(_event: PointerEvent): void {
        const drag = this._drag;
        this._drag = null;
        if (!drag) {
            return;
        }

        const canvas = this._canvas;
        if (canvas && typeof canvas.releasePointerCapture === 'function') {
            try {
                canvas.releasePointerCapture(drag.pointerId);
            } catch {
                // Releasing twice is not an error worth reporting.
            }
        }
    }

    /**
     * Commit the caption when the field is left.
     *
     * Typing produces no write: only `change` reaches this handler, and a value equal to the stored
     * caption writes nothing, so a blur without an edit is silent. The whole block is sent back
     * through the collection, which normalises it and emits only on a real change.
     */
    private _onCaptionChange(): void {
        const input = this._captionInput;
        if (!input) {
            return;
        }

        const caption = input.value.replace(/[\r\n]+/g, ' ').trim();
        if (caption === (input.dataset.diagramCaption || '')) {
            return;
        }

        if (isCollectionDiagramEmpty(this._diagram)) {
            input.value = this._diagram.caption;
            return;
        }

        this._collection?.setDiagram?.({
            ...this._diagram,
            caption,
        });
        input.dataset.diagramCaption = caption;
        input.value = caption;
    }

    /**
     * Handle `Escape` and `Enter` in the caption field.
     *
     * `Escape` restores the stored caption and leaves the field without committing; `Enter` leaves
     * the field, which commits through `change` like any other blur.
     *
     * @param event Keydown event on the caption field.
     */
    private _onCaptionKeydown(event: KeyboardEvent): void {
        const input = this._captionInput;
        if (!input) {
            return;
        }

        if (event.key === 'Escape') {
            event.preventDefault();
            input.value = input.dataset.diagramCaption || '';
            input.blur();
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            input.blur();
        }
    }

    /**
     * Open the operating system's file chooser for the drawing.
     *
     * The chooser is requested inside the button's own click, because a browser opens one only while
     * that click's user activation holds: a deferred call drops the activation and the chooser never
     * appears. Nothing sits in front of it either — `FileImportDialogView` asks for a second click on
     * a drop area and holds the file until a confirm, which is two interactions for what is one file.
     * A hidden input clicked from the handler is the pattern `WorkspaceView` already uses for a
     * collection, a backup and a target configuration.
     *
     * Called only by the *Add/Replace diagram* button. The chosen file is handled by
     * {@link _importFile}.
     */
    private _openFilePicker(): void {
        const input = this._ensureFileInput();
        // A file input keeps its selection, and a `change` fires only when the value differs.
        input.value = '';
        input.click();
    }

    /**
     * Build the hidden file input once and keep it in the document body.
     *
     * One input is reused for every import, so repeated clicks leave no element behind; the view
     * removes it in `beforeDetach()`.
     *
     * @returns The file input the chooser is requested from.
     */
    private _ensureFileInput(): HTMLInputElement {
        const existing = this._fileInput;
        if (existing) {
            if (!existing.isConnected) {
                document.body.appendChild(existing);
            }
            return existing;
        }

        const input = document.createElement('input');
        input.type = 'file';
        input.className = FILE_INPUT_CLASS;
        input.accept = '.svg';
        input.hidden = true;
        input.addEventListener('change', () => {
            const files = input.files;
            if (files && files.length > 0) {
                void this._importFile(files[0]);
            }
        });

        document.body.appendChild(input);
        this._fileInput = input;
        return input;
    }

    /**
     * Sanitise one chosen file and store it as the collection's drawing.
     *
     * The markup is sanitised on the way in here, and once more in `_applyPicture()` before anything
     * is shown, because a stored block is untrusted as well.
     *
     * @param file File the user chose through the chooser.
     */
    private async _importFile(file: File): Promise<void> {
        // More bytes than the cap allows characters means the text cannot fit, so the file is
        // refused before it is read into memory.
        if (file.size > DIAGRAM_MAX_SVG_CHARS * MAX_BYTES_PER_CHAR) {
            this._showRejection('too-large');
            return;
        }

        let text: string;
        try {
            text = await file.text();
        } catch (error) {
            this._log('diagram file read failed', 'error', { error, fileName: file.name });
            this._showRejection('parse-error');
            return;
        }

        const sanitized = this._sanitize(text);
        if (isRejectedDiagramSvg(sanitized)) {
            this._showRejection(sanitized.reason);
            return;
        }

        this._collection?.setDiagram?.({
            fileName: file.name,
            caption: this._diagram.caption,
            svg: sanitized.svg,
        });
    }

    /** Write the stored markup back out under the name it arrived with. */
    private _download(): void {
        const svg = this._diagram.svg;
        if (!svg) {
            return;
        }

        const name = formatDiagramDownloadName(
            this._collection?.getTitle?.() ?? '',
            this._diagram.fileName
        );
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    /**
     * Ask the user, then clear the block.
     *
     * An empty block is written rather than a `null`, so the shape-upgrade path and the empty state
     * agree on one representation.
     */
    private async _confirmRemove(): Promise<void> {
        const viewManager = this._viewManager;
        if (!viewManager || typeof viewManager.showConfirmation !== 'function') {
            return;
        }

        const confirmed = await viewManager.showConfirmation({
            title: this.t('collection.wiring.diagram.confirmRemoveTitle'),
            message: this.t('collection.wiring.diagram.confirmRemoveMessage'),
            detail: this.t('collection.wiring.diagram.confirmRemoveDetail'),
            confirmLabel: this.t('collection.wiring.diagram.confirmRemoveLabel'),
            cancelLabel: this.t('dialog.cancel'),
            destructive: true,
            i18nService: this._i18nService,
            logger: this._logger,
        });

        if (!confirmed) {
            return;
        }

        this._collection?.setDiagram?.(createEmptyCollectionDiagram());
    }

    /**
     * Tell the user why a file was refused, in one dialog per reason.
     *
     * @param reason The refusal the sanitiser reported.
     */
    private _showRejection(reason: DiagramSvgRejection): void {
        const viewManager = this._viewManager;
        if (!viewManager || typeof viewManager.showModal !== 'function') {
            return;
        }

        const dialog = new ErrorDialogView({
            title: this.t('collection.wiring.diagram.importTitle'),
            message: this._rejectionMessage(reason),
            logger: this._logger,
            i18nService: this._i18nService,
        });
        viewManager.showModal(dialog);
    }

    /**
     * Read the localized message of one refusal reason.
     *
     * @param reason The refusal the sanitiser reported.
     * @returns The message the user reads.
     */
    private _rejectionMessage(reason: DiagramSvgRejection): string {
        switch (reason) {
            case 'too-large':
                return this.t('collection.wiring.diagram.errorTooLarge');
            case 'not-svg':
                return this.t('collection.wiring.diagram.errorNotSvg');
            case 'parse-error':
                return this.t('collection.wiring.diagram.errorParseError');
            default:
                return this.t('collection.wiring.diagram.errorEmpty');
        }
    }

    /**
     * Refresh when the collection reports a new diagram.
     *
     * The payload is asserted before it is accepted, so a listener that fires with the wrong contract
     * fails loudly instead of quietly showing nothing.
     *
     * @param event Collection event.
     */
    private _onCollectionEvent(event: unknown): void {
        const name = (event as AppEvent | null | undefined)?.name;
        if (!name || !DIAGRAM_COLLECTION_EVENT_NAMES.has(name)) {
            return;
        }

        assertAppEventPayloadType(
            event,
            'Collection.DiagramChanged.v1',
            'CollectionDiagramView collection listener'
        );
        this.refresh();
    }

    /**
     * Subscribe to the current collection's change feed.
     *
     * The feed is optional and the unsubscriber is kept, so detaching and switching collections leave
     * no listener behind on a collection that outlives this view.
     */
    private _subscribeCollection(): void {
        const collection = this._collection;
        if (!collection || this._unsubscribe || typeof collection.on !== 'function') {
            return;
        }

        const unsubscribe = collection.on('*', (event) => this._onCollectionEvent(event));
        this._unsubscribe = typeof unsubscribe === 'function' ? unsubscribe : null;
    }
}

/**
 * Narrow a sanitiser result to its refusal arm.
 *
 * A user-defined guard rather than a boolean-literal discriminant check: the project compiles without
 * `strictNullChecks`, where narrowing a union on `result.ok` alone is not reliable.
 *
 * @param result Outcome of a sanitising pass.
 * @returns True when the pass refused the input.
 */
function isRejectedDiagramSvg(
    result: DiagramSvgResult
): result is Extract<DiagramSvgResult, { ok: false }> {
    return result.ok === false;
}
