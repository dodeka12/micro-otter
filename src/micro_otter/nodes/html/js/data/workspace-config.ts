export interface WorkspaceConfigData {
	activeCollectionId?: string | null;
	selectedDeviceRuntimeId?: string | null;
	viewLayout?: Record<string, unknown> | null;
	locale?: string | null;
	theme?: string | null;
	collectionManager?: Record<string, unknown> | null;
	/** Version the demo welcome dialog was last shown for; additive, so no database bump. */
	demoWelcomeVersion?: string | null;
}

/**
 * Comparison key of the demo welcome dialog.
 *
 * The leading `major.minor` of a version string, so a patch release does not re-show the dialog
 * (a `1.44.3.dev1+gbb05ead28.d20261128` build keys as `1.44`). A value that does not start with
 * two dotted numbers is returned trimmed, which keeps a garbage record from matching anything
 * sensible and from being erased.
 *
 * @param version - Version string, or anything a stored record held.
 * @returns The comparison key; `''` for an empty or non-string value.
 */
export function demoWelcomeVersionKey(version: string): string {
	const raw = typeof version === 'string' ? version.trim() : '';
	const match = /^(\d+)\.(\d+)(?:\.|$)/.exec(raw);
	return match ? `${match[1]}.${match[2]}` : raw;
}

function normalizeOptionalString(value: unknown): string | null {
	if (typeof value !== 'string') {
		return null;
	}
	const trimmed = value.trim();
	return trimmed || null;
}

function normalizeOptionalObject(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object') {
		return null;
	}
	return value as Record<string, unknown>;
}

export class WorkspaceConfig {
	activeCollectionId: string | null;

	selectedDeviceRuntimeId: string | null;

	viewLayout: Record<string, unknown> | null;

	locale: string | null;

	theme: string | null;

	collectionManager: Record<string, unknown> | null;

	/** Version the demo welcome dialog was last shown for, if any. */
	demoWelcomeVersion: string | null;

	constructor({
		activeCollectionId = null,
		selectedDeviceRuntimeId = null,
		viewLayout = null,
		locale = null,
		theme = null,
		collectionManager = null,
		demoWelcomeVersion = null,
	}: WorkspaceConfigData = {}) {
		this.activeCollectionId = normalizeOptionalString(activeCollectionId);
		this.selectedDeviceRuntimeId = normalizeOptionalString(selectedDeviceRuntimeId);
		this.viewLayout = normalizeOptionalObject(viewLayout);
		this.locale = normalizeOptionalString(locale);
		this.theme = normalizeOptionalString(theme);
		this.collectionManager = normalizeOptionalObject(collectionManager);
		this.demoWelcomeVersion = normalizeOptionalString(demoWelcomeVersion);
	}

	toData(): Required<WorkspaceConfigData> {
		return {
			activeCollectionId: this.activeCollectionId,
			selectedDeviceRuntimeId: this.selectedDeviceRuntimeId,
			viewLayout: this.viewLayout,
			locale: this.locale,
			theme: this.theme,
			collectionManager: this.collectionManager,
			demoWelcomeVersion: this.demoWelcomeVersion,
		};
	}

	static fromData(data: WorkspaceConfigData = {}): WorkspaceConfig {
		return new WorkspaceConfig({
			activeCollectionId: normalizeOptionalString(data.activeCollectionId),
			selectedDeviceRuntimeId: normalizeOptionalString(data.selectedDeviceRuntimeId),
			viewLayout: normalizeOptionalObject(data.viewLayout),
			locale: normalizeOptionalString(data.locale),
			theme: normalizeOptionalString(data.theme),
			collectionManager: normalizeOptionalObject(data.collectionManager),
			demoWelcomeVersion: normalizeOptionalString(data.demoWelcomeVersion),
		});
	}
}
