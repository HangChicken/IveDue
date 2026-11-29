import test from "node:test";
import assert from "node:assert/strict";

import {
  ACCEPT_HEADER,
  CANVAS_ORIGIN,
  CanvasHttpError,
  CanvasPermissionError,
  OfflineError,
  RateLimitError,
  SessionExpiredError,
  absolutizeCanvasUrl,
  appendPerPage,
  createCanvasClient,
  isRateLimitForbidden,
  parseNextLink,
  stripWhile1Prefix
} from "../extension/src/api/canvas-client.js";

function mockResponse({
  status = 200,
  body = "{}",
  contentType = "application/json; charset=utf-8",
  headers = {},
  redirected = false,
  url = `${CANVAS_ORIGIN}/api/v1/users/self`
} = {}) {
  const hdrs = new Headers({ "content-type": contentType, ...headers });
  return {
    ok: status >= 200 && status < 300,
    status,
    redirected,
    url,
    headers: hdrs,
    async text() {
      return typeof body === "string" ? body : JSON.stringify(body);
    }
  };
}

test("stripWhile1Prefix removes Canvas anti-hijacking prefix defensively", () => {
  assert.equal(stripWhile1Prefix('while(1);{"id":"42"}'), '{"id":"42"}');
  assert.equal(stripWhile1Prefix('  while(1);[{"id":"1"}]'), '[{"id":"1"}]');
  assert.equal(stripWhile1Prefix('{"id":"42"}'), '{"id":"42"}');
});

test("parseNextLink extracts same-origin rel=next and blocks cross-origin links", () => {
  const header =
    '<https://learn.ivey.ca/api/v1/courses?page=1&per_page=100>; rel="current",' +
    '<https://learn.ivey.ca/api/v1/courses?page=2&per_page=100>; rel="next",' +
    '<https://learn.ivey.ca/api/v1/courses?page=1&per_page=100>; rel="first"';
  assert.equal(
    parseNextLink(header),
    "https://learn.ivey.ca/api/v1/courses?page=2&per_page=100"
  );

  // Unquoted rel=next
  assert.equal(
    parseNextLink("<https://learn.ivey.ca/api/v1/courses?page=3>; rel=next"),
    "https://learn.ivey.ca/api/v1/courses?page=3"
  );

  // Cross-origin next link MUST be rejected
  assert.equal(
    parseNextLink('<https://evil.example.com/api/v1/courses?page=2>; rel="next"'),
    null
  );

  assert.equal(parseNextLink(null), null);
});

test("absolutizeCanvasUrl resolves leading-slash, no-leading-slash, and rejects dangerous schemes", () => {
  assert.equal(
    absolutizeCanvasUrl("/courses/1001/external_tools/501"),
    "https://learn.ivey.ca/courses/1001/external_tools/501"
  );
  // Canvas planner edge case: planner calendar_event links omit leading slash!
  assert.equal(
    absolutizeCanvasUrl("courses/1001/pages/7001"),
    "https://learn.ivey.ca/courses/1001/pages/7001"
  );
  assert.equal(
    absolutizeCanvasUrl("https://learn.ivey.ca/courses/1001/assignments/3002"),
    "https://learn.ivey.ca/courses/1001/assignments/3002"
  );
  assert.equal(absolutizeCanvasUrl("javascript:alert(1)"), "");
  assert.equal(absolutizeCanvasUrl("java\tscript:alert(1)"), "");
  assert.equal(absolutizeCanvasUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(absolutizeCanvasUrl("http://learn.ivey.ca/courses/1001"), "");
  assert.equal(absolutizeCanvasUrl("http://insecure.example.com/tool"), "");
  assert.equal(absolutizeCanvasUrl("https://user:pass@learn.ivey.ca/courses/1001"), "");
  assert.equal(absolutizeCanvasUrl(""), "");
});

test("appendPerPage injects per_page=100 when absent without overwriting existing value", () => {
  assert.equal(
    appendPerPage("/api/v1/courses?enrollment_state=active"),
    "https://learn.ivey.ca/api/v1/courses?enrollment_state=active&per_page=100"
  );
  assert.equal(
    appendPerPage("/api/v1/courses?per_page=50"),
    "https://learn.ivey.ca/api/v1/courses?per_page=50"
  );
});

test("requestJson sends Accept canvas-string-ids, credentials include, strips while(1); and preserves 19-digit string IDs", async () => {
  let capturedUrl = null;
  let capturedInit = null;
  const bigId = "1000000000000048291"; // Exceeds Number.MAX_SAFE_INTEGER

  const client = createCanvasClient({
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return mockResponse({
        body: `while(1);{"id":"${bigId}","name":"Student Example"}`
      });
    }
  });

  const self = await client.getSelf();
  assert.equal(capturedUrl, "https://learn.ivey.ca/api/v1/users/self");
  assert.equal(capturedInit.method, "GET");
  assert.equal(capturedInit.credentials, "include");
  assert.equal(capturedInit.redirect, "manual");
  assert.equal(capturedInit.headers.Accept, ACCEPT_HEADER);
  assert.equal(typeof self.id, "string");
  assert.equal(self.id, bigId);
});

test("fetchPaginated follows Link rel=next across multiple pages with per_page=100 and guards cycles", async () => {
  const calls = [];
  const client = createCanvasClient({
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.includes("page=2")) {
        return mockResponse({
          body: JSON.stringify([{ id: "3" }, { id: "4" }]),
          // Intentional cycle back to page 1 to verify cycle guard
          headers: {
            link: '<https://learn.ivey.ca/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100>; rel="next"'
          }
        });
      }
      return mockResponse({
        body: JSON.stringify([{ id: "1" }, { id: "2" }]),
        headers: {
          link: '<https://learn.ivey.ca/api/v1/courses?page=2&per_page=100>; rel="next"'
        }
      });
    }
  });

  const courses = await client.getActiveCourses();
  assert.equal(calls.length, 2);
  assert.ok(calls[0].includes("per_page=100"));
  assert.deepEqual(
    courses.map((c) => c.id),
    ["1", "2", "3", "4"]
  );
});

test("SessionExpiredError triggers on 401, cross-host redirect, non-JSON HTML, and online TypeError", async () => {
  // 1. Real Day-0 Spike 401 JSON
  const client401 = createCanvasClient({
    fetchImpl: async () =>
      mockResponse({
        status: 401,
        body: '{"status":"unauthenticated","errors":[{"message":"user authorization required"}]}'
      })
  });
  await assert.rejects(
    () => client401.getSelf(),
    (err) => err instanceof SessionExpiredError && err.reason === "http_401"
  );

  // 2. Cross-host redirect to SSO IdP
  const clientRedirect = createCanvasClient({
    fetchImpl: async () =>
      mockResponse({
        status: 200,
        redirected: true,
        url: "https://login.microsoftonline.com/ivey/oauth2/authorize",
        contentType: "text/html",
        body: "<html>Sign in</html>"
      })
  });
  await assert.rejects(
    () => clientRedirect.getSelf(),
    (err) => err instanceof SessionExpiredError && err.reason === "cross_host_redirect"
  );

  // 3. Same-host 200 HTML login page
  const clientHtml = createCanvasClient({
    fetchImpl: async () =>
      mockResponse({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: "<!doctype html><form action='/login'>Sign In</form>"
      })
  });
  await assert.rejects(
    () => clientHtml.getSelf(),
    (err) => err instanceof SessionExpiredError && err.reason === "non_json_content_type"
  );

  // 4. Opaque SSO redirect (redirect: "manual") -> SessionExpiredError("sso_redirect")
  const clientOpaqueRedirect = createCanvasClient({
    fetchImpl: async () => ({
      ok: false,
      status: 0,
      type: "opaqueredirect",
      redirected: true,
      url: `${CANVAS_ORIGIN}/api/v1/users/self`,
      headers: new Headers(),
      async text() {
        return "";
      }
    })
  });
  await assert.rejects(
    () => clientOpaqueRedirect.getSelf(),
    (err) => err instanceof SessionExpiredError && err.reason === "sso_redirect"
  );

  // 5. Transient online network TypeError (e.g. laptop wake / Wi-Fi blip) retries once and recovers!
  let wakeAttempts = 0;
  const clientWakeRecover = createCanvasClient({
    isOnline: () => true,
    networkRetryDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      wakeAttempts += 1;
      if (wakeAttempts === 1) throw new TypeError("Failed to fetch");
      return mockResponse({ body: JSON.stringify({ id: "100001", name: "Student" }) });
    }
  });
  const recovered = await clientWakeRecover.getSelf();
  assert.equal(wakeAttempts, 2);
  assert.equal(recovered.id, "100001");

  // 6. Persistent online network TypeError after retry -> OfflineError (not SessionExpiredError!)
  let failNetworkAttempts = 0;
  const clientOnlineErr = createCanvasClient({
    isOnline: () => true,
    networkRetryDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      failNetworkAttempts += 1;
      throw new TypeError("Failed to fetch");
    }
  });
  await assert.rejects(() => clientOnlineErr.getSelf(), OfflineError);
  assert.equal(failNetworkAttempts, 2);

  // 7. Offline network TypeError -> OfflineError immediately without retry
  const clientOffline = createCanvasClient({
    isOnline: () => false,
    fetchImpl: async () => {
      throw new TypeError("Failed to fetch");
    }
  });
  await assert.rejects(() => clientOffline.getSelf(), OfflineError);

  // 8. Server 502 HTML outage -> CanvasHttpError (not SessionExpiredError)
  const client502 = createCanvasClient({
    fetchImpl: async () =>
      mockResponse({
        status: 502,
        contentType: "text/html",
        body: "<html>Bad Gateway</html>"
      })
  });
  await assert.rejects(
    () => client502.getSelf(),
    (err) => err instanceof CanvasHttpError && err.status === 502
  );
});

test("distinguishes 403 Rate Limit Exceeded (backoff & retry once) from 403 permission denied", async () => {
  assert.equal(isRateLimitForbidden(403, "403 Forbidden (Rate Limit Exceeded)"), true);
  assert.equal(isRateLimitForbidden(403, '{"errors":[{"message":"unauthorized"}]}'), false);

  // Succeeds on retry
  let attempts = 0;
  let sleptMs = 0;
  const clientRetryOk = createCanvasClient({
    rateLimitBackoffMs: 25,
    sleep: async (ms) => {
      sleptMs += ms;
    },
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) {
        return mockResponse({
          status: 403,
          contentType: "text/plain",
          body: "403 Forbidden (Rate Limit Exceeded)"
        });
      }
      return mockResponse({ body: JSON.stringify([{ id: "99" }]) });
    }
  });
  const tabs = await clientRetryOk.getCourseTabs("1001");
  assert.equal(attempts, 2);
  assert.equal(sleptMs, 25);
  assert.deepEqual(tabs, [{ id: "99" }]);

  // Fails with RateLimitError after exhausting single retry
  let failAttempts = 0;
  const clientRetryFail = createCanvasClient({
    rateLimitBackoffMs: 1,
    sleep: async () => {},
    fetchImpl: async () => {
      failAttempts += 1;
      return mockResponse({
        status: 403,
        contentType: "text/plain",
        body: "403 Forbidden (Rate Limit Exceeded)"
      });
    }
  });
  await assert.rejects(() => clientRetryFail.getCourseTabs("1001"), RateLimitError);
  assert.equal(failAttempts, 2);

  // Permission 403 does NOT retry and throws CanvasPermissionError
  let permAttempts = 0;
  const clientPerm = createCanvasClient({
    fetchImpl: async () => {
      permAttempts += 1;
      return mockResponse({
        status: 403,
        body: '{"errors":[{"message":"user not authorized to perform that action"}]}'
      });
    }
  });
  await assert.rejects(() => clientPerm.getCourseTabs("1001"), CanvasPermissionError);
  assert.equal(permAttempts, 1);
});
