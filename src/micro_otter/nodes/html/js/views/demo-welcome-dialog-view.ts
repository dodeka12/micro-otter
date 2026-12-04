// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * @file DemoWelcomeDialogView - the once-per-feature-release welcome that points at the demos.
 *
 * The dialog is presentational: it receives the starter demo's title, the documentation URL and a
 * callback for *Browse demos*. The workspace decides when it is due (the stored
 * `demoWelcomeVersion`) and performs any insert; the dialog only reports what the user chose.
 */

import { ModalDialogView } from './modal-dialog-view.js';
import { MessageView } from './message-view.js';
import { MarkdownView } from './markdown-view.js';
import { IconProvider } from './icon-provider.js';
import { ButtonControl } from './controls/custom-runtime-controls.js';
import { PROJECT_LINKS } from '../core/project-links.js';

type ModalDialogViewOptions = ConstructorParameters<typeof ModalDialogView>[0];
type LoggerLike = ModalDialogViewOptions extends { logger?: infer T } ? T : unknown;
type I18nServiceLike = ModalDialogViewOptions extends { i18nService?: infer T } ? T : unknown;

/** Options accepted by {@link DemoWelcomeDialogView}. */
export interface DemoWelcomeDialogViewOptions {
    /** Title of the starter demo, or `null` when the catalogue is unavailable. */
    starterTitle?: string | null;
    /** Documentation URL the pointer list links to. */
    docsUrl?: string;
    /** Called after the dialog has closed itself, so the picker never stacks behind it. */
    onBrowseDemos?: (() => void) | null;
    i18nService?: I18nServiceLike;
    logger?: LoggerLike;
    id?: string | null;
}

/**
 * Welcome dialog that offers the starter demo and points at the shelf and the docs.
 *
 * A confirm only means "open the starter"; the caller checks whether a starter exists before it
 * inserts anything.
 */
export class DemoWelcomeDialogView extends ModalDialogView {
    /** Title of the starter demo the confirm button offers, or `null`. */
    starterTitle: string | null;

    /** Documentation URL rendered into the pointer list. */
    docsUrl: string;

    private _onBrowseDemos: () => void;
    private _introView: MessageView | null;
    private _pointersView: MarkdownView | null;

    /**
     * @param options - Starter title, documentation URL and the browse callback.
     */
    constructor({
        starterTitle = null,
        docsUrl = PROJECT_LINKS.docs,
        onBrowseDemos = null,
        i18nService = null,
        logger = null,
        id = 'demo-welcome',
    }: DemoWelcomeDialogViewOptions = {}) {
        super({
            title: 'Welcome',
            icon: IconProvider.nodeLibrary,
            id,
            i18nService,
            logger,
        });

        this.title = this.t('demo.welcome.title');
        this.starterTitle = typeof starterTitle === 'string' && starterTitle.trim() ? starterTitle : null;
        this.docsUrl = typeof docsUrl === 'string' && docsUrl.trim() ? docsUrl : PROJECT_LINKS.docs;
        this._onBrowseDemos = typeof onBrowseDemos === 'function' ? onBrowseDemos : () => {};
        this._introView = null;
        this._pointersView = null;

        if (this.starterTitle) {
            this.confirmLabel = this.t('demo.welcome.openStarter', { title: this.starterTitle });
            this.cancelLabel = this.t('demo.welcome.notNow');
        } else {
            // No catalogue means nothing to open: one acknowledgement action, no cancel.
            this.confirmLabel = this.t('demo.welcome.start');
            this.cancelLabel = this.t('demo.welcome.notNow');
            this.showCancel = false;
        }
    }

    override beforeDetach(): void {
        this._introView?.detach();
        this._introView = null;
        this._pointersView?.detach();
        this._pointersView = null;
        super.beforeDetach();
    }

    protected override _buildBody(): HTMLElement {
        const body = document.createElement('div');
        body.className = 'modal-dialog__body demo-welcome';

        const introHost = document.createElement('div');
        introHost.className = 'demo-welcome__intro';
        body.appendChild(introHost);
        this._introView = new MessageView({
            text: this.t('demo.welcome.intro'),
            tone: 'default',
            i18nService: this._i18nService,
            logger: this._logger,
        });
        this._introView.attachTo(introHost);

        const pointersHost = document.createElement('div');
        pointersHost.className = 'demo-welcome__pointers';
        body.appendChild(pointersHost);
        this._pointersView = new MarkdownView({
            markdown: this._pointersMarkdown(),
            scrollable: false,
            i18nService: this._i18nService,
            logger: this._logger,
        });
        this._pointersView.attachTo(pointersHost);

        const actions = document.createElement('div');
        actions.className = 'demo-welcome__actions';
        body.appendChild(actions);
        const browseButton = new ButtonControl({
            label: this.t('demo.welcome.browse'),
            style: 'secondary',
        });
        browseButton.onClick(() => {
            // Close first: the picker replaces the modal host, and a dialog must never be stacked
            // behind another one.
            this.cancel();
            this._onBrowseDemos();
        });
        browseButton.render(actions);

        return body;
    }

    /**
     * Build the pointer list the dialog shows.
     *
     * The three lines are translated, so the Markdown link to the documentation stays a real,
     * allow-listed link (`target="_blank"` and `rel="noopener noreferrer"` come from the
     * renderer).
     *
     * @returns Markdown source with one bullet per pointer.
     */
    private _pointersMarkdown(): string {
        return [
            this.t('demo.welcome.pointerMenu'),
            this.t('demo.welcome.pointerSettings'),
            this.t('demo.welcome.pointerDocs', { url: this.docsUrl }),
        ].join('\n');
    }
}
