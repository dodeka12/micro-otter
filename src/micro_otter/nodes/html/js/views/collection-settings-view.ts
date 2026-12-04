import { ViewBase } from './view-base.js';
import { ButtonControl, TextControl, DropdownControl } from './controls/custom-runtime-controls.js';
import { assertAppEventPayloadType } from '../core/app-event.js';
import { resolveAppVersion } from '../core/app-meta.js';
import { IconProvider } from './icon-provider.js';
import type { CollectionMetadata } from '../data/collection.js';
import {
    buildCollectionVerifiedRun,
    collectVerifiedNodeTypeIds,
} from '../data/collection-verified-run.js';
import type { CollectionVerifiedRun } from '../data/collection-verified-run.js';

type ViewBaseOptions = ConstructorParameters<typeof ViewBase>[0];

/** One editable metadata setting: its key, its label, and the control it renders. */
type MetadataFieldKey = 'description' | 'tags' | 'author' | 'licence' | 'licenceUrl' | 'source';

interface MetadataFieldSpec {
    key: MetadataFieldKey;
    labelKey: string;
    /** Suffix of the element id, so each label points at its own field. */
    idSuffix: string;
    multiline?: boolean;
    rows?: number;
}

/**
 * The metadata rows in rendering order: the description and the source are multiline, the rest
 * single-line. `tags` is the one key whose stored value is a list, so it commits through a split.
 */
const METADATA_FIELDS: readonly MetadataFieldSpec[] = [
    {
        key: 'description',
        labelKey: 'settings.collection.metadata.description.label',
        idSuffix: 'metadata-description',
        multiline: true,
        rows: 3,
    },
    {
        key: 'tags',
        labelKey: 'settings.collection.metadata.tags.label',
        idSuffix: 'metadata-tags',
    },
    {
        key: 'author',
        labelKey: 'settings.collection.metadata.author.label',
        idSuffix: 'metadata-author',
    },
    {
        key: 'licence',
        labelKey: 'settings.collection.metadata.licence.label',
        idSuffix: 'metadata-licence',
    },
    {
        key: 'licenceUrl',
        labelKey: 'settings.collection.metadata.licenceUrl.label',
        idSuffix: 'metadata-licence-url',
    },
    {
        key: 'source',
        labelKey: 'settings.collection.metadata.source.label',
        idSuffix: 'metadata-source',
        multiline: true,
        rows: 2,
    },
];

interface RuntimeTargetOption {
    id: string;
    name: string;
}

interface AppEventLike<TDetail = unknown> {
    name?: string;
    detail?: TDetail;
}

interface CollectionManagerActiveCollectionChangedPayload {
    payloadTypeId: 'CollectionManager.ActiveCollectionChanged.v1';
    collectionId: string | null;
}

interface CollectionTitleChangedPayload {
    payloadTypeId: 'Collection.TitleChanged.v1';
    collectionId: string;
    title: string;
}

interface CollectionTargetIdChangedPayload {
    payloadTypeId: 'Collection.TargetIdChanged.v1';
    collectionId: string;
    targetId: string | null;
}

interface CollectionVersionChangedPayload {
    payloadTypeId: 'Collection.VersionChanged.v1';
    collectionId: string;
    version: string;
}

interface CollectionWebAssetGenerationModeChangedPayload {
    payloadTypeId: 'Collection.WebAssetGenerationModeChanged.v1';
    collectionId: string;
    webAssetGenerationMode: 'compressed' | 'plain';
}

interface CollectionMetadataChangedPayload {
    payloadTypeId: 'Collection.MetadataChanged.v1';
    collectionId: string;
    metadata: CollectionMetadata;
}

interface CollectionVerifiedRunChangedPayload {
    payloadTypeId: 'Collection.VerifiedRunChanged.v1';
    collectionId: string;
    verifiedRun: CollectionVerifiedRun | null;
}

/**
 * The subset of `CollectionManager.getDeviceRuntimeForCollection()`'s runtime the panel reads.
 *
 * The package list carries `id`, `version` and `requiredPackages`; the panel only needs the objects
 * themselves, because `buildCollectionVerifiedRun()` derives the closure.
 */
interface DeviceRuntimeLike {
    nodePackages?: unknown[];
}

interface CollectionLike {
    getTitle: () => string;
    getVersionString: () => string;
    getDeviceRuntimeId: () => string;
    getTargetId: () => string | null;
    getWebAssetGenerationMode: () => 'compressed' | 'plain';
    getMetadata: () => CollectionMetadata;
    getGraphArray?: () => unknown[];
    getVerifiedRun?: () => CollectionVerifiedRun | null;
    setTitle: (title: string) => void;
    setDeviceRuntimeId: (runtimeId: string | null) => void;
    setTargetId: (targetId: string | null) => void;
    setWebAssetGenerationMode: (mode: 'compressed' | 'plain' | string | null) => void;
    setMetadata: (patch: Partial<CollectionMetadata>) => void;
    setVerifiedRun?: (record: CollectionVerifiedRun | null) => void;
    on: (eventName: string, listener: (event: AppEventLike) => void) => () => void;
}

interface CollectionManagerLike {
    getActiveCollection: () => CollectionLike | null;
    listAvailableRuntimes: () => RuntimeTargetOption[];
    listTargetsForRuntime: (runtimeId: string) => RuntimeTargetOption[];
    getDeviceRuntimeForCollection?: (collection: CollectionLike) => DeviceRuntimeLike | null;
    on: (eventName: string, listener: (event: AppEventLike) => void) => () => void;
}

interface TextControlLike {
    render: (container: HTMLElement) => void;
}

interface DropdownControlLike {
    render: (container: HTMLElement) => void;
}

/** The subset of `TextControl` the metadata rows use, so the view does not reach into the element. */
interface MetadataControlLike {
    render: (container: HTMLElement) => void;
    setValue: (value: string) => void;
    setDisabled: (disabled: boolean) => void;
}

interface CollectionSettingsViewOptions {
    collectionManager: CollectionManagerLike;
    collection?: CollectionLike | null;
    i18nService?: ViewBaseOptions extends { i18nService?: infer T } ? T : unknown;
    title?: string | null;
    icon?: string | null;
    id?: string | null;
    logger?: ViewBaseOptions extends { logger?: infer T } ? T : unknown;
    showTitle?: boolean;
}

interface CollectionSettingsSerializedData extends Record<string, unknown> {
    title?: string | null;
    icon?: string | null;
    id?: string | null;
}

interface CollectionSettingsDeserializeContext {
    collectionManager?: CollectionManagerLike | null;
    i18nService?: ViewBaseOptions extends { i18nService?: infer T } ? T : unknown;
    logger?: ViewBaseOptions extends { logger?: infer T } ? T : unknown;
}

export class CollectionSettingsView extends ViewBase {
    private _collectionManager: CollectionManagerLike;
    private _collection: CollectionLike | null;
    private _showTitle: boolean;

    private _nameInput: HTMLInputElement | null;
    private _runtimeSelect: HTMLSelectElement | null;
    private _targetSelect: HTMLSelectElement | null;
    private _webAssetModeSelect: HTMLSelectElement | null;
    private _nameControl: TextControlLike | null;
    private _runtimeControl: DropdownControlLike | null;
    private _targetControl: DropdownControlLike | null;
    private _webAssetModeControl: DropdownControlLike | null;
    private _versionValue: HTMLDivElement | null;
    private _titleElement: HTMLHeadingElement | null;
    private _nameLabel: HTMLLabelElement | null;
    private _runtimeLabel: HTMLLabelElement | null;
    private _targetLabel: HTMLLabelElement | null;
    private _webAssetModeLabel: HTMLLabelElement | null;
    private _versionLabel: HTMLDivElement | null;
    private _metadataControls: Map<MetadataFieldKey, MetadataControlLike>;
    private _metadataLabels: Map<MetadataFieldKey, HTMLLabelElement>;
    private _metadataInputs: Map<MetadataFieldKey, HTMLInputElement | HTMLTextAreaElement>;
    private _verifiedRunLabel: HTMLDivElement | null;
    private _verifiedRunSummary: HTMLTimeElement | null;
    private _verifiedRunDetail: HTMLDivElement | null;
    private _verifiedRunHint: HTMLDivElement | null;
    private _verifiedRunReason: HTMLDivElement | null;
    private _recordVerifiedRunControl: ButtonControl | null;
    private _removeVerifiedRunControl: ButtonControl | null;
    private _unsubscribeCollection: (() => void) | null;
    private _unsubscribeCollectionManager: (() => void) | null;

    constructor(
        {
            collectionManager,
            collection = null,
            i18nService = null,
            title = null,
            icon = 'settings',
            id = null,
            logger = null,
            showTitle = true,
        }: CollectionSettingsViewOptions = {} as CollectionSettingsViewOptions
    ) {
        if (!collectionManager) {
            throw new Error('CollectionSettingsView requires a collectionManager instance');
        }

        super({
            title: title || 'Collection Settings',
            icon,
            id,
            logger,
            i18nService,
        });

        this._collectionManager = collectionManager;
        this._collection = collection || this._collectionManager.getActiveCollection() || null;
        this._showTitle = Boolean(showTitle);
        this._nameInput = null;
        this._runtimeSelect = null;
        this._targetSelect = null;
        this._webAssetModeSelect = null;
        this._nameControl = null;
        this._runtimeControl = null;
        this._targetControl = null;
        this._webAssetModeControl = null;
        this._versionValue = null;
        this._titleElement = null;
        this._nameLabel = null;
        this._runtimeLabel = null;
        this._targetLabel = null;
        this._webAssetModeLabel = null;
        this._versionLabel = null;
        this._metadataControls = new Map();
        this._metadataLabels = new Map();
        this._metadataInputs = new Map();
        this._verifiedRunLabel = null;
        this._verifiedRunSummary = null;
        this._verifiedRunDetail = null;
        this._verifiedRunHint = null;
        this._verifiedRunReason = null;
        this._recordVerifiedRunControl = null;
        this._removeVerifiedRunControl = null;
        this._unsubscribeCollection = null;
        this._unsubscribeCollectionManager = null;
    }

    override render(_container: HTMLElement): void {
        const root = document.createElement('section');
        root.className = 'view-collection-settings';

        if (this._showTitle) {
            this._titleElement = document.createElement('h3');
            this._titleElement.className = 'view-collection-settings__title';
            root.appendChild(this._titleElement);
        }

        const controls = document.createElement('div');
        controls.className = 'view-collection-settings__controls';

        const nameGroup = document.createElement('div');
        nameGroup.className = 'view-collection-settings__group';
        this._nameControl = new TextControl({
            label: this.t('settings.collection.name.label'),
            defaultValue: '',
        }) as TextControlLike;
        this._nameControl.render(nameGroup);
        this._nameLabel = nameGroup.querySelector('.custom-control__label');
        this._nameLabel?.classList.add('view-collection-settings__label');
        this._nameInput = nameGroup.querySelector('input[type="text"]');
        if (this._nameInput) {
            this._nameInput.classList.add('view-collection-settings__input');
            this._nameInput.id = `${this.id}-collection-name`;
        }
        this._nameLabel?.setAttribute('for', `${this.id}-collection-name`);

        const runtimeGroup = document.createElement('div');
        runtimeGroup.className = 'view-collection-settings__group';
        this._runtimeControl = new DropdownControl({
            label: this.t('settings.collection.runtime.label'),
            options: [],
            defaultValue: '',
        }) as DropdownControlLike;
        this._runtimeControl.render(runtimeGroup);
        this._runtimeLabel = runtimeGroup.querySelector('.custom-control__label');
        this._runtimeLabel?.classList.add('view-collection-settings__label');
        this._runtimeSelect = runtimeGroup.querySelector('select');
        if (this._runtimeSelect) {
            this._runtimeSelect.classList.add('view-collection-settings__select');
            this._runtimeSelect.id = `${this.id}-collection-runtime`;
        }
        this._runtimeLabel?.setAttribute('for', `${this.id}-collection-runtime`);

        const targetGroup = document.createElement('div');
        targetGroup.className = 'view-collection-settings__group';
        this._targetControl = new DropdownControl({
            label: this.t('settings.collection.target.label'),
            options: [],
            defaultValue: '',
        }) as DropdownControlLike;
        this._targetControl.render(targetGroup);
        this._targetLabel = targetGroup.querySelector('.custom-control__label');
        this._targetLabel?.classList.add('view-collection-settings__label');
        this._targetSelect = targetGroup.querySelector('select');
        if (this._targetSelect) {
            this._targetSelect.classList.add('view-collection-settings__select');
            this._targetSelect.id = `${this.id}-collection-target`;
        }
        this._targetLabel?.setAttribute('for', `${this.id}-collection-target`);

        const webAssetModeGroup = document.createElement('div');
        webAssetModeGroup.className = 'view-collection-settings__group';
        this._webAssetModeControl = new DropdownControl({
            label: this.t('settings.collection.webAssetGenerationMode.label'),
            options: [],
            defaultValue: 'compressed',
        }) as DropdownControlLike;
        this._webAssetModeControl.render(webAssetModeGroup);
        this._webAssetModeLabel = webAssetModeGroup.querySelector('.custom-control__label');
        this._webAssetModeLabel?.classList.add('view-collection-settings__label');
        this._webAssetModeSelect = webAssetModeGroup.querySelector('select');
        if (this._webAssetModeSelect) {
            this._webAssetModeSelect.classList.add('view-collection-settings__select');
            this._webAssetModeSelect.id = `${this.id}-collection-web-asset-mode`;
        }
        this._webAssetModeLabel?.setAttribute('for', `${this.id}-collection-web-asset-mode`);

        const versionGroup = document.createElement('div');
        versionGroup.className =
            'view-collection-settings__group view-collection-settings__group--readonly';
        this._versionLabel = document.createElement('div');
        this._versionLabel.className = 'view-collection-settings__label';
        this._versionValue = document.createElement('div');
        this._versionValue.className = 'view-collection-settings__readonly';
        versionGroup.appendChild(this._versionLabel);
        versionGroup.appendChild(this._versionValue);

        controls.appendChild(nameGroup);
        controls.appendChild(runtimeGroup);
        controls.appendChild(targetGroup);
        controls.appendChild(webAssetModeGroup);
        controls.appendChild(versionGroup);
        this._renderMetadataGroups(controls);
        this._renderVerifiedRunGroup(controls);

        root.appendChild(controls);
        this.mountContent(root);

        this._bindControlEvents();
        this._applyLocalizedText();
        this._refreshAllControls();
    }

    /**
     * Render one group per metadata field into `controls`.
     *
     * Each row is a `TextControl` — the multiline form for the description and the source — in the
     * same `__group` wrapper and with the same `__label`/`__input` classes as the rows above, so the
     * panel keeps one look and the view never builds an `<input>` or a `<textarea>` itself.
     *
     * @param controls The panel's control container.
     */
    private _renderMetadataGroups(controls: HTMLElement): void {
        for (const field of METADATA_FIELDS) {
            const group = document.createElement('div');
            group.className = field.multiline
                ? 'view-collection-settings__group view-collection-settings__group--multiline'
                : 'view-collection-settings__group';

            const control: MetadataControlLike = new TextControl({
                label: this.t(field.labelKey),
                defaultValue: '',
                multiline: field.multiline,
                rows: field.rows,
            });
            control.render(group);

            const label = group.querySelector<HTMLLabelElement>('.custom-control__label');
            label?.classList.add('view-collection-settings__label');
            label?.setAttribute('for', `${this.id}-collection-${field.idSuffix}`);
            if (label) {
                this._metadataLabels.set(field.key, label);
            }

            const element = group.querySelector<HTMLInputElement | HTMLTextAreaElement>(
                field.multiline ? 'textarea' : 'input[type="text"]'
            );
            if (element) {
                element.classList.add('view-collection-settings__input');
                if (field.multiline) {
                    element.classList.add('view-collection-settings__textarea');
                }
                element.id = `${this.id}-collection-${field.idSuffix}`;
                this._metadataInputs.set(field.key, element);
            }

            this._metadataControls.set(field.key, control);
            controls.appendChild(group);
        }
    }

    /**
     * Render the verified-run section into `controls`.
     *
     * The section reuses the panel's read-only group and description classes, with two
     * `ButtonControl`s for the actions — no new control and no dialog: the *Record successful run*
     * button is the confirmation, and *Remove record* is the undo, so a mistaken click leaves no
     * lasting claim. The summary is a `<time>` element whose `datetime` attribute carries the stored
     * instant, which is also the test hook.
     *
     * @param controls The panel's control container.
     */
    private _renderVerifiedRunGroup(controls: HTMLElement): void {
        const group = document.createElement('div');
        group.className =
            'view-collection-settings__group view-collection-settings__group--readonly ' +
            'view-collection-settings__group--verified-run';

        this._verifiedRunLabel = document.createElement('div');
        this._verifiedRunLabel.className = 'view-collection-settings__label';

        const content = document.createElement('div');
        content.className = 'view-collection-settings__verified-run';

        this._verifiedRunSummary = document.createElement('time');
        this._verifiedRunSummary.className = 'view-collection-settings__readonly';
        this._verifiedRunDetail = document.createElement('div');
        this._verifiedRunDetail.className = 'view-collection-settings__description';
        this._verifiedRunHint = document.createElement('div');
        this._verifiedRunHint.className = 'view-collection-settings__description';

        const actions = document.createElement('div');
        actions.className = 'view-collection-settings__verified-run-actions';

        this._recordVerifiedRunControl = new ButtonControl({
            label: this.t('settings.collection.verifiedRun.record'),
            style: 'secondary',
            icon: IconProvider.check,
        });
        this._recordVerifiedRunControl.render(actions);
        this._recordVerifiedRunControl.onClick(() => {
            void this._handleRecordVerifiedRun();
        });

        this._removeVerifiedRunControl = new ButtonControl({
            label: this.t('settings.collection.verifiedRun.remove'),
            style: 'secondary',
            icon: IconProvider.delete,
        });
        this._removeVerifiedRunControl.render(actions);
        this._removeVerifiedRunControl.onClick(() => {
            this._handleRemoveVerifiedRun();
        });

        this._verifiedRunReason = document.createElement('div');
        this._verifiedRunReason.className = 'view-collection-settings__description';

        content.appendChild(this._verifiedRunSummary);
        content.appendChild(this._verifiedRunDetail);
        content.appendChild(this._verifiedRunHint);
        content.appendChild(actions);
        content.appendChild(this._verifiedRunReason);
        group.appendChild(this._verifiedRunLabel);
        group.appendChild(content);

        this._verifiedRunHint.textContent = this.t('settings.collection.verifiedRun.hint');
        controls.appendChild(group);
    }

    override afterAttach(): void {
        super.afterAttach();

        this._subscribeCollection();
        this._unsubscribeCollectionManager = this._collectionManager.on(
            '*',
            (event: AppEventLike) => {
                if (event?.name !== 'activeCollectionChanged') {
                    return;
                }
                assertAppEventPayloadType(
                    event,
                    'CollectionManager.ActiveCollectionChanged.v1',
                    'CollectionSettingsView collection manager listener'
                );
                const activeCollectionChangedEvent =
                    event as AppEventLike<CollectionManagerActiveCollectionChangedPayload>;
                void activeCollectionChangedEvent.detail?.collectionId;
                this.setCollection(this._collectionManager.getActiveCollection());
            }
        );

        this._subscribeToLanguageChanges(() => {
            this._applyLocalizedText();
            this._refreshAllControls();
        });
    }

    override beforeDetach(): void {
        this._unsubscribeCollection?.();
        this._unsubscribeCollection = null;
        this._unsubscribeCollectionManager?.();
        this._unsubscribeCollectionManager = null;
        super.beforeDetach();
    }

    setCollection(collection: CollectionLike | null): void {
        this._unsubscribeCollection?.();
        this._unsubscribeCollection = null;
        this._collection = collection || null;
        this._subscribeCollection();
        this._refreshAllControls();
    }

    private _subscribeCollection(): void {
        if (!this._collection || typeof this._collection.on !== 'function') {
            return;
        }
        this._unsubscribeCollection = this._collection.on('*', (event: AppEventLike) => {
            if (!event?.name) {
                return;
            }
            if (event.name === 'title') {
                assertAppEventPayloadType(
                    event,
                    'Collection.TitleChanged.v1',
                    'CollectionSettingsView collection listener'
                );
                const titleChangedEvent = event as AppEventLike<CollectionTitleChangedPayload>;
                void titleChangedEvent.detail?.title;
                this._refreshAllControls();
                return;
            }

            if (event.name === 'targetId') {
                assertAppEventPayloadType(
                    event,
                    'Collection.TargetIdChanged.v1',
                    'CollectionSettingsView collection listener'
                );
                const targetChangedEvent = event as AppEventLike<CollectionTargetIdChangedPayload>;
                void targetChangedEvent.detail?.targetId;
                this._refreshAllControls();
                return;
            }

            if (event.name === 'version') {
                assertAppEventPayloadType(
                    event,
                    'Collection.VersionChanged.v1',
                    'CollectionSettingsView collection listener'
                );
                const versionChangedEvent = event as AppEventLike<CollectionVersionChangedPayload>;
                void versionChangedEvent.detail?.version;
                this._refreshAllControls();
                return;
            }

            if (event.name === 'webAssetGenerationMode') {
                assertAppEventPayloadType(
                    event,
                    'Collection.WebAssetGenerationModeChanged.v1',
                    'CollectionSettingsView collection listener'
                );
                const modeChangedEvent =
                    event as AppEventLike<CollectionWebAssetGenerationModeChangedPayload>;
                void modeChangedEvent.detail?.webAssetGenerationMode;
                this._refreshAllControls();
                return;
            }

            if (event.name === 'metadata') {
                assertAppEventPayloadType(
                    event,
                    'Collection.MetadataChanged.v1',
                    'CollectionSettingsView collection listener'
                );
                const metadataChangedEvent =
                    event as AppEventLike<CollectionMetadataChangedPayload>;
                void metadataChangedEvent.detail?.metadata;
                this._refreshAllControls();
                return;
            }

            if (event.name === 'verifiedRun') {
                assertAppEventPayloadType(
                    event,
                    'Collection.VerifiedRunChanged.v1',
                    'CollectionSettingsView collection listener'
                );
                const verifiedRunChangedEvent =
                    event as AppEventLike<CollectionVerifiedRunChangedPayload>;
                void verifiedRunChangedEvent.detail?.verifiedRun;
                this._refreshAllControls();
            }
        });
    }

    private _bindControlEvents(): void {
        if (this._nameInput) {
            this._nameInput.addEventListener('change', () => {
                this._handleCollectionNameCommit();
            });
            this._nameInput.addEventListener('blur', () => {
                this._handleCollectionNameCommit();
            });
        }

        if (this._runtimeSelect) {
            this._runtimeSelect.addEventListener('change', (event: Event) => {
                this._handleRuntimeChanged((event.target as HTMLSelectElement).value);
            });
        }

        if (this._targetSelect) {
            this._targetSelect.addEventListener('change', (event: Event) => {
                this._handleTargetChanged((event.target as HTMLSelectElement).value);
            });
        }

        if (this._webAssetModeSelect) {
            this._webAssetModeSelect.addEventListener('change', (event: Event) => {
                this._handleWebAssetGenerationModeChanged(
                    (event.target as HTMLSelectElement).value
                );
            });
        }

        for (const [key, element] of this._metadataInputs) {
            element.addEventListener('change', () => {
                this._handleMetadataCommit(key);
            });
        }
    }

    private _applyLocalizedText(): void {
        if (this._titleElement) {
            this._titleElement.textContent = this.t('settings.collection.title');
        }
        if (this._nameLabel) {
            this._nameLabel.textContent = this.t('settings.collection.name.label');
        }
        if (this._runtimeLabel) {
            this._runtimeLabel.textContent = this.t('settings.collection.runtime.label');
        }
        if (this._targetLabel) {
            this._targetLabel.textContent = this.t('settings.collection.target.label');
        }
        if (this._webAssetModeLabel) {
            this._webAssetModeLabel.textContent = this.t(
                'settings.collection.webAssetGenerationMode.label'
            );
        }
        if (this._versionLabel) {
            this._versionLabel.textContent = this.t('settings.collection.version.label');
        }
        for (const field of METADATA_FIELDS) {
            const label = this._metadataLabels.get(field.key);
            if (label) {
                label.textContent = this.t(field.labelKey);
            }
        }
        if (this._verifiedRunLabel) {
            this._verifiedRunLabel.textContent = this.t('settings.collection.verifiedRun.label');
        }
        if (this._verifiedRunHint) {
            this._verifiedRunHint.textContent = this.t('settings.collection.verifiedRun.hint');
        }
        this._recordVerifiedRunControl?.setLabel(
            this.t('settings.collection.verifiedRun.record')
        );
        this._removeVerifiedRunControl?.setLabel(
            this.t('settings.collection.verifiedRun.remove')
        );
    }

    private _refreshAllControls(): void {
        if (
            !this._nameInput ||
            !this._runtimeSelect ||
            !this._targetSelect ||
            !this._webAssetModeSelect ||
            !this._versionValue
        ) {
            return;
        }

        const collection = this._collection;
        const hasCollection = !!collection;

        this._refreshMetadataControls();
        this._refreshVerifiedRunSection();

        this._nameInput.disabled = !hasCollection;
        this._runtimeSelect.disabled = !hasCollection;
        this._targetSelect.disabled = !hasCollection;
        this._webAssetModeSelect.disabled = !hasCollection;

        if (!collection) {
            this._nameInput.value = '';
            this._runtimeSelect.replaceChildren();
            this._targetSelect.replaceChildren();
            this._webAssetModeSelect.replaceChildren();
            this._versionValue.textContent = '—';
            return;
        }

        this._nameInput.value = collection.getTitle();
        this._versionValue.textContent = collection.getVersionString();

        this._refreshRuntimeOptions();
        this._refreshTargetOptions(collection.getDeviceRuntimeId());
        this._refreshWebAssetGenerationModeOptions(collection.getWebAssetGenerationMode());
    }

    private _refreshWebAssetGenerationModeOptions(currentMode: 'compressed' | 'plain'): void {
        const options = [
            {
                id: 'compressed',
                label: this.t('settings.collection.webAssetGenerationMode.compressed'),
            },
            {
                id: 'plain',
                label: this.t('settings.collection.webAssetGenerationMode.plain'),
            },
        ];

        (this._webAssetModeSelect as HTMLSelectElement).replaceChildren();

        options.forEach((modeOption) => {
            const option = document.createElement('option');
            option.value = modeOption.id;
            option.textContent = modeOption.label;
            option.selected = modeOption.id === currentMode;
            (this._webAssetModeSelect as HTMLSelectElement).appendChild(option);
        });
    }

    private _refreshRuntimeOptions(): void {
        const runtimes = this._collectionManager.listAvailableRuntimes();
        const currentRuntimeId = this._collection?.getDeviceRuntimeId() || null;
        (this._runtimeSelect as HTMLSelectElement).replaceChildren();

        for (const runtime of runtimes) {
            const option = document.createElement('option');
            option.value = runtime.id;
            option.textContent = runtime.name || runtime.id;
            if (runtime.id === currentRuntimeId) {
                option.selected = true;
            }
            (this._runtimeSelect as HTMLSelectElement).appendChild(option);
        }
    }

    private _refreshTargetOptions(runtimeId: string): void {
        const targets = this._collectionManager.listTargetsForRuntime(runtimeId);
        const currentTargetId = this._collection?.getTargetId() || null;
        (this._targetSelect as HTMLSelectElement).replaceChildren();

        for (const target of targets) {
            const option = document.createElement('option');
            option.value = target.id;
            option.textContent = target.name || target.id;
            if (target.id === currentTargetId) {
                option.selected = true;
            }
            (this._targetSelect as HTMLSelectElement).appendChild(option);
        }
    }

    private _handleCollectionNameCommit(): void {
        if (!this._collection || !this._nameInput) {
            return;
        }
        const nextValue = this._nameInput.value.trim();
        if (!nextValue) {
            this._nameInput.value = this._collection.getTitle();
            return;
        }
        if (nextValue !== this._collection.getTitle()) {
            this._collection.setTitle(nextValue);
        }
    }

    private _handleRuntimeChanged(runtimeId: string): void {
        if (!this._collection || !runtimeId) {
            return;
        }
        if (runtimeId !== this._collection.getDeviceRuntimeId()) {
            this._collection.setDeviceRuntimeId(runtimeId);
        }

        const availableTargets = this._collectionManager.listTargetsForRuntime(runtimeId);
        const currentTargetId = this._collection.getTargetId();
        const targetStillValid = availableTargets.some((target) => target.id === currentTargetId);
        if (!targetStillValid) {
            this._collection.setTargetId(availableTargets[0]?.id || null);
        }

        this._refreshTargetOptions(runtimeId);
    }

    private _handleTargetChanged(targetId: string): void {
        if (!this._collection) {
            return;
        }
        this._collection.setTargetId(targetId || null);
    }

    private _handleWebAssetGenerationModeChanged(mode: string): void {
        if (!this._collection) {
            return;
        }

        const normalizedMode = mode === 'plain' ? 'plain' : 'compressed';
        if (normalizedMode !== this._collection.getWebAssetGenerationMode()) {
            this._collection.setWebAssetGenerationMode(normalizedMode);
        }
    }

    /**
     * Write one committed metadata field back to the collection.
     *
     * The raw field text goes through `setMetadata`, which normalises it (trimmed text, tags split
     * on commas and de-duplicated, a non-`http(s)` licence URL dropped) and emits `metadata` only
     * when the block actually changed; the event then refreshes the rows, so the field shows the
     * stored value rather than the typed one.
     *
     * @param key The metadata field that was committed.
     */
    private _handleMetadataCommit(key: MetadataFieldKey): void {
        const collection = this._collection;
        const element = this._metadataInputs.get(key);
        if (!collection || !element) {
            return;
        }

        const rawValue = element.value;
        const patch: Partial<CollectionMetadata> =
            key === 'tags' ? { tags: rawValue.split(',') } : { [key]: rawValue };
        collection.setMetadata(patch);
        this._refreshMetadataControls();
    }

    /**
     * Fill the metadata rows from the bound collection.
     *
     * Without a collection every row is disabled and empty. The fields are written through the
     * control API so a language switch or an external edit never rebuilds the markup.
     */
    private _refreshMetadataControls(): void {
        const collection = this._collection;
        const metadata = collection ? collection.getMetadata() : null;

        for (const field of METADATA_FIELDS) {
            const control = this._metadataControls.get(field.key);
            if (!control) {
                continue;
            }

            control.setDisabled(!collection);
            control.setValue(metadata ? this._metadataFieldValue(metadata, field.key) : '');
        }
    }

    /**
     * Read one metadata field as the text its row shows.
     *
     * @param metadata The collection's metadata block.
     * @param key The field to read.
     * @returns The field text; the tag list joined with `, ` so it round-trips through the row.
     */
    private _metadataFieldValue(metadata: CollectionMetadata, key: MetadataFieldKey): string {
        return key === 'tags' ? metadata.tags.join(', ') : metadata[key];
    }

    /**
     * Fill the verified-run summary and set the two action buttons' state.
     *
     * The record is only ever shown here, so the panel states exactly what was stored: the app
     * version, the collection version it was recorded for, the runtime and target by display name,
     * the package versions, and a note when the collection has moved on since the run. A record is
     * never cleared automatically — a claim that silently disappears is worse than one with a date
     * and a warning beside it.
     */
    private _refreshVerifiedRunSection(): void {
        if (
            !this._verifiedRunSummary ||
            !this._verifiedRunDetail ||
            !this._verifiedRunReason ||
            !this._recordVerifiedRunControl ||
            !this._removeVerifiedRunControl
        ) {
            return;
        }

        const collection = this._collection;
        const record =
            collection && typeof collection.getVerifiedRun === 'function'
                ? collection.getVerifiedRun()
                : null;
        const runtimeAvailable = !!this._resolveDeviceRuntime();
        const hasRecord = !!record;

        this._verifiedRunSummary.textContent = record
            ? this.t('settings.collection.verifiedRun.summary', {
                  appVersion: record.appVersion,
                  collectionVersion: record.collectionVersion,
                  count: record.packages.length,
              })
            : this.t('settings.collection.verifiedRun.empty');
        if (record) {
            this._verifiedRunSummary.setAttribute('datetime', record.verifiedAt);
        } else {
            this._verifiedRunSummary.removeAttribute('datetime');
        }

        this._verifiedRunDetail.textContent = record ? this._describeVerifiedRun(record) : '';

        this._recordVerifiedRunControl.setDisabled(!collection || !runtimeAvailable);
        this._removeVerifiedRunControl.setDisabled(!collection || !hasRecord);
        this._verifiedRunReason.textContent =
            collection && !runtimeAvailable
                ? this.t('settings.collection.verifiedRun.needsRuntime')
                : '';
    }

    /**
     * Read the device runtime the panel's record action would use.
     *
     * @returns The runtime of the bound collection, or `null` while the runtime catalogue is still
     *     loading (or when the manager cannot answer at all).
     */
    private _resolveDeviceRuntime(): DeviceRuntimeLike | null {
        const collection = this._collection;
        if (!collection) {
            return null;
        }

        return this._collectionManager.getDeviceRuntimeForCollection?.(collection) ?? null;
    }
    /**
     * Build the record's detail line: runtime and target by display name, the stored package
     * versions, and a note when the collection's version differs from the stored one.
     *
     * @param record The stored record.
     * @returns The composed line.
     */
    private _describeVerifiedRun(record: CollectionVerifiedRun): string {
        const target = this.t('settings.collection.verifiedRun.target', {
            runtime: this._resolveRuntimeName(record.deviceRuntimeId),
            target: this._resolveTargetName(record.deviceRuntimeId, record.targetId),
        });
        const segments = [target, this._formatVerifiedPackages(record)];
        const collectionVersion = this._collection?.getVersionString() || '';
        const isStale =
            !!record.collectionVersion && record.collectionVersion !== collectionVersion;
        if (isStale) {
            segments.push(this.t('settings.collection.verifiedRun.stale'));
        }

        return segments.join(' · ');
    }

    /**
     * Resolve a runtime id to the catalogue's display name.
     *
     * @param runtimeId Stored runtime id, or `null`.
     * @returns The display name, the raw id when the catalogue no longer knows it, or the localised
     *     *Unknown* for `null`.
     */
    private _resolveRuntimeName(runtimeId: string | null): string {
        if (!runtimeId) {
            return this.t('settings.collection.verifiedRun.unknown');
        }

        const runtime = this._collectionManager
            .listAvailableRuntimes()
            .find((entry) => entry.id === runtimeId);
        return runtime?.name?.trim() || runtimeId;
    }

    /**
     * Resolve a target id to the catalogue's display name.
     *
     * @param runtimeId Stored runtime id, used to ask for that runtime's target list.
     * @param targetId Stored target id, or `null`.
     * @returns The display name (`displayName || id` in the catalogue), the raw id when the lookup
     *     misses, or the localised *Unknown* for `null`.
     */
    private _resolveTargetName(runtimeId: string | null, targetId: string | null): string {
        if (!targetId) {
            return this.t('settings.collection.verifiedRun.unknown');
        }

        const target = this._collectionManager
            .listTargetsForRuntime(runtimeId ?? '')
            .find((entry) => entry.id === targetId);
        return target?.name?.trim() || targetId;
    }

    /**
     * Render the stored package list as `id version` pairs.
     *
     * @param record The stored record.
     * @returns The joined list, or the localised *no packages* text when it is empty.
     */
    private _formatVerifiedPackages(record: CollectionVerifiedRun): string {
        if (record.packages.length === 0) {
            return this.t('settings.collection.verifiedRun.noPackages');
        }

        return record.packages
            .map((entry) => (entry.version ? `${entry.id} ${entry.version}` : `${entry.id} ?`))
            .join(', ');
    }

    /**
     * Write the current run's versions into the collection.
     *
     * The read is all-or-nothing: a failed graph read, a runtime that is not resolvable, or an
     * `appVersion` that cannot be resolved logs and writes nothing, so no half-record is left
     * behind. The record is the user's attestation — the click is the confirmation, a dialog would
     * ask the same question twice — and the collection event makes the workspace save the active
     * collection.
     */
    private async _handleRecordVerifiedRun(): Promise<void> {
        const collection = this._collection;
        if (
            !collection ||
            typeof collection.setVerifiedRun !== 'function' ||
            typeof collection.getGraphArray !== 'function'
        ) {
            return;
        }

        try {
            const runtime = this._resolveDeviceRuntime();
            if (!runtime) {
                this._log('verified run not recorded: device runtime unavailable', 'warn');
                return;
            }

            const appVersion = await resolveAppVersion();
            collection.setVerifiedRun(
                buildCollectionVerifiedRun({
                    nodeTypeIds: collectVerifiedNodeTypeIds(collection.getGraphArray()),
                    packages: Array.isArray(runtime.nodePackages) ? runtime.nodePackages : [],
                    appVersion,
                    deviceRuntimeId: collection.getDeviceRuntimeId() || null,
                    targetId: collection.getTargetId(),
                    collectionVersion: collection.getVersionString(),
                    verifiedAt: new Date().toISOString(),
                })
            );
            this._refreshVerifiedRunSection();
        } catch (err) {
            this._log('verified run not recorded', 'error', err);
        }
    }

    /**
     * Clear the collection's verified-run record.
     *
     * Removal is the undo for a mistaken click, so it needs no confirmation either.
     */
    private _handleRemoveVerifiedRun(): void {
        const collection = this._collection;
        if (!collection || typeof collection.setVerifiedRun !== 'function') {
            return;
        }

        try {
            collection.setVerifiedRun(null);
            this._refreshVerifiedRunSection();
        } catch (err) {
            this._log('verified run not removed', 'error', err);
        }
    }





    override serialize(): ReturnType<ViewBase['serialize']> {
        return {
            ...super.serialize(),
            type: 'CollectionSettingsView',
        };
    }

    static deserialize(
        data: CollectionSettingsSerializedData = {},
        viewFactory: unknown = null,
        context: CollectionSettingsDeserializeContext = {}
    ): CollectionSettingsView {
        void viewFactory;
        const { title = null, icon = 'settings', id = null } = data;
        const { collectionManager = null, i18nService = null, logger = null } = context;
        if (!collectionManager) {
            throw new Error(
                'CollectionSettingsView requires collectionManager in deserialize context'
            );
        }
        return new CollectionSettingsView({
            collectionManager,
            i18nService,
            title,
            icon,
            id,
            logger,
        });
    }
}
