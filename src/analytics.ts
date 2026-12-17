import posthog from 'posthog-js';
import { LANG } from './i18n';

/**
 * Anonymous usage statistics, sent to PostHog (EU cloud).
 *
 * - No cookie and nothing stored in the browser (persistence "memory"): each
 *   visit is a new anonymous visitor, and no consent banner is needed.
 * - No session recording, no autocapture: only the page view and the events
 *   below, with game data only (level, time, clicks, stars, language). Never the pseudo
 *   or the e-mail of the leaderboard.
 * - The part of the address after # is removed: challenge links carry the
 *   sender's pseudo there (#defi-<pseudo>-...).
 * - Off on file:// (the tests) and on localhost.
 */
const KEY = 'phc_AGfiDf5iix6BVXP9RBkxj6DKzqvHsMjcE3AyLgQSiBez';
const ON = location.protocol === 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';

if (ON) {
  try {
    posthog.init(KEY, {
      api_host: 'https://eu.i.posthog.com',
      persistence: 'memory',
      person_profiles: 'never',
      autocapture: false,
      capture_pageview: true,
      capture_pageleave: true,
      disable_session_recording: true,
      disable_surveys: true,
      before_send: (e) => {
        // Every address PostHog adds ($current_url, $session_entry_url, ...).
        if (e?.properties) for (const [k, v] of Object.entries(e.properties)) {
          if (typeof v === 'string' && /^https?:\/\//.test(v)) e.properties[k] = v.split('#')[0];
        }
        // Every event, page views included, says which language the game is in.
        if (e?.properties) e.properties.lang = LANG;
        return e;
      },
    });
  } catch { /* statistics must never break the game */ }
}

export type Event =
  | 'game_started' | 'game_completed' | 'game_quit'
  | 'challenge_link_opened'
  | 'leaderboard_opened' | 'leaderboard_joined' | 'leaderboard_left'
  | 'about_opened' | 'share_message_copied' | 'badge_copied'
  | 'language_switched' | 'shortcuts_doc_opened' | 'docs_cta_clicked';

export function track(event: Event, props?: Record<string, string | number | boolean | null>) {
  if (!ON) return;
  try { posthog.capture(event, props); } catch { /* ignore */ }
}
