// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for `CollectionDiagramView`: the four hosts, the empty and populated states, the
 * refresh triggers, the caption commit rule, remove, import, download, zoom, pan, fit, the stylesheet
 * registration, and one end-to-end case that stores a hostile drawing in a real collection and shows it
 * again after a reload.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { JSDOM } from 'jsdom';

import { AppEvent, AppPayload } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import { Collection } from '../../src/micro_otter/nodes/html/js/data/collection.js';
import { generateUuidV4 } from '../../src/micro_otter/nodes/html/js/data/uuid.js';
import { CollectionDiagramView } from '../../src/micro_otter/nodes/html/js/views/collection-diagram-view.js';
import { ErrorDialogView } from '../../src/micro_otter/nodes/html/js/views/error-dialog-view.js';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const htmlRoot = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'html');

/** One small drawing, as the sanitiser returns it. */
const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>';

/**
 * Build a populated diagram block.
 * @param {object} [overrides] Fields to replace.
 * @returns {object} A valid block.
 */
function makeDiagram(overrides = {}) {
    return { version: 1, fileName: 'bench.svg', caption: 'Bench layout', svg: SVG, ...overrides };
}

/**
 * Build an i18n service that echoes keys.
 * @returns {object} A structural i18n service.
 */
function makeI18n() {
    return {
        currentLocale: 'en',
        t: (key) => key,
        addEventListener: () => {},
        removeEventListener: () => {},
    };
}

/**
 * Build a fake collection that records writes and subscriptions.
 * @param {{ diagram?: object|null, title?: string }} [options] Seed state.
 * @returns {object} Fake collection with emit helpers and counters.
 */
function makeCollection({ diagram = null, title = 'Bench' } = {}) {
    const listeners = new Set();
    const state = { writes: [], onCalls: 0, unsubscribes: 0, reads: 0 };
    const current = { diagram: diagram ? { ...diagram } : null };

    const fake = {
        getDiagram: () => {
            state.reads += 1;
            return current.diagram ? { ...current.diagram } : null;
        },
        getTitle: () => title,
        setDiagram: (value) => {
            state.writes.push(value);
            current.diagram =
                value && value.svg
                    ? { version: 1, fileName: value.fileName ?? '', caption: value.caption ?? '', svg: value.svg }
                    : null;
        },
        on: (eventName, listener) => {
            state.onCalls += 1;
            assert.equal(eventName, '*');
            listeners.add(listener);
            return () => {
                if (listeners.delete(listener)) {
                    state.unsubscribes += 1;
                }
            };
        },
        emit: (name, payloadTypeId) => {
            const event = new AppEvent(name, new AppPayload(payloadTypeId));
            for (const listener of [...listeners]) {
                listener(event);
            }
        },
        listeners: () => listeners.size,
    };

    return { collection: fake, state };
}

/**
 * Build a fake view manager that records the dialogs it was asked to show.
 * @param {{ confirm?: boolean }} [options] How `showConfirmation` answers.
 * @returns {object} Fake view manager.
 */
function makeViewManager({ confirm = true } = {}) {
    const state = { modals: [], confirmations: [] };

    return {
        state,
        viewManager: {
            showModal: (view) => {
                state.modals.push(view);
                return view;
            },
            showConfirmation: async (options) => {
                state.confirmations.push(options);
                return confirm;
            },
        },
    };
}

/**
 * Read the theme registry.
 * @returns {object} Parsed `themes.json`.
 */
function readThemes() {
    return JSON.parse(readFileSync(path.join(htmlRoot, 'styles', 'themes.json'), 'utf8'));
}

describe('CollectionDiagramView', () => {
    let dom;
    let document;
    let container;
    let i18n;
    /** The file the fake chooser hands back; `null` behaves like a cancelled chooser. */
    let nextFile;
    /** What the fake chooser saw when it was asked to open. */
    let chooser;
    let originalInputClick;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        document = dom.window.document;

        global.document = document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.DOMParser = dom.window.DOMParser;
        global.XMLSerializer = dom.window.XMLSerializer;
        globalThis.DOMParser = dom.window.DOMParser;
        globalThis.XMLSerializer = dom.window.XMLSerializer;
        global.ResizeObserver = undefined;

        container = document.createElement('div');
        document.body.appendChild(container);
        i18n = makeI18n();

        // jsdom has no file chooser, so a click on a file input stands in for the operating
        // system's dialog: it fills the input and fires the `change` the view listens for.
        nextFile = makeFile();
        chooser = { opened: 0, accept: null };
        originalInputClick = dom.window.HTMLInputElement.prototype.click;
        dom.window.HTMLInputElement.prototype.click = function clickOverride() {
            if (this.type !== 'file') {
                return originalInputClick.call(this);
            }
            chooser.opened += 1;
            chooser.accept = this.accept;
            Object.defineProperty(this, 'files', {
                configurable: true,
                value: nextFile ? [nextFile] : [],
            });
            this.dispatchEvent(new dom.window.Event('change'));
            return undefined;
        };
    });

    afterEach(() => {
        if (originalInputClick && dom?.window?.HTMLInputElement?.prototype) {
            dom.window.HTMLInputElement.prototype.click = originalInputClick;
        }
        container?.remove();
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.DOMParser;
        delete global.XMLSerializer;
        delete globalThis.DOMParser;
        delete globalThis.XMLSerializer;
        dom?.window?.close();
    });

    /**
     * Build the stand-in for a chosen file.
     *
     * `File` in jsdom has no `text()`, so the object carries the method the view calls.
     * @param {{ name?: string, content?: string, size?: number, text?: () => Promise<string> }} [options]
     *   Name, content, reported size and a replacement reader.
     * @returns {object} A file-like object.
     */
    function makeFile({ name = 'bench.svg', content = SVG, size = null, text = null } = {}) {
        return {
            name,
            size: size === null ? content.length : size,
            text: text ?? (async () => content),
        };
    }

    /**
     * Build, attach and return a view with its fakes.
     * @param {{ diagram?: object|null, confirm?: boolean }} [options] Seed state.
     * @returns {object} The view and the fakes it uses.
     */
    function makeView({ diagram = null, confirm = true } = {}) {
        const fakeCollection = makeCollection({ diagram });
        const fakeManager = makeViewManager({ confirm });
        const view = new CollectionDiagramView({
            collection: fakeCollection.collection,
            viewManager: fakeManager.viewManager,
            i18nService: i18n,
        });
        view.attachTo(container);

        return {
            view,
            collection: fakeCollection.collection,
            state: fakeCollection.state,
            manager: fakeManager.viewManager,
            managerState: fakeManager.state,
        };
    }

    /**
     * Read one host element.
     * @param {string} className Host class name.
     * @returns {HTMLElement|null} The host.
     */
    function host(className) {
        return container.querySelector(`.collection-diagram-view__${className}`);
    }

    /**
     * Read one toolbar button through its wrapper class.
     * @param {string} action `add`, `download`, `remove` or `fit`.
     * @returns {HTMLButtonElement|null} The button.
     */
    function button(action) {
        return container.querySelector(`.collection-diagram-view__action--${action} button`);
    }

    /**
     * Give the canvas a measured size, which jsdom does not provide.
     * @param {number} width Width in pixels.
     * @param {number} height Height in pixels.
     */
    function stubCanvasSize(width, height) {
        const canvas = host('canvas');
        Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: width });
        Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: height });
    }

    /**
     * Read the printed transform of the picture.
     * @returns {string} The `style.transform` value.
     */
    function transformStyle() {
        return host('canvas').querySelector('.collection-diagram-view__image').style.transform;
    }

    it('renders the four hosts in order and subscribes once', () => {
        const { state } = makeView();

        const hosts = Array.from(container.children).map((child) => child.className);
        assert.deepEqual(hosts, [
            'collection-diagram-view__toolbar',
            'collection-diagram-view__caption',
            'collection-diagram-view__message',
            'collection-diagram-view__canvas',
        ]);
        assert.ok(container.classList.contains('collection-diagram-view'));
        assert.equal(state.onCalls, 1);
    });

    it('renders the empty state for a null collection without throwing', () => {
        const view = new CollectionDiagramView({ collection: null, i18nService: i18n });

        assert.doesNotThrow(() => view.attachTo(container));
        assert.equal(host('message').hidden, false);
        assert.equal(host('canvas').querySelector('img').hidden, true);
    });

    it('leaves no subscription behind after detach', () => {
        const { view, state } = makeView();

        view.detach();

        assert.equal(state.unsubscribes, 1);
        assert.equal(view.container, null);
    });

    it('shows the empty state and disables the picture actions', () => {
        makeView();

        assert.equal(host('message').hidden, false);
        assert.equal(host('canvas').querySelector('img').hidden, true);
        assert.equal(button('add').disabled, false);
        assert.equal(button('add').title, 'collection.wiring.diagram.add');
        assert.equal(button('download').disabled, true);
        assert.equal(button('remove').disabled, true);
        assert.equal(button('fit').disabled, true);
        assert.equal(host('caption').querySelector('input').disabled, true);
    });

    it('shows a populated picture through a data URL and enables the actions', () => {
        makeView({ diagram: makeDiagram() });

        const image = host('canvas').querySelector('img');
        assert.equal(image.hidden, false);
        assert.ok(image.src.startsWith('data:image/svg+xml'));
        assert.equal(image.getAttribute('src').includes('<svg'), false);
        assert.equal(image.getAttribute('draggable'), 'false');
        assert.equal(image.alt, 'Bench layout');
        assert.equal(host('message').hidden, true);
        assert.equal(button('add').title, 'collection.wiring.diagram.replace');
        assert.equal(button('download').disabled, false);
        assert.equal(button('remove').disabled, false);
        assert.equal(button('fit').disabled, false);
        assert.equal(host('caption').querySelector('input').value, 'Bench layout');
    });

    it('falls back to the file name, then the title, for the alt text', () => {
        makeView({ diagram: makeDiagram({ caption: '' }) });
        assert.equal(host('canvas').querySelector('img').alt, 'bench.svg');
    });

    it('refreshes on a diagram event and ignores unrelated events', () => {
        const { view, collection } = makeView();
        const image = host('canvas').querySelector('img');

        collection.emit('title', 'Collection.TitleChanged.v1');
        collection.emit('graph', 'Collection.GraphEvent.v1');
        assert.equal(image.hidden, true);

        collection.setDiagram(makeDiagram());
        collection.emit('diagram', 'Collection.DiagramChanged.v1');

        assert.equal(image.hidden, false);
        assert.ok(image.src.startsWith('data:image/svg+xml'));
        assert.equal(view.getMetadata().title, 'Wiring diagram');
    });

    it('throws when a diagram event carries the wrong payload', () => {
        const { collection } = makeView();

        assert.throws(() => collection.emit('diagram', 'Collection.WiringChanged.v1'), TypeError);
    });

    it('refreshes only when the pane becomes visible', () => {
        const { view, state } = makeView();
        const reads = state.reads;

        view.applyVisibilityState(false);
        assert.equal(state.reads, reads);

        view.applyVisibilityState(true);
        assert.equal(state.reads, reads + 1);
    });

    it('re-reads the picture when the collection is swapped', () => {
        const { view, state } = makeView();
        const next = makeCollection({ diagram: makeDiagram() });

        view.setCollection(next.collection);

        assert.equal(state.unsubscribes, 1);
        assert.equal(next.state.reads, 1);
        assert.equal(host('canvas').querySelector('img').hidden, false);
    });

    it('writes the caption on change only', () => {
        const { state } = makeView({ diagram: makeDiagram() });
        const input = host('caption').querySelector('input');

        input.value = 'Bench v2';
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        assert.equal(state.writes.length, 0);

        input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        assert.equal(state.writes.length, 1);
        assert.equal(state.writes[0].caption, 'Bench v2');
        assert.equal(state.writes[0].svg, SVG);
        assert.equal(state.writes[0].fileName, 'bench.svg');
    });

    it('writes nothing when the caption is unchanged', () => {
        const { state } = makeView({ diagram: makeDiagram() });
        const input = host('caption').querySelector('input');

        input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        input.value = '  Bench layout  ';
        input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));

        assert.equal(state.writes.length, 0);
    });

    it('restores the caption on Escape and blurs on Enter', () => {
        const { state } = makeView({ diagram: makeDiagram() });
        const input = host('caption').querySelector('input');
        input.focus();

        input.value = 'changed';
        input.dispatchEvent(
            new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        );

        assert.equal(input.value, 'Bench layout');
        assert.equal(state.writes.length, 0);
        assert.notEqual(document.activeElement, input);

        input.focus();
        input.dispatchEvent(
            new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
        );
        assert.notEqual(document.activeElement, input);
    });

    it('asks before removing and writes the empty block once', async () => {
        const { state, managerState } = makeView({ diagram: makeDiagram(), confirm: true });

        button('remove').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(managerState.confirmations.length, 1);
        assert.equal(managerState.confirmations[0].destructive, true);
        assert.equal(state.writes.length, 1);
        assert.equal(state.writes[0].svg, '');
        assert.equal(state.writes[0].fileName, '');
    });

    it('writes nothing when the removal is cancelled', async () => {
        const { state, managerState } = makeView({ diagram: makeDiagram(), confirm: false });

        button('remove').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(managerState.confirmations.length, 1);
        assert.equal(state.writes.length, 0);
        assert.equal(host('canvas').querySelector('img').hidden, false);
    });

    /**
     * Read the hidden file input the import is driven from.
     * @returns {HTMLInputElement|null} The input, or `null` when none was built.
     */
    function fileInput() {
        return document.querySelector('.collection-diagram-view__file-input');
    }

    it('opens the browser file chooser from the button and imports the chosen file', async () => {
        const { state } = makeView();

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(chooser.opened, 1);
        assert.equal(chooser.accept, '.svg');

        const input = fileInput();
        assert.ok(input);
        assert.equal(input.type, 'file');
        assert.equal(input.hidden, true);
        assert.equal(input.parentElement, document.body);

        assert.equal(state.writes.length, 1);
        assert.equal(state.writes[0].fileName, 'bench.svg');
        assert.equal(state.writes[0].caption, '');
        assert.match(state.writes[0].svg, /^<svg /);
        assert.equal(state.writes[0].svg.includes('role="img"'), false);
    });

    it('opens no dialog in front of the chooser', async () => {
        const { managerState } = makeView();

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.deepEqual(managerState.modals, []);
    });

    it('keeps one file input for repeated imports and removes it with the view', async () => {
        const { view } = makeView();

        button('add').click();
        await Promise.resolve();
        const first = fileInput();
        button('add').click();
        await Promise.resolve();

        assert.equal(chooser.opened, 2);
        assert.equal(fileInput(), first);

        view.detach();
        assert.equal(fileInput(), null);
    });

    it('keeps the existing caption when a drawing is replaced', async () => {
        const { state } = makeView({ diagram: makeDiagram() });

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(state.writes.length, 1);
        assert.equal(state.writes[0].caption, 'Bench layout');
    });

    it('writes nothing when the chooser returns no file', async () => {
        const { state } = makeView();
        nextFile = null;

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(chooser.opened, 1);
        assert.equal(state.writes.length, 0);
    });

    it('reports a refused file and writes nothing', async () => {
        const refusing = () => ({ ok: false, reason: 'not-svg' });
        const fakeCollection = makeCollection();
        const fakeManager = makeViewManager();
        const view = new CollectionDiagramView({
            collection: fakeCollection.collection,
            viewManager: fakeManager.viewManager,
            i18nService: i18n,
            sanitize: refusing,
        });
        view.attachTo(container);
        nextFile = makeFile({ content: '<html></html>', name: 'x.svg' });

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        const error = fakeManager.state.modals[0];
        assert.ok(error instanceof ErrorDialogView);
        assert.equal(error.message, 'collection.wiring.diagram.errorNotSvg');
        assert.equal(fakeCollection.state.writes.length, 0);
    });

    it('refuses an oversized file without reading it', async () => {
        const { state, managerState } = makeView();
        const reads = { count: 0 };
        nextFile = makeFile({
            name: 'huge.svg',
            size: 262144 * 4 + 1,
            text: async () => {
                reads.count += 1;
                return SVG;
            },
        });

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        assert.equal(reads.count, 0);
        const error = managerState.modals[0];
        assert.ok(error instanceof ErrorDialogView);
        assert.equal(error.message, 'collection.wiring.diagram.errorTooLarge');
        assert.equal(state.writes.length, 0);
    });

    it('reports a file that cannot be read and writes nothing', async () => {
        const { state, managerState } = makeView();
        nextFile = makeFile({
            name: 'gone.svg',
            text: async () => {
                throw new Error('gone');
            },
        });

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        const error = managerState.modals[0];
        assert.ok(error instanceof ErrorDialogView);
        assert.equal(error.message, 'collection.wiring.diagram.errorParseError');
        assert.equal(state.writes.length, 0);
    });

    it('downloads the stored markup under the stored name', () => {
        makeView({ diagram: makeDiagram() });
        const captured = {};
        const originalCreate = URL.createObjectURL;
        const originalRevoke = URL.revokeObjectURL;
        const originalClick = dom.window.HTMLAnchorElement.prototype.click;
        URL.createObjectURL = (blob) => {
            captured.blob = blob;
            return 'blob:diagram';
        };
        URL.revokeObjectURL = (url) => {
            captured.revoked = url;
        };
        dom.window.HTMLAnchorElement.prototype.click = function click() {
            captured.name = this.download;
            captured.href = this.getAttribute('href');
        };

        try {
            button('download').click();
        } finally {
            URL.createObjectURL = originalCreate;
            URL.revokeObjectURL = originalRevoke;
            dom.window.HTMLAnchorElement.prototype.click = originalClick;
        }

        assert.equal(captured.name, 'bench.svg');
        assert.equal(captured.href, 'blob:diagram');
        assert.equal(captured.revoked, 'blob:diagram');
        assert.equal(captured.blob.type, 'image/svg+xml');
    });

    it('zooms in on a wheel turn and consumes the event', () => {
        makeView({ diagram: makeDiagram() });
        const canvas = host('canvas');
        const event = new dom.window.WheelEvent('wheel', {
            deltaY: -120,
            clientX: 40,
            clientY: 20,
            bubbles: true,
            cancelable: true,
        });

        canvas.dispatchEvent(event);

        assert.equal(event.defaultPrevented, true);
        const scale = Number(/scale\(([-0-9.]+)\)/.exec(transformStyle())[1]);
        assert.ok(scale > 1, `scale should grow, got ${scale}`);
    });

    it('keeps the pointer position under the cursor while zooming', () => {
        makeView({ diagram: makeDiagram() });
        const canvas = host('canvas');
        const before = transformStyle();

        canvas.dispatchEvent(
            new dom.window.WheelEvent('wheel', {
                deltaY: -120,
                clientX: 0,
                clientY: 0,
                bubbles: true,
                cancelable: true,
            })
        );

        // Translating nothing and zooming at the origin keeps the origin in place.
        assert.notEqual(transformStyle(), before);
        assert.match(transformStyle(), /^translate\(0px, 0px\) scale\(/);
    });

    it('pans with a pointer drag and survives a document without pointer capture', () => {
        makeView({ diagram: makeDiagram() });
        const canvas = host('canvas');
        const before = transformStyle();

        // jsdom has no pointer capture, which is exactly the document this has to survive.
        assert.doesNotThrow(() => {
            canvas.dispatchEvent(
                new dom.window.MouseEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true })
            );
            canvas.dispatchEvent(
                new dom.window.MouseEvent('pointermove', { clientX: 25, clientY: 30, bubbles: true })
            );
            canvas.dispatchEvent(
                new dom.window.MouseEvent('pointerup', { clientX: 25, clientY: 30, bubbles: true })
            );
        });

        assert.notEqual(transformStyle(), before);
        assert.match(transformStyle(), /^translate\(15px, 20px\)/);
    });

    it('fits the picture into the measured pane', () => {
        const { view } = makeView({ diagram: makeDiagram() });
        stubCanvasSize(400, 200);

        view.refresh();

        // 100x50 into 400x200 minus 8px padding: scale 3.68, centred at 16/8.
        assert.equal(transformStyle(), 'translate(16px, 8px) scale(3.68)');
    });

    it('re-fits a new picture but leaves a zoomed one alone', () => {
        const { view } = makeView({ diagram: makeDiagram() });
        stubCanvasSize(400, 200);
        view.refresh();
        const fitted = transformStyle();

        host('canvas').dispatchEvent(
            new dom.window.WheelEvent('wheel', {
                deltaY: -120,
                clientX: 50,
                clientY: 25,
                bubbles: true,
                cancelable: true,
            })
        );
        const zoomed = transformStyle();
        assert.notEqual(zoomed, fitted);

        view.refresh();
        assert.equal(transformStyle(), zoomed);
    });

    it('registers its stylesheet in the theme registry', () => {
        assert.ok(readThemes().styles.includes('collection-diagram-view'));
    });

    it('keeps a hostile drawing out of the collection and shows it after a reload', async () => {
        const hostile = `<svg xmlns="http://www.w3.org/2000/svg"
                xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 400 200">
            <script>alert(1)</script>
            <rect width="400" height="200" onclick="alert(2)"/>
            <use xlink:href="https://example.com/x.svg#icon"/>
            <foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject>
        </svg>`;
        const stored = new Collection({
            id: generateUuidV4(),
            title: 'Bench',
            graphs: [{ id: 'graph-1', name: 'Graph 1', nodes: [], connections: [] }],
        });
        const fakeManager = makeViewManager();
        const view = new CollectionDiagramView({
            collection: stored,
            viewManager: fakeManager.viewManager,
            i18nService: i18n,
        });
        view.attachTo(container);
        nextFile = makeFile({ content: hostile, name: 'bench.svg' });

        button('add').click();
        await Promise.resolve();
        await Promise.resolve();

        const block = stored.toData().diagram;
        assert.equal(block.fileName, 'bench.svg');
        assert.equal(/<script/i.test(block.svg), false);
        assert.equal(/onclick/i.test(block.svg), false);
        assert.equal(/example\.com/i.test(block.svg), false);
        assert.equal(/foreignObject/i.test(block.svg), false);
        assert.ok(block.svg.includes('<rect'));

        // A reload: a fresh collection from the stored document, a fresh view, the same picture, the
        // whole drawing fitted again and nothing remembered.
        view.detach();
        const restored = Collection.fromData(stored.toData());
        const reloaded = new CollectionDiagramView({ collection: restored, i18nService: i18n });
        reloaded.attachTo(container);
        stubCanvasSize(400, 200);
        reloaded.refresh();

        assert.equal(host('canvas').querySelector('img').hidden, false);
        // 400x200 into a 400x200 pane minus 8px padding: scale 0.92, centred at 16/8.
        assert.equal(transformStyle(), 'translate(16px, 8px) scale(0.92)');
    });

});
