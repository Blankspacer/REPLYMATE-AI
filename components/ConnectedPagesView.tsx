'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Link2,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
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
  configCode?:
    | 'ok'
    | 'missing_credentials'
    | 'missing_app_id'
    | 'invalid_app_id'
    | 'missing_secret';
  configError?: string | null;
  appIdHint?: string | null;
  autoFixedNote?: string | null;
  connected: boolean;
  redirectUri: string;
  webhookUrl: string;
  facebookUserName: string | null;
  pages: FacebookApprovedPageSummary[];
}

interface AgentChatEntry {
  id: string;
  customerMessage: string;
  reply: string;
  missingFacts: string[];
  sellerNote: string;
  timestamp: string;
}

const SAMPLE_QUESTIONS = [
  'Price koto? Delivery charge koto?',
  'Is this available in stock right now?',
  'How long does delivery take outside Dhaka?',
] as const;

function validateClientFacebookUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Please enter your Facebook Page link.';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'Enter a valid facebook.com or fb.com Page link.';
    }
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
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^http:\/\//i, 'https://')
    : `https://${trimmed}`;
  return new URL(withProto).toString();
}

function derivePageNameFromUrl(normalizedUrl: string): string {
  try {
    const parsed = new URL(normalizedUrl);
    if (parsed.pathname.includes('profile.php') && parsed.searchParams.get('id')) {
      return `Facebook Page ${parsed.searchParams.get('id')}`;
    }
    const slug = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
    if (!slug) return 'My Facebook Page';
    return slug
      .replace(/[._-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .slice(0, 160);
  } catch {
    return 'My Facebook Page';
  }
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

  // Step 01: Connect Facebook Page link form
  const [pageUrlInput, setPageUrlInput] = useState('');
  const [pageNameInput, setPageNameInput] = useState('');
  const [replyLanguage, setReplyLanguage] = useState<ResponseLanguage>(defaultLanguage);
  const [replyTone, setReplyTone] = useState<ResponseTone>(defaultTone);
  const [fallbackMessage, setFallbackMessage] = useState(
    'Thank you for messaging us! Our team will confirm the exact details with you shortly.',
  );
  const [connectingPageLink, setConnectingPageLink] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Step 02: Active Page AI Agent workspace
  const [selectedPageId, setSelectedPageId] = useState<string>('');
  const [agentSettingsDraft, setAgentSettingsDraft] = useState<{
    pageId: string;
    replyLanguage: ResponseLanguage;
    replyTone: ResponseTone;
    fallbackMessage: string;
  } | null>(null);
  const [savingAgentSettings, setSavingAgentSettings] = useState(false);
  const [chatByPageId, setChatByPageId] = useState<Record<string, AgentChatEntry[]>>({});
  const [customerInput, setCustomerInput] = useState('');
  const [generatingReply, setGeneratingReply] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  // Step 03: Optional live Messenger Meta OAuth section
  const [showMetaSection, setShowMetaSection] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SocialPageRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const agentSectionRef = useRef<HTMLElement | null>(null);
  const metaSectionRef = useRef<HTMLElement | null>(null);
  const messageSeqRef = useRef<number>(0);

  const activePage: SocialPageRecord | null =
    socialPages.find((p) => p.id === selectedPageId) ?? socialPages[0] ?? null;

  const activeSettings =
    activePage && agentSettingsDraft?.pageId === activePage.id
      ? agentSettingsDraft
      : activePage
        ? {
            pageId: activePage.id,
            replyLanguage: activePage.replyLanguage,
            replyTone: activePage.replyTone,
            fallbackMessage: activePage.fallbackMessage,
          }
        : null;

  const activeMessages: AgentChatEntry[] = activePage ? (chatByPageId[activePage.id] ?? []) : [];

  const linkedApprovedFbPage = activePage
    ? authStatus?.pages.find(
        (fp) =>
          (activePage.externalPageId && fp.id === activePage.externalPageId) ||
          activePage.pageUrl.toLowerCase().includes(fp.id.toLowerCase()),
      )
    : undefined;

  const isMessengerLive = Boolean(
    linkedApprovedFbPage?.subscribed && linkedApprovedFbPage?.autoReplyEnabled,
  );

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
        if (data.connected) setShowMetaSection(true);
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
        if (statusData) {
          const parsed = statusData as AuthStatusResponse;
          setAuthStatus(parsed);
          if (parsed.connected) setShowMetaSection(true);
        }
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
        setShowMetaSection(true);
        onNotify('Facebook approval received! Activate your Page below for live Messenger replies.');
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

  const handleConnectPageLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const urlError = validateClientFacebookUrl(pageUrlInput);
    if (urlError) {
      setFormError(urlError);
      return;
    }

    const normalizedUrl = normalizeClientFacebookUrl(pageUrlInput);
    const derivedName = pageNameInput.trim() || derivePageNameFromUrl(normalizedUrl);

    setFormError(null);
    setConnectingPageLink(true);
    try {
      const existing = socialPages.find(
        (sp) => sp.pageUrl.replace(/\/+$/, '').toLowerCase() === normalizedUrl.replace(/\/+$/, '').toLowerCase(),
      );

      let targetId: string;
      if (existing) {
        await updateSocialPage(existing.id, {
          pageName: derivedName,
          pageUrl: normalizedUrl,
          externalPageId: existing.externalPageId,
          connectionStatus: existing.connectionStatus,
          autoReplyEnabled: true,
          replyLanguage,
          replyTone,
          fallbackMessage: fallbackMessage.trim(),
        });
        targetId = existing.id;
        onNotify(`Updated "${derivedName}" and synced it to your AI agent.`);
      } else {
        targetId = await createSocialPage(uid, {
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
        onNotify(`"${derivedName}" is now connected to your ReplyMate AI agent.`);
      }

      await onSocialPagesChanged();
      setSelectedPageId(targetId);
      setAgentSettingsDraft({
        pageId: targetId,
        replyLanguage,
        replyTone,
        fallbackMessage: fallbackMessage.trim(),
      });
      setPageUrlInput('');
      setPageNameInput('');

      window.setTimeout(() => {
        agentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err) {
      setFormError(formatUserFriendlyFirestoreError(err));
    } finally {
      setConnectingPageLink(false);
    }
  };

  const handleSaveAgentSettings = async () => {
    if (!activePage || !activeSettings) return;
    setSavingAgentSettings(true);
    try {
      await updateSocialPage(activePage.id, {
        pageName: activePage.pageName,
        pageUrl: activePage.pageUrl,
        externalPageId: activePage.externalPageId,
        connectionStatus: activePage.connectionStatus,
        autoReplyEnabled: activePage.autoReplyEnabled,
        replyLanguage: activeSettings.replyLanguage,
        replyTone: activeSettings.replyTone,
        fallbackMessage: activeSettings.fallbackMessage.trim(),
      });
      await onSocialPagesChanged();
      onNotify(`Saved AI agent settings for "${activePage.pageName}".`);
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSavingAgentSettings(false);
    }
  };

  const handleAskPageAgent = async (overrideMessage?: string) => {
    if (!activePage || !activeSettings) return;
    const messageToSend = (overrideMessage ?? customerInput).trim();
    if (!messageToSend) return;

    setGeneratingReply(true);
    setAgentError(null);
    try {
      const res = await fetch('/api/social/facebook/test-reply', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageName: activePage.pageName,
          customerMessage: messageToSend,
          language: activeSettings.replyLanguage,
          tone: activeSettings.replyTone,
          fallbackMessage: activeSettings.fallbackMessage.trim(),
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
        throw new Error(data.error || 'Could not generate a reply right now.');
      }

      messageSeqRef.current += 1;
      const entryId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `msg-${messageSeqRef.current}`;

      const entry: AgentChatEntry = {
        id: entryId,
        customerMessage: messageToSend,
        reply: data.reply,
        missingFacts: data.missingFacts ?? [],
        sellerNote: data.sellerNote ?? '',
        timestamp: new Date().toISOString(),
      };

      setChatByPageId((prev) => ({
        ...prev,
        [activePage.id]: [...(prev[activePage.id] ?? []), entry],
      }));
      if (!overrideMessage) setCustomerInput('');
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Could not reach the AI agent.');
    } finally {
      setGeneratingReply(false);
    }
  };

  const handleRequestFacebookApproval = async () => {
    setConnecting(true);
    setMetaError(null);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include', cache: 'no-store' });
      const data = (await res.json()) as {
        configured?: boolean;
        url?: string;
        error?: string;
        appIdHint?: string | null;
      };
      if (!data.configured || !data.url) {
        setConnecting(false);
        const baseError =
          data.error ||
          'Please add FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in Settings > Secrets first.';
        setMetaError(data.appIdHint ? `${baseError} (Detected: ${data.appIdHint})` : baseError);
        fetchStatusAndLogs();
        return;
      }

      const popup = window.open(data.url, 'facebook_oauth_popup', 'width=640,height=740');
      if (!popup) {
        setConnecting(false);
        setMetaError(
          'Your browser blocked the Facebook approval popup. Please allow pop-ups and try again.',
        );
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
      setMetaError('Could not start Facebook approval right now. Please try again.');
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
          language: activeSettings?.replyLanguage ?? replyLanguage,
          tone: activeSettings?.replyTone ?? replyTone,
          fallbackMessage: (activeSettings?.fallbackMessage ?? fallbackMessage).trim(),
          products: serializeProducts(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not activate webhook subscription.');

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
          replyLanguage: activeSettings?.replyLanguage ?? replyLanguage,
          replyTone: activeSettings?.replyTone ?? replyTone,
          fallbackMessage: (activeSettings?.fallbackMessage ?? fallbackMessage).trim(),
        });
      } else {
        await createSocialPage(uid, {
          platform: 'facebook',
          pageName: fbPage.name,
          pageUrl: fbPage.link,
          externalPageId: fbPage.id,
          connectionStatus: 'connected',
          autoReplyEnabled: true,
          replyLanguage: activeSettings?.replyLanguage ?? replyLanguage,
          replyTone: activeSettings?.replyTone ?? replyTone,
          fallbackMessage: (activeSettings?.fallbackMessage ?? fallbackMessage).trim(),
        });
      }

      await Promise.all([fetchStatusAndLogs(), onSocialPagesChanged()]);
      onNotify(`Live Messenger auto-reply activated for "${fbPage.name}".`);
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
          language: activeSettings?.replyLanguage ?? replyLanguage,
          tone: activeSettings?.replyTone ?? replyTone,
          fallbackMessage: (activeSettings?.fallbackMessage ?? fallbackMessage).trim(),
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
          replyLanguage: activeSettings?.replyLanguage ?? replyLanguage,
          replyTone: activeSettings?.replyTone ?? replyTone,
          fallbackMessage: (activeSettings?.fallbackMessage ?? fallbackMessage).trim(),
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
      onNotify(`Disconnected live Messenger webhook for "${fbPage.name}".`);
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
      const removedId = pendingDelete.id;
      await deleteSocialPage(removedId);
      await onSocialPagesChanged();
      if (selectedPageId === removedId) setSelectedPageId('');
      setPendingDelete(null);
      onNotify('Removed Facebook Page from your workspace.');
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const openMetaSetup = () => {
    setShowMetaSection(true);
    window.setTimeout(() => {
      metaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const clientOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const redirectUri =
    authStatus?.redirectUri || (clientOrigin ? `${clientOrigin}/auth/callback` : '');
  const webhookUrl =
    authStatus?.webhookUrl || (clientOrigin ? `${clientOrigin}/api/webhooks/facebook` : '');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Connected Facebook Pages
          </h2>
          <p className="text-sm text-slate-600 mt-0.5 max-w-2xl">
            Paste your Facebook Page link to connect it directly to your ReplyMate AI agent right
            now — grounded in your saved products with zero setup required.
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

      {/* Step 01: Instant Page Link Connection */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              01. Paste your Facebook Page link
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Connects your Page profile, language, tone, and{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700">
                {products.length}
              </span>{' '}
              saved products to a dedicated AI reply agent immediately.
            </p>
          </div>
        </div>

        <form onSubmit={handleConnectPageLink} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7">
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
                  type="text"
                  inputMode="url"
                  required
                  value={pageUrlInput}
                  onChange={(e) => setPageUrlInput(e.target.value)}
                  placeholder="https://www.facebook.com/yourshop"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="fbPageName"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Page display name <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="fbPageName"
                type="text"
                maxLength={160}
                value={pageNameInput}
                onChange={(e) => setPageNameInput(e.target.value)}
                placeholder="Auto-detected from link if blank"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="autoReplyLang"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Reply language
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

            <div className="md:col-span-3">
              <label
                htmlFor="autoReplyTone"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Reply tone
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

            <div className="md:col-span-6">
              <label
                htmlFor="fallbackMsg"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Fallback message when product details are missing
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={connectingPageLink}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Link2 className="w-4 h-4" />
              {connectingPageLink ? 'Connecting Page...' : 'Connect Page to AI Agent'}
            </button>
            <p className="text-xs text-slate-500 max-w-md">
              Instant product-grounded replies work immediately below. Live hands-free Messenger
              delivery is optional in Step 03.
            </p>
          </div>
        </form>
      </section>

      {/* Step 02: Active Page AI Agent Workspace */}
      <section ref={agentSectionRef} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900">
            02. Your Page AI Agent
          </h3>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {socialPages.length} connected
          </span>
        </div>

        {loadingPages ? (
          <div className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ) : !activePage || !activeSettings ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-2">
            <MessageSquareText className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800">
              No Facebook Page connected yet
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Paste your Facebook Page link above and click Connect Page to AI Agent to start
              generating accurate customer replies linked to your products.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Connected Pages Switcher & Agent Settings */}
            <div className="lg:col-span-5 space-y-4">
              {socialPages.length > 1 && (
                <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
                  <p className="px-2 text-[11px] font-medium text-slate-500">Switch Page</p>
                  {socialPages.map((page) => {
                    const selected = page.id === activePage.id;
                    return (
                      <button
                        key={page.id}
                        type="button"
                        onClick={() => {
                          setSelectedPageId(page.id);
                          setAgentError(null);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-emerald-50 text-emerald-950 font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{page.pageName}</span>
                        <span className="text-[11px] font-normal text-slate-500 shrink-0">
                          {page.replyLanguage}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-display text-base font-semibold text-slate-900 truncate">
                      {activePage.pageName}
                    </h4>
                    <a
                      href={activePage.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 text-xs text-emerald-800 hover:underline max-w-full truncate"
                    >
                      <span className="truncate">{activePage.pageUrl}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(activePage)}
                    aria-label={`Remove ${activePage.pageName}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 text-xs">
                  <div>
                    <p className="text-slate-500">AI Reply Agent</p>
                    <p className="font-semibold text-emerald-800 mt-0.5 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Ready ({products.length} products)
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Messenger Auto-Send</p>
                    {isMessengerLive ? (
                      <p className="font-semibold text-emerald-800 mt-0.5">Live on Facebook</p>
                    ) : (
                      <button
                        type="button"
                        onClick={openMetaSetup}
                        className="font-medium text-amber-800 hover:underline mt-0.5 text-left"
                      >
                        Optional setup (Step 03)
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="activeAgentLang"
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Language
                      </label>
                      <select
                        id="activeAgentLang"
                        value={activeSettings.replyLanguage}
                        onChange={(e) =>
                          setAgentSettingsDraft({
                            ...activeSettings,
                            replyLanguage: e.target.value as ResponseLanguage,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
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
                        htmlFor="activeAgentTone"
                        className="block text-[11px] font-medium text-slate-600 mb-1"
                      >
                        Tone
                      </label>
                      <select
                        id="activeAgentTone"
                        value={activeSettings.replyTone}
                        onChange={(e) =>
                          setAgentSettingsDraft({
                            ...activeSettings,
                            replyTone: e.target.value as ResponseTone,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                      >
                        {RESPONSE_TONES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="activeAgentFallback"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Fallback reply
                    </label>
                    <textarea
                      id="activeAgentFallback"
                      rows={2}
                      maxLength={500}
                      value={activeSettings.fallbackMessage}
                      onChange={(e) =>
                        setAgentSettingsDraft({
                          ...activeSettings,
                          fallbackMessage: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingAgentSettings}
                    onClick={handleSaveAgentSettings}
                    className="w-full px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors disabled:opacity-60"
                  >
                    {savingAgentSettings ? 'Saving settings...' : 'Save agent settings'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Live Page AI Agent Reply Console */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[420px]">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="font-display text-sm font-semibold text-slate-900 truncate">
                    Page Inbox Agent — {activePage.pageName}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Paste any customer message from Messenger to generate an accurate reply to copy
                    back.
                  </p>
                </div>
                {activeMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setChatByPageId((prev) => ({
                        ...prev,
                        [activePage.id]: [],
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
              </div>

              <div className="flex-1 p-6 space-y-5 overflow-y-auto max-h-[460px]">
                {activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-4">
                    <p className="text-sm text-slate-600 max-w-sm">
                      Ask your Page agent a customer question below. It uses only your{' '}
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {products.length}
                      </span>{' '}
                      saved products and never invents prices or offers.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {SAMPLE_QUESTIONS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={generatingReply}
                          onClick={() => handleAskPageAgent(q)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-60"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  activeMessages.map((entry) => (
                    <div key={entry.id} className="space-y-3">
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-xl rounded-br-sm bg-slate-900 text-white px-4 py-2.5 text-sm leading-relaxed">
                          {entry.customerMessage}
                        </div>
                      </div>
                      <div className="flex justify-start">
                        <div className="max-w-[90%] rounded-xl rounded-bl-sm border border-slate-200 bg-slate-50 px-4 py-3 space-y-2.5">
                          <p
                            className={`text-sm text-slate-900 leading-relaxed whitespace-pre-wrap ${
                              activeSettings.replyLanguage === 'Bangla'
                                ? 'bangla-text text-[15px]'
                                : ''
                            }`}
                          >
                            {entry.reply}
                          </p>
                          {entry.missingFacts.length > 0 && (
                            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                              Not invented (missing in products): {entry.missingFacts.join(', ')}
                            </p>
                          )}
                          <div className="flex items-center justify-between gap-3 pt-1">
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {new Date(entry.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`Reply ${entry.id}`, entry.reply)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-950"
                            >
                              {copiedField === `Reply ${entry.id}` ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Copy reply for Messenger
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="p-4 border-t border-slate-100 space-y-2.5">
                {agentError && (
                  <p role="alert" className="text-xs text-red-700 px-1">
                    {agentError}
                  </p>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAskPageAgent();
                  }}
                  className="flex items-end gap-2.5"
                >
                  <textarea
                    rows={2}
                    value={customerInput}
                    onChange={(e) => setCustomerInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleAskPageAgent();
                      }
                    }}
                    placeholder="Paste a customer message from your Facebook Page inbox..."
                    className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={generatingReply || !customerInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 transition-colors shrink-0 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    {generatingReply ? 'Replying...' : 'Reply'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Step 03: Optional Official Meta OAuth for Hands-Free Messenger Auto-Reply */}
      <section ref={metaSectionRef} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMetaSection((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              03. Optional: Enable Hands-Free Messenger Auto-Reply (Meta Approval)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Facebook requires official Meta app approval before any tool can read or send real
              Messenger DMs automatically on your behalf.
            </p>
          </div>
          {showMetaSection ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showMetaSection && (
          <div className="px-6 pb-6 pt-2 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              {loadingStatus ? (
                <div className="h-16 rounded-lg bg-slate-100 animate-pulse" />
              ) : authStatus?.configured ? (
                <div className="space-y-2">
                  <p className="text-xs text-emerald-800 leading-relaxed font-medium">
                    Meta App credentials are ready on the server. Click below to approve your Page
                    on Facebook.
                  </p>
                  {authStatus.autoFixedNote && (
                    <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900 leading-relaxed">
                      {authStatus.autoFixedNote}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 leading-relaxed">
                  <p className="font-semibold">
                    {authStatus?.configCode === 'invalid_app_id'
                      ? 'Invalid FACEBOOK_APP_ID detected'
                      : 'Meta App setup required for hands-free Messenger DMs'}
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

              {metaError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{metaError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleRequestFacebookApproval}
                disabled={connecting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {connecting ? 'Waiting for Facebook approval...' : 'Request Approval on Facebook'}
              </button>

              {authStatus?.connected && (
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-slate-900">
                      Approved Facebook Pages ({authStatus.facebookUserName})
                    </p>
                    <button
                      type="button"
                      onClick={handleFacebookLogout}
                      className="text-xs text-slate-500 hover:text-slate-800 underline whitespace-nowrap"
                    >
                      Sign out of Facebook
                    </button>
                  </div>

                  {authStatus.pages.length === 0 ? (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      No Facebook Pages were returned for this account. Make sure you are an admin
                      of your Page and granted Pages permission inside Facebook.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {authStatus.pages.map((fbPage) => {
                        const busy = actionBusyId === fbPage.id;
                        return (
                          <div
                            key={fbPage.id}
                            className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-sm text-slate-900 truncate">
                                {fbPage.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {fbPage.category} · ID {fbPage.id}
                                {fbPage.subscribed
                                  ? ` · ${fbPage.autoReplyEnabled ? 'Auto-reply active' : 'Paused'} · ${fbPage.syncedProductCount} products`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {!fbPage.subscribed ? (
                                <button
                                  type="button"
                                  onClick={() => handleActivatePage(fbPage)}
                                  disabled={busy}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap"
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
                                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                                  >
                                    {fbPage.autoReplyEnabled ? 'Pause' : 'Resume'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAndSync(fbPage, fbPage.autoReplyEnabled)
                                    }
                                    disabled={busy}
                                    className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                                  >
                                    Sync {products.length}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDisconnectPage(fbPage)}
                                    disabled={busy}
                                    aria-label={`Disconnect ${fbPage.name}`}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50"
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

            <div className="lg:col-span-5 space-y-3">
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

              <ol className="pt-2 border-t border-slate-100 list-decimal pl-4 space-y-1 text-[11px] text-slate-600 leading-relaxed">
                <li>Create a Business app at developers.facebook.com with Facebook Login + Messenger.</li>
                <li>Paste the Redirect URI into Facebook Login settings.</li>
                <li>Paste the Webhook URL and subscribe to messages and messaging_postbacks.</li>
                <li>Save App ID, App Secret, and Verify Token in Settings &gt; Secrets.</li>
              </ol>
            </div>
          </div>
        )}
      </section>

      {/* Live Messenger Webhook Auto-Reply Log */}
      {logs.length > 0 && (
        <section className="space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Recent Messenger Auto-Replies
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
        title="Remove connected Facebook Page?"
        description={
          pendingDelete
            ? `"${pendingDelete.pageName}" will be removed from your connected pages.`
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
