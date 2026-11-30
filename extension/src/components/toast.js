import { h } from "../utils/dom.js";

/** Bottom toast; an action (e.g. Undo) renders as a button and runs once. */
export function createToast(toast) {
  if (!toast) return null;
  return h(
    "div",
    { class: `td-toast td-toast--${toast.tone}`, attrs: { role: "status" } },
    h("span", { text: toast.text }),
    toast.action
      ? h("button", {
          class: "td-toast-action",
          attrs: { type: "button" },
          dataset: { focusKey: "toast-action" },
          text: toast.action.label,
          on: { click: () => toast.action.run() }
        })
      : null
  );
}
