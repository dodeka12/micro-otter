// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { DataTableView } from '../../src/micro_otter/nodes/html/js/views/data-table-view.js';

describe('DataTableView', () => {
    let dom;
    let document;
    let container;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        document = dom.window.document;

        global.document = document;
        global.HTMLElement = dom.window.HTMLElement;
        global.CustomEvent = dom.window.CustomEvent;

        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        container?.remove();
        delete global.document;
        delete global.HTMLElement;
        delete global.CustomEvent;
        dom?.window?.close();
    });

    it('renders key/value rows without a header', () => {
        const view = new DataTableView({
            columns: [{ label: '' }, { label: '' }],
            rows: [
                { cells: [{ text: 'Name' }, { text: 'Alice' }] },
                { cells: [{ text: 'Age' }, { text: 42 }] },
            ],
        });
        view.attachTo(container);

        assert.equal(container.querySelector('thead'), null);

        const rows = container.querySelectorAll('tbody tr');
        assert.equal(rows.length, 2);

        const firstCell = rows[0].querySelector('td');
        assert.equal(firstCell.textContent, 'Name');
        assert.ok(firstCell.classList.contains('data-table-view__cell--label'));
        assert.equal(rows[1].querySelectorAll('td')[1].textContent, '42');
    });

    it('renders a header when columns have labels', () => {
        const view = new DataTableView({
            columns: [{ label: 'Package' }, { label: 'Version' }],
            rows: [{ cells: [{ text: 'core' }, { text: '1.0.0' }] }],
        });
        view.attachTo(container);

        const thead = container.querySelector('thead');
        assert.ok(thead);

        const headers = Array.from(thead.querySelectorAll('th')).map((th) => th.textContent);
        assert.deepEqual(headers, ['Package', 'Version']);
    });

    it('resolves record-based rows by column key', () => {
        const view = new DataTableView({
            columns: [{ key: 'name', label: 'Name' }, { key: 'version', label: 'Version' }],
            rows: [{ record: { name: 'webview', version: '1.2.0' } }],
        });
        view.attachTo(container);

        const cells = Array.from(container.querySelectorAll('tbody tr td')).map(
            (td) => td.textContent
        );
        assert.deepEqual(cells, ['webview', '1.2.0']);
    });

    it('applies dense, striped and caption options', () => {
        const view = new DataTableView({
            caption: 'Summary',
            columns: [{ label: '' }, { label: '' }],
            rows: [{ cells: [{ text: 'A' }, { text: 'B' }] }],
            striped: true,
        });
        view.attachTo(container);

        const table = container.querySelector('table');
        assert.ok(table.classList.contains('data-table-view'));
        assert.ok(table.classList.contains('data-table-view--dense'));
        assert.ok(table.classList.contains('data-table-view--striped'));
        assert.equal(table.querySelector('caption').textContent, 'Summary');
    });

    describe('sortable headers', () => {
        /** Columns of the sortable fixture: a title, a year and a plain status column. */
        function sortableColumns() {
            return [
                { key: 'title', label: 'Title', sortable: true },
                { key: 'year', label: 'Year', sortable: true },
                { key: 'status', label: 'Status' },
            ];
        }

        /**
         * Build a sortable table.
         * @param {object} [options] - Sort state and callback overrides.
         * @returns {DataTableView} The attached view.
         */
        function createSortable({ sortKey = 'title', sortDirection = 'asc', onSortChange = null } = {}) {
            const view = new DataTableView({
                columns: sortableColumns(),
                rows: [
                    { cells: [{ text: 'Beta' }, { text: 2 }, { text: 'ok' }] },
                    { cells: [{ text: 'Alpha' }, { text: 1 }, { text: 'ok' }] },
                ],
                sortKey,
                sortDirection,
                onSortChange,
            });
            view.attachTo(container);
            return view;
        }

        /** Header cell of one column key. */
        function header(key) {
            return container.querySelector(`th[aria-sort] button[data-sort-key="${key}"]`)?.parentElement;
        }

        it('reports sort requests and flips the active direction', () => {
            const requests = [];
            createSortable({ onSortChange: (sort) => requests.push(sort) });

            header('title').querySelector('button').click();
            header('title').querySelector('button').click();
            header('year').querySelector('button').click();

            assert.deepEqual(requests, [
                { key: 'title', direction: 'desc' },
                { key: 'title', direction: 'asc' },
                { key: 'year', direction: 'asc' },
            ]);
        });

        it('marks the active column and shows the direction in its arrow', () => {
            createSortable({ sortKey: 'title', sortDirection: 'asc' });

            assert.equal(header('title').getAttribute('aria-sort'), 'ascending');
            assert.equal(header('year').getAttribute('aria-sort'), 'none');
            assert.equal(
                container.querySelector('button[data-sort-key="status"]'),
                null,
                'a plain column keeps the plain th markup'
            );

            const ascendingArrow = header('title').querySelector('.data-table-view__sort-arrow')
                .textContent;

            createSortable({ sortKey: 'title', sortDirection: 'desc' });
            const descendingArrow = header('title').querySelector('.data-table-view__sort-arrow')
                .textContent;

            assert.notEqual(ascendingArrow, descendingArrow);
        });

        it('keeps the existing header markup when no column is sortable', () => {
            const view = new DataTableView({
                columns: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }],
                rows: [{ cells: [{ text: '1' }, { text: '2' }] }],
            });
            view.attachTo(container);

            assert.equal(container.querySelector('button.data-table-view__sort'), null);
            assert.deepEqual(
                Array.from(container.querySelectorAll('thead th')).map((th) => [
                    th.getAttribute('aria-sort'),
                    th.textContent,
                ]),
                [
                    [null, 'A'],
                    [null, 'B'],
                ]
            );
        });

        it('never reorders or mutates the rows it was given', () => {
            const rows = [
                { cells: [{ text: 'Beta' }, { text: 2 }, { text: 'ok' }] },
                { cells: [{ text: 'Alpha' }, { text: 1 }, { text: 'ok' }] },
            ];
            const view = new DataTableView({
                columns: sortableColumns(),
                rows,
                sortKey: 'title',
                sortDirection: 'asc',
            });
            view.attachTo(container);

            header('title').querySelector('button').click();

            assert.deepEqual(view.rows, rows);
            assert.equal(view.rows[0].cells[0].text, 'Beta');
            assert.deepEqual(
                Array.from(container.querySelectorAll('tbody tr td:first-child')).map(
                    (td) => td.textContent
                ),
                ['Beta', 'Alpha']
            );
        });
    });
});
