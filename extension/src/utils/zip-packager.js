/**
 * Pure local ZIP packager for Course Files (`extension/src/utils/zip-packager.js`).
 * Runs 100% inside the browser using vendored `fflate` (MIT) and authenticated GETs
 * strictly against https://learn.ivey.ca/.
 */

import { zipSync } from "../../vendor/fflate.esm.mjs";

export const DEFAULT_MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
export const DEFAULT_MAX_TOTAL_ZIP_BYTES = 200 * 1024 * 1024;
const ALLOWED_DOWNLOAD_ORIGIN = "https://learn.ivey.ca";

/** Sanitize one zip path component so path traversal (`..`), slashes, and invalid chars are stripped. */
export function sanitizeZipSegment(raw, fallback = "item") {
  const cleaned = String(raw || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/^\.+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return fallback;
  return cleaned.slice(0, 120);
}

function splitNameExt(filename) {
  const m = String(filename || "").match(/^(.*?)(\.[a-z0-9]{1,8})$/i);
  if (!m || !m[1]) return { base: filename || "file", ext: "" };
  return { base: m[1], ext: m[2] };
}

/** Build a deterministic, collision-free archive path (`<CourseCode>/<SessionOrFolder>/<File>`). */
export function buildUniqueZipPath(file, usedPaths) {
  const courseDir = sanitizeZipSegment(file?.courseCode || `course-${file?.courseId || "files"}`, "Course");
  const subDir =
    file?.sessionNumber != null
      ? sanitizeZipSegment(`Session ${String(file.sessionNumber).padStart(2, "0")}`)
      : file?.folderPath
        ? file.folderPath
            .split("/")
            .map((seg) => sanitizeZipSegment(seg, ""))
            .filter(Boolean)
            .join("/")
        : "";

  const baseName = sanitizeZipSegment(file?.displayName || file?.filename || `file-${file?.id || "item"}`, "file");
  const ext = file?.extension && !baseName.toLowerCase().endsWith(`.${file.extension}`) ? `.${file.extension}` : "";
  const fullName = `${baseName}${ext}`;
  const prefix = subDir ? `${courseDir}/${subDir}` : courseDir;

  let candidate = `${prefix}/${fullName}`;
  if (!usedPaths.has(candidate.toLowerCase())) {
    usedPaths.add(candidate.toLowerCase());
    return candidate;
  }

  const { base, ext: splitExt } = splitNameExt(fullName);
  let counter = 2;
  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = `${prefix}/${base} (${counter})${splitExt}`;
    counter += 1;
  }
  usedPaths.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Fetch and bundle selected Canvas CourseFiles into an in-memory Uint8Array ZIP.
 * Never throws on individual inaccessible/oversized files — returns them in `skipped`.
 */
export async function packageCourseFilesToZip(
  files,
  {
    fetchImpl = (...args) => globalThis.fetch(...args),
    onProgress = null,
    concurrency = 3,
    maxSingleFileBytes = DEFAULT_MAX_SINGLE_FILE_BYTES,
    maxTotalBytes = DEFAULT_MAX_TOTAL_ZIP_BYTES
  } = {}
) {
  const list = (Array.isArray(files) ? files : []).filter((f) => f && f.downloadUrl);
  const usedPaths = new Set();
  const entries = {};
  const skipped = [];
  let completed = 0;
  let totalBytes = 0;
  let includedCount = 0;

  const total = list.length;
  const workerCount = Math.max(1, Math.min(concurrency, Math.max(1, total)));
  let cursor = 0;

  async function worker() {
    while (cursor < list.length) {
      const idx = cursor;
      cursor += 1;
      const file = list[idx];

      let urlOk = false;
      try {
        urlOk = new URL(file.downloadUrl).origin === ALLOWED_DOWNLOAD_ORIGIN;
      } catch {
        urlOk = false;
      }

      if (!urlOk) {
        skipped.push({ file, reason: "Invalid or non-Ivey download URL" });
        completed += 1;
        onProgress?.({ completed, total, current: file });
        continue;
      }

      if (typeof file.size === "number" && file.size > maxSingleFileBytes) {
        skipped.push({ file, reason: "Exceeds 50 MB single-file limit" });
        completed += 1;
        onProgress?.({ completed, total, current: file });
        continue;
      }

      try {
        const res = await fetchImpl(file.downloadUrl, {
          method: "GET",
          credentials: "include",
          redirect: "follow"
        });
        if (!res.ok) {
          skipped.push({ file, reason: `HTTP ${res.status}` });
        } else {
          const buf = new Uint8Array(await res.arrayBuffer());
          if (buf.byteLength > maxSingleFileBytes) {
            skipped.push({ file, reason: "Exceeds 50 MB single-file limit" });
          } else if (totalBytes + buf.byteLength > maxTotalBytes) {
            skipped.push({ file, reason: "Batch ZIP exceeds 200 MB cap" });
          } else {
            const path = buildUniqueZipPath(file, usedPaths);
            entries[path] = [buf, { level: 0 }];
            totalBytes += buf.byteLength;
            includedCount += 1;
          }
        }
      } catch (err) {
        skipped.push({ file, reason: err?.message || "Download failed" });
      }

      completed += 1;
      onProgress?.({ completed, total, current: file });
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const bytes = includedCount > 0 ? zipSync(entries, { level: 0 }) : new Uint8Array(0);
  return { bytes, includedCount, totalBytes, skipped };
}

export function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}
