import crypto from 'node:crypto';
import type { ResponseLanguage, ResponseTone } from '@/lib/constants';

export const GRAPH_API_VERSION = 'v21.0';
export const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;
export const FACEBOOK_OAUTH_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_messaging',
  'pages_manage_metadata',
].join(',');

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;
const MAX_WEBHOOK_LOGS_PER_PAGE = 50;
const MAX_PAGES_IN_REGISTRY = 2000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface ServerProductSnapshot {
  name: string;
  price: string;
  description: string;
  features: string;
  deliveryCharges: string;
  deliveryTime: string;
  stockStatus: string;
  discounts: string;
}

export interface ServerFacebookPage {
  id: string;
  name: string;
  category: string;
  link: string;
  accessToken: string;
  tasks: string[];
  subscribed: boolean;
}

export interface SessionEntry {
  facebookUserName: string;
  userAccessToken: string;
  pages: ServerFacebookPage[];
  expiresAt: number;
}

export interface ActivePageAutoResponder {
  pageId: string;
  pageName: string;
  pageAccessToken: string;
  ownerSessionId: string;
  autoReplyEnabled: boolean;
  language: ResponseLanguage;
  tone: ResponseTone;
  fallbackMessage: string;
  products: ServerProductSnapshot[];
  updatedAt: string;
}

export interface WebhookReplyLog {
  id: string;
  pageId: string;
  pageName: string;
  senderIdMasked: string;
  incomingText: string;
  replyText: string;
  missingFacts: string[];
  status: 'sent' | 'failed' | 'skipped';
  errorMessage?: string;
  timestamp: string;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __rmOAuthPendingStates?: Map<string, PendingStateEntry>;
  __rmOAuthSessions?: Map<string, SessionEntry>;
  __rmActiveFacebookPages?: Map<string, ActivePageAutoResponder>;
  __rmWebhookLogs?: Map<string, WebhookReplyLog[]>;
};

const pendingStates = (globalStore.__rmOAuthPendingStates ??= new Map());
const sessions = (globalStore.__rmOAuthSessions ??= new Map());
const activePages = (globalStore.__rmActiveFacebookPages ??= new Map());
const webhookLogs = (globalStore.__rmWebhookLogs ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | null | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function getWebhookUrl(): string {
  return `${getAppUrl()}/api/webhooks/facebook`;
}

function stripInvisibleChars(value: string): string {
  return value
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .trim();
}

function stripOuterQuotes(value: string): string {
  let out = stripInvisibleChars(value);
  while (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"')) ||
      (out.startsWith("'") && out.endsWith("'")) ||
      (out.startsWith('“') && out.endsWith('”')) ||
      (out.startsWith('‘') && out.endsWith('’')))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

function getNormalizedEnv(name: string): string {
  const raw = process.env[name];
  if (!raw) return '';
  return stripOuterQuotes(raw);
}

function extractNumericAppId(raw: string): { value: string; repaired: string | null } {
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned) return { value: '', repaired: null };

  // Strip stray leading/trailing quotes or punctuation from copy-paste
  const trimmedPunct = cleaned.replace(/^["'“”‘’`]+|["'“”‘’`,;]+$/g, '').trim();
  if (/^\d{10,20}$/.test(trimmedPunct)) {
    const changed = trimmedPunct !== raw;
    return {
      value: trimmedPunct,
      repaired: changed ? 'Cleaned extra quotes or whitespace from FACEBOOK_APP_ID.' : null,
    };
  }

  // Handle key/label prefixes like "FACEBOOK_APP_ID=123..." or "App ID: 123..."
  const prefixMatch = trimmedPunct.match(
    /^(?:facebook_app_id|fb_app_id|meta_app_id|app[_\s-]*id)\s*[:=]\s*(.+)$/i,
  );
  if (prefixMatch) {
    const rest = stripOuterQuotes(prefixMatch[1]).replace(/[\s.\-]+/g, '');
    if (/^\d{10,20}$/.test(rest)) {
      return {
        value: rest,
        repaired: 'Extracted numeric App ID after removing the label/prefix.',
      };
    }
  }

  // Handle Meta for Developers dashboard URL (explicitly NOT facebook.com Page URLs)
  const devUrlMatch = trimmedPunct.match(
    /^https?:\/\/(?:www\.)?developers\.facebook\.com\/apps\/(\d{10,20})(?:[/?#]|$)/i,
  );
  if (devUrlMatch) {
    return {
      value: devUrlMatch[1],
      repaired: 'Extracted numeric App ID from your Meta for Developers URL.',
    };
  }

  // Handle digits grouped with spaces, hyphens, or dots (e.g., "1234 5678 9012 345")
  if (/^[\d\s.\-]+$/.test(trimmedPunct)) {
    const digitsOnly = trimmedPunct.replace(/[\s.\-]+/g, '');
    if (/^\d{10,20}$/.test(digitsOnly)) {
      return {
        value: digitsOnly,
        repaired: 'Removed extra spaces or dashes inside FACEBOOK_APP_ID.',
      };
    }
    return { value: digitsOnly, repaired: null };
  }

  return { value: trimmedPunct, repaired: null };
}

function cleanAppSecret(raw: string): { value: string; repaired: string | null } {
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned) return { value: '', repaired: null };
  const prefixMatch = cleaned.match(
    /^(?:facebook_app_secret|fb_app_secret|meta_app_secret|app[_\s-]*secret)\s*[:=]\s*(.+)$/i,
  );
  if (prefixMatch) {
    const extracted = stripOuterQuotes(prefixMatch[1]);
    return {
      value: extracted,
      repaired: 'Removed the label/prefix from FACEBOOK_APP_SECRET.',
    };
  }
  return {
    value: cleaned,
    repaired: cleaned !== raw ? 'Cleaned extra quotes or whitespace from FACEBOOK_APP_SECRET.' : null,
  };
}

function classifyInvalidAppId(rawCleaned: string): string {
  if (/^(?:MY_|YOUR_|EXAMPLE|PLACEHOLDER)/i.test(rawCleaned)) {
    return 'still contains a placeholder value instead of your real Meta App ID';
  }
  if (/^[0-9a-fA-F]{32}$/.test(rawCleaned)) {
    return 'looks like a 32-character App Secret rather than the numeric App ID';
  }
  if (/^https?:\/\/(?:www\.|m\.|web\.)?(?:facebook|fb)\.com\//i.test(rawCleaned)) {
    return 'looks like a Facebook Page URL — copy the App ID from developers.facebook.com > App settings > Basic';
  }
  if (/^https?:\/\//i.test(rawCleaned)) {
    return 'looks like a web URL instead of a numeric Meta App ID';
  }
  if (/[a-zA-Z]/.test(rawCleaned)) {
    return `contains letters (${rawCleaned.length} characters) — copy only the numeric App ID`;
  }
  if (/^\d+$/.test(rawCleaned)) {
    return `received ${rawCleaned.length} digits (expected 10–20 digits)`;
  }
  return `contains unexpected symbols (${rawCleaned.length} characters, digits only expected)`;
}

interface ResolvedFacebookCredentials {
  appId: string;
  appSecret: string;
  autoFixedNote: string | null;
}

function resolveFacebookCredentials(): ResolvedFacebookCredentials {
  const rawId = process.env['FACEBOOK_APP_ID'] ?? '';
  const rawSecret = process.env['FACEBOOK_APP_SECRET'] ?? '';

  const extractedId = extractNumericAppId(rawId);
  const extractedSecret = cleanAppSecret(rawSecret);

  const notes: string[] = [];
  if (extractedId.repaired) notes.push(extractedId.repaired);
  if (extractedSecret.repaired) notes.push(extractedSecret.repaired);

  // Detect unambiguous swap: App ID looks like a 32-char hex App Secret & Secret is 10–20 digits
  if (
    /^[0-9a-fA-F]{32}$/.test(extractedId.value) &&
    /^\d{10,20}$/.test(extractedSecret.value)
  ) {
    return {
      appId: extractedSecret.value,
      appSecret: extractedId.value,
      autoFixedNote:
        'Detected that FACEBOOK_APP_ID and FACEBOOK_APP_SECRET were swapped and automatically matched them for this connection.',
    };
  }

  return {
    appId: extractedId.value,
    appSecret: extractedSecret.value,
    autoFixedNote: notes.length > 0 ? notes.join(' ') : null,
  };
}

export function getFacebookAppId(): string {
  return resolveFacebookCredentials().appId;
}

export function getFacebookAppSecret(): string {
  return resolveFacebookCredentials().appSecret;
}

export function getFacebookWebhookVerifyToken(): string {
  return getNormalizedEnv('FACEBOOK_WEBHOOK_VERIFY_TOKEN');
}

export interface FacebookConfigStatus {
  configured: boolean;
  code: 'ok' | 'missing_credentials' | 'missing_app_id' | 'invalid_app_id' | 'missing_secret';
  error: string | null;
  appIdHint: string | null;
  autoFixedNote: string | null;
}

export function getFacebookAppConfigStatus(): FacebookConfigStatus {
  const { appId, appSecret, autoFixedNote } = resolveFacebookCredentials();

  if (!appId && !appSecret) {
    return {
      configured: false,
      code: 'missing_credentials',
      error:
        'Meta App credentials (FACEBOOK_APP_ID and FACEBOOK_APP_SECRET) are not configured yet in Settings > Secrets.',
      appIdHint: null,
      autoFixedNote: null,
    };
  }

  if (!appId) {
    return {
      configured: false,
      code: 'missing_app_id',
      error: 'FACEBOOK_APP_ID is missing in Settings > Secrets.',
      appIdHint: null,
      autoFixedNote: null,
    };
  }

  if (!/^\d+$/.test(appId)) {
    return {
      configured: false,
      code: 'invalid_app_id',
      error:
        'FACEBOOK_APP_ID in Settings > Secrets does not contain a valid numeric Meta App ID. Copy the App ID from Meta for Developers (App settings > Basic > App ID), not your Page URL, App Name, or App Secret.',
      appIdHint: classifyInvalidAppId(appId),
      autoFixedNote: null,
    };
  }

  if (appId.length < 10 || appId.length > 20) {
    return {
      configured: false,
      code: 'invalid_app_id',
      error:
        'FACEBOOK_APP_ID does not look like a valid Meta App ID length. Meta App IDs are typically 15–16 digits found under Meta for Developers > App settings > Basic > App ID.',
      appIdHint: `received ${appId.length} digits (expected 10–20 digits)`,
      autoFixedNote: null,
    };
  }

  if (!appSecret) {
    return {
      configured: false,
      code: 'missing_secret',
      error: 'FACEBOOK_APP_SECRET is missing in Settings > Secrets.',
      appIdHint: null,
      autoFixedNote,
    };
  }

  return {
    configured: true,
    code: 'ok',
    error: null,
    appIdHint: null,
    autoFixedNote,
  };
}

export function isFacebookAppConfigured(): boolean {
  return getFacebookAppConfigStatus().configured;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return false;
  return safeTimingEqual(entry.nonceHash, sha256Hex(cookieNonce));
}

export function saveFacebookSession(
  sessionId: string,
  data: Omit<SessionEntry, 'expiresAt'>,
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, { ...data, expiresAt: now + SESSION_TTL_MS });
}

export function getFacebookSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteFacebookSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  sessions.delete(sessionId);
  for (const [pageId, entry] of activePages.entries()) {
    if (entry.ownerSessionId === sessionId) {
      activePages.delete(pageId);
    }
  }
}

export function registerActivePageAutoResponder(entry: ActivePageAutoResponder): void {
  if (activePages.size >= MAX_PAGES_IN_REGISTRY && !activePages.has(entry.pageId)) {
    const oldestKey = activePages.keys().next().value;
    if (oldestKey) activePages.delete(oldestKey);
  }
  activePages.set(entry.pageId, entry);
}

export function getActivePageAutoResponder(pageId: string): ActivePageAutoResponder | null {
  return activePages.get(pageId) ?? null;
}

export function removeActivePageAutoResponder(pageId: string): void {
  activePages.delete(pageId);
}

export function appendWebhookLog(pageId: string, log: WebhookReplyLog): void {
  const list = webhookLogs.get(pageId) ?? [];
  list.unshift(log);
  if (list.length > MAX_WEBHOOK_LOGS_PER_PAGE) {
    list.length = MAX_WEBHOOK_LOGS_PER_PAGE;
  }
  webhookLogs.set(pageId, list);
}

export function getWebhookLogsForSession(sessionId: string): WebhookReplyLog[] {
  const session = getFacebookSession(sessionId);
  if (!session) return [];
  const results: WebhookReplyLog[] = [];
  for (const page of session.pages) {
    const pageLogs = webhookLogs.get(page.id);
    if (pageLogs) results.push(...pageLogs);
  }
  return results.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 50);
}

export function verifyMetaWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = getFacebookAppSecret();
  if (!secret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`;
  return safeTimingEqual(expected, signatureHeader);
}

export function validateFacebookPageUrl(rawUrl: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Please enter your Facebook Page URL.' };
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { valid: false, normalized: '', error: 'Please enter a valid Facebook Page link.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, normalized: '', error: 'Page URL must use https://.' };
  }
  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set([
    'facebook.com',
    'www.facebook.com',
    'm.facebook.com',
    'web.facebook.com',
    'fb.com',
    'www.fb.com',
  ]);
  if (!allowedHosts.has(host)) {
    return {
      valid: false,
      normalized: '',
      error: 'Please enter an official facebook.com or fb.com Page link.',
    };
  }
  if (!parsed.pathname || parsed.pathname === '/') {
    return {
      valid: false,
      normalized: '',
      error: 'Include your Page name or ID after facebook.com/ (for example, facebook.com/yourshop).',
    };
  }
  return { valid: true, normalized: parsed.toString() };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Facebook approval failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Facebook Page access approved. Returning to ReplyMate AI...'
    : 'Could not complete Facebook approval. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>ReplyMate AI — Facebook Connection</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; }
      p { padding: 24px 32px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; font-size: 14px; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
