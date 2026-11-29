/**
 * Pure RFC 5545 iCalendar (`.ics`) exporter (`extension/src/utils/ics.js`).
 * Exports open deadlines, exams, and sessions locally in the browser — zero external server.
 */

function toIcsUtcStamp(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(raw) {
  return String(raw || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldIcsLine(line) {
  if (line.length <= 73) return line;
  const parts = [];
  let rest = line;
  parts.push(rest.slice(0, 73));
  rest = rest.slice(73);
  while (rest.length > 0) {
    parts.push(` ${rest.slice(0, 72)}`);
    rest = rest.slice(72);
  }
  return parts.join("\r\n");
}

/**
 * Build a standards-compliant `.ics` string from `DueModel.entries` (or raw `DueItem[]`).
 */
export function buildIcsCalendar(entriesOrItems, { now = new Date(), timeZone = "America/Toronto" } = {}) {
  const dtStamp = toIcsUtcStamp(now.toISOString()) || "20261128T000000Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//IveDue//Ivey Canvas Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:IveDue Agenda",
    `X-WR-TIMEZONE:${timeZone}`
  ];

  for (const raw of Array.isArray(entriesOrItems) ? entriesOrItems : []) {
    const item = raw?.item ? raw.item : raw;
    if (!item || !item.dueAt) continue;
    if (raw?.completed || raw?.isPast) continue;

    const startUtc = toIcsUtcStamp(item.dueAt);
    if (!startUtc) continue;

    let endUtc = item.endAt ? toIcsUtcStamp(item.endAt) : "";
    if (!endUtc || endUtc <= startUtc) {
      // Default 30-min block for deadlines so they appear cleanly on mobile/desktop calendars
      const startMs = Date.parse(item.dueAt);
      endUtc = toIcsUtcStamp(new Date(startMs + 30 * 60_000).toISOString());
    }

    const prefix = item.courseCode ? `[${item.courseCode}] ` : "";
    const summary = `${prefix}${item.title || "Canvas Item"}`;
    const descParts = [];
    if (item.courseName) descParts.push(`Course: ${item.courseName}`);
    if (typeof item.pointsPossible === "number") descParts.push(`Points: ${item.pointsPossible}`);
    if (item.assignmentUrl) descParts.push(`Open: ${item.assignmentUrl}`);

    lines.push("BEGIN:VEVENT");
    lines.push(foldIcsLine(`UID:${escapeIcsText(item.id)}@ivedue.local`));
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${startUtc}`);
    lines.push(`DTEND:${endUtc}`);
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`));
    if (item.locationName) {
      lines.push(foldIcsLine(`LOCATION:${escapeIcsText(item.locationName)}`));
    }
    if (item.assignmentUrl) {
      lines.push(foldIcsLine(`URL:${String(item.assignmentUrl).replace(/[\r\n]/g, "")}`));
    }
    if (descParts.length) {
      lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`));
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
