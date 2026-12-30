'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unlink,
} from 'lucide-react';
import {
  RESPONSE_LANGUAGES,
  RESPONSE_TONES,
  type ResponseLanguage,
  type ResponseTone,
} from '@/lib/constants';
import { formatUserFriendlyFirestoreError } from '@/lib/firestore-errors';
import {
  createSocialPage,
  deleteSocialPage,
  updateSocialPage,
} from '@/lib/firestore-service';
import type {
  FacebookApprovedPageSummary,
  ProductRecord,
  SocialPageRecord,
  WebhookLogItem,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ConnectedPagesViewProps {
  uid: string;
  products: ProductRecord[];
  socialPages: SocialPageRecord[];
  loadingPages: boolean;
  defaultLanguage: ResponseLanguage;
  defaultTone: ResponseTone;
  onSocialPagesChanged: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface AuthStatusResponse {
  configured: boolean;
  configCode?: 'ok' | 'missing_credentials' | 'missing_app_id' | 'invalid_app_id' | 'missing_secret';
  configError?: string | null;
  appIdHint?: string | null;
  connected: boolean;
  redirectUri: string;
  webhookUrl: string;
  facebookUserName: string | null;
  pages: FacebookApprovedPageSummary[];
}

function validateClientFacebookUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Please enter your Facebook Page link.';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:') return 'Page link must use https://.';
    const host = parsed.hostname.toLowerCase();
    const okHost = [
      'facebook.com',
      'www.facebook.com',
      'm.facebook.com',
      'web.facebook.com',
      'fb.com',
      'www.fb.com',
    ].includes(host);
    if (!okHost) return 'Enter a valid facebook.com or fb.com Page link.';
    if (!parsed.pathname || parsed.pathname === '/') {
      return 'Include your Page name or ID after facebook.com/ (for example, facebook.com/yourshop).';
    }
    return null;
  } catch {
    return 'Please enter a valid Facebook Page link.';
  }
}

function normalizeClientFacebookUrl(raw: string): string {
  const trimmed = raw.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return new URL(withProto).toString();
}

export function ConnectedPagesView({
  uid,
  products,
  socialPages,
  loadingPages,
  defaultLanguage,
  defaultTone,
  onSocialPagesChanged,
  onNotify,
}: ConnectedPagesViewProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [logs, setLogs] = useState<WebhookLogItem[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [pageUrlInput, setPageUrlInput] = useState('');
  const [pageNameInput, setPageNameInput] = useState('');
  const [replyLanguage, setReplyLanguage] = useState<ResponseLanguage>(defaultLanguage);
  const [replyTone, setReplyTone] = useState<ResponseTone>(defaultTone);
  const [fallbackMessage, setFallbackMessage] = useState(
    'Thank you for messaging us! Our team will confirm the exact details with you shortly.',
  );
  const [savingPageLink, setSavingPageLink] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SocialPageRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Live preview using the real Gemini engine & real saved products
  const [testMessage, setTestMessage] = useState('');
  const [testReply, setTestReply] = useState<{
    reply: string;
    missingFacts: string[];
    sellerNote: string;
  } | null>(null);
  const [testingReply, setTestingReply] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchStatusAndLogs = useCallback(async () => {
    try {
      const [statusRes, logsRes] = await Promise.all([
        fetch('/api/auth/status', { credentials: 'include', cache: 'no-store' }),
        fetch('/api/social/facebook/logs', { credentials: 'include', cache: 'no-store' }),
      ]);
      if (statusRes.ok) {
        const data = (await statusRes.json()) as AuthStatusResponse;
        setAuthStatus(data);
      }
      if (logsRes.ok) {
        const logData = (await logsRes.json()) as { logs?: WebhookLogItem[] };
        setLogs(Array.isArray(logData.logs) ? logData.logs : []);
      }
    } catch {
      // Keep UI resilient if status endpoint temporarily fails
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/auth/status', { credentials: 'include', cache: 'no-store' }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch('/api/social/facebook/logs', { credentials: 'include', cache: 'no-store' }).then((r) =>
        r.ok ? r.json() : null,
      ),
    ])
      .then(([statusData, logData]) => {
        if (!active) return;
        if (statusData) setAuthStatus(statusData as AuthStatusResponse);
        if (logData && Array.isArray((logData as { logs?: WebhookLogItem[] }).logs)) {
          setLogs((logData as { logs: WebhookLogItem[] }).logs);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        onNotify('Facebook approval received! Select your Page below to activate auto-replies.');
        fetchStatusAndLogs();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        onNotify(event.data?.error || 'Facebook approval was not completed.', 'error');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchStatusAndLogs, onNotify, stopPolling]);

  const serializeProducts = () =>
    products.map((p) => ({
      name: p.name,
      price: p.price,
      description: p.description,
      features: p.features,
      deliveryCharges: p.deliveryCharges,
      deliveryTime: p.deliveryTime,
      stockStatus: p.stockStatus,
      discounts: p.discounts,
    }));

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      onNotify(`${label} copied.`);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      onNotify('Could not copy automatically. Please copy manually.', 'error');
    }
  };

  const handleSavePageLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const urlError = validateClientFacebookUrl(pageUrlInput);
    if (urlError) {
      setFormError(urlError);
      return;
    }
    const normalizedUrl = normalizeClientFacebookUrl(pageUrlInput);
    const derivedName =
      pageNameInput.trim() ||
      new URL(normalizedUrl).pathname.replace(/^\/+|\/+$/g, '').split('/')[0] ||
      'My Facebook Page';

    setFormError(null);
    setSavingPageLink(true);
    try {
      await createSocialPage(uid, {
        platform: 'facebook',
        pageName: derivedName,
        pageUrl: normalizedUrl,
        externalPageId: '',
        connectionStatus: 'pending_approval',
        autoReplyEnabled: true,
        replyLanguage,
        replyTone,
        fallbackMessage: fallbackMessage.trim(),
      });
      await onSocialPagesChanged();
      setPageUrlInput('');
      setPageNameInput('');
      onNotify('Facebook Page link saved. Request approval on Facebook to activate auto-replies.');
    } catch (err) {
      setFormError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSavingPageLink(false);
    }
  };

  const handleRequestFacebookApproval = async () => {
    setConnecting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include', cache: 'no-store' });
      const data = (await res.json()) as {
        configured?: boolean;
        url?: string;
        error?: string;
      };
      if (!data.configured || !data.url) {
        setConnecting(false);
        setFormError(
          data.error ||
            'Please add FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in Settings > Secrets first.',
        );
        fetchStatusAndLogs();
        return;
      }

      const popup = window.open(data.url, 'facebook_oauth_popup', 'width=640,height=740');
      if (!popup) {
        setConnecting(false);
        setFormError('Your browser blocked the Facebook approval popup. Please allow pop-ups and try again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await fetchStatusAndLogs();
      }, 500);
    } catch {
      setConnecting(false);
      setFormError('Could not start Facebook approval right now. Please try again.');
    }
  };

  const handleActivatePage = async (fbPage: FacebookApprovedPageSummary) => {
    setActionBusyId(fbPage.id);
    try {
      const res = await fetch('/api/social/facebook/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageId: fbPage.id,
          autoReplyEnabled: true,
          language: replyLanguage,
          tone: replyTone,
          fallbackMessage: fallbackMessage.trim(),
          products: serializeProducts(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not activate webhook subscription.');

      // Sync metadata record to Firestore (never storing tokens!)
      const existing = socialPages.find(
        (sp) =>
          sp.externalPageId === fbPage.id ||
          sp.pageUrl.toLowerCase().includes(fbPage.id.toLowerCase()),
      );
      if (existing) {
        await updateSocialPage(existing.id, {
          pageName: fbPage.name,
          pageUrl: fbPage.link,
          externalPageId: fbPage.id,
          connectionStatus: 'connected',
          autoReplyEnabled: true,
          replyLanguage,
          replyTone,
          fallbackMessage: fallbackMessage.trim(),
        });
      } else {
        await createSocialPage(uid, {
          platform: 'facebook',
          pageName: fbPage.name,
          pageUrl: fbPage.link,
          externalPageId: fbPage.id,
          connectionStatus: 'connected',
          autoReplyEnabled: true,
          replyLanguage,
          replyTone,
          fallbackMessage: fallbackMessage.trim(),
        });
      }

      await Promise.all([fetchStatusAndLogs(), onSocialPagesChanged()]);
      onNotify(`Connected "${fbPage.name}" with ${products.length} synced products.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to activate Facebook auto-reply.',
        'error',
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleAndSync = async (
    fbPage: FacebookApprovedPageSummary,
    nextEnabled: boolean,
  ) => {
    setActionBusyId(fbPage.id);
    try {
      const res = await fetch('/api/social/facebook/sync-products', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageId: fbPage.id,
          autoReplyEnabled: nextEnabled,
          language: replyLanguage,
          tone: replyTone,
          fallbackMessage: fallbackMessage.trim(),
          products: serializeProducts(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not update Page settings.');

      const existing = socialPages.find((sp) => sp.externalPageId === fbPage.id);
      if (existing) {
        await updateSocialPage(existing.id, {
          pageName: existing.pageName,
          pageUrl: existing.pageUrl,
          externalPageId: fbPage.id,
          connectionStatus: 'connected',
          autoReplyEnabled: nextEnabled,
          replyLanguage,
          replyTone,
          fallbackMessage: fallbackMessage.trim(),
        });
      }

      await Promise.all([fetchStatusAndLogs(), onSocialPagesChanged()]);
      onNotify(
        nextEnabled
          ? `Auto-reply active for "${fbPage.name}" (${products.length} products synced).`
          : `Auto-reply paused for "${fbPage.name}".`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sync failed.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDisconnectPage = async (fbPage: FacebookApprovedPageSummary) => {
    setActionBusyId(fbPage.id);
    try {
      await fetch('/api/social/facebook/disconnect', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageId: fbPage.id }),
      });

      const existing = socialPages.find((sp) => sp.externalPageId === fbPage.id);
      if (existing) {
        await updateSocialPage(existing.id, {
          pageName: existing.pageName,
          pageUrl: existing.pageUrl,
          externalPageId: existing.externalPageId,
          connectionStatus: 'disconnected',
          autoReplyEnabled: false,
          replyLanguage: existing.replyLanguage,
          replyTone: existing.replyTone,
          fallbackMessage: existing.fallbackMessage,
        });
      }

      await Promise.all([fetchStatusAndLogs(), onSocialPagesChanged()]);
      onNotify(`Disconnected "${fbPage.name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Disconnect failed.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleFacebookLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      await fetchStatusAndLogs();
      onNotify('Signed out of Facebook connection session.');
    } catch {
      onNotify('Could not sign out of Facebook session.', 'error');
    }
  };

  const handleDeleteSavedPage = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteSocialPage(pendingDelete.id);
      await onSocialPagesChanged();
      setPendingDelete(null);
      onNotify('Removed saved page record.');
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleTestReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testMessage.trim()) return;
    setTestingReply(true);
    setTestReply(null);
    try {
      const targetName =
        authStatus?.pages[0]?.name || socialPages[0]?.pageName || 'Your Facebook Page';
      const res = await fetch('/api/social/facebook/test-reply', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageName: targetName,
          customerMessage: testMessage.trim(),
          language: replyLanguage,
          tone: replyTone,
          fallbackMessage: fallbackMessage.trim(),
          products: serializeProducts(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        missingFacts?: string[];
        sellerNote?: string;
        error?: string;
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Could not generate preview reply.');
      }
      setTestReply({
        reply: data.reply,
        missingFacts: data.missingFacts ?? [],
        sellerNote: data.sellerNote ?? '',
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Preview failed.', 'error');
    } finally {
      setTestingReply(false);
    }
  };

  const clientOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const redirectUri = authStatus?.redirectUri || (clientOrigin ? `${clientOrigin}/auth/callback` : '');
  const webhookUrl =
    authStatus?.webhookUrl || (clientOrigin ? `${clientOrigin}/api/webhooks/facebook` : '');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Connected Social Pages
          </h2>
          <p className="text-sm text-slate-600 mt-0.5 max-w-2xl">
            Add your Facebook Page link, approve ReplyMate AI directly on Facebook, and let your
            AI agent automatically reply to Messenger questions using only your saved products.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchStatusAndLogs}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh status
        </button>
      </div>

      {/* Step 1: Add Facebook Page Link & Request Official Meta Approval */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900">
              01. Connect your Facebook Page
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              For security, Facebook requires you to approve page access inside Meta&apos;s official
              permission screen before any app can read or auto-reply to Messenger messages.
            </p>
          </div>

          <form onSubmit={handleSavePageLink} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="fbPageUrl"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Facebook Page link <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="fbPageUrl"
                    type="url"
                    required
                    value={pageUrlInput}
                    onChange={(e) => setPageUrlInput(e.target.value)}
                    placeholder="https://www.facebook.com/yourshop"
                    className="w-full rounded-lg border border-slate-300 pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="fbPageName"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Page display name
                </label>
                <input
                  id="fbPageName"
                  type="text"
                  maxLength={160}
                  value={pageNameInput}
                  onChange={(e) => setPageNameInput(e.target.value)}
                  placeholder="e.g., Dhaka Loom Studio"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="autoReplyLang"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Auto-reply language
                </label>
                <select
                  id="autoReplyLang"
                  value={replyLanguage}
                  onChange={(e) => setReplyLanguage(e.target.value as ResponseLanguage)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                >
                  {RESPONSE_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="autoReplyTone"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Auto-reply tone
                </label>
                <select
                  id="autoReplyTone"
                  value={replyTone}
                  onChange={(e) => setReplyTone(e.target.value as ResponseTone)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                >
                  {RESPONSE_TONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="fallbackMsg"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Fallback message when no products match
                </label>
                <input
                  id="fallbackMsg"
                  type="text"
                  maxLength={500}
                  value={fallbackMessage}
                  onChange={(e) => setFallbackMessage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleRequestFacebookApproval}
                disabled={connecting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {connecting ? 'Waiting for Facebook approval...' : 'Request Approval on Facebook'}
              </button>

              <button
                type="submit"
                disabled={savingPageLink}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {savingPageLink ? 'Saving link...' : 'Save Page Link'}
              </button>
            </div>
          </form>

          {/* Approved Pages Picker (appears after real Facebook OAuth approval) */}
          {authStatus?.connected && (
            <div className="pt-5 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900">
                    Approved Facebook Pages ({authStatus.facebookUserName})
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select a page to subscribe Messenger auto-replies using your{' '}
                    <span className="font-mono tabular-nums">{products.length}</span> saved
                    products.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleFacebookLogout}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 underline whitespace-nowrap shrink-0"
                >
                  Sign out of Facebook
                </button>
              </div>

              {authStatus.pages.length === 0 ? (
                <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-4">
                  No Facebook Pages were returned for this account. Make sure you are an admin of
                  your Page and granted the Pages permission inside Facebook.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {authStatus.pages.map((fbPage) => {
                    const busy = actionBusyId === fbPage.id;
                    return (
                      <div
                        key={fbPage.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-sm text-slate-900 truncate">
                              {fbPage.name}
                            </p>
                            {fbPage.subscribed && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {fbPage.autoReplyEnabled ? 'Auto-reply active' : 'Paused'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {fbPage.category} · ID {fbPage.id}
                            {fbPage.subscribed
                              ? ` · ${fbPage.syncedProductCount} products synced`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {!fbPage.subscribed ? (
                            <button
                              type="button"
                              onClick={() => handleActivatePage(fbPage)}
                              disabled={busy}
                              className="px-3.5 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 transition-colors disabled:opacity-60 whitespace-nowrap"
                            >
                              {busy ? 'Activating...' : 'Activate Auto-Reply'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleAndSync(fbPage, !fbPage.autoReplyEnabled)
                                }
                                disabled={busy}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-60 whitespace-nowrap"
                              >
                                {fbPage.autoReplyEnabled ? 'Pause' : 'Resume'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleAndSync(fbPage, fbPage.autoReplyEnabled)}
                                disabled={busy}
                                className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900 hover:bg-emerald-100 transition-colors disabled:opacity-60 whitespace-nowrap"
                              >
                                Sync {products.length} products
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDisconnectPage(fbPage)}
                                disabled={busy}
                                aria-label={`Disconnect ${fbPage.name}`}
                                className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Setup Guide & Status */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Meta Developer Setup Checklist
            </h3>
            {loadingStatus ? (
              <div className="h-20 rounded-lg bg-slate-100 animate-pulse" />
            ) : authStatus?.configured ? (
              <p className="text-xs text-emerald-800 leading-relaxed font-medium">
                Meta App credentials look valid on the server. Click &ldquo;Request Approval on
                Facebook&rdquo; to authorize your Page.
              </p>
            ) : (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
                <p className="font-semibold">
                  {authStatus?.configCode === 'invalid_app_id'
                    ? 'Invalid FACEBOOK_APP_ID detected'
                    : 'Meta App setup required'}
                </p>
                <p>
                  {authStatus?.configError ||
                    'Add FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, and FACEBOOK_WEBHOOK_VERIFY_TOKEN in AI Studio Settings > Secrets.'}
                </p>
                {authStatus?.appIdHint && (
                  <p className="font-mono text-[11px] text-amber-800">
                    Check detail: {authStatus.appIdHint}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <div>
                <p className="text-[11px] font-medium text-slate-500 mb-1">
                  Valid OAuth Redirect URI
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <code className="flex-1 text-[11px] font-mono text-slate-800 truncate">
                    {redirectUri || 'Loading...'}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('OAuth Redirect URI', redirectUri)}
                    aria-label="Copy OAuth Redirect URI"
                    className="text-slate-500 hover:text-slate-900 shrink-0"
                  >
                    {copiedField === 'OAuth Redirect URI' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-slate-500 mb-1">
                  Messenger Webhook Callback URL
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <code className="flex-1 text-[11px] font-mono text-slate-800 truncate">
                    {webhookUrl || 'Loading...'}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('Webhook Callback URL', webhookUrl)}
                    aria-label="Copy Webhook Callback URL"
                    className="text-slate-500 hover:text-slate-900 shrink-0"
                  >
                    {copiedField === 'Webhook Callback URL' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <ol className="pt-2 border-t border-slate-100 list-decimal pl-4 space-y-1.5 text-xs text-slate-600 leading-relaxed">
              <li>Create a Business app at developers.facebook.com and add Facebook Login + Messenger.</li>
              <li>Paste the OAuth Redirect URI above into Facebook Login settings.</li>
              <li>Paste the Webhook URL above and subscribe to messages and messaging_postbacks.</li>
              <li>Save your App ID, App Secret, and Verify Token in Settings &gt; Secrets.</li>
            </ol>
          </div>

          {/* Real Gemini Auto-Reply Tester against saved products */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Test how the Page agent replies
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Uses your{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  {products.length}
                </span>{' '}
                saved products from My Products.
              </p>
            </div>
            <form onSubmit={handleTestReply} className="space-y-3">
              <textarea
                rows={2}
                required
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                placeholder="Simulate a customer DM (e.g., Price koto? Delivery charge koto?)"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y"
              />
              <button
                type="submit"
                disabled={testingReply}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {testingReply ? 'Testing reply...' : 'Preview Auto-Reply'}
              </button>
            </form>

            {testReply && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <p
                  className={`rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm text-slate-900 leading-relaxed whitespace-pre-wrap ${
                    replyLanguage === 'Bangla' ? 'bangla-text text-[15px]' : ''
                  }`}
                >
                  {testReply.reply}
                </p>
                {testReply.missingFacts.length > 0 && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Not invented: {testReply.missingFacts.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Saved Page Links List (Firestore) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900">
            02. Saved Social Pages
          </h3>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {socialPages.length} saved
          </span>
        </div>

        {loadingPages ? (
          <div className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ) : socialPages.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-slate-800">No Facebook Pages saved yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Paste your Page link above to track it here or click Request Approval on Facebook.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {socialPages.map((page) => (
              <div
                key={page.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-display text-sm font-semibold text-slate-900">
                      {page.pageName}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs font-medium text-slate-600">
                      {page.connectionStatus === 'connected'
                        ? page.autoReplyEnabled
                          ? 'Connected · Auto-reply on'
                          : 'Connected · Paused'
                        : page.connectionStatus === 'disconnected'
                          ? 'Disconnected'
                          : 'Pending Facebook approval'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <a
                      href={page.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-emerald-800 transition-colors truncate max-w-xs"
                    >
                      {page.pageUrl}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <span>·</span>
                    <span>
                      {page.replyLanguage} · {page.replyTone}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPendingDelete(page)}
                  aria-label={`Remove ${page.pageName}`}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors self-start sm:self-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Real Webhook Auto-Reply Log */}
      {logs.length > 0 && (
        <section className="space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            03. Recent Messenger Auto-Replies
          </h3>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {logs.map((log) => (
              <div key={log.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-800">
                    {log.pageName} · Sender {log.senderIdMasked} ·{' '}
                    {log.status === 'sent' ? 'Replied' : 'Failed'}
                  </span>
                  <span className="font-mono tabular-nums">
                    {new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-slate-700">Customer: {log.incomingText}</p>
                {log.replyText ? (
                  <p className="text-sm text-emerald-950 bg-emerald-50/50 border border-emerald-100 rounded-lg px-3 py-2">
                    AI reply: {log.replyText}
                  </p>
                ) : (
                  <p className="text-xs text-red-700">{log.errorMessage}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Remove saved Facebook Page?"
        description={
          pendingDelete
            ? `"${pendingDelete.pageName}" will be removed from your saved list.`
            : ''
        }
        confirmLabel="Remove Page"
        destructive
        busy={deleting}
        onConfirm={handleDeleteSavedPage}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
