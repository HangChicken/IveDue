import { h, icon, extLink } from "../utils/dom.js";
import { SIGN_IN_URL } from "../utils/store.js";

/**
 * First-run states before ANY successful sync (P1-B): never render "Nothing due" here.
 * Returns null when the normal list should render.
 */
export function firstRunState(v, { onRetry, large = false }) {
  const hasData = v.state["term.dues"].length > 0;
  if (hasData || !v.neverSynced) return null;
  const status = v.state["sync.status"]?.state;
  const cls = ["td-empty", large && "td-empty--lg"];
  const pending = !v.bgUnavailable && (v.syncing || status === "idle");
  if (pending) {
    return h("div", { class: cls }, icon("refresh", { size: 20, className: "td-spin" }), h("p", { text: "Syncing your courses from learn.ivey.ca…" }));
  }
  if (status === "session_expired") {
    return h("div", { class: cls }, icon("logIn", { size: 20 }), h("p", { text: "Sign in to learn.ivey.ca, then refresh." }),
      extLink(SIGN_IN_URL, { class: "td-btn td-btn--primary" }, "Sign in", icon("external", { size: 13 })));
  }
  const reason = v.bgUnavailable
    ? "Extension sync paused."
    : status === "offline"
      ? "You’re offline."
      : status === "error"
        ? "Couldn’t refresh from Canvas."
        : "";
  return h("div", { class: cls }, icon("alert", { size: 20 }),
    reason ? h("p", { class: "td-empty-strong", text: reason }) : null,
    h("p", { text: v.bgUnavailable ? "Click Retry, or close and reopen IveDue." : "Not synced yet — your courses haven’t loaded." }),
    h("button", { class: "td-btn td-btn--sm", attrs: { type: "button" }, dataset: { focusKey: "firstrun:retry" }, text: "Retry", on: { click: onRetry } }));
}

/** Whether the top banner would only duplicate the first-run card (P2-2): the card already explains it. */
export function bannerDuplicatesFirstRun(v) {
  if (!v.neverSynced || v.state["term.dues"].length > 0) return false;
  const pending = !v.bgUnavailable && (v.syncing || v.state["sync.status"]?.state === "idle");
  return !pending;
}
