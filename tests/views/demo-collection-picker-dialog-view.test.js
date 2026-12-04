// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

// DemoCollectionPickerDialogView: the shelf table, the filter, the sortable headers, the greyed
// rows the runtime cannot host, and the selection the workspace reads after a confirm. The dialog
// is presentational, so the fixture is the row shape `Workspace.listDemoCollections()` returns:
// the demo's own title, tags and author, plus the catalogue's starter flag and the verdict.

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import {
    DemoCollectionPickerDialogView,
    formatDemoIssues,
} from '../../src/micro_otter/nodes/html/js/views/demo-collection-picker-dialog-view.js';

const TRANSLATIONS = {
    'demo.picker.title': 'Demo Collections',
    'demo.picker.confirm': 'Insert Demo',
    'demo.picker.cancel': 'Cancel',
    'demo.picker.search': 'Filter demos',
    'demo.picker.empty': 'No demo is installed in this build.',
    'demo.picker.noMatch': 'No demo matches the filter.',
    'demo.picker.selectAria': 'Select {{title}}',
    'demo.picker.column.title': 'Title',
    'demo.picker.column.tags': 'Tags',
    'demo.picker.column.author': 'Author',
    'demo.picker.column.status': 'Status',
    'demo.issue.runtime-missing': "Requires the runtime '{{detail}}'",
    'demo.issue.target-missing': "Requires the target '{{detail}}'",
    'demo.issue.node-type-missing': 'Unknown node types: {{types}}',
    'demo.issue.document-invalid': 'The demo file cannot be read ({{detail}})',
};

/**
 * Translator double over the shipped `demo.*` keys.
 * @param {string} key - Locale key.
 * @param {object} [params] - Interpolation values.
 * @returns {string} The translated text, or the key when the fake has no entry.
 */
function translate(key, params = {}) {
    const template = TRANSLATIONS[key];
    if (typeof template !== 'string') {
        return key;
    }
    return template.replace(/\{\{(\w+)\}\}/g, (match, name) =>
        name in params ? String(params[name]) : match
    );
}

const listeners = new Set();

const i18nService = {
    currentLocale: 'en',
    t: translate,
    addEventListener: (type, handler) => {
        if (type === 'languagechange') {
            listeners.add(handler);
        }
    },
    removeEventListener: (type, handler) => {
        if (type === 'languagechange') {
            listeners.delete(handler);
        }
    },
};

/**
 * One shelf row.
 * @param {object} options - Row fields.
 * @param {string} options.file - Demo file name.
 * @param {string} options.title - The demo's own title.
 * @param {string[]} [options.tags] - The demo's own tags, as written.
 * @param {string} [options.author] - The demo's own author.
 * @param {object[]} [options.issues] - Compatibility issues.
 * @param {boolean} [options.starter] - Whether the catalogue names it the starter.
 * @returns {object} A `DemoCollectionListItem`-shaped row.
 */
function item({
    file,
    title,
    tags = [],
    author = 'Micro-Otter project',
    issues = [],
    starter = false,
}) {
    return {
        file,
        title,
        tags,
        attribution: {
            author,
            licence: 'GPL-3.0-only',
            licenceUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
        },
        starter,
        issues,
    };
}

/** The three-demo shelf: catalogue order deliberately differs from title order. */
function shelfItems() {
    return [
        item({
            file: 'zeta.json',
            title: 'Zeta Lamp',
            tags: ['led'],
            author: 'Ada Lovelace',
        }),
        item({
            file: 'paper-lantern.json',
            title: 'Paper Lantern',
            tags: ['led', 'sensor'],
            starter: true,
        }),
        item({
            file: 'weather-board.json',
            title: 'Weather Board',
            tags: ['display'],
            author: 'Zed Smith',
        }),
    ];
}

describe('formatDemoIssues', () => {
    it('translates every issue code into one sentence', () => {
        assert.equal(
            formatDemoIssues(
                [
                    {
                        code: 'node-type-missing',
                        detail: 'weather.station',
                        nodeTypes: ['weather.station'],
                    },
                ],
                translate
            ),
            'Unknown node types: weather.station'
        );
        assert.equal(
            formatDemoIssues([{ code: 'runtime-missing', detail: 'general' }], translate),
            "Requires the runtime 'general'"
        );
        assert.equal(
            formatDemoIssues([{ code: 'target-missing', detail: 'esp32' }], translate),
            "Requires the target 'esp32'"
        );
        assert.equal(
            formatDemoIssues([{ code: 'document-invalid', detail: 'graph #0 has no id' }], translate),
            'The demo file cannot be read (graph #0 has no id)'
        );
    });

    it('returns an empty string for an insertable demo', () => {
        assert.equal(formatDemoIssues([], translate), '');
        assert.equal(formatDemoIssues(undefined, translate), '');
    });
});

describe('DemoCollectionPickerDialogView', () => {
    let dom;
    let container;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { url: 'http://localhost' });
        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;
        global.EventTarget = dom.window.EventTarget;

        container = dom.window.document.createElement('div');
        dom.window.document.body.appendChild(container);
    });

    afterEach(() => {
        listeners.clear();
        container?.remove();
        delete global.window;
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        delete global.EventTarget;
        dom?.window?.close();
    });

    /**
     * Attach a picker with the given shelf.
     * @param {object[]} [items] - Shelf rows; the three-demo shelf by default.
     * @returns {DemoCollectionPickerDialogView} The attached dialog.
     */
    function createDialog(items = shelfItems()) {
        const dialog = new DemoCollectionPickerDialogView({ items, i18nService });
        dialog.attachTo(container);
        return dialog;
    }

    /** Rendered data rows. */
    function rows() {
        return Array.from(container.querySelectorAll('tbody tr'));
    }

    /** Title column of every rendered row, in render order. */
    function rowTitles() {
        return rows().map((row) => row.querySelectorAll('td')[1].textContent);
    }

    /**
     * Text of a row's Status cell.
     * @param {Element} row - Rendered table row.
     * @returns {string} The Status cell text.
     */
    function statusOf(row) {
        return row.querySelectorAll('td')[4].textContent;
    }

    /** The confirm button of the dialog footer. */
    function confirmButton() {
        return container.querySelector('.modal-dialog__btn--primary');
    }

    /** The filter input. */
    function searchInput() {
        return container.querySelector('.demo-picker__search-input');
    }

    /**
     * Sortable header button of one column key.
     * @param {string} key - Column sort key.
     * @returns {HTMLButtonElement | null} The header button, if rendered.
     */
    function headerButton(key) {
        return container.querySelector(`button[data-sort-key="${key}"]`);
    }

    /** The empty-state message element. */
    function message() {
        return container.querySelector('.demo-picker .message-view');
    }


    it('renders the shelf inside the container it was attached to', () => {
        createDialog();

        const modal = container.querySelector('.modal-dialog');
        assert.ok(modal, 'the modal renders');
        assert.equal(modal.parentElement, container, 'it is not attached to document.body');
        assert.equal(container.querySelectorAll('.modal-dialog').length, 1);
        assert.equal(container.querySelector('.modal-dialog__title').textContent, 'Demo Collections');
    });

    it('lists every demo with its own tags and author, sorted by title', () => {
        createDialog();

        assert.deepEqual(rowTitles(), ['Paper Lantern', 'Weather Board', 'Zeta Lamp']);

        const lanternCells = rows()[0].querySelectorAll('td');
        assert.equal(lanternCells[2].textContent, 'led, sensor');
        assert.equal(lanternCells[3].textContent, 'Micro-Otter project');

        const weatherCells = rows()[1].querySelectorAll('td');
        assert.equal(weatherCells[2].textContent, 'display');
        assert.equal(weatherCells[3].textContent, 'Zed Smith');
    });

    it('shows a tag the way the demo author wrote it', () => {
        const items = shelfItems();
        items[0].tags = ['MQTT Broker', 'led'];
        createDialog(items);

        const cells = rows()
            .find((row) => row.textContent.includes('Zeta Lamp'))
            .querySelectorAll('td');
        assert.equal(cells[2].textContent, 'MQTT Broker, led', 'no tag table, no translation key');
    });

    it('filters as the user types and reports the two empty states', () => {
        createDialog();
        const input = searchInput();

        input.value = 'display';
        input.dispatchEvent(new dom.window.Event('input'));
        assert.deepEqual(rowTitles(), ['Weather Board'], 'a tag is filterable');

        input.value = 'zzz';
        input.dispatchEvent(new dom.window.Event('input'));
        assert.deepEqual(rowTitles(), []);
        assert.equal(message().textContent, 'No demo matches the filter.');
        assert.equal(message().hidden, false);

        input.value = '';
        input.dispatchEvent(new dom.window.Event('input'));
        assert.deepEqual(rowTitles(), ['Paper Lantern', 'Weather Board', 'Zeta Lamp']);
        assert.equal(message().hidden, true);
    });

    it('shows the empty-catalogue state with a disabled confirm button', () => {
        createDialog([]);

        assert.deepEqual(rowTitles(), []);
        assert.equal(message().textContent, 'No demo is installed in this build.');
        assert.equal(message().hidden, false);
        assert.equal(confirmButton().disabled, true);
    });

    it('re-sorts from the headers it reports, never on its own', () => {
        createDialog();

        headerButton('title').click();
        assert.deepEqual(
            rowTitles(),
            ['Zeta Lamp', 'Weather Board', 'Paper Lantern'],
            'the active Title column flips to descending'
        );

        headerButton('author').click();
        assert.deepEqual(
            rowTitles(),
            ['Zeta Lamp', 'Paper Lantern', 'Weather Board'],
            'Author starts ascending: Ada, Micro-Otter project, Zed'
        );

        headerButton('tags').click();
        assert.deepEqual(
            rowTitles(),
            ['Weather Board', 'Zeta Lamp', 'Paper Lantern'],
            'Tags starts ascending: display first, then both led rows in catalogue order'
        );
    });


    it('greys out a demo the runtime cannot host and never selects it', () => {
        const items = shelfItems();
        items[1].issues = [
            {
                code: 'node-type-missing',
                detail: 'weather.station',
                nodeTypes: ['weather.station'],
            },
        ];
        createDialog(items);

        const blockedRow = rows().find((row) => row.textContent.includes('Paper Lantern'));
        assert.ok(blockedRow.classList.contains('demo-picker__row--disabled'));
        assert.equal(statusOf(blockedRow), 'Unknown node types: weather.station');

        const radio = blockedRow.querySelector('input[type="radio"]');
        assert.equal(radio.disabled, true);

        radio.checked = true;
        radio.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
        assert.equal(confirmButton().disabled, true, 'a blocked row cannot enable confirm');
    });

    it('enables the confirm button on the first selectable choice and reports its file', () => {
        const dialog = createDialog();
        const confirmPayloads = [];
        dialog.on('confirm', (event) => confirmPayloads.push(event.detail));

        assert.equal(confirmButton().disabled, true);

        const radio = rows()
            .find((row) => row.textContent.includes('Paper Lantern'))
            .querySelector('input[type="radio"]');
        radio.checked = true;
        radio.dispatchEvent(new dom.window.Event('change', { bubbles: true }));

        assert.equal(dialog.getSelectedDemoFile(), 'paper-lantern.json');
        assert.equal(confirmButton().disabled, false);

        confirmButton().click();
        assert.equal(confirmPayloads.length, 1);
        assert.equal(confirmPayloads[0].demoFile, 'paper-lantern.json');
    });

    it('ignores a programmatic confirm while nothing is selected', () => {
        const dialog = createDialog();
        const confirmPayloads = [];
        dialog.on('confirm', (event) => confirmPayloads.push(event.detail));

        dialog.confirm();

        assert.equal(confirmPayloads.length, 0);
        assert.equal(dialog.getSelectedDemoFile(), null);
    });
});

