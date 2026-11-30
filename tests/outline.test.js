import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { pickOutlineCourse, handleRuntimeMessage, isAllowedSender } from "../extension/src/background.js";
import { createStorageManager, STORAGE_KEYS } from "../extension/src/services/storage-manager.js";

const src = fs.readFileSync(new URL("../extension/src/content/ivey-tools.js", import.meta.url), "utf8");
function load(html) {
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  dom.window.eval(src);
  const api = dom.window.__IVEDUE_OUTLINE_TEST__;
  return { parse: () => JSON.parse(JSON.stringify(api.parseOutline(dom.window.document))), code: () => api.outlineCode(dom.window.document) };
}

// Shape of Ivey's Course Outline tool (apps2.ivey.ca/lti/CourseOutline), per the 9084 IEF outline.
const IEF = `<h2>Ivey Essentials Finance 9084‐2 IEF</h2><h2>Evaluation Components</h2>
<table><tr><th>Component</th><th>Description</th><th>Type</th><th>% of Grade</th></tr>
<tr><td>Contribution</td><td>Individual Class Contribution</td><td>Participation</td><td>35%</td></tr>
<tr><td>Individual Assessment</td><td>Individual Assessment</td><td>Quiz</td><td>25%</td></tr>
<tr><td>Group Project</td><td>Group Project (joint with Leadership and Operations)</td><td>Team Assignment</td><td>40%</td></tr>
<tr><td>Total:</td><td></td><td></td><td>100%</td></tr></table>`;

test("parseOutline reads the % of Grade table and sums Class Contribution", () => {
  const { parse, code } = load(IEF);
  const out = parse();
  assert.equal(out.contribution, 35);
  assert.deepEqual(out.components.map((c) => [c.name, c.percent]), [["Contribution", 35], ["Individual Assessment", 25], ["Group Project", 40]]);
  assert.equal(code(), "9084-2", "handles the U+2010 hyphen in outline headings");
});

test("parseOutline ignores tables that are not a full weight breakdown", () => {
  const { parse } = load(`<h1>Course 9086-2</h1><table><tr><td>Step</td><td>Deadline</td></tr><tr><td>1</td><td>10 days</td></tr></table>
    <table><tr><td>Item</td><td>%</td></tr><tr><td>Quiz</td><td>20%</td></tr></table>`);
  assert.equal(parse(), null);
});

test("pickOutlineCourse prefers the exact section, then the newest course with that number", () => {
  const courses = [
    { id: "100", courseCode: "9084-1 IEF", name: "9084-Ivey Essentials Finance" },
    { id: "6888", courseCode: "9084-2 IEF", name: "9084-Ivey Essentials Finance" },
    { id: "6900", courseCode: "9086-2 IEO", name: "9086-Ivey Essentials Operations", accessRestricted: true }
  ];
  assert.equal(pickOutlineCourse(courses, "9084-2").id, "6888");
  assert.equal(pickOutlineCourse(courses, "9084-3").id, "6888");
  assert.equal(pickOutlineCourse(courses, "9086-2"), null, "restricted courses are skipped");
  assert.equal(pickOutlineCourse(courses, "abc"), null);
});

test("saveOutlineWeights fills Contribution once and never overwrites a typed value", async () => {
  const mem = { [STORAGE_KEYS.CATALOG_COURSES]: [{ id: "6888", courseCode: "9084-2 IEF", name: "9084-Ivey Essentials Finance" }] };
  const area = {
    get: async (keys) => Object.fromEntries((keys || Object.keys(mem)).filter((k) => k in mem).map((k) => [k, mem[k]])),
    set: async (obj) => Object.assign(mem, obj),
    remove: async (keys) => [].concat(keys).forEach((k) => delete mem[k])
  };
  const storage = createStorageManager(area);
  const deps = { storage, onStateMutated: async () => {} };
  const msg = { type: "saveOutlineWeights", courseCode: "9084-2", contribution: 35, components: [{ name: "Contribution", percent: 35 }] };
  assert.equal(isAllowedSender(msg, { id: "x", url: "https://apps2.ivey.ca/lti/CourseOutline/provider/tool" }, "x"), true);
  const res = await handleRuntimeMessage(msg, deps);
  assert.equal(res.ok, true);
  assert.equal(mem[STORAGE_KEYS.GRADE_ALLOCATIONS]["6888"].contributionWeight, 35);
  assert.equal(mem[STORAGE_KEYS.GRADE_ALLOCATIONS]["6888"].source, "outline");

  mem[STORAGE_KEYS.GRADE_ALLOCATIONS] = { "6888": { contributionWeight: 30 } }; // user typed 30
  const again = await handleRuntimeMessage(msg, deps);
  assert.equal(again.skipped, "manual");
  assert.equal(mem[STORAGE_KEYS.GRADE_ALLOCATIONS]["6888"].contributionWeight, 30);
});
