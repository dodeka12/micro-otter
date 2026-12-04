import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { AppEvent, AppPayload } from '../../../src/micro_otter/nodes/html/js/core/app-event.js';

import { CollectionSettingsView } from '../../../src/micro_otter/nodes/html/js/views/collection-settings-view.js';

class MockCollectionPayload extends AppPayload {
    constructor(payloadTypeId, detail = {}) {
        super(payloadTypeId);
        Object.assign(this, detail);
    }
}

class MockCollectionManagerPayload extends AppPayload {
    constructor(payloadTypeId, detail = {}) {
        super(payloadTypeId);
        Object.assign(this, detail);
    }
}

class MockCollection {
    constructor({
        id = 'col-1',
        title = 'Collection One',
        runtimeId = 'general',
        targetId = 'esp32',
        version = '1.2.3',
        webAssetGenerationMode = 'compressed',
        metadata = null,
        verifiedRun = null,
        nodeTypeIds = ['core.blink'],
    } = {}) {
        this._id = id;
        this._title = title;
        this._runtimeId = runtimeId;
        this._targetId = targetId;
        this._version = version;
        this._webAssetGenerationMode = webAssetGenerationMode === 'plain' ? 'plain' : 'compressed';
        this._nodeTypeIds = [...nodeTypeIds];
        this._verifiedRun = this._copyVerifiedRun(verifiedRun);
        this._metadata = {
            description: '',
            tags: [],
            author: '',
            licence: '',
            licenceUrl: '',
            source: '',
        };
        if (metadata) {
            this._metadata = this._normalizeMetadata({ ...this._metadata, ...metadata });
        }
        this._listeners = new Set();
    }

    onChange(listener) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    on(eventName, listener) {
        if (eventName !== '*') {
            throw new Error('MockCollection only supports wildcard listeners in tests');
        }
        return this.onChange(listener);
    }

    _emit(name, payloadTypeId, detail = {}) {
        const event = new AppEvent(
            name,
            new MockCollectionPayload(payloadTypeId, {
                collectionId: this._id,
                ...detail,
            })
        );
        for (const listener of this._listeners) {
            listener(event);
        }
    }

    getId() {
        return this._id;
    }

    getTitle() {
        return this._title;
    }

    setTitle(title) {
        this._title = title;
        this._emit('title', 'Collection.TitleChanged.v1', { title });
    }

    getDeviceRuntimeId() {
        return this._runtimeId;
    }

    setDeviceRuntimeId(runtimeId) {
        this._runtimeId = runtimeId;
    }

    getTargetId() {
        return this._targetId;
    }

    setTargetId(targetId) {
        this._targetId = targetId;
        this._emit('targetId', 'Collection.TargetIdChanged.v1', { targetId });
    }

    getVersionString() {
        return this._version;
    }

    getWebAssetGenerationMode() {
        return this._webAssetGenerationMode;
    }

    setWebAssetGenerationMode(mode) {
        this._webAssetGenerationMode = mode === 'plain' ? 'plain' : 'compressed';
        this._emit('webAssetGenerationMode', 'Collection.WebAssetGenerationModeChanged.v1', {
            webAssetGenerationMode: this._webAssetGenerationMode,
        });
    }

    setVersionString(version) {
        this._version = version;
        this._emit('version', 'Collection.VersionChanged.v1', { version });
    }

    getMetadata() {
        return { ...this._metadata, tags: [...this._metadata.tags] };
    }

    /**
     * Report the active collection's graphs to the verified-run reader.
     * @returns {Array<object>} One graph whose nodes answer `getType()`.
     */
    getGraphArray() {
        return [
            {
                getNodes: () => this._nodeTypeIds.map((typeId) => ({ getType: () => typeId })),
            },
        ];
    }

    /**
     * Read the stored verified-run record as a copy.
     * @returns {object | null} The record, or null.
     */
    getVerifiedRun() {
        return this._copyVerifiedRun(this._verifiedRun);
    }

    /**
     * Store a verified-run record, emitting only when it differs from the stored one.
     * @param {object | null} record The record to store, or null to clear it.
     */
    setVerifiedRun(record) {
        const next = this._copyVerifiedRun(record);
        if (this._isSameVerifiedRun(next)) {
            return;
        }
        this._verifiedRun = next;
        this._emit('verifiedRun', 'Collection.VerifiedRunChanged.v1', {
            verifiedRun: this._copyVerifiedRun(next),
        });
    }

    /**
     * Copy a record and its package list.
     * @param {object | null} record The record to copy.
     * @returns {object | null} The copy.
     */
    _copyVerifiedRun(record) {
        if (!record) {
            return null;
        }
        return {
            ...record,
            packages: (record.packages || []).map((entry) => ({ ...entry })),
        };
    }

    /**
     * Whether a record equals the stored one.
     * @param {object | null} record The record to compare.
     * @returns {boolean} True when both carry the same fields and packages.
     */
    _isSameVerifiedRun(record) {
        if (!record || !this._verifiedRun) {
            return record === this._verifiedRun;
        }
        return JSON.stringify(record) === JSON.stringify(this._verifiedRun);
    }

    setMetadata(patch) {
        const merged = { ...this._metadata, ...(patch || {}) };
        const metadata = this._normalizeMetadata(merged);
        if (this._isSameMetadata(metadata)) {
            return;
        }
        this._metadata = metadata;
        this._emit('metadata', 'Collection.MetadataChanged.v1', {
            metadata: { ...metadata, tags: [...metadata.tags] },
        });
    }

    _normalizeMetadata(value) {
        return {
            description: this._normalizeText(value.description),
            tags: this._normalizeTags(value.tags),
            author: this._normalizeText(value.author),
            licence: this._normalizeText(value.licence),
            licenceUrl: this._normalizeLicenceUrl(value.licenceUrl),
            source: this._normalizeText(value.source),
        };
    }

    _normalizeText(value) {
        return typeof value === 'string' ? value.trim() : '';
    }

    _normalizeTags(value) {
        if (!Array.isArray(value)) {
            return [];
        }
        const seen = new Set();
        const tags = [];
        for (const tag of value) {
            const text = this._normalizeText(tag);
            const key = text.toLowerCase();
            if (!text || seen.has(key)) {
                continue;
            }
            seen.add(key);
            tags.push(text);
        }
        return tags;
    }

    _normalizeLicenceUrl(value) {
        const text = this._normalizeText(value);
        return /^https?:\/\//i.test(text) ? text : '';
    }

    _isSameMetadata(metadata) {
        return (
            metadata.description === this._metadata.description &&
            metadata.author === this._metadata.author &&
            metadata.licence === this._metadata.licence &&
            metadata.licenceUrl === this._metadata.licenceUrl &&
            metadata.source === this._metadata.source &&
            metadata.tags.length === this._metadata.tags.length &&
            metadata.tags.every((tag, index) => tag === this._metadata.tags[index])
        );
    }
}

class MockCollectionManager {
    constructor({
        runtimes = [
            { id: 'general', name: 'General Runtime' },
            { id: 'advanced', name: 'Advanced Runtime' },
        ],
        targetsByRuntime = {
            general: [
                { id: 'esp32', name: 'ESP32' },
                { id: 'pico', name: 'Raspberry Pi Pico' },
            ],
            advanced: [{ id: 'esp32s3', name: 'ESP32-S3' }],
        },
        deviceRuntime = { nodePackages: [{ id: 'core', version: '0.46.5', requiredPackages: [] }] },
    } = {}) {
        this._activeCollection = null;
        this._listeners = new Set();
        this._runtimes = runtimes;
        this._targetsByRuntime = targetsByRuntime;
        this._deviceRuntime = deviceRuntime;
    }

    onChange(listener) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    on(eventName, listener) {
        if (eventName !== '*') {
            throw new Error('MockCollectionManager only supports wildcard listeners in tests');
        }
        return this.onChange(listener);
    }

    _emit(name, payloadTypeId, detail = {}) {
        const event = new AppEvent(name, new MockCollectionManagerPayload(payloadTypeId, detail));
        for (const listener of this._listeners) {
            listener(event);
        }
    }

    getActiveCollection() {
        return this._activeCollection;
    }

    setActiveCollection(collection) {
        this._activeCollection = collection;
        this._emit('activeCollectionChanged', 'CollectionManager.ActiveCollectionChanged.v1', {
            collectionId: collection ? collection.getId() : null,
        });
    }

    listAvailableRuntimes() {
        return this._runtimes;
    }

    listTargetsForRuntime(runtimeId) {
        return this._targetsByRuntime[runtimeId] || [];
    }

    /**
     * Report the runtime the panel would record against.
     * @returns {{ nodePackages?: Array<object> } | null} The runtime, or null while loading.
     */
    getDeviceRuntimeForCollection() {
        return this._deviceRuntime;
    }

    /**
     * Replace the runtime the panel sees.
     * @param {{ nodePackages?: Array<object> } | null} runtime The runtime, or null.
     */
    setDeviceRuntime(runtime) {
        this._deviceRuntime = runtime;
    }
}

class MockI18nService {
    constructor() {
        this._listeners = new Map();
        this._translations = {
            'settings.collection.title': 'Collection Settings',
            'settings.collection.name.label': 'Collection Name',
            'settings.collection.runtime.label': 'Runtime',
            'settings.collection.runtime.description': 'Select runtime.',
            'settings.collection.target.label': 'Target Device',
            'settings.collection.target.description': 'Select target.',
            'settings.collection.webAssetGenerationMode.label': 'Web Asset Format',
            'settings.collection.webAssetGenerationMode.compressed': 'Compressed (.gz)',
            'settings.collection.webAssetGenerationMode.plain': 'Plain text',
            'settings.collection.version.label': 'Collection Version',
            'settings.collection.metadata.description.label': 'Description',
            'settings.collection.metadata.tags.label': 'Tags',
            'settings.collection.metadata.author.label': 'Author',
            'settings.collection.metadata.licence.label': 'Licence',
            'settings.collection.metadata.licenceUrl.label': 'Licence URL',
            'settings.collection.metadata.source.label': 'Source',
            'settings.collection.verifiedRun.label': 'Verified Run',
            'settings.collection.verifiedRun.empty': 'No successful run recorded yet.',
            'settings.collection.verifiedRun.summary':
                'Recorded with app {{appVersion}} for collection version {{collectionVersion}}, covering {{count}} packages.',
            'settings.collection.verifiedRun.target': 'Runtime {{runtime}}, target {{target}}',
            'settings.collection.verifiedRun.hint':
                'You confirm the run: the app records these versions but cannot check the device.',
            'settings.collection.verifiedRun.stale':
                'The collection has changed since this run was recorded.',
            'settings.collection.verifiedRun.noPackages': 'No packages recorded.',
            'settings.collection.verifiedRun.record': 'Record successful run',
            'settings.collection.verifiedRun.remove': 'Remove record',
            'settings.collection.verifiedRun.needsRuntime':
                'The device runtime is still loading.',
            'settings.collection.verifiedRun.unknown': 'Unknown',
        };
    }

    addEventListener(type, listener) {
        if (!this._listeners.has(type)) {
            this._listeners.set(type, new Set());
        }
        this._listeners.get(type).add(listener);
    }

    removeEventListener(type, listener) {
        this._listeners.get(type)?.delete(listener);
    }

    t(key, params = {}) {
        const value = this._translations[key] || key;
        return String(value).replace(/\{\{(\w+)\}\}/g, (match, name) =>
            Object.hasOwn(params, name) ? String(params[name]) : match
        );
    }
}

describe('CollectionSettingsView', () => {
    let dom;
    let container;
    let collectionManager;
    let i18nService;
    let collection;

    beforeEach(() => {
        dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
            url: 'http://localhost',
        });

        global.window = dom.window;
        global.document = dom.window.document;
        global.HTMLElement = dom.window.HTMLElement;
        global.EventTarget = dom.window.EventTarget;
        global.CustomEvent = dom.window.CustomEvent;
        global.ResizeObserver = class ResizeObserver {
            observe() {}
            unobserve() {}
            disconnect() {}
        };

        // `resolveAppVersion()` reads the injected version, so the panel records a stable string
        // without a network round trip.
        globalThis.__MICRO_OTTER_APP_VERSION__ = '9.9.9-test';

        container = document.createElement('div');
        document.body.appendChild(container);

        collectionManager = new MockCollectionManager();
        i18nService = new MockI18nService();
        collection = new MockCollection();
        collectionManager.setActiveCollection(collection);
    });

    afterEach(() => {
        global.window = undefined;
        global.document = undefined;
        global.HTMLElement = undefined;
        global.EventTarget = undefined;
        global.CustomEvent = undefined;
        global.ResizeObserver = undefined;
        delete globalThis.__MICRO_OTTER_APP_VERSION__;
        dom.window.close();
    });

    it('requires a collectionManager instance', () => {
        assert.throws(() => new CollectionSettingsView(), /collectionManager instance/);
    });

    it('renders collection controls with current values', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const nameInput = container.querySelector('.view-collection-settings__input');
        const selects = container.querySelectorAll('.view-collection-settings__select');
        const version = container.querySelector('.view-collection-settings__readonly');

        assert.equal(nameInput.value, 'Collection One');
        assert.equal(selects[0].value, 'general');
        assert.equal(selects[1].value, 'esp32');
        assert.equal(selects[2].value, 'compressed');
        assert.equal(version.textContent, '1.2.3');
    });

    it('updates collection title when name changes', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const nameInput = container.querySelector('.view-collection-settings__input');
        nameInput.value = 'Renamed Collection';
        nameInput.dispatchEvent(new window.Event('change', { bubbles: true }));

        assert.equal(collection.getTitle(), 'Renamed Collection');
    });

    it('updates runtime and target when runtime changes', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const runtimeSelect = container.querySelectorAll('.view-collection-settings__select')[0];
        runtimeSelect.value = 'advanced';
        runtimeSelect.dispatchEvent(new window.Event('change', { bubbles: true }));

        const targetSelect = container.querySelectorAll('.view-collection-settings__select')[1];
        assert.equal(collection.getDeviceRuntimeId(), 'advanced');
        assert.equal(collection.getTargetId(), 'esp32s3');
        assert.equal(targetSelect.value, 'esp32s3');
    });

    it('updates collection target when target changes', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const targetSelect = container.querySelectorAll('.view-collection-settings__select')[1];
        targetSelect.value = 'pico';
        targetSelect.dispatchEvent(new window.Event('change', { bubbles: true }));

        assert.equal(collection.getTargetId(), 'pico');
    });

    it('updates collection web asset mode when dropdown changes', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const modeSelect = container.querySelectorAll('.view-collection-settings__select')[2];
        modeSelect.value = 'plain';
        modeSelect.dispatchEvent(new window.Event('change', { bubbles: true }));

        assert.equal(collection.getWebAssetGenerationMode(), 'plain');
    });

    it('switches to active collection changes from manager', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const nextCollection = new MockCollection({
            id: 'col-2',
            title: 'Collection Two',
            runtimeId: 'advanced',
            targetId: 'esp32s3',
            version: '2.0.0',
            webAssetGenerationMode: 'plain',
        });

        collectionManager.setActiveCollection(nextCollection);

        const nameInput = container.querySelector('.view-collection-settings__input');
        const selects = container.querySelectorAll('.view-collection-settings__select');
        const version = container.querySelector('.view-collection-settings__readonly');

        assert.equal(nameInput.value, 'Collection Two');
        assert.equal(selects[0].value, 'advanced');
        assert.equal(selects[1].value, 'esp32s3');
        assert.equal(selects[2].value, 'plain');
        assert.equal(version.textContent, '2.0.0');
    });

    /**
     * Find the settings row that owns a metadata label.
     * @param {string} labelText The rendered label text.
     * @returns {HTMLElement | null} The row group, or null when no row carries that label.
     */
    function metadataRow(labelText) {
        const label = [...container.querySelectorAll('.view-collection-settings__label')].find(
            (element) => element.textContent === labelText
        );
        return label ? label.closest('.view-collection-settings__group') : null;
    }

    /**
     * Find the field of a metadata row.
     * @param {string} labelText The rendered label text.
     * @returns {HTMLInputElement | HTMLTextAreaElement | null} The field element.
     */
    function metadataField(labelText) {
        const row = metadataRow(labelText);
        return row ? row.querySelector('input, textarea') : null;
    }

    /**
     * Commit a value the way a user does: set the field, then leave it.
     * @param {HTMLInputElement | HTMLTextAreaElement} field The field to commit.
     * @param {string} value The text typed into it.
     */
    function commitMetadataField(field, value) {
        field.value = value;
        field.dispatchEvent(new window.Event('change', { bubbles: true }));
    }

    it('renders one labelled row per metadata field, multiline where expected', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        for (const label of ['Description', 'Tags', 'Author', 'Licence', 'Licence URL', 'Source']) {
            assert.ok(metadataRow(label), `missing row for ${label}`);
        }

        const description = metadataField('Description');
        const source = metadataField('Source');
        assert.equal(description.tagName, 'TEXTAREA');
        assert.equal(description.rows, 3);
        assert.equal(source.tagName, 'TEXTAREA');
        assert.equal(source.rows, 2);
        assert.equal(metadataField('Tags').tagName, 'INPUT');
        assert.equal(metadataField('Author').tagName, 'INPUT');
        assert.equal(metadataField('Licence').tagName, 'INPUT');
        assert.equal(metadataField('Licence URL').tagName, 'INPUT');

        // Each label points at its own field, and the tall rows keep the label on the first line.
        assert.ok(description.id);
        assert.equal(
            metadataRow('Description').querySelector('label').getAttribute('for'),
            description.id
        );
        assert.match(
            metadataRow('Description').className,
            /view-collection-settings__group--multiline/
        );
        assert.doesNotMatch(metadataRow('Tags').className, /--multiline/);
    });

    it('fills the metadata rows from the collection and joins the tags', () => {
        collection.setMetadata({
            description: 'Blink a LED',
            tags: ['demo', 'led'],
            author: 'Ada Lovelace',
            licence: 'MIT',
            licenceUrl: 'https://opensource.org/license/mit',
            source: 'Based on the blink demo',
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        assert.equal(metadataField('Description').value, 'Blink a LED');
        assert.equal(metadataField('Tags').value, 'demo, led');
        assert.equal(metadataField('Author').value, 'Ada Lovelace');
        assert.equal(metadataField('Licence').value, 'MIT');
        assert.equal(metadataField('Licence URL').value, 'https://opensource.org/license/mit');
        assert.equal(metadataField('Source').value, 'Based on the blink demo');
    });

    it('writes a trimmed description back and shows the stored text', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        commitMetadataField(metadataField('Description'), '  Blink a LED\nSecond line  ');

        assert.equal(collection.getMetadata().description, 'Blink a LED\nSecond line');
        assert.equal(metadataField('Description').value, 'Blink a LED\nSecond line');
    });

    it('commits only the changed field, so an edit never drops the other values', () => {
        collection.setMetadata({
            description: 'Blink a LED',
            tags: ['demo'],
            licence: 'MIT',
            source: 'Based on the blink demo',
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        commitMetadataField(metadataField('Author'), 'Ada Lovelace');

        const metadata = collection.getMetadata();
        assert.equal(metadata.author, 'Ada Lovelace');
        assert.equal(metadata.description, 'Blink a LED');
        assert.deepEqual(metadata.tags, ['demo']);
        assert.equal(metadata.licence, 'MIT');
        assert.equal(metadata.source, 'Based on the blink demo');
    });

    it('splits tags on commas, drops duplicates and shows the stored list', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        commitMetadataField(metadataField('Tags'), ' demo, LED , demo, ,');

        assert.deepEqual(collection.getMetadata().tags, ['demo', 'LED']);
        assert.equal(metadataField('Tags').value, 'demo, LED');
    });

    it('drops a licence URL that is not http(s) and clears the field', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        commitMetadataField(metadataField('Licence URL'), 'opensource.org/license/mit');

        assert.equal(collection.getMetadata().licenceUrl, '');
        assert.equal(metadataField('Licence URL').value, '');
    });

    it('refreshes the rows when another surface changes the metadata', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        collection.setMetadata({ author: 'Grace Hopper', licence: 'Apache-2.0' });

        assert.equal(metadataField('Author').value, 'Grace Hopper');
        assert.equal(metadataField('Licence').value, 'Apache-2.0');
    });

    it('disables and empties the metadata rows without a collection', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        collectionManager.setActiveCollection(null);

        for (const label of ['Description', 'Tags', 'Author', 'Licence', 'Licence URL', 'Source']) {
            const field = metadataField(label);
            assert.equal(field.disabled, true, `${label} stays enabled`);
            assert.equal(field.value, '', `${label} keeps text`);
        }
    });

    it('re-translates the metadata labels on a language change', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        i18nService._translations['settings.collection.metadata.description.label'] =
            'Beschreibung';
        i18nService._translations['settings.collection.metadata.licenceUrl.label'] = 'Lizenz-URL';
        for (const listener of i18nService._listeners.get('languagechange') || []) {
            listener(new window.Event('languagechange'));
        }

        assert.equal(metadataRow('Beschreibung').querySelector('textarea').value, '');
        assert.ok(metadataRow('Lizenz-URL'));
    });

    it('serializes and deserializes with collectionManager context', () => {
        const view = new CollectionSettingsView({
            collectionManager,
            i18nService,
            id: 'collection-settings-test',
        });

        const data = view.serialize();
        assert.equal(data.type, 'CollectionSettingsView');

        const restored = CollectionSettingsView.deserialize(data, null, {
            collectionManager,
            i18nService,
        });

        assert.ok(restored instanceof CollectionSettingsView);
        assert.equal(restored.id, 'collection-settings-test');
    });

    /** The verified-run group. */
    function verifiedRunSection() {
        return container.querySelector('.view-collection-settings__group--verified-run');
    }

    /** The `<time>` element carrying the recorded instant. */
    function verifiedRunSummary() {
        return verifiedRunSection().querySelector('time');
    }

    /**
     * One of the section's lines below the summary.
     * @param {number} index 0 is the runtime/target detail, 1 the hint, 2 the disabled reason.
     * @returns {HTMLElement} The line.
     */
    function verifiedRunLine(index) {
        return verifiedRunSection().querySelectorAll('.view-collection-settings__description')[index];
    }

    /** The section's two buttons, record first. */
    function verifiedRunButtons() {
        return [...verifiedRunSection().querySelectorAll('button')];
    }

    /**
     * Click one of the section's buttons and wait for the async handler.
     * @param {number} index The button to click.
     * @returns {Promise<void>} Resolves after the handler had a turn.
     */
    async function clickVerifiedRunButton(index) {
        verifiedRunButtons()[index].click();
        await new Promise((resolve) => setTimeout(resolve, 0));
    }

    /**
     * Point the mock manager and collection at the *Generic* target, the constructor default.
     * @param {object} [overrides] Collection fields to replace.
     * @returns {void}
     */
    function useGenericTarget(overrides = {}) {
        collectionManager = new MockCollectionManager({
            runtimes: [{ id: 'general', name: 'General' }],
            targetsByRuntime: { general: [{ id: 'generic_micropython', name: 'Generic' }] },
        });
        collection = new MockCollection({
            runtimeId: 'general',
            targetId: 'generic_micropython',
            ...overrides,
        });
        collectionManager.setActiveCollection(collection);
    }

    it('renders the verified-run section empty, with both buttons', () => {
        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        assert.equal(verifiedRunSummary().textContent, 'No successful run recorded yet.');
        assert.equal(verifiedRunSummary().hasAttribute('datetime'), false);
        assert.deepEqual(
            verifiedRunButtons().map((button) => button.textContent),
            ['Record successful run', 'Remove record']
        );
        assert.equal(verifiedRunButtons()[0].disabled, false);
        assert.equal(verifiedRunButtons()[1].disabled, true);
        assert.match(verifiedRunLine(1).textContent, /You confirm the run/);
        assert.equal(verifiedRunLine(2).textContent, '');
    });

    it('records a run against the Generic target with the loaded app version', async () => {
        useGenericTarget();

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        assert.equal(verifiedRunButtons()[0].disabled, false);

        await clickVerifiedRunButton(0);

        const record = collection.getVerifiedRun();
        assert.equal(record.appVersion, '9.9.9-test');
        assert.equal(record.deviceRuntimeId, 'general');
        assert.equal(record.targetId, 'generic_micropython');
        assert.equal(record.collectionVersion, '1.2.3');
        assert.deepEqual(record.packages, [{ id: 'core', version: '0.46.5' }]);
        assert.match(record.verifiedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

        assert.equal(verifiedRunSummary().getAttribute('datetime'), record.verifiedAt);
        assert.match(verifiedRunSummary().textContent, /9\.9\.9-test/);
        assert.match(verifiedRunSummary().textContent, /1\.2\.3/);

        const detail = verifiedRunLine(0).textContent;
        assert.match(detail, /Runtime General, target Generic/);
        assert.match(detail, /core 0\.46\.5/);
    });

    it('disables recording while the runtime catalogue is loading', () => {
        collectionManager.setDeviceRuntime(null);

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        assert.equal(verifiedRunButtons()[0].disabled, true);
        assert.equal(
            verifiedRunLine(2).textContent,
            'The device runtime is still loading.'
        );
    });
    it('shows the stored runtime and target by display name, with a stale note', () => {
        useGenericTarget({
            verifiedRun: {
                verifiedAt: '2026-12-01T10:15:30.000Z',
                appVersion: '1.44.3-test',
                deviceRuntimeId: 'general',
                targetId: 'generic_micropython',
                collectionVersion: '0.9.0',
                packages: [{ id: 'core', version: '0.46.5' }],
            },
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const detail = verifiedRunLine(0).textContent;
        assert.match(detail, /Runtime General, target Generic/);
        assert.doesNotMatch(detail, /generic_micropython/);
        assert.doesNotMatch(detail, /\bgeneral\b/);
        assert.match(detail, /The collection has changed since this run was recorded\./);
        assert.equal(verifiedRunSummary().getAttribute('datetime'), '2026-12-01T10:15:30.000Z');
    });

    it('falls back to the raw target id and the unknown runtime text', () => {
        useGenericTarget({
            verifiedRun: {
                verifiedAt: '2026-12-01T10:15:30.000Z',
                appVersion: '1.44.3-test',
                deviceRuntimeId: null,
                targetId: 'retired_board',
                collectionVersion: '1.2.3',
                packages: [{ id: 'core', version: null }],
            },
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const detail = verifiedRunLine(0).textContent;
        assert.match(detail, /Runtime Unknown, target retired_board/);
        assert.doesNotMatch(detail, /null/);
        assert.match(detail, /core \?/);
    });

    it('renders an empty package list without a dangling separator', () => {
        useGenericTarget({
            verifiedRun: {
                verifiedAt: '2026-12-01T10:15:30.000Z',
                appVersion: '1.44.3-test',
                deviceRuntimeId: 'general',
                targetId: 'generic_micropython',
                collectionVersion: '1.2.3',
                packages: [],
            },
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        const detail = verifiedRunLine(0).textContent;
        assert.match(detail, /No packages recorded\./);
        assert.equal(detail.trimEnd().endsWith('·'), false);
        assert.equal(verifiedRunButtons()[1].disabled, false);
    });

    it('follows an external record change and clears it again', () => {
        useGenericTarget({
            verifiedRun: {
                verifiedAt: '2026-12-01T10:15:30.000Z',
                appVersion: '1.44.3-test',
                deviceRuntimeId: 'general',
                targetId: 'generic_micropython',
                collectionVersion: '0.9.0',
                packages: [{ id: 'core', version: '0.46.5' }],
            },
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        assert.match(verifiedRunLine(0).textContent, /has changed/);

        collection.setVerifiedRun(null);

        assert.equal(collection.getVerifiedRun(), null);
        assert.equal(verifiedRunLine(0).textContent, '');
        assert.equal(verifiedRunSummary().textContent, 'No successful run recorded yet.');
        assert.equal(verifiedRunButtons()[0].disabled, false);
        assert.equal(verifiedRunButtons()[1].disabled, true);
    });

    it('emits one event per click, and Remove record clears the claim', async () => {
        useGenericTarget();
        const received = [];
        collection.on('*', (event) => {
            if (event.name === 'verifiedRun') {
                received.push(event);
            }
        });

        const view = new CollectionSettingsView({ collectionManager, i18nService });
        view.attachTo(container);

        await clickVerifiedRunButton(0);
        assert.equal(received.length, 1);
        assert.equal(verifiedRunButtons()[1].disabled, false);

        await clickVerifiedRunButton(1);
        assert.equal(received.length, 2);
        assert.equal(collection.getVerifiedRun(), null);
        assert.equal(verifiedRunSummary().textContent, 'No successful run recorded yet.');
    });

    it('logs once and writes nothing when the record write throws', async () => {
        useGenericTarget();
        const logs = [];
        collection.setVerifiedRun = () => {
            throw new Error('boom');
        };

        const view = new CollectionSettingsView({
            collectionManager,
            i18nService,
            logger: (...args) => logs.push(args),
        });
        view.attachTo(container);

        await clickVerifiedRunButton(0);

        assert.equal(logs.length, 1);
        assert.equal(collection.getVerifiedRun(), null);
        assert.equal(verifiedRunSummary().textContent, 'No successful run recorded yet.');
    });

    it('writes nothing when the runtime disappears before the click', async () => {
        useGenericTarget();
        const logs = [];

        const view = new CollectionSettingsView({
            collectionManager,
            i18nService,
            logger: (...args) => logs.push(args),
        });
        view.attachTo(container);
        assert.equal(verifiedRunButtons()[0].disabled, false);

        collectionManager.setDeviceRuntime(null);
        await clickVerifiedRunButton(0);

        assert.equal(logs.length, 1);
        assert.equal(collection.getVerifiedRun(), null);
    });
});
