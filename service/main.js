// service/main.ts
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
// node_modules/@openchamber/sdk/dist/scrollbar-style.js
var GUEST_SCROLLING_ATTRIBUTE = "data-oc-scrolling";
var GUEST_SCROLLBAR_CSS = `
:root {
  /* Quiet at rest like the app's own thumbs; hover gives a clear grab target. */
  --oc-scrollbar-thumb: color-mix(in srgb, var(--oc-muted, currentColor) 18%, transparent);
  --oc-scrollbar-thumb-hover: color-mix(in srgb, var(--oc-muted, currentColor) 36%, transparent);
  scrollbar-gutter: stable;
}
* {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}
:hover, [${GUEST_SCROLLING_ATTRIBUTE}] {
  scrollbar-color: var(--oc-scrollbar-thumb) transparent;
}
/* Chromium's standard scrollbar properties otherwise override its pseudo-elements. */
@supports selector(::-webkit-scrollbar) {
  *, :hover, [${GUEST_SCROLLING_ATTRIBUTE}] { scrollbar-width: auto; scrollbar-color: auto; }
  ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: transparent;
    border-radius: 999px;
    min-width: 24px;
    min-height: 24px;
  }
  :hover::-webkit-scrollbar-thumb, [${GUEST_SCROLLING_ATTRIBUTE}]::-webkit-scrollbar-thumb { background: var(--oc-scrollbar-thumb); }
  ::-webkit-scrollbar-thumb:hover { background: var(--oc-scrollbar-thumb-hover); }
  ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
}
@media (forced-colors: active) {
  *, :hover, [${GUEST_SCROLLING_ATTRIBUTE}] { scrollbar-color: auto; }
  ::-webkit-scrollbar-thumb, ::-webkit-scrollbar-thumb:hover { background: CanvasText; }
}
`;
function installGuestScrollbarActivity(doc) {
  const root = doc.documentElement;
  if (root.hasAttribute("data-oc-scrollbar-activity"))
    return;
  root.setAttribute("data-oc-scrollbar-activity", "");
  const timers = new WeakMap;
  doc.addEventListener("scroll", (event) => {
    const target = event.target === doc ? root : event.target;
    if (!(target instanceof Element))
      return;
    if (!target.hasAttribute("data-oc-scrolling"))
      target.setAttribute("data-oc-scrolling", "");
    const pending = timers.get(target);
    if (pending !== undefined)
      clearTimeout(pending);
    timers.set(target, setTimeout(() => {
      timers.delete(target);
      target.removeAttribute("data-oc-scrolling");
    }, 1000));
  }, { capture: true, passive: true });
}
var GUEST_SCROLLBAR_SCRIPT = `(${installGuestScrollbarActivity.toString()})(document);`;
// node_modules/@openchamber/sdk/dist/manifest.js
var GUEST_PROVIDER_LOGO_BYTES_MAX = 1024 * 1024;
var TRACKER_URL_TOKENS = ["{id}", "{segment}", "{segments+}"];
var TRACKER_URL_TOKEN_SET = new Set(TRACKER_URL_TOKENS);
// node_modules/@openchamber/sdk/dist/session-events.js
var GUEST_SESSION_EVENT_TYPES = [
  "turn-finished",
  "turn-failed",
  "permission-asked",
  "question-asked",
  "turn-started",
  "session-created",
  "session-archived",
  "session-deleted"
];
var SESSION_EVENTS_IDLE_MS = 10 * 60000;
var EVENT_TYPES = new Set(GUEST_SESSION_EVENT_TYPES);
// node_modules/@openchamber/sdk/dist/service-host.js
var SERVICE_SCHEDULE_IDLE_MS = 10 * 60000;
var MENTIONS_IDLE_MS = 10 * 60000;
// node_modules/@openchamber/sdk/dist/file-editor.js
var patternExpressions = new Map;
// node_modules/@openchamber/sdk/dist/opencode-plugin.js
var RESERVED_OPTION_KEYS = new Set(["prototype", "constructor"]);
// node_modules/@openchamber/sdk/dist/contract.js
var GUEST_FILE_STAT_KINDS = ["file", "directory", "other", "missing"];
var GUEST_GENERATE_LATE_KEEP_MS = 60 * 60000;
var HOST_REQUEST_ERROR_CODES = [
  "HOST_UNAVAILABLE",
  "HOST_TIMEOUT",
  "HOST_REJECTED",
  "DISCONNECTED",
  "DISABLED",
  "BAD_PATH",
  "NO_INTEGRATION",
  "NO_SERVICE",
  "SERVICE_FAILED",
  "REQUEST_FAILED",
  "RESPONSE_TOO_LARGE",
  "NO_SESSION",
  "SESSION_BUSY",
  "NOT_GRANTED",
  "NO_DIRECTORY",
  "NOT_FOUND",
  "FILE_TOO_LARGE",
  "DENIED",
  "NO_MODEL",
  "MODEL_FAILED",
  "TOO_MANY_NOTIFICATIONS",
  "UNSUPPORTED"
];
var SERVICE_STATUS_VALUES = ["stopped", "starting", "ready", "failed"];
var hostRequestErrorCodeSet = new Set(HOST_REQUEST_ERROR_CODES);
var serviceStatusSet = new Set(SERVICE_STATUS_VALUES);
var fileStatKindSet = new Set(GUEST_FILE_STAT_KINDS);
var HOST_PUSH_TYPES = new Set([
  "workspace",
  "shells",
  "knowledge",
  "workflow-runs",
  "ready",
  "directory",
  "session",
  "connection",
  "settings",
  "opencode-plugin-options",
  "session-lifecycle",
  "item",
  "resolve",
  "action",
  "service-event",
  "status-control-event",
  "popover-closed",
  "file-open",
  "file-snapshot",
  "file-saved",
  "generate-late",
  "microphone-audio",
  "microphone-ended"
]);
// node_modules/@openchamber/sdk/dist/service-providers.js
var BROWSER_CONTROL_ACTIONS = [
  "browser.open",
  "browser.snapshot",
  "browser.click",
  "browser.type",
  "browser.select",
  "browser.scroll",
  "browser.back",
  "browser.forward",
  "browser.inspect",
  "browser.capture",
  "browser.resize",
  "browser.close"
];
var BROWSER_PROVIDER_IDLE_MS = 10 * 60000;
var CONTROL_ACTIONS = new Set(BROWSER_CONTROL_ACTIONS);
var SOURCE_CONTROL_PROVIDER_IDLE_MS = 10 * 60000;
var NOTIFICATIONS_PROVIDER_IDLE_MS = 10 * 60000;
var TRACKER_PROVIDER_IDLE_MS = 10 * 60000;
var QUOTA_PROVIDER_PATH = "/quota";
var QUOTA_PROVIDER_WIRE_VERSION = 1;
var QUOTA_PROVIDER_METHODS = ["usage.read"];
var QUOTA_PROVIDER_ERROR_MESSAGE_MAX = 2000;
var QUOTA_PROVIDER_IDLE_MS = 10 * 60000;
var QUOTA_PROVIDER_LABEL_MAX = 128;
var isQuotaProviderMethod = (value) => QUOTA_PROVIDER_METHODS.some((method) => method === value);
var readQuotaProviderRequest = (body) => {
  let wire;
  try {
    const parsed = JSON.parse(body);
    if (Object(parsed) !== parsed || parsed === null)
      return null;
    wire = parsed;
  } catch {
    return null;
  }
  const { v, requestId, method, provider, input } = wire;
  if (v !== QUOTA_PROVIDER_WIRE_VERSION)
    return null;
  if (String(requestId) !== requestId || requestId.length === 0)
    return null;
  if (String(provider) !== provider || provider.length === 0)
    return null;
  if (String(method) !== method || !isQuotaProviderMethod(method))
    return null;
  if (Object(input) !== input || input === null || input === undefined || Array.isArray(input))
    return null;
  const { credentials } = input;
  if (Object(credentials) !== credentials || credentials === null || Array.isArray(credentials))
    return null;
  if (Object.values(Object(credentials)).some((credential) => Object(credential) !== credential || credential === null || Array.isArray(credential)))
    return null;
  return { v: QUOTA_PROVIDER_WIRE_VERSION, requestId, method, provider, input: { credentials } };
};
// node_modules/@openchamber/sdk/dist/service-surface.js
var SURFACE_CONTROLLERS = ["none", "agent", "user"];
var CONTROLLERS = new Set(SURFACE_CONTROLLERS);
// service/main.ts
var port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
var serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? "";
if (!port || !serviceToken) {
  console.error("OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required");
  process.exit(1);
}
var expectedAuthorization = createHash("sha256").update(`Bearer ${serviceToken}`).digest();
var isAuthorized = (header) => {
  const presented = createHash("sha256").update(header ?? "").digest();
  return timingSafeEqual(presented, expectedAuthorization);
};
var PROVIDER = "openkodo";
var USAGE_URLS = [
  "https://api.openkodo.ai/api/plugin/usage",
  "https://api.openkodo.dev/api/plugin/usage"
];
var FIVE_HOURS = 5 * 3600;
var ONE_WEEK = 7 * 24 * 3600;
var THIRTY_DAYS = 30 * 24 * 3600;
var REQUEST_TIMEOUT_MS = 12000;
var USAGE_TIMEOUT_BUDGET_MS = 18000;
var MAX_REQUEST_BODY_BYTES = 64 * 1024;

class RequestBodyTooLargeError extends Error {
  constructor() {
    super("request body too large");
    this.name = "RequestBodyTooLargeError";
  }
}
var bearerOf = (credential) => credential.type === "api" ? credential.key : credential.access;
var discardBody = async (response) => {
  try {
    await response.body?.cancel();
  } catch {}
};
var failure = (error) => ({
  ok: false,
  configured: true,
  error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX),
  usage: null
});
var toNumber = (value) => {
  if (typeof value === "number" && Number.isFinite(value))
    return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};
var toTimestamp = (value) => {
  if (value === null || value === undefined || value === "")
    return;
  let ms;
  if (typeof value === "number" || /^\d+$/.test(String(value).trim())) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0)
      return;
    ms = numeric < 1000000000000 ? numeric * 1000 : numeric;
  } else {
    ms = Date.parse(String(value));
  }
  if (!Number.isFinite(ms) || ms <= 0)
    return;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() <= 1)
    return;
  return Math.round(ms);
};
var clampPercent = (value) => Math.max(0, Math.min(100, value));
var percentOf = (percent, used, limit) => {
  const reported = toNumber(percent);
  if (reported !== null)
    return clampPercent(reported);
  const usedValue = toNumber(used);
  const limitValue = toNumber(limit);
  if (usedValue !== null && limitValue !== null && limitValue > 0) {
    return clampPercent(usedValue / limitValue * 100);
  }
  return null;
};
var formatMoney = (micros) => `$${(micros / 1e6).toFixed(2)}`;
var buildWindow = (percent, windowSeconds, resetAt) => {
  if (percent === null)
    return null;
  const window2 = { usedPercent: percent, windowSeconds };
  if (resetAt !== undefined)
    window2.resetAt = resetAt;
  return window2;
};
var readUsage = async (credential) => {
  if (!credential) {
    return { ok: false, configured: false, error: "Not configured", usage: null };
  }
  const bearer = bearerOf(credential);
  if (!bearer) {
    return failure("OpenKodo key is empty. Store a new API key for the openkodo provider in Settings → Providers.");
  }
  let response = null;
  let lastError = "";
  const deadline = Date.now() + USAGE_TIMEOUT_BUDGET_MS;
  for (const url of USAGE_URLS) {
    const remaining = deadline - Date.now();
    if (remaining <= 0)
      break;
    try {
      const attempt = await fetch(url, {
        headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remaining))
      });
      if (attempt.status === 401 || attempt.status === 403) {
        await discardBody(attempt);
        return failure("OpenKodo refused the key. Create a new one in Console → API keys and save it for the openkodo provider in Settings → Providers.");
      }
      if (!attempt.ok) {
        await discardBody(attempt);
        lastError = `OpenKodo answered ${attempt.status}.`;
        continue;
      }
      response = attempt;
      break;
    } catch (error) {
      lastError = `OpenKodo did not answer: ${error instanceof Error ? error.message : String(error)}.`;
    }
  }
  if (!response) {
    return failure(lastError || "OpenKodo usage is unavailable right now.");
  }
  let usage;
  try {
    const parsed = await response.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return failure("OpenKodo answered with something other than a usage report.");
    }
    usage = parsed;
  } catch {
    return failure("OpenKodo answered with something other than a usage report.");
  }
  const windows = {};
  const fiveHour = buildWindow(percentOf(usage.window_5h_used_pct, usage.cost_5h_micros, usage.credits_per_5h_micros), FIVE_HOURS, toTimestamp(usage.resets_5h_at) ?? (toTimestamp(usage.oldest_5h) !== undefined ? toTimestamp(usage.oldest_5h) + FIVE_HOURS * 1000 : undefined));
  if (fiveHour)
    windows["5h"] = fiveHour;
  const weekly = buildWindow(percentOf(usage.window_7d_used_pct, usage.cost_7d_micros, usage.credits_per_week_micros), ONE_WEEK, toTimestamp(usage.resets_7d_at) ?? (toTimestamp(usage.oldest_7d) !== undefined ? toTimestamp(usage.oldest_7d) + ONE_WEEK * 1000 : undefined));
  if (weekly)
    windows.weekly = weekly;
  const included = toNumber(usage.credits_included_micros);
  const remaining = toNumber(usage.credits_remaining_micros);
  const monthly = buildWindow(percentOf(usage.plan_used_pct, included !== null && remaining !== null ? included - remaining : null, included), THIRTY_DAYS, toTimestamp(usage.period_end));
  if (monthly)
    windows.monthly = monthly;
  if (remaining !== null && remaining >= 0) {
    windows.credits_balance = { usedPercent: null, valueLabel: formatMoney(remaining) };
  }
  if (Object.keys(windows).length === 0) {
    return failure("OpenKodo usage report had no usage windows to show.");
  }
  const plan = typeof usage.plan === "string" && usage.plan.trim() ? usage.plan.trim().slice(0, QUOTA_PROVIDER_LABEL_MAX) : null;
  return {
    ok: true,
    configured: true,
    planLabel: plan,
    usage: { windows }
  };
};
var errorResult = (status, message) => ({
  ok: false,
  error: { message, status }
});
var send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
var readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  let size = 0;
  let settled = false;
  const settle = (callback) => {
    if (settled)
      return;
    settled = true;
    callback();
  };
  req.on("data", (chunk) => {
    if (settled)
      return;
    size += chunk.length;
    if (size > MAX_REQUEST_BODY_BYTES) {
      settle(() => reject(new RequestBodyTooLargeError));
      req.resume();
      return;
    }
    chunks.push(chunk);
  });
  req.on("end", () => settle(() => resolve(Buffer.concat(chunks).toString("utf8"))));
  req.on("error", (error) => settle(() => reject(error)));
  req.on("aborted", () => settle(() => reject(new Error("request aborted"))));
});
var server = http.createServer((req, res) => {
  if (!isAuthorized(req.headers.authorization)) {
    send(res, 401, errorResult(401, "unauthorized"));
    return;
  }
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/health") {
    send(res, 200, { ok: true });
    return;
  }
  if (url.pathname !== QUOTA_PROVIDER_PATH || req.method !== "POST") {
    send(res, 404, errorResult(404, "not-found"));
    return;
  }
  readBody(req).then(async (body) => {
    const request = readQuotaProviderRequest(body);
    if (!request || request.method !== "usage.read") {
      send(res, 400, errorResult(400, "not a usage call this service understands"));
      return;
    }
    const data = await readUsage(request.input.credentials[PROVIDER]);
    send(res, 200, { ok: true, data });
  }).catch((error) => {
    if (error instanceof RequestBodyTooLargeError) {
      send(res, 413, errorResult(413, "request body too large"));
      return;
    }
    send(res, 500, errorResult(500, "could not read the request"));
  });
});
server.on("error", (error) => {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`OpenKodo Usage service could not listen on 127.0.0.1:${port}: ${detail}`);
  process.exit(1);
});
server.listen(port, "127.0.0.1");
