// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

import { AppPayload } from '../core/app-event.js';
import { AppEventEmitter } from '../core/app-event-emitter.js';
import {
    normalizeCapabilityIssues,
    type NodeCapabilityIssue,
} from '../core/node-capability-validator.js';
import {
    cloneLocalizedName,
    cloneUserNameMap,
    normalizeUserName,
    normalizeUserNameMap,
    resolveUserNameForLocale,
    resolveNodeDisplayName,
} from './node-name-resolver.js';
import NodeControlBase from './node-control-base.js';
import NodeControlDropdown from './node-control-dropdown.js';
import { MULTI_DROPDOWN_TYPE } from './node-control-dropdown.js';
import NodeControlNumber from './node-control-number.js';
import NodeControlText from './node-control-text.js';
import type { NodeControlBaseDefinition } from './node-control-base.js';
import { resolveNodeWidth } from './node-width.js';
import {
    buildControlValuesForRuntimeSnapshot,
    filterRuntimeInputDefaults,
} from './runtime-node-definition-migration.js';

type NodeId = string;
type LocalizedNameMap = Record<string, string>;
type UserNameMap = Record<string, string> | null;
type ValueMap = Record<string, unknown>;

interface NodeInput extends Record<string, unknown> {
    id?: string;
    icon?: unknown;
    allowedTypes?: string[];
    defaultControl?: unknown;
}

interface NodeOutput extends Record<string, unknown> {
    id?: string;
    icon?: unknown;
    outputType?: string;
    typeInputSources?: string[];
}

interface NodeDataPayload extends Record<string, unknown> {
    id?: unknown;
    type?: unknown;
    typeName?: unknown;
    userName?: unknown;
    title?: unknown;
    icon?: unknown;
    color?: unknown;
    x?: unknown;
    y?: unknown;
    width?: unknown;
    height?: unknown;
    inputs?: unknown;
    outputs?: unknown;
    controls?: unknown;
    controlValues?: unknown;
    inputDefaults?: unknown;
    collapsed?: unknown;
    capabilityIssues?: unknown;
    /**
     * Placeholder marker of an in-memory copy.
     *
     * `toData()` never writes it, so no document this app saves carries it; the field exists so
     * `toInternalData()` can hand a copy its placeholder state. Hydration is authoritative
     * wherever a definition lookup is installed.
     */
    definitionMissing?: unknown;
}

/**
 * Definition-derived node state, as produced by
 * `collectRuntimeDefinitionNodePatches()` from a runtime node type.
 *
 * Every key is optional: an absent block is left untouched. `controlValues` and
 * `inputDefaults` may be omitted, in which case they are derived from the snapshot's
 * `controls`/`inputs` and the node's current values, exactly as the collection load path
 * does.
 */
export interface NodeDefinitionSnapshot {
    typeName?: unknown;
    icon?: unknown;
    color?: unknown;
    inputs?: unknown;
    outputs?: unknown;
    controls?: unknown;
    controlValues?: Record<string, unknown> | null;
    inputDefaults?: Record<string, unknown> | null;
    width?: unknown;
}

/**
 * The record a saved node stores: identity, the name the user typed, geometry, collapse state and
 * the two value maps the user can change.
 *
 * Everything else a node draws or validates is definition-derived and rebuilt by hydration, so it
 * is deliberately absent here. The nine keys are always written, in this order, so every document
 * has one shape and no reader has to tell "absent because default" from "absent because old build".
 */
interface NodePersistedData {
    id: NodeId;
    type: string;
    userName: UserNameMap;
    x: number;
    y: number;
    width: number;
    collapsed: boolean;
    controlValues: ValueMap;
    inputDefaults: ValueMap;
}

/**
 * The complete state a live node holds, definition-derived blocks included.
 *
 * Used for in-memory copies (duplicate, paste, `addNode(instance)`), never for storage.
 */
interface NodeInternalData extends NodePersistedData {
    typeName: LocalizedNameMap;
    title: string;
    icon: string | null;
    color: string;
    height: number;
    inputs: Array<NodeInput | unknown>;
    outputs: NodeOutput[];
    controls: unknown[];
    /**
     * Placeholder state of the copied node.
     *
     * A copy of a placeholder is a placeholder until hydration resolves its type, so a duplicate
     * is drawn as one message instead of as a node with invented ports.
     */
    definitionMissing: boolean;
}

type ControlConstructor = new (definition?: NodeControlBaseDefinition) => NodeControlBase;

const CONTROL_CLASS_BY_TYPE: Record<string, ControlConstructor> = {
    dropdown: NodeControlDropdown,
    [MULTI_DROPDOWN_TYPE]: NodeControlDropdown,
    number: NodeControlNumber,
    text: NodeControlText,
};

/**
 * Payload for NodeData position updates.
 */
export class NodeDataPositionChangedPayload extends AppPayload {
    readonly nodeId: NodeId;
    readonly previousX: number;
    readonly previousY: number;
    readonly x: number;
    readonly y: number;

    constructor(nodeId: NodeId, previousX: number, previousY: number, x: number, y: number) {
        super('NodeData.PositionChanged.v1');
        this.nodeId = nodeId;
        this.previousX = previousX;
        this.previousY = previousY;
        this.x = x;
        this.y = y;
    }
}

/**
 * Payload for NodeData title updates.
 */
export class NodeDataTitleChangedPayload extends AppPayload {
    readonly nodeId: NodeId;
    readonly previousTitle: string | object;
    readonly title: string | object;

    constructor(nodeId: NodeId, previousTitle: string | object, title: string | object) {
        super('NodeData.TitleChanged.v1');
        this.nodeId = nodeId;
        this.previousTitle = previousTitle;
        this.title = title;
    }
}

/**
 * Payload for NodeData control value updates.
 */
export class NodeDataControlValueChangedPayload extends AppPayload {
    readonly nodeId: NodeId;
    readonly controlId: string;
    readonly previousValue: unknown;
    readonly value: unknown;

    constructor(nodeId: NodeId, controlId: string, previousValue: unknown, value: unknown) {
        super('NodeData.ControlValueChanged.v1');
        this.nodeId = nodeId;
        this.controlId = controlId;
        this.previousValue = previousValue;
        this.value = value;
    }
}

/**
 * Payload for NodeData input default updates.
 */
export class NodeDataInputDefaultChangedPayload extends AppPayload {
    readonly nodeId: NodeId;
    readonly inputKey: string;
    readonly previousValue: unknown;
    readonly value: unknown;

    constructor(nodeId: NodeId, inputKey: string, previousValue: unknown, value: unknown) {
        super('NodeData.InputDefaultChanged.v1');
        this.nodeId = nodeId;
        this.inputKey = inputKey;
        this.previousValue = previousValue;
        this.value = value;
    }
}

/**
 * Payload for NodeData capability issue updates.
 */
export class NodeDataCapabilityIssuesChangedPayload extends AppPayload {
    readonly nodeId: NodeId;
    readonly previousIssues: NodeCapabilityIssue[];
    readonly issues: NodeCapabilityIssue[];

    constructor(
        nodeId: NodeId,
        previousIssues: NodeCapabilityIssue[],
        issues: NodeCapabilityIssue[]
    ) {
        super('NodeData.CapabilityIssuesChanged.v1');
        this.nodeId = nodeId;
        this.previousIssues = previousIssues;
        this.issues = issues;
    }
}

function normalizeLegacyRuntimePath(value: unknown): unknown {
    if (typeof value !== 'string') {
        return value;
    }
    if (value.startsWith('/runtime/')) {
        return `/device${value}`;
    }
    if (value.startsWith('runtime/')) {
        return `/device/${value}`;
    }
    return value;
}

function normalizeNodeId(value: unknown, fallback = '0'): NodeId {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed || fallback;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }

    return fallback;
}

function localizedNameEquals(a: unknown, b: unknown): boolean {
    if (a === b) {
        return true;
    }
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
        return false;
    }
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) {
        return false;
    }
    return aKeys.every((key) =>
        Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
    );
}

function userNameMapEquals(a: unknown, b: unknown): boolean {
    if (a === b) {
        return true;
    }
    if (!a && !b) {
        return true;
    }
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
        return false;
    }

    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) {
        return false;
    }

    return aKeys.every((key) =>
        Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
    );
}

function capabilityIssuesEqual(a: NodeCapabilityIssue[], b: NodeCapabilityIssue[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let index = 0; index < a.length; index += 1) {
        const left = a[index];
        const right = b[index];
        if (
            left.nodeId !== right.nodeId ||
            left.scope !== right.scope ||
            left.message !== right.message ||
            left.capability !== right.capability ||
            left.controlId !== right.controlId ||
            left.inputId !== right.inputId ||
            left.source !== right.source
        ) {
            return false;
        }
    }
    return true;
}

/**
 * Mutable data container for a single node instance in a graph.
 * Keeps position, metadata, connector descriptors, and control/input values.
 *
 * Emitted events (`AppEvent` envelope):
 * - `position-changed` with `NodeData.PositionChanged.v1`
 * - `title-changed` with `NodeData.TitleChanged.v1`
 * - `control-value-changed` with `NodeData.ControlValueChanged.v1`
 * - `input-default-changed` with `NodeData.InputDefaultChanged.v1`
 * - `capability-issues-changed` with `NodeData.CapabilityIssuesChanged.v1`
 */
export class NodeData extends AppEventEmitter {
    id: NodeId;
    type: string;
    typeName: LocalizedNameMap;
    userName: UserNameMap;
    title: string;
    icon: string | null;
    color: string;
    x: number;
    y: number;
    width: number;
    height: number;
    inputs: Array<NodeInput | unknown>;
    outputs: NodeOutput[];
    controls: unknown[];
    controlValues: ValueMap;
    inputDefaults: ValueMap;
    collapsed: boolean;
    capabilityIssues: NodeCapabilityIssue[];

    /**
     * Whether this node is a placeholder: a node whose type no installed definition provides.
     *
     * The flag is in-memory state, not authored data: it is set by
     * `NodeGraph.hydrateNodesFromDefinitions()` and by nothing else, `toData()` never writes it,
     * and a successful hydration clears it. `#definitionMissing` rather than a public field, so
     * only {@link setDefinitionMissing} and hydration can change it.
     */
    #definitionMissing: boolean;

    constructor(payload: NodeDataPayload = {}) {
        super();
        this.id = normalizeNodeId(payload.id, '0');
        this.type = typeof payload.type === 'string' ? payload.type : 'default';
        const typeNameSource = payload.typeName ?? payload.title ?? this.type;
        this.typeName = cloneLocalizedName(typeNameSource, this.type);
        this.userName = normalizeUserNameMap(payload.userName, 'en');
        this.title = resolveNodeDisplayName({
            userName: this.userName,
            typeName: this.typeName,
            type: this.type,
        });
        this.icon = (normalizeLegacyRuntimePath(payload.icon) as string | null) || null;
        this.color = typeof payload.color === 'string' ? payload.color : '#5b7fc7';

        this.x = Number.isFinite(payload.x) ? (payload.x as number) : 0;
        this.y = Number.isFinite(payload.y) ? (payload.y as number) : 0;
        this.width = resolveNodeWidth({
            instanceWidth: payload.width,
        });
        this.height = Number.isFinite(payload.height) ? (payload.height as number) : 90;

        this.inputs = Array.isArray(payload.inputs)
            ? payload.inputs.map((inp) => this.#enrichInput(inp))
            : [];
        this.outputs = Array.isArray(payload.outputs)
            ? payload.outputs.map((out) => ({
                  ...(out as NodeOutput),
                  icon: normalizeLegacyRuntimePath((out as NodeOutput)?.icon),
              }))
            : [];
        this.controls = Array.isArray(payload.controls) ? payload.controls.slice() : [];
        this.controlValues =
            payload.controlValues && typeof payload.controlValues === 'object'
                ? { ...(payload.controlValues as ValueMap) }
                : {};
        this.inputDefaults =
            payload.inputDefaults && typeof payload.inputDefaults === 'object'
                ? { ...(payload.inputDefaults as ValueMap) }
                : {};
        this.collapsed = Boolean(payload.collapsed);
        this.capabilityIssues = normalizeCapabilityIssues(payload.capabilityIssues, this.id);
        // Only an in-memory copy sets this; a written document never carries it, because
        // `toData()` does not write it.
        this.#definitionMissing = payload.definitionMissing === true;
    }

    /**
     * Mark or unmark this node as a placeholder.
     *
     * Called by definition hydration only: a node whose type the active lookup cannot resolve is
     * a placeholder (it keeps its identity and geometry but shows no ports), and a node whose type
     * resolves again stops being one.
     *
     * @param flag - `true` marks a placeholder, anything else marks a normal node.
     */
    setDefinitionMissing(flag: boolean): void {
        this.#definitionMissing = flag === true;
    }

    /**
     * Whether this node currently is a placeholder.
     *
     * Renderers, connection drawing and deploy validation read this to explain a node that no
     * installed definition provides, instead of drawing or validating invented ports.
     *
     * @returns `true` while the node's type has no definition.
     */
    isDefinitionMissing(): boolean {
        return this.#definitionMissing;
    }

    #enrichInput(input: unknown): NodeInput | unknown {
        if (!input || typeof input !== 'object') {
            return input;
        }

        const enriched: NodeInput = {
            ...((input as NodeInput) ?? {}),
            icon: normalizeLegacyRuntimePath((input as NodeInput).icon),
        };

        if (enriched.defaultControl && !(enriched.defaultControl instanceof NodeControlBase)) {
            const controlDef =
                enriched.defaultControl && typeof enriched.defaultControl === 'object'
                    ? (enriched.defaultControl as NodeControlBaseDefinition)
                    : {};
            const controlType = typeof controlDef.type === 'string' ? controlDef.type : '';
            const ControlClass = CONTROL_CLASS_BY_TYPE[controlType] ?? NodeControlBase;
            enriched.defaultControl = new ControlClass(controlDef);
        }

        return enriched;
    }

    /**
     * Apply a definition-derived state snapshot to this node in one step.
     *
     * This is the hydration primitive: it writes the presentation and shape blocks a node
     * no longer stores (`typeName`, `icon`, `color`, `inputs`, `outputs`, `controls`, the
     * resolved `width`) plus the value maps that belong to those blocks. The values are
     * normalised through the same helpers the constructor and the setters use, so a
     * hydrated node is indistinguishable from one built from a full snapshot.
     *
     * It emits no events: hydration is silent by contract, so it can never mark a graph or
     * a collection as changed (Locked Decision 3). A `controlValues` map missing a control
     * key is completed from that control's `default`/`legacyDefault`, and `inputDefaults`
     * is limited to inputs the definition still declares.
     *
     * @param snapshot - Definition-derived state; absent keys are left untouched.
     * @returns `true` when at least one field actually changed.
     */
    applyDefinitionSnapshot(snapshot: NodeDefinitionSnapshot = {}): boolean {
        let changed = false;

        // A snapshot only exists for a node whose type resolved, so applying one ends the
        // placeholder state: the type is back, and with it the node's ports.
        if (this.#definitionMissing) {
            this.#definitionMissing = false;
            changed = true;
        }

        if (snapshot.typeName !== undefined) {
            const nextTypeName = cloneLocalizedName(snapshot.typeName, this.type);
            if (!localizedNameEquals(this.typeName, nextTypeName)) {
                this.typeName = nextTypeName;
                this.title = this.getDisplayName();
                changed = true;
            }
        }

        if (snapshot.icon !== undefined) {
            const nextIcon = (normalizeLegacyRuntimePath(snapshot.icon) as string | null) || null;
            if (nextIcon !== (this.icon || null)) {
                this.icon = nextIcon;
                changed = true;
            }
        }

        if (typeof snapshot.color === 'string' && snapshot.color !== this.color) {
            this.color = snapshot.color;
            changed = true;
        }

        if (Array.isArray(snapshot.inputs)) {
            const nextInputs = snapshot.inputs.map((input) => this.#enrichInput(input));
            if (JSON.stringify(nextInputs) !== JSON.stringify(this.inputs)) {
                this.inputs = nextInputs;
                changed = true;
            }
        }

        if (Array.isArray(snapshot.outputs)) {
            const nextOutputs = snapshot.outputs.map(
                (output) =>
                    ({
                        ...((output ?? {}) as NodeOutput),
                        icon: normalizeLegacyRuntimePath((output as NodeOutput)?.icon),
                    }) as NodeOutput
            );
            if (JSON.stringify(nextOutputs) !== JSON.stringify(this.outputs)) {
                this.outputs = nextOutputs;
                changed = true;
            }
        }

        // The stored controls and value maps are the baseline for the derivation below, so
        // they are read before the snapshot replaces the control block.
        const previousControls = this.controls;
        const definitionControls = Array.isArray(snapshot.controls)
            ? (snapshot.controls as Array<{ id: string }>)
            : (previousControls as Array<{ id: string }>);
        const nextControlValues = buildControlValuesForRuntimeSnapshot(
            definitionControls,
            snapshot.controlValues ?? this.controlValues,
            previousControls
        );
        const definitionInputs = Array.isArray(snapshot.inputs)
            ? (snapshot.inputs as Array<{ id: string }>)
            : (this.inputs as Array<{ id: string }>);
        const nextInputDefaults = filterRuntimeInputDefaults(
            definitionInputs.filter((input) => Boolean(input) && typeof input === 'object'),
            snapshot.inputDefaults ?? this.inputDefaults
        );

        if (
            Array.isArray(snapshot.controls) &&
            JSON.stringify(definitionControls) !== JSON.stringify(previousControls)
        ) {
            this.controls = definitionControls.slice();
            changed = true;
        }

        if (JSON.stringify(nextControlValues) !== JSON.stringify(this.controlValues)) {
            this.controlValues = nextControlValues;
            changed = true;
        }

        if (JSON.stringify(nextInputDefaults) !== JSON.stringify(this.inputDefaults)) {
            this.inputDefaults = nextInputDefaults;
            changed = true;
        }

        const nextWidth = resolveNodeWidth({
            instanceWidth: snapshot.width ?? this.width,
        });
        if (nextWidth !== this.width) {
            this.width = nextWidth;
            changed = true;
        }

        return changed;
    }

    setId(id: NodeId): void {
        this.id = normalizeNodeId(id, this.id || '0');
    }

    getId(): NodeId {
        return this.id;
    }

    getType(): string {
        return this.type;
    }

    getTypeName(): LocalizedNameMap {
        return { ...this.typeName };
    }

    getUserName(locale = 'en'): string | null {
        return resolveUserNameForLocale(this.userName, locale);
    }

    getUserNames(): UserNameMap {
        return cloneUserNameMap(this.userName);
    }

    getUserNameForLocale(locale: string): string | null {
        return resolveUserNameForLocale(this.userName, locale);
    }

    getDisplayName(locale = 'en'): string {
        return resolveNodeDisplayName({
            userName: this.userName,
            typeName: this.typeName,
            type: this.type,
            locale,
        });
    }

    setTypeName(typeName: unknown): void {
        const normalizedTypeName = cloneLocalizedName(typeName, this.type);
        if (localizedNameEquals(this.typeName, normalizedTypeName)) {
            return;
        }

        const previousTitle = this.title;
        this.typeName = normalizedTypeName;
        this.title = this.getDisplayName();
        this.#emitTitleChangedIfNeeded(previousTitle);
    }

    setUserName(userName: unknown, locale = 'en'): void {
        if (userName && typeof userName === 'object' && !Array.isArray(userName)) {
            this.setUserNames(userName as Record<string, unknown>);
            return;
        }

        this.setUserNameForLocale(locale, userName as string | null);
    }

    setUserNames(userNameMap: Record<string, unknown> | null): void {
        const normalizedUserNameMap = normalizeUserNameMap(userNameMap, 'en');
        if (userNameMapEquals(this.userName, normalizedUserNameMap)) {
            return;
        }

        const previousTitle = this.title;
        this.userName = normalizedUserNameMap;
        this.title = this.getDisplayName();
        this.#emitTitleChangedIfNeeded(previousTitle);
    }

    setUserNameForLocale(locale: string, userNameValue: string | null): void {
        const normalizedLocale = typeof locale === 'string' && locale.trim() ? locale.trim() : 'en';
        const normalizedValue = normalizeUserName(userNameValue);
        const nextMap: Record<string, string> = this.userName ? { ...this.userName } : {};

        if (normalizedValue) {
            nextMap[normalizedLocale] = normalizedValue;
        } else {
            delete nextMap[normalizedLocale];
        }

        const normalizedNextMap = Object.keys(nextMap).length > 0 ? nextMap : null;
        if (userNameMapEquals(this.userName, normalizedNextMap)) {
            return;
        }

        const previousTitle = this.title;
        this.userName = normalizedNextMap;
        this.title = this.getDisplayName();
        this.#emitTitleChangedIfNeeded(previousTitle);
    }

    clearUserName(locale = 'en'): void {
        this.setUserNameForLocale(locale, null);
    }

    clearAllUserNames(): void {
        this.setUserNames(null);
    }

    setPosition(x: number, y: number): void {
        const previousX = this.x;
        const previousY = this.y;
        const nextX = Number.isFinite(x) ? x : this.x;
        const nextY = Number.isFinite(y) ? y : this.y;

        if (Object.is(previousX, nextX) && Object.is(previousY, nextY)) {
            return;
        }

        this.x = nextX;
        this.y = nextY;
        this.#emit(
            'position-changed',
            new NodeDataPositionChangedPayload(this.id, previousX, previousY, this.x, this.y)
        );
    }

    setTitle(title: unknown): void {
        if (title === undefined || title === null || title === '') {
            return;
        }

        if (typeof title === 'object') {
            this.setTypeName(title);
            return;
        }

        this.setUserNameForLocale('en', title as string);
    }

    setControlValue(controlId: string, value: unknown): void {
        if (!controlId) {
            return;
        }
        const previousValue = this.controlValues[controlId];
        if (Object.is(previousValue, value)) {
            return;
        }

        this.controlValues[controlId] = value;
        this.#emit(
            'control-value-changed',
            new NodeDataControlValueChangedPayload(this.id, controlId, previousValue, value)
        );
    }

    setInputDefault(inputKey: string, value: unknown): void {
        if (!inputKey) {
            return;
        }
        const previousValue = this.inputDefaults[inputKey];
        if (Object.is(previousValue, value)) {
            return;
        }

        this.inputDefaults[inputKey] = value;
        this.#emit(
            'input-default-changed',
            new NodeDataInputDefaultChangedPayload(this.id, inputKey, previousValue, value)
        );
    }

    setCapabilityIssues(issues: unknown): void {
        const normalizedIssues = normalizeCapabilityIssues(issues, this.id);
        if (capabilityIssuesEqual(this.capabilityIssues, normalizedIssues)) {
            return;
        }

        const previousIssues = this.getCapabilityIssues();
        this.capabilityIssues = normalizedIssues;
        this.#emit(
            'capability-issues-changed',
            new NodeDataCapabilityIssuesChangedPayload(
                this.id,
                previousIssues,
                this.getCapabilityIssues()
            )
        );
    }

    clearCapabilityIssues(): void {
        this.setCapabilityIssues([]);
    }

    getCapabilityIssues(): NodeCapabilityIssue[] {
        return this.capabilityIssues.map((issue) => ({ ...issue }));
    }

    hasCapabilityIssues(): boolean {
        return this.capabilityIssues.length > 0;
    }

    getInputAllowedTypes(inputId: string): string[] {
        const input = this.inputs.find(
            (inp): inp is NodeInput =>
                Boolean(inp) && typeof inp === 'object' && (inp as NodeInput).id === inputId
        );
        if (!input) {
            throw new Error(`Input '${inputId}' not found in node '${this.id}'`);
        }
        if (!input.allowedTypes || input.allowedTypes.length === 0) {
            throw new Error(
                `Input '${inputId}' in node '${this.id}' missing required allowedTypes`
            );
        }
        return input.allowedTypes;
    }

    getOutputType(outputId: string): string {
        const output = this.outputs.find((out) => out.id === outputId);
        if (!output) {
            throw new Error(`Output '${outputId}' not found in node '${this.id}'`);
        }

        const dynamicTypeControlId = (output as Record<string, unknown>).outputTypeControl;
        const dynamicTypeMap = (output as Record<string, unknown>).outputTypeByControlValue;
        if (
            typeof dynamicTypeControlId === 'string' &&
            dynamicTypeControlId.trim() &&
            dynamicTypeMap &&
            typeof dynamicTypeMap === 'object'
        ) {
            const selectedValue = this.controlValues?.[dynamicTypeControlId];
            const resolvedType = (dynamicTypeMap as Record<string, unknown>)[
                String(selectedValue ?? '')
            ];
            if (typeof resolvedType === 'string' && resolvedType.trim()) {
                return resolvedType;
            }
        }

        if (!output.outputType) {
            throw new Error(
                `Output '${outputId}' in node '${this.id}' missing required outputType`
            );
        }
        return output.outputType;
    }

    /**
     * Write the persisted node record: exactly the nine keys the user authored.
     *
     * The definition-derived blocks (`typeName`, `title`, `icon`, `color`, `height`, `inputs`,
     * `outputs`, `controls`) are not stored; hydration rebuilds them from the node definition on
     * every path that materialises a node. `controlValues` is written complete, because the
     * legacy-default seeding path needs one entry point for a missing key.
     *
     * @returns The persistent node record, safe to `JSON.stringify()`.
     */
    toData(): NodePersistedData {
        return {
            id: this.id,
            type: this.type,
            userName: cloneUserNameMap(this.userName),
            x: this.x,
            y: this.y,
            width: this.width,
            collapsed: this.collapsed,
            controlValues: { ...this.controlValues },
            inputDefaults: { ...this.inputDefaults },
        };
    }

    /**
     * Copy the complete in-memory state, definition-derived blocks included.
     *
     * Used for in-memory copies — duplicate, paste, `addNode(instance)` — so a copied node is
     * complete even without waiting for hydration. The result is plain data that the `NodeData`
     * constructor accepts: an input's `defaultControl` instance is converted back to its
     * definition by `#copyInput()`. The placeholder flag travels with the copy, so a duplicated
     * placeholder stays one; hydration still has the last word.
     *
     * @returns Full node state; never written to a document.
     */
    toInternalData(): NodeInternalData {
        return {
            ...this.toData(),
            typeName: { ...this.typeName },
            title: this.title,
            icon: this.icon,
            color: this.color,
            height: this.height,
            inputs: this.inputs.map((inp) => this.#copyInput(inp)),
            outputs: this.outputs.slice(),
            controls: this.controls.slice(),
            definitionMissing: this.#definitionMissing,
        };
    }

    /**
     * Copy one input descriptor for an in-memory copy.
     *
     * A hydrated input's `defaultControl` is a `NodeControlBase` instance, while the constructor
     * expects the plain definition, so an instance is converted back here. This is a copy
     * helper, not a storage serialiser: `toData()` never sees an input descriptor at all.
     *
     * @param input - Input descriptor as the model holds it.
     * @returns Plain copy with any control instance replaced by its definition.
     */
    #copyInput(input: unknown): NodeInput | unknown {
        if (!input || typeof input !== 'object') {
            return input;
        }

        const copied: NodeInput = { ...((input as NodeInput) ?? {}) };

        if (copied.defaultControl instanceof NodeControlBase) {
            copied.defaultControl = copied.defaultControl.getDefinition();
        }

        return copied;
    }

    static fromData(data: NodeDataPayload = {}): NodeData {
        return new NodeData(data);
    }

    #emitTitleChangedIfNeeded(previousTitle: string | object): void {
        if (Object.is(previousTitle, this.title)) {
            return;
        }

        this.#emit(
            'title-changed',
            new NodeDataTitleChangedPayload(this.id, previousTitle, this.title)
        );
    }

    #emit(name: string, payload: AppPayload): void {
        this.emit(name, payload);
    }
}

export default NodeData;
