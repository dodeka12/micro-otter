// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file Tests for `CollectionWiringView`: the two hosts, the five columns, the editable Note
 * column, the refresh triggers, the typing and content guards, the empty state, and one
 * end-to-end case that renders the real `deriveWiringPins()`.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { JSDOM } from 'jsdom';

import { AppEvent, AppPayload } from '../../src/micro_otter/nodes/html/js/core/app-event.js';
import { CollectionWiringView } from '../../src/micro_otter/nodes/html/js/views/collection-wiring-view.js';
import { WIRING_SCHEMA_VERSION } from '../../src/micro_otter/nodes/html/js/data/collection-wiring.js';
import { TARGET_PINS_DYNAMIC_SOURCE } from '../../src/micro_otter/nodes/html/js/data/wiring-pin-derivation.js';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const htmlRoot = path.join(repoRoot, 'src', 'micro_otter', 'nodes', 'html');

/**
 * Build a derivation row with every field of `WiringPinRow`.
 * @param {object} overrides Fields to replace.
 * @returns {object} A complete row.
 */
function makeRow(overrides = {}) {
    return {
        graphId: 'graph-1',
        graphName: 'Init',
        nodeId: 'led-1',
        nodeName: 'Status LED',
        nodeTypeId: 'stdmo.led',
        controlId: 'pinId',
        slotLabel: 'LED Pin',
        slotDescription: 'Pin the LED is on',
        capability: 'digitalOutput',
        optional: false,
        pin: 4,
        pinLabel: 'GPIO4',
        pinAvailable: true,
        note: '',
        ...overrides,
    };
}

/**
 * Build an i18n service that echoes keys and renders parameters into them.
 * @returns {object} A structural i18n service.
 */
function makeI18n() {
    return {
        currentLocale: 'en',
        t: (key, params = {}) => {
            const names = Object.keys(params);
            if (names.length === 0) {
                return key;
            }
            return `${key}(${names.map((name) => `${name}=${params[name]}`).join(',')})`;
        },
        addEventListener: () => {},
        removeEventListener: () => {},
    };
}

/**
 * Build a fake collection that records writes and subscriptions.
 * @param {{ notes?: Record<string, Record<string, string>> }} [options] Seed notes.
 * @returns {object} Fake collection with emit helpers and counters.
 */
function makeCollection({ notes = {} } = {}) {
    const wiring = { version: WIRING_SCHEMA_VERSION, notes: JSON.parse(JSON.stringify(notes)) };
    const collection = new Set();
    const graph = new Set();
    const state = {
        writes: [],
        diagramWrites: [],
        onCalls: 0,
        graphCalls: 0,
        collectionUnsubscribes: 0,
        graphUnsubscribes: 0,
    };

    const fake = {
        getGraphArray: () => [],
        getTargetId: () => 'esp32-devkit',
        getTitle: () => 'Wiring Collection',
        getDiagram: () => null,
        setDiagram: (value) => {
            state.diagramWrites.push(value);
        },
        getWiring: () => JSON.parse(JSON.stringify(wiring)),
        getDeviceRuntimeId: () => 'esp32',
        setWiringNote: (graphId, nodeId, controlId, text) => {
            state.writes.push({ graphId, nodeId, controlId, text });
        },
        on: (eventName, listener) => {
            state.onCalls += 1;
            assert.equal(eventName, '*');
            collection.add(listener);
            return () => {
                if (collection.delete(listener)) {
                    state.collectionUnsubscribes += 1;
                }
            };
        },
        onGraphChange: (listener) => {
            state.graphCalls += 1;
            graph.add(listener);
            return () => {
                if (graph.delete(listener)) {
                    state.graphUnsubscribes += 1;
                }
            };
        },
        emit: (name, payloadTypeId) => {
            const event = new AppEvent(name, new AppPayload(payloadTypeId));
            for (const listener of [...collection]) {
                listener(event);
            }
        },
        emitGraph: (name) => {
            const event = new AppEvent(name, new AppPayload('NodeGraph.NodeUpdated.v1'));
            for (const listener of [...graph]) {
                listener(event);
            }
        },
        listeners: () => ({ collection: collection.size, graph: graph.size }),
    };

    return { collection: fake, state };
}

/**
 * Build one graph with one node that carries a single pin picker.
 * @param {string} capabilityKey Capability the picker lists pins for.
 * @param {unknown} [pin] Stored pin value.
 * @returns {object[]} Graphs for `getGraphArray()`.
 */
function graphsWithOnePin(capabilityKey, pin = 4) {
    return [
        {
            getId: () => 'graph-1',
            getName: () => 'Init',
            getNodes: () => [
                {
                    getId: () => 'led-1',
                    type: 'stdmo.led',
                    controlValues: { pinId: pin },
                    getDisplayName: () => 'Status LED',
                },
            ],
        },
    ];
}

/**
 * Build a node type with one pin picker.
 * @param {string} capabilityKey Capability the picker lists pins for.
 * @returns {object} A structural node type.
 */
function pinNodeType(capabilityKey) {
    return {
        controls: [
            {
                id: 'pinId',
                type: 'dropdown',
                label: 'LED Pin',
                dynamicOptions: {
                    source: TARGET_PINS_DYNAMIC_SOURCE,
                    capabilityKey,
                },
            },
        ],
    };
}

describe('CollectionWiringView', () => {
    let dom;
    let document;
    let container;
    let i18n;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        document = dom.window.document;

        global.document = document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        // The split gives each pane a channel and the sections dispatch `CustomEvent`s on it; both
        // have to come from the same document, so the pane channel uses jsdom's `EventTarget`.
        global.EventTarget = dom.window.EventTarget;

        container = document.createElement('div');
        document.body.appendChild(container);
        i18n = makeI18n();
    });

    afterEach(() => {
        container?.remove();
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        dom?.window?.close();
    });

    /**
     * Attach a view built over a fake collection.
     * @param {{ rows?: object[], skippedNodes?: number, collection?: object,
     *     workspace?: object }} [options] Inputs.
     * @returns {object} The view, the fake collection and state, and the derivation calls.
     */
    function attachView({
        rows = [makeRow()],
        skippedNodes = 0,
        collection: fakeCollection,
        workspace,
    } = {}) {
        const { collection, state } = fakeCollection ?? makeCollection();
        const deriveCalls = [];
        const view = new CollectionWiringView({
            collection,
            workspace: workspace ?? null,
            i18nService: i18n,
            derive: (args) => {
                deriveCalls.push(args);
                return { rows: rows.map((row) => ({ ...row })), skippedNodes };
            },
        });

        view.attachTo(container);
        deriveCalls.length = 0;

        return { view, collection, state, deriveCalls };
    }

    /**
     * Read the two hosts the view renders.
     *
     * The hosts now sit inside the table section's stack, so they are selected by class rather than
     * by position among the container's children; every assertion about `hosts()[0]` and `hosts()[1]`
     * still means the message host and the table host.
     * @returns {HTMLDivElement[]} The message host and the table host, in that order.
     */
    function hosts() {
        return [
            container.querySelector('.collection-wiring-view__message'),
            container.querySelector('.collection-wiring-view__host'),
        ];
    }

    /** @returns {HTMLInputElement | null} The first note field. */
    function firstNoteInput() {
        return container.querySelector('.collection-wiring-view__note-input');
    }

    it('renders one message host and one table host inside the table section', () => {
        attachView();

        assert.equal(container.children.length, 1);
        assert.equal(container.children[0].className, 'collection-wiring-view');
        assert.equal(container.querySelectorAll('.collection-wiring-view__message').length, 1);
        assert.equal(container.querySelectorAll('.collection-wiring-view__host').length, 1);
        assert.ok(hosts()[1].querySelector('table'));
    });

    it('tolerates a null collection without throwing', () => {
        const view = new CollectionWiringView({ i18nService: i18n, derive: () => ({ rows: [] }) });
        view.attachTo(container);
        view.setCollection(null);

        assert.equal(hosts()[0].hidden, false);
        assert.equal(hosts()[1].hidden, true);
    });

    it('drops every subscription of both panes on detach', () => {
        const { view, collection, state } = attachView();
        // Both panes describe the same collection: the table listens for `wiring` and the forwarded
        // graph events, the diagram pane for `diagram`, so two collection listeners are correct.
        assert.deepEqual(collection.listeners(), { collection: 2, graph: 1 });

        view.detach();

        assert.deepEqual(collection.listeners(), { collection: 0, graph: 0 });
        assert.equal(state.collectionUnsubscribes, 2);
        assert.equal(state.graphUnsubscribes, 1);
    });

    it('replaces every subscription when the collection is swapped', () => {
        const { view, collection } = attachView();
        const next = makeCollection();

        view.setCollection(next.collection);

        assert.deepEqual(collection.listeners(), { collection: 0, graph: 0 });
        assert.deepEqual(next.collection.listeners(), { collection: 2, graph: 1 });
    });

    it('labels the five columns through the i18n service', () => {
        attachView();

        const headers = Array.from(container.querySelectorAll('thead th')).map(
            (th) => th.textContent
        );
        assert.deepEqual(headers, [
            'collection.wiring.column.graph',
            'collection.wiring.column.node',
            'collection.wiring.column.pin',
            'collection.wiring.column.capability',
            'collection.wiring.column.note',
        ]);
    });

    it('renders the derived text of a row verbatim', () => {
        attachView();

        const cells = Array.from(container.querySelectorAll('tbody tr td'));
        assert.equal(cells[0].textContent, 'Init');
        assert.equal(cells[1].textContent, 'Status LED');
        assert.equal(cells[2].textContent, 'GPIO4');
        assert.equal(cells[3].textContent, 'digitalOutput');
    });

    it('shows an unset pin as muted text', () => {
        attachView({ rows: [makeRow({ pin: null, pinLabel: '', capability: 'pwm' })] });

        const pinCell = container.querySelectorAll('tbody td')[2];
        assert.equal(pinCell.textContent, 'collection.wiring.unassigned');
        assert.ok(pinCell.classList.contains('collection-wiring-view__pin--unassigned'));
    });

    it('flags an off-target pin and keeps its number', () => {
        attachView({ rows: [makeRow({ pin: 5, pinLabel: 'GPIO5', pinAvailable: false })] });

        const pinCell = container.querySelectorAll('tbody td')[2];
        assert.equal(pinCell.textContent, 'GPIO5');
        assert.ok(pinCell.classList.contains('collection-wiring-view__pin--off-target'));
        assert.equal(
            pinCell.title,
            'collection.wiring.offTargetPin(pin=5,capability=digitalOutput)'
        );
    });

    it('marks an optional capability slot', () => {
        attachView({ rows: [makeRow({ optional: true })] });

        const capabilityCell = container.querySelectorAll('tbody td')[3];
        assert.equal(capabilityCell.title, 'collection.wiring.optional');
    });

    it('builds the note field from the row ids and the stored note', () => {
        attachView({ rows: [makeRow({ note: 'bench LED' })] });

        const input = firstNoteInput();
        assert.equal(input.type, 'text');
        assert.equal(input.value, 'bench LED');
        assert.equal(input.placeholder, 'collection.wiring.notePlaceholder');
        assert.equal(input.dataset.wiringGraph, 'graph-1');
        assert.equal(input.dataset.wiringNode, 'led-1');
        assert.equal(input.dataset.wiringControl, 'pinId');
        assert.equal(input.dataset.wiringNote, 'bench LED');
        assert.equal(input.getAttribute('aria-label'), 'Init · Status LED · LED Pin');
    });

    it('writes nothing while the user types', () => {
        const { state } = attachView();
        const input = firstNoteInput();

        input.value = 'bench LED';
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

        assert.deepEqual(state.writes, []);
    });

    it('writes once, with the three ids, when the value changes', () => {
        const { state } = attachView();
        const input = firstNoteInput();

        input.value = '  bench LED  ';
        input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));

        assert.deepEqual(state.writes, [
            { graphId: 'graph-1', nodeId: 'led-1', controlId: 'pinId', text: 'bench LED' },
        ]);
        assert.equal(input.value, 'bench LED');
        assert.equal(input.dataset.wiringNote, 'bench LED');
    });

    it('writes nothing when the committed text equals the stored note', () => {
        const { state } = attachView({ rows: [makeRow({ note: 'bench LED' })] });

        firstNoteInput().dispatchEvent(new dom.window.Event('change', { bubbles: true }));

        assert.deepEqual(state.writes, []);
    });

    it('restores the stored note on Escape without writing', () => {
        const { state } = attachView({ rows: [makeRow({ note: 'bench LED' })] });
        const input = firstNoteInput();

        input.value = 'half typed';
        input.dispatchEvent(
            new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );

        assert.equal(input.value, 'bench LED');
        assert.deepEqual(state.writes, []);
    });

    it('leaves the field on Enter, which commits through change', () => {
        attachView();
        const input = firstNoteInput();
        const events = [];

        input.addEventListener('blur', () => events.push('blur'));
        input.addEventListener('change', () => events.push('change'));
        input.focus();
        input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

        assert.deepEqual(events, ['blur']);
    });

    it('re-derives on a wiring event', () => {
        const { collection, deriveCalls } = attachView();

        collection.emit('wiring', 'Collection.WiringChanged.v1');

        assert.equal(deriveCalls.length, 1);
    });

    it('re-derives on the graph events that can change a row', () => {
        const { collection, deriveCalls } = attachView();

        for (const name of ['node-added', 'node-removed', 'node-updated', 'graph-updated']) {
            collection.emitGraph(name);
        }
        collection.emit('graph', 'Collection.GraphEvent.v1');

        assert.equal(deriveCalls.length, 5);
    });

    it('ignores every other collection and graph event', () => {
        const { collection, deriveCalls } = attachView();

        collection.emit('title', 'Collection.TitleChanged.v1');
        collection.emit('metadata', 'Collection.MetadataChanged.v1');
        collection.emit('targetId', 'Collection.TargetIdChanged.v1');
        collection.emit('version', 'Collection.VersionChanged.v1');
        collection.emitGraph('viewport');

        assert.equal(deriveCalls.length, 0);
    });

    it('re-derives when the tab becomes visible and not when it hides', () => {
        const { view, deriveCalls } = attachView();

        view.applyVisibilityState(false);
        assert.equal(deriveCalls.length, 0);

        view.applyVisibilityState(true);
        assert.equal(deriveCalls.length, 1);
    });

    it('leaves the DOM alone when a refresh derives the same content', () => {
        const { collection, deriveCalls } = attachView();
        const input = firstNoteInput();

        collection.emitGraph('node-updated');

        assert.equal(deriveCalls.length, 1);
        assert.equal(firstNoteInput(), input);
    });

    it('defers a refresh while a note field has focus and flushes it once', () => {
        const { collection, deriveCalls } = attachView();
        const input = firstNoteInput();

        input.focus();
        collection.emitGraph('node-updated');
        assert.equal(deriveCalls.length, 0);
        assert.equal(firstNoteInput(), input);

        input.blur();
        hosts()[1].dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true }));
        assert.equal(deriveCalls.length, 1);

        hosts()[1].dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true }));
        assert.equal(deriveCalls.length, 1);
    });

    it('shows the empty-state message instead of the table', () => {
        attachView({ rows: [] });

        assert.equal(hosts()[0].hidden, false);
        assert.equal(hosts()[1].hidden, true);
        assert.equal(
            hosts()[0].querySelector('.message-view').textContent,
            'collection.wiring.empty'
        );
        assert.equal(hosts()[0].querySelector('.message-view').getAttribute('role'), 'status');
    });

    it('shows the table again when rows return', () => {
        const rows = [];
        const { view } = attachView({ rows });
        assert.equal(hosts()[1].hidden, true);

        rows.push(makeRow());
        view.refresh();

        assert.equal(hosts()[0].hidden, true);
        assert.equal(hosts()[1].hidden, false);
    });

    it('does not report skipped nodes as a problem', () => {
        attachView({ rows: [makeRow()], skippedNodes: 3 });

        assert.equal(hosts()[0].hidden, true);
        assert.equal(hosts()[1].hidden, false);
    });

    it('re-reads the runtime on every refresh instead of caching it', () => {
        const capabilities = ['pwm', 'digitalOutput'];
        let call = 0;
        const runtime = {
            getNodeType: () => pinNodeType(capabilities[Math.min(call, 1)]),
            getDeviceTarget: () => ({
                getPinCapability: () => ({ label: 'GPIO4' }),
                hasPinCapability: () => true,
            }),
        };
        const { collection } = makeCollection();
        collection.getGraphArray = () => graphsWithOnePin(capabilities[0]);

        const view = new CollectionWiringView({
            collection,
            workspace: {
                runtimeCollection: { getRuntime: () => runtime, getActiveRuntime: () => runtime },
            },
            i18nService: i18n,
        });
        view.attachTo(container);

        const capabilityText = () => container.querySelectorAll('tbody td')[3].textContent;
        assert.equal(capabilityText(), 'pwm');

        call = 1;
        view.refresh();

        assert.equal(capabilityText(), 'digitalOutput');
    });

    it('renders the real derivation end to end', () => {
        const { collection } = makeCollection({
            notes: { 'graph-1/led-1': { pinId: 'bench LED' } },
        });
        collection.getGraphArray = () => graphsWithOnePin('digitalOutput', 4);

        const runtime = {
            getNodeType: () => pinNodeType('digitalOutput'),
            getDeviceTarget: () => ({
                getPinCapability: () => ({ label: 'GPIO4' }),
                hasPinCapability: () => true,
            }),
        };

        const view = new CollectionWiringView({
            collection,
            workspace: {
                runtimeCollection: { getRuntime: () => runtime, getActiveRuntime: () => runtime },
            },
            i18nService: i18n,
        });
        view.attachTo(container);

        const cells = Array.from(container.querySelectorAll('tbody tr td'));
        assert.equal(cells[0].textContent, 'Init');
        assert.equal(cells[1].textContent, 'Status LED');
        assert.equal(cells[2].textContent, 'GPIO4');
        assert.equal(cells[3].textContent, 'digitalOutput');
        assert.equal(firstNoteInput().value, 'bench LED');
        assert.equal(firstNoteInput().getAttribute('aria-label'), 'Init · Status LED · LED Pin');
    });

    it('registers its stylesheet in the theme registry', () => {
        const themes = JSON.parse(
            readFileSync(path.join(htmlRoot, 'styles', 'themes.json'), 'utf8')
        );
        assert.ok(themes.styles.includes('collection-wiring-view'));

        const css = readFileSync(
            path.join(htmlRoot, 'styles', 'standard', 'collection-wiring-view.css'),
            'utf8'
        );
        assert.ok(css.trim().length > 0);
    });

    it('carries the tab height down to the split in its stylesheet', () => {
        // The root and the split host are the two elements between the tab strip's container (a block
        // of a definite height) and `.split-view`'s `height: 100%`. Without a `height: 100%` root the
        // split cannot resolve that percentage, the panes fall back to their minimum and the split's
        // own `overflow: hidden` clips the table; a renamed class in the view alone would break the
        // same way, so both halves are pinned here.
        const css = readFileSync(
            path.join(htmlRoot, 'styles', 'standard', 'collection-wiring-view.css'),
            'utf8'
        );
        const ruleBody = (selector) => {
            const start = css.indexOf(`${selector} {`);
            assert.notEqual(start, -1, `missing rule for ${selector}`);
            return css.slice(start, css.indexOf('}', start));
        };

        assert.match(ruleBody('.collection-wiring-view'), /height:\s*100%/);
        assert.match(ruleBody('.collection-wiring-view'), /display:\s*flex/);
        assert.match(ruleBody('.collection-wiring-view__split-host'), /flex:\s*1 1 auto/);
        assert.match(ruleBody('.collection-wiring-view__split-host'), /min-height:\s*0/);
    });

    it('mounts one vertical split with two collapsible sections', () => {
        attachView();

        const root = container.querySelector('.collection-wiring-view');
        assert.ok(root);
        const splitHost = root.querySelector('.collection-wiring-view__split-host');
        assert.ok(splitHost);
        const split = splitHost.querySelector('.split-view');
        assert.ok(split);
        assert.equal(split.style.flexDirection, 'column');

        const sections = Array.from(split.querySelectorAll('.collapsible-view'));
        assert.equal(sections.length, 2);
        assert.equal(sections[0].querySelector('.collapsible-view__header').textContent.includes(
            'collection.wiring.tabTitle'
        ), true);
        assert.equal(sections[1].querySelector('.collapsible-view__header').textContent.includes(
            'collection.wiring.diagram.title'
        ), true);
    });

    it('keeps the table section content-sized so it can measure the table', () => {
        // `sizeToContent` measures the section's content root, so that root must report the table's own
        // height. A filling stack reports the height the pane happens to have, which is exactly the
        // number the section is trying to derive.
        attachView();

        const section = container.querySelectorAll('.collapsible-view')[0];
        const stack = section.querySelector('.stack-view');
        assert.ok(stack);
        assert.equal(stack.classList.contains('stack-view--fill'), false);
        assert.ok(stack.querySelector('.collection-wiring-view__host table'));
    });

    it('keeps a minimal height for the table section while it is expanded', () => {
        // A `sizeToContent` section publishes the header height as its minimum, so a pane can shrink to
        // its header and show the title and nothing else: unfolded, squeezed by the diagram, unfolded
        // again. The table section raises that minimum to the tab's pane minimum instead.
        attachView();

        const section = container.querySelectorAll('.collapsible-view')[0];
        const pane = section.closest('.split-view__pane');
        assert.ok(pane, 'the table section is a split pane');
        const header = section.querySelector('.collapsible-view__header');
        const clickHeader = () =>
            header.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

        clickHeader(); // collapse: the pane is fixed to its 28px header
        assert.equal(pane.style.minHeight, '28px');

        clickHeader(); // expand: the floor replaces the header height
        assert.equal(pane.style.minHeight, '120px');
    });

    it('collapses the table section without unmounting the diagram section', () => {
        attachView();

        const sections = container.querySelectorAll('.collapsible-view');
        sections[0].querySelector('.collapsible-view__header').dispatchEvent(
            new dom.window.MouseEvent('click', { bubbles: true })
        );

        assert.ok(container.querySelector('.collection-diagram-view__canvas'));
        assert.equal(firstNoteInput()?.offsetParent, null);
    });

    it('does not re-derive the table when the diagram changes', () => {
        const { collection, deriveCalls } = attachView();

        collection.emit('diagram', 'Collection.DiagramChanged.v1');

        assert.equal(deriveCalls.length, 0);
    });

    it('hands a swapped collection to the diagram pane', () => {
        const { view } = attachView();
        const next = makeCollection();
        const reads = [];
        const getDiagram = next.collection.getDiagram;
        next.collection.getDiagram = () => {
            reads.push(Date.now());
            return getDiagram();
        };

        assert.equal(reads.length, 0);
        view.setCollection(next.collection);
        assert.ok(reads.length >= 1);
    });

    it('refreshes the diagram pane when the tab becomes visible', () => {
        const { view, collection } = attachView();
        let reads = 0;
        const getDiagram = collection.getDiagram;
        collection.getDiagram = () => {
            reads += 1;
            return getDiagram();
        };

        view.applyVisibilityState(false);
        assert.equal(reads, 0);

        view.applyVisibilityState(true);
        assert.ok(reads >= 1);
    });

    it('leaves no subscription on either pane after detach', () => {
        const { view, collection } = attachView();

        view.detach();

        assert.deepEqual(collection.listeners(), { collection: 0, graph: 0 });
        assert.equal(container.querySelector('.collection-diagram-view__canvas'), null);
    });
});
