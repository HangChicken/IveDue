/**
 * Read-only Canvas REST API client for https://learn.ivey.ca
 *
 * Enforces AGENTS.md v1.1 Section 2 guardrails:
 * - Strictly GET requests with credentials: "include"
 * - Accept: application/json+canvas-string-ids, application/json
 * - Defensive while(1); prefix stripping
 * - Mandatory per_page=100 + RFC 5988 Link: rel="next" pagination (same-origin only)
 * - SessionExpiredError on 401, cross-host redirect, non-JSON content-type, or online network TypeError
 * - Distinguishes 403 Rate Limit Exceeded (backoff + retry once) from 403/404 permission errors
 */

export const CANVAS_ORIGIN = "https://learn.ivey.ca";
export const CANVAS_HOST = "learn.ivey.ca";
export const ACCEPT_HEADER = "application/json+canvas-string-ids, application/json";

export class SessionExpiredError extends Error {
  constructor(message, { reason = "unknown", status = null, url = null, cause = undefined } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "SessionExpiredError";
    this.reason = reason;
    this.status = status;
    this.url = url;
  }
}

export class OfflineError extends Error {
  constructor(message = "Browser is offline", { cause = undefined } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "OfflineError";
  }
}

export class RateLimitError extends Error {
  constructor(message = "Canvas API rate limit exceeded", { status = 403, remaining = null } = {}) {
    super(message);
    this.name = "RateLimitError";
    this.status = status;
    this.remaining = remaining;
  }
}

export class CanvasPermissionError extends Error {
  constructor(message, { status = 403, url = null } = {}) {
    super(message);
    this.name = "CanvasPermissionError";
    this.status = status;
    this.url = url;
  }
}

export class CanvasHttpError extends Error {
  constructor(message, { status = 500, url = null } = {}) {
    super(message);
    this.name = "CanvasHttpError";
    this.status = status;
    this.url = url;
  }
}

/**
 * Strip Canvas's anti-JSON-hijacking prefix `while(1);` defensively.
 */
export function stripWhile1Prefix(text) {
  if (typeof text !== "string") return "";
  return text.replace(/^\s*while\(1\);/, "");
}

/**
 * Parse RFC 5988 `Link` header and return the `rel="next"` URL if and only if
 * it points to the allowed Canvas origin.
 */
export function parseNextLink(linkHeader, allowedOrigin = CANVAS_ORIGIN) {
  if (typeof linkHeader !== "string" || linkHeader.trim() === "") return null;
  for (const part of linkHeader.split(",")) {
    const match = part.match(/<([^>]+)>\s*;\s*[^,]*\brel="?next"?/i);
    if (!match) continue;
    const candidate = match[1].trim();
    try {
      const parsed = new URL(candidate, allowedOrigin);
      if (parsed.origin !== allowedOrigin) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Resolve absolute or relative Canvas URLs (including no-leading-slash paths like
 * `courses/1001/pages/7001` observed in Canvas planner items) against `origin`.
 * Strictly allows `https:` only (rejecting `http:`, `javascript:`, `data:`, control chars,
 * and embedded credentials) to stay 100% aligned with UI `extLink()` and trigger safe
 * `https://learn.ivey.ca/...` fallbacks when upstream data contains insecure URLs.
 */
export function absolutizeCanvasUrl(rawUrl, origin = CANVAS_ORIGIN) {
  if (typeof rawUrl !== "string") return "";
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!cleaned) return "";

  try {
    // Ensure base ends with `/` so no-leading-slash relative paths resolve from root cleanly.
    const base = origin.endsWith("/") ? origin : `${origin}/`;
    const parsed = new URL(cleaned, base);
    if (parsed.protocol !== "https:") {
      return "";
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

/**
 * Ensure a list endpoint URL includes `per_page=100` (Canvas defaults to 10!).
 */
export function appendPerPage(pathOrUrl, perPage = 100, origin = CANVAS_ORIGIN) {
  const base = origin.endsWith("/") ? origin : `${origin}/`;
  const url = new URL(pathOrUrl, base);
  if (!url.searchParams.has("per_page")) {
    url.searchParams.set("per_page", String(perPage));
  }
  return url.toString();
}

/**
 * Distinguish Canvas's 403 Rate Limit Exceeded from permission 403.
 */
export function isRateLimitForbidden(status, bodyText) {
  return status === 403 && typeof bodyText === "string" && /rate\s*limit\s*exceeded/i.test(bodyText);
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultIsOnline() {
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine;
  }
  return true;
}

/**
 * Factory for a read-only Canvas API client.
 */
export function createCanvasClient({
  fetchImpl = (...args) => globalThis.fetch(...args),
  sleep = defaultSleep,
  isOnline = defaultIsOnline,
  origin = CANVAS_ORIGIN,
  rateLimitBackoffMs = 1200,
  networkRetryDelayMs = 800,
  maxPages = 20
} = {}) {
  const allowedOrigin = new URL(origin).origin;
  const allowedHost = new URL(origin).host;

  async function requestJson(pathOrUrl, { rateLimitRetries = 1, networkRetries = 1 } = {}) {
    const targetUrl = new URL(pathOrUrl, `${allowedOrigin}/`);
    if (targetUrl.origin !== allowedOrigin) {
      throw new Error(`Refusing cross-origin request to ${targetUrl.origin}`);
    }

    let res;
    try {
      res = await fetchImpl(targetUrl.toString(), {
        method: "GET",
        credentials: "include",
        redirect: "manual",
        headers: {
          Accept: ACCEPT_HEADER
        }
      });
    } catch (err) {
      if (!isOnline()) {
        throw new OfflineError("Network request failed while offline", { cause: err });
      }
      if (networkRetries > 0) {
        await sleep(networkRetryDelayMs);
        return requestJson(targetUrl.toString(), {
          rateLimitRetries,
          networkRetries: networkRetries - 1
        });
      }
      throw new OfflineError("Couldn’t reach learn.ivey.ca (network error)", { cause: err });
    }

    if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
      throw new SessionExpiredError("Canvas redirected to sign-in", {
        reason: "sso_redirect",
        status: res.status || 302,
        url: res.url || targetUrl.toString()
      });
    }

    if (res.status === 401) {
      throw new SessionExpiredError("Canvas returned HTTP 401 unauthenticated", {
        reason: "http_401",
        status: 401,
        url: res.url || targetUrl.toString()
      });
    }

    if (res.redirected && res.url) {
      try {
        const finalHost = new URL(res.url).host;
        if (finalHost !== allowedHost) {
          throw new SessionExpiredError(`Redirected to external host ${finalHost}`, {
            reason: "cross_host_redirect",
            status: res.status,
            url: res.url
          });
        }
      } catch (err) {
        if (err instanceof SessionExpiredError) throw err;
      }
    }

    const rawText = await res.text();

    if (isRateLimitForbidden(res.status, rawText)) {
      if (rateLimitRetries > 0) {
        await sleep(rateLimitBackoffMs);
        return requestJson(targetUrl.toString(), { rateLimitRetries: rateLimitRetries - 1 });
      }
      throw new RateLimitError("Canvas API rate limit exceeded after retry", {
        status: 403,
        remaining: res.headers?.get?.("x-rate-limit-remaining") ?? null
      });
    }

    if (res.status === 403 || res.status === 404) {
      throw new CanvasPermissionError(`Canvas returned HTTP ${res.status}`, {
        status: res.status,
        url: res.url || targetUrl.toString()
      });
    }

    if (res.status >= 500) {
      throw new CanvasHttpError(`Canvas server error HTTP ${res.status}`, {
        status: res.status,
        url: res.url || targetUrl.toString()
      });
    }

    const contentType = (res.headers?.get?.("content-type") || "").toLowerCase();
    if (!contentType.includes("json")) {
      throw new SessionExpiredError(`Expected JSON response, got "${contentType || "unknown"}"`, {
        reason: "non_json_content_type",
        status: res.status,
        url: res.url || targetUrl.toString()
      });
    }

    if (!res.ok) {
      throw new CanvasHttpError(`Canvas HTTP ${res.status}`, {
        status: res.status,
        url: res.url || targetUrl.toString()
      });
    }

    const cleaned = stripWhile1Prefix(rawText);
    let data;
    try {
      data = JSON.parse(cleaned);
    } catch (err) {
      throw new SessionExpiredError("Failed to parse Canvas JSON body", {
        reason: "invalid_json",
        status: res.status,
        url: res.url || targetUrl.toString(),
        cause: err
      });
    }

    return {
      data,
      linkHeader: res.headers?.get?.("link") || null,
      rateLimitRemaining: res.headers?.get?.("x-rate-limit-remaining") || null
    };
  }

  async function fetchPaginated(pathOrUrl, { perPage = 100 } = {}) {
    let nextUrl = appendPerPage(pathOrUrl, perPage, allowedOrigin);
    const seenUrls = new Set();
    const combined = [];

    for (let page = 0; page < maxPages && nextUrl; page += 1) {
      if (seenUrls.has(nextUrl)) break;
      seenUrls.add(nextUrl);

      const { data, linkHeader } = await requestJson(nextUrl);
      if (Array.isArray(data)) {
        combined.push(...data);
      } else {
        return data;
      }

      nextUrl = parseNextLink(linkHeader, allowedOrigin);
    }

    return combined;
  }

  function buildContextCodesQuery(basePath, params, contextCodes) {
    const url = new URL(basePath, `${allowedOrigin}/`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
    for (const code of contextCodes) {
      url.searchParams.append("context_codes[]", String(code));
    }
    if (!url.searchParams.has("per_page")) {
      url.searchParams.set("per_page", "100");
    }
    return url.toString();
  }

  return {
    origin: allowedOrigin,
    requestJson,
    fetchPaginated,

    async getSelf() {
      const { data } = await requestJson("/api/v1/users/self");
      return data;
    },

    async getActiveCourses() {
      return fetchPaginated(
        "/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100"
      );
    },

    async getCourseTabs(courseId) {
      const cid = encodeURIComponent(String(courseId));
      return fetchPaginated(`/api/v1/courses/${cid}/tabs?per_page=100`);
    },

    async getCourseModules(courseId) {
      const cid = encodeURIComponent(String(courseId));
      return fetchPaginated(`/api/v1/courses/${cid}/modules?include[]=items&per_page=100`);
    },

    async getCourseAssignmentGroups(courseId) {
      const cid = encodeURIComponent(String(courseId));
      return fetchPaginated(
        `/api/v1/courses/${cid}/assignment_groups?include[]=assignments&include[]=submission&per_page=100`
      );
    },

    async getPlannerItems({ startDate, endDate, contextCodes = [] } = {}) {
      if (!Array.isArray(contextCodes) || contextCodes.length === 0) {
        return [];
      }
      const url = buildContextCodesQuery(
        "/api/v1/planner/items",
        { start_date: startDate, end_date: endDate, per_page: 100 },
        contextCodes
      );
      return fetchPaginated(url);
    },

    async getAnnouncements({ contextCodes = [], startDate, endDate } = {}) {
      if (!Array.isArray(contextCodes) || contextCodes.length === 0) {
        return [];
      }
      const url = buildContextCodesQuery(
        "/api/v1/announcements",
        { start_date: startDate, end_date: endDate, per_page: 100 },
        contextCodes
      );
      return fetchPaginated(url);
    },

    async getActivityStream({ perPage = 40 } = {}) {
      const n = Math.max(1, Math.min(100, Number(perPage) || 40));
      const { data } = await requestJson(`/api/v1/users/self/activity_stream?per_page=${n}`);
      return Array.isArray(data) ? data : [];
    },

    async getConversations({ perPage = 20 } = {}) {
      const n = Math.max(1, Math.min(100, Number(perPage) || 20));
      const { data } = await requestJson(`/api/v1/conversations?per_page=${n}`);
      return Array.isArray(data) ? data : [];
    },

    async getCourseFolders(courseId) {
      const cid = encodeURIComponent(String(courseId));
      return fetchPaginated(`/api/v1/courses/${cid}/folders?per_page=100`);
    },

    async getCourseFiles(courseId) {
      const cid = encodeURIComponent(String(courseId));
      return fetchPaginated(`/api/v1/courses/${cid}/files?per_page=100&sort=updated_at&order=desc`);
    },

    async getFileMeta(fileId) {
      const fid = encodeURIComponent(String(fileId));
      const { data } = await requestJson(`/api/v1/files/${fid}`);
      return data;
    },

    async getCourseSubmissionComments(courseId) {
      const cid = encodeURIComponent(String(courseId));
      return fetchPaginated(
        `/api/v1/courses/${cid}/students/submissions?student_ids[]=self&include[]=submission_comments&include[]=assignment&per_page=100`
      );
    },

    async getSelfGroups() {
      return fetchPaginated("/api/v1/users/self/groups?include[]=users&per_page=100");
    },

    async getGroupUsers(groupId) {
      const gid = encodeURIComponent(String(groupId));
      return fetchPaginated(`/api/v1/groups/${gid}/users?per_page=100`);
    }
  };
}
