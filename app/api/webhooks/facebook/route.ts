import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { generateCatalogAutoReply } from '@/lib/auto-responder';
import {
  GRAPH_API_BASE,
  appendWebhookLog,
  getActivePageAutoResponder,
  getFacebookWebhookVerifyToken,
  safeTimingEqual,
  verifyMetaWebhookSignature,
} from '@/lib/oauth';

// 1. Meta Webhook Verification Handshake
export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get('hub.mode');
  const token = request.nextUrl.searchParams.get('hub.verify_token');
  const challenge = request.nextUrl.searchParams.get('hub.challenge');
  const expectedToken = getFacebookWebhookVerifyToken();

  if (mode === 'subscribe' && token && expectedToken && challenge) {
    if (safeTimingEqual(token, expectedToken)) {
      return new NextResponse(challenge, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }

  return new NextResponse('Forbidden', { status: 403 });
}

interface MetaMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  message?: {
    text?: string;
    is_echo?: boolean;
  };
}

interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    messaging?: MetaMessagingEvent[];
  }>;
}

function maskSenderId(senderId: string): string {
  if (senderId.length <= 4) return '****';
  return `••••${senderId.slice(-4)}`;
}

// 2. Incoming Messenger Event Receiver (HMAC-verified + Gemini auto-reply + Meta Send API)
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');

  if (!verifyMetaWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 403 });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (payload.object !== 'page' || !Array.isArray(payload.entry)) {
    return NextResponse.json({ status: 'ignored' }, { status: 200 });
  }

  for (const entry of payload.entry) {
    const pageId = entry.id;
    if (!pageId || !Array.isArray(entry.messaging)) continue;

    const responder = getActivePageAutoResponder(pageId);
    if (!responder || !responder.autoReplyEnabled) continue;

    for (const event of entry.messaging) {
      const senderId = event.sender?.id;
      const incomingText = event.message?.text?.trim();

      // Skip echoes, non-text attachments, or missing sender
      if (!senderId || !incomingText || event.message?.is_echo || senderId === pageId) {
        continue;
      }

      const logId = crypto.randomBytes(8).toString('hex');
      const timestamp = new Date().toISOString();

      try {
        const result = await generateCatalogAutoReply({
          pageName: responder.pageName,
          customerMessage: incomingText,
          products: responder.products,
          language: responder.language,
          tone: responder.tone,
          fallbackMessage: responder.fallbackMessage,
        });

        const sendRes = await fetch(`${GRAPH_API_BASE}/me/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${responder.pageAccessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            recipient: { id: senderId },
            messaging_type: 'RESPONSE',
            message: { text: result.reply },
          }),
        });

        if (!sendRes.ok) {
          const sendErr = (await sendRes.json().catch(() => ({}))) as {
            error?: { message?: string };
          };
          throw new Error(sendErr.error?.message || `Meta Send API failed (${sendRes.status})`);
        }

        appendWebhookLog(pageId, {
          id: logId,
          pageId,
          pageName: responder.pageName,
          senderIdMasked: maskSenderId(senderId),
          incomingText: incomingText.slice(0, 500),
          replyText: result.reply,
          missingFacts: result.missingFacts,
          status: 'sent',
          timestamp,
        });
      } catch (err) {
        console.error('Messenger auto-reply error:', err);
        appendWebhookLog(pageId, {
          id: logId,
          pageId,
          pageName: responder.pageName,
          senderIdMasked: maskSenderId(senderId),
          incomingText: incomingText.slice(0, 500),
          replyText: '',
          missingFacts: [],
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : 'Auto-reply delivery failed',
          timestamp,
        });
      }
    }
  }

  return NextResponse.json({ status: 'ok' }, { status: 200 });
}
