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

function getNormalizedEnv(name: string): string {
  const raw = process.env[name];
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getFacebookAppId(): string {
  return getNormalizedEnv('FACEBOOK_APP_ID');
}

export function getFacebookAppSecret(): string {
  return getNormalizedEnv('FACEBOOK_APP_SECRET');
}

export function getFacebookWebhookVerifyToken(): string {
  return getNormalizedEnv('FACEBOOK_WEBHOOK_VERIFY_TOKEN');
}

export interface FacebookConfigStatus {
  configured: boolean;
  code: 'ok' | 'missing_credentials' | 'missing_app_id' | 'invalid_app_id' | 'missing_secret';
  error: string | null;
  appIdHint: string | null;
}

export function getFacebookAppConfigStatus(): FacebookConfigStatus {
  const appId = getFacebookAppId();
  const appSecret = getFacebookAppSecret();

  if (!appId && !appSecret) {
    return {
      configured: false,
      code: 'missing_credentials',
      error:
        'Meta App credentials (FACEBOOK_APP_ID and FACEBOOK_APP_SECRET) are not configured yet in Settings > Secrets.',
      appIdHint: null,
    };
  }

  if (!appId) {
    return {
      configured: false,
      code: 'missing_app_id',
      error: 'FACEBOOK_APP_ID is missing in Settings > Secrets.',
      appIdHint: null,
    };
  }

  if (!/^\d+$/.test(appId)) {
    return {
      configured: false,
      code: 'invalid_app_id',
      error:
        'FACEBOOK_APP_ID in Settings > Secrets contains non-numeric characters. Copy only the numeric App ID from Meta for Developers (App settings > Basic > App ID), not your Page URL, App Name, or App Secret.',
      appIdHint: 'contains letters, spaces, or symbols (digits only expected)',
    };
  }

  if (appId.length < 10 || appId.length > 20) {
    return {
      configured: false,
      code: 'invalid_app_id',
      error:
        'FACEBOOK_APP_ID does not look like a valid Meta App ID length. Meta App IDs are typically 15–16 digits found under Meta for Developers > App settings > Basic > App ID.',
      appIdHint: `received ${appId.length} digits (expected 10–20 digits)`,
    };
  }

  if (!appSecret) {
    return {
      configured: false,
      code: 'missing_secret',
      error: 'FACEBOOK_APP_SECRET is missing in Settings > Secrets.',
      appIdHint: null,
    };
  }

  return {
    configured: true,
    code: 'ok',
    error: null,
    appIdHint: null,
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
