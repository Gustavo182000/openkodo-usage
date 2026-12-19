import { createHash, timingSafeEqual } from 'node:crypto';
import http from 'node:http';

import {
  QUOTA_PROVIDER_ERROR_MESSAGE_MAX,
  QUOTA_PROVIDER_LABEL_MAX,
  QUOTA_PROVIDER_PATH,
  readQuotaProviderRequest,
  type QuotaProviderCredential,
  type QuotaProviderResult,
  type QuotaProviderUsageData,
  type QuotaProviderWindow,
} from '@openchamber/sdk';

const port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
const serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? '';
if (!port || !serviceToken) {
  console.error('OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required');
  process.exit(1);
}

const expectedAuthorization = createHash('sha256').update(`Bearer ${serviceToken}`).digest();
const isAuthorized = (header: string | undefined): boolean => {
  const presented = createHash('sha256').update(header ?? '').digest();
  return timingSafeEqual(presented, expectedAuthorization);
};

const PROVIDER = 'openkodo';
const USAGE_URLS = [
  'https://api.openkodo.ai/api/plugin/usage',
  'https://api.openkodo.dev/api/plugin/usage',
];
const FIVE_HOURS = 5 * 3_600;
const ONE_WEEK = 7 * 24 * 3_600;
const THIRTY_DAYS = 30 * 24 * 3_600;
const REQUEST_TIMEOUT_MS = 12_000;
const USAGE_TIMEOUT_BUDGET_MS = 18_000;
const MAX_REQUEST_BODY_BYTES = 64 * 1024;

class RequestBodyTooLargeError extends Error {
  constructor() {
    super('request body too large');
    this.name = 'RequestBodyTooLargeError';
  }
}

type OpenKodoUsage = {
  plan?: unknown;
  plan_used_pct?: unknown;
  period_end?: unknown;
  window_5h_used_pct?: unknown;
  window_7d_used_pct?: unknown;
  resets_5h_at?: unknown;
  resets_7d_at?: unknown;
  oldest_5h?: unknown;
  oldest_7d?: unknown;
  cost_5h_micros?: unknown;
  cost_7d_micros?: unknown;
  credits_per_5h_micros?: unknown;
  credits_per_week_micros?: unknown;
  credits_remaining_micros?: unknown;
  credits_included_micros?: unknown;
};

const bearerOf = (credential: QuotaProviderCredential): string =>
  credential.type === 'api' ? credential.key : credential.access;

const discardBody = async (response: Response): Promise<void> => {
  try {
    await response.body?.cancel();
  } catch {
    // The socket is already gone; nothing left to release.
  }
};

const failure = (error: string): QuotaProviderUsageData => ({
  ok: false,
  configured: true,
  error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX),
  usage: null,
});

const toNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const toTimestamp = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  let ms: number;
  if (typeof value === 'number' || /^\d+$/.test(String(value).trim())) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return undefined;
    ms = numeric < 1e12 ? numeric * 1e3 : numeric;
  } else {
    ms = Date.parse(String(value));
  }
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() <= 1) return undefined;
  return Math.round(ms);
};

const clampPercent = (value: number): number => Math.max(0, Math.min(100, value));

const percentOf = (percent: unknown, used: unknown, limit: unknown): number | null => {
  const reported = toNumber(percent);
  if (reported !== null) return clampPercent(reported);
  const usedValue = toNumber(used);
  const limitValue = toNumber(limit);
  if (usedValue !== null && limitValue !== null && limitValue > 0) {
    return clampPercent((usedValue / limitValue) * 100);
  }
  return null;
};

const formatMoney = (micros: number): string => `$${(micros / 1_000_000).toFixed(2)}`;

const buildWindow = (
  percent: number | null,
  windowSeconds: number,
  resetAt: number | undefined,
): QuotaProviderWindow | null => {
  if (percent === null) return null;
  const window: QuotaProviderWindow = { usedPercent: percent, windowSeconds };
  if (resetAt !== undefined) window.resetAt = resetAt;
  return window;
};

const readUsage = async (credential: QuotaProviderCredential | undefined): Promise<QuotaProviderUsageData> => {
  if (!credential) {
    return { ok: false, configured: false, error: 'Not configured', usage: null };
  }
  const bearer = bearerOf(credential);
  if (!bearer) {
    return failure('OpenKodo key is empty. Store a new API key for the openkodo provider in Settings → Providers.');
  }

  let response: Response | null = null;
  let lastError = '';
  const deadline = Date.now() + USAGE_TIMEOUT_BUDGET_MS;
  for (const url of USAGE_URLS) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const attempt = await fetch(url, {
        headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remaining)),
      });
      if (attempt.status === 401 || attempt.status === 403) {
        await discardBody(attempt);
        return failure('OpenKodo refused the key. Create a new one in Console → API keys and save it for the openkodo provider in Settings → Providers.');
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
    return failure(lastError || 'OpenKodo usage is unavailable right now.');
  }

  let usage: OpenKodoUsage;
  try {
    const parsed: unknown = await response.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return failure('OpenKodo answered with something other than a usage report.');
    }
    usage = parsed as OpenKodoUsage;
  } catch {
    return failure('OpenKodo answered with something other than a usage report.');
  }

  const windows: Record<string, QuotaProviderWindow> = {};

  const fiveHour = buildWindow(
    percentOf(usage.window_5h_used_pct, usage.cost_5h_micros, usage.credits_per_5h_micros),
    FIVE_HOURS,
    toTimestamp(usage.resets_5h_at) ?? (
      toTimestamp(usage.oldest_5h) !== undefined ? (toTimestamp(usage.oldest_5h) as number) + FIVE_HOURS * 1000 : undefined
    ),
  );
  if (fiveHour) windows['5h'] = fiveHour;

  const weekly = buildWindow(
    percentOf(usage.window_7d_used_pct, usage.cost_7d_micros, usage.credits_per_week_micros),
    ONE_WEEK,
    toTimestamp(usage.resets_7d_at) ?? (
      toTimestamp(usage.oldest_7d) !== undefined ? (toTimestamp(usage.oldest_7d) as number) + ONE_WEEK * 1000 : undefined
    ),
  );
  if (weekly) windows.weekly = weekly;

  const included = toNumber(usage.credits_included_micros);
  const remaining = toNumber(usage.credits_remaining_micros);
  const monthly = buildWindow(
    percentOf(
      usage.plan_used_pct,
      included !== null && remaining !== null ? included - remaining : null,
      included,
    ),
    THIRTY_DAYS,
    toTimestamp(usage.period_end),
  );
  if (monthly) windows.monthly = monthly;

  if (remaining !== null && remaining >= 0) {
    windows.credits_balance = { usedPercent: null, valueLabel: formatMoney(remaining) };
  }

  if (Object.keys(windows).length === 0) {
    return failure('OpenKodo usage report had no usage windows to show.');
  }

  const plan = typeof usage.plan === 'string' && usage.plan.trim()
    ? usage.plan.trim().slice(0, QUOTA_PROVIDER_LABEL_MAX)
    : null;

  return {
    ok: true,
    configured: true,
    planLabel: plan,
    usage: { windows },
  };
};

const errorResult = (status: number, message: string): QuotaProviderResult => ({
  ok: false,
  error: { message, status },
});

const send = (res: http.ServerResponse, status: number, body: QuotaProviderResult | { ok: true }): void => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const readBody = (req: http.IncomingMessage): Promise<string> => new Promise((resolve, reject) => {
  const chunks: Buffer[] = [];
  let size = 0;
  let settled = false;

  const settle = (callback: () => void): void => {
    if (settled) return;
    settled = true;
    callback();
  };

  req.on('data', (chunk: Buffer) => {
    if (settled) return;
    size += chunk.length;
    if (size > MAX_REQUEST_BODY_BYTES) {
      settle(() => reject(new RequestBodyTooLargeError()));
      req.resume();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => settle(() => resolve(Buffer.concat(chunks).toString('utf8'))));
  req.on('error', (error) => settle(() => reject(error)));
  req.on('aborted', () => settle(() => reject(new Error('request aborted'))));
});

const server = http.createServer((req, res) => {
  if (!isAuthorized(req.headers.authorization)) {
    send(res, 401, errorResult(401, 'unauthorized'));
    return;
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/health') {
    send(res, 200, { ok: true });
    return;
  }
  if (url.pathname !== QUOTA_PROVIDER_PATH || req.method !== 'POST') {
    send(res, 404, errorResult(404, 'not-found'));
    return;
  }
  readBody(req).then(async (body) => {
    const request = readQuotaProviderRequest(body);
    if (!request || request.method !== 'usage.read') {
      send(res, 400, errorResult(400, 'not a usage call this service understands'));
      return;
    }
    const data = await readUsage(request.input.credentials[PROVIDER]);
    send(res, 200, { ok: true, data });
  }).catch((error) => {
    if (error instanceof RequestBodyTooLargeError) {
      send(res, 413, errorResult(413, 'request body too large'));
      return;
    }
    send(res, 500, errorResult(500, 'could not read the request'));
  });
});

server.on('error', (error) => {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`OpenKodo Usage service could not listen on 127.0.0.1:${port}: ${detail}`);
  process.exit(1);
});

server.listen(port, '127.0.0.1');
