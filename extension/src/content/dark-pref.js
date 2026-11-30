// IveDue — one rule for "is dark mode on right now", shared by the Learn and Breakout tool scripts.
// mode: "off" | "auto" (follow system) | "schedule" (from..to, local time, may cross midnight) | "on"
(function (root) {
  "use strict";
  function minutes(hhmm, fallback) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return fallback;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  root.__ivedueDarkOn = function (mode, from, to, now, systemDark) {
    if (mode === "on") return true;
    if (mode === "off") return false;
    if (mode === "schedule") {
      var start = minutes(from, 19 * 60);
      var end = minutes(to, 7 * 60);
      var t = now.getHours() * 60 + now.getMinutes();
      if (start === end) return true;
      return start < end ? t >= start && t < end : t >= start || t < end;
    }
    return Boolean(systemDark);
  };
})(typeof window !== "undefined" ? window : globalThis);
