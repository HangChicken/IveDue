import { h, icon, extLink } from "../utils/dom.js";
import { SIGN_IN_URL } from "../utils/store.js";

/**
 * Gentle status banner. Cached data below is ALWAYS kept visible.
 * syncStatus.state: idle | syncing | ok | session_expired | offline | error
 */
export function createStatusBanner(syncStatus, { hasData, onRetry, bgUnavailable = false }) {
  const state = syncStatus?.state;
  if (bgUnavailable) {
    return h(
      "div",
      { class: "td-banner td-banner--warn", attrs: { role: "status" } },
      icon("alert", { size: 16 }),
      h("div", { class: "td-banner-text" }, h("strong", { text: "Extension sync paused." }), h("span", { text: hasData ? " Showing cached data — click Retry, or close and reopen IveDue." : " Click Retry, or close and reopen IveDue." })),
      h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Retry", on: { click: onRetry } })
    );
  }
  if (state === "session_expired") {
    return h(
      "div",
      { class: "td-banner td-banner--info", attrs: { role: "status" } },
      icon("logIn", { size: 16 }),
      h("div", { class: "td-banner-text" },
        h("strong", { text: "Sign in to learn.ivey.ca to refresh." }),
        h("span", { text: hasData ? " Showing your last synced list. Opens Canvas and syncs automatically." : " Opens Canvas and syncs automatically once loaded." })
      ),
      extLink(SIGN_IN_URL, { class: "td-btn td-btn--primary td-btn--sm" }, "Sign in", icon("external", { size: 13 })),
      h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Retry", on: { click: onRetry } })
    );
  }
  if (state === "offline") {
    return h(
      "div",
      { class: "td-banner td-banner--neutral", attrs: { role: "status" } },
      icon("alert", { size: 16 }),
      h("div", { class: "td-banner-text", text: "You’re offline — showing cached data." }),
      h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Retry", on: { click: onRetry } })
    );
  }
  if (state === "error") {
    return h(
      "div",
      { class: "td-banner td-banner--warn", attrs: { role: "status" } },
      icon("alert", { size: 16 }),
      h("div", { class: "td-banner-text" }, h("strong", { text: "Couldn’t refresh from Canvas." }), h("span", { text: hasData ? " Showing cached data. Try again in a moment." : " Check your connection and try again." })),
      h("button", { class: "td-btn td-btn--ghost td-btn--sm", attrs: { type: "button" }, text: "Retry", on: { click: onRetry } })
    );
  }
  const failed = Array.isArray(syncStatus?.failedCourseIds) ? syncStatus.failedCourseIds.length : 0;
  if (state === "ok" && failed > 0) {
    return h(
      "div",
      { class: "td-banner td-banner--neutral td-banner--slim", attrs: { role: "status" } },
      icon("alert", { size: 14 }),
      h("div", { class: "td-banner-text", text: `${failed} course${failed === 1 ? "" : "s"} couldn’t refresh — showing what loaded.` })
    );
  }
  return null;
}
