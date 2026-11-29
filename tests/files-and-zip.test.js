import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "../extension/vendor/fflate.esm.mjs";
import { normalizeCourseFiles } from "../extension/src/services/sync-service.js";
import {
  sanitizeZipSegment,
  buildUniqueZipPath,
  packageCourseFilesToZip
} from "../extension/src/utils/zip-packager.js";

test("normalizeCourseFiles combines folders, files, and module File items (even if /files tab returns empty)", () => {
  const course = { id: "1001", courseCode: "9084 IEF", name: "9084-Ivey Essentials Finance" };
  const modules = [
    {
      id: "m10",
      name: "Session 10: Cost of Capital",
      sessionNumber: 10,
      topic: "Cost of Capital",
      moduleUrl: "https://learn.ivey.ca/courses/1001/modules#context_module_m10",
      items: [
        { id: "i1", contentId: "5001", title: "Teletech Case.pdf", type: "File", url: "https://learn.ivey.ca/courses/1001/modules/items/i1" },
        { id: "i2", contentId: "5002", title: "Session 10 Slides.pptx", type: "File", url: "https://learn.ivey.ca/courses/1001/modules/items/i2" }
      ]
    }
  ];

  const files = normalizeCourseFiles({
    rawFiles: [
      {
        id: "5001",
        display_name: "Teletech Case.pdf",
        filename: "Teletech_Case.pdf",
        folder_id: "90",
        size: 204800,
        "content-type": "application/pdf",
        updated_at: "2026-11-28T10:00:00Z",
        url: "https://learn.ivey.ca/files/5001/download?download_frd=1"
      },
      {
        id: "5099",
        display_name: "Locked Answer Key.pdf",
        locked_for_user: true,
        url: null
      }
    ],
    rawFolders: [{ id: "90", full_name: "course files/Cases" }],
    modules,
    extraFileMetas: [
      {
        id: "5002",
        display_name: "Session 10 Slides.pptx",
        filename: "Session_10_Slides.pptx",
        size: 1024000,
        "content-type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        url: "https://learn.ivey.ca/files/5002/download?download_frd=1"
      }
    ],
    course
  });

  assert.equal(files.length, 2, "Locked item skipped; folder file + module extra file preserved");
  assert.equal(files[0].id, "5001");
  assert.equal(files[0].sessionNumber, 10);
  assert.equal(files[0].folderPath, "Cases");
  assert.equal(files[0].extension, "pdf");
  assert.equal(files[1].id, "5002");
  assert.equal(files[1].extension, "pptx");
  assert.equal(files[1].sessionNumber, 10);
});

test("sanitizeZipSegment & buildUniqueZipPath strip path traversal and disambiguate duplicates", () => {
  assert.equal(sanitizeZipSegment("../etc/passwd"), "-etc-passwd");
  assert.equal(sanitizeZipSegment(".."), "item");

  const used = new Set();
  const f1 = {
    id: "1",
    courseCode: "9084 IEF",
    sessionNumber: 10,
    displayName: "Lecture Deck.pptx",
    extension: "pptx"
  };
  const p1 = buildUniqueZipPath(f1, used);
  const p2 = buildUniqueZipPath(f1, used);
  assert.equal(p1, "9084 IEF/Session 10/Lecture Deck.pptx");
  assert.equal(p2, "9084 IEF/Session 10/Lecture Deck (2).pptx");
});

test("packageCourseFilesToZip creates valid round-trip ZIP and isolates skipped files cleanly", async () => {
  const sampleFiles = [
    {
      id: "1",
      courseCode: "9084",
      sessionNumber: 10,
      displayName: "Brief.pdf",
      extension: "pdf",
      size: 11,
      downloadUrl: "https://learn.ivey.ca/files/1/download"
    },
    {
      id: "2",
      courseCode: "9084",
      sessionNumber: 10,
      displayName: "Model.xlsx",
      extension: "xlsx",
      size: 12,
      downloadUrl: "https://learn.ivey.ca/files/2/download"
    },
    {
      id: "3",
      courseCode: "9084",
      displayName: "Blocked.pdf",
      extension: "pdf",
      size: 10,
      downloadUrl: "https://learn.ivey.ca/files/3/download"
    },
    {
      id: "4",
      courseCode: "9084",
      displayName: "External.pdf",
      extension: "pdf",
      size: 10,
      downloadUrl: "https://evil.example.com/file.pdf"
    }
  ];

  const res = await packageCourseFilesToZip(sampleFiles, {
    fetchImpl: async (url) => {
      if (url.includes("/files/1/")) return new Response("hello-brief");
      if (url.includes("/files/2/")) return new Response("excel-binary");
      return new Response("Forbidden", { status: 403 });
    }
  });

  assert.equal(res.includedCount, 2);
  assert.equal(res.skipped.length, 2);
  assert.match(res.skipped[0].reason, /403|Invalid/);

  const unpacked = unzipSync(res.bytes);
  assert.equal(strFromU8(unpacked["9084/Session 10/Brief.pdf"]), "hello-brief");
  assert.equal(strFromU8(unpacked["9084/Session 10/Model.xlsx"]), "excel-binary");
});
