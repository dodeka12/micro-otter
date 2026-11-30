// Copyright (c) 2025 Christian Perwass; SPDX-License-Identifier: GPL-3.0-only

/**
 * Build the standalone privacy-notice URL for one app locale.
 *
 * The notice is a static, script-free document copied verbatim into every bundle, so it cannot read
 * the app's `I18nService`. It selects a language section with the URL fragment and falls back to
 * English when no section matches. Keeping the URL in one helper means the title-bar menu, the
 * About dialog and the first-run gate cannot drift.
 *
 * @param localeCode Active app locale code, for example `de`.
 * @returns `/privacy.html#<code>`, or `/privacy.html` when no code is known.
 */
export function privacyNoticeUrl(localeCode: string | null | undefined): string {
    const locale = String(localeCode ?? '').trim();
    return locale ? `/privacy.html#${encodeURIComponent(locale)}` : '/privacy.html';
}
