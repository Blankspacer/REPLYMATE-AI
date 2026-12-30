import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FIELD_LIMITS, RESPONSE_LANGUAGES, RESPONSE_TONES } from '@/lib/constants';
import {
  GRAPH_API_BASE,
  SESSION_COOKIE_NAME,
  getFacebookSession,
  isAllowedRequestOrigin,
  registerActivePageAutoResponder,
} from '@/lib/oauth';

const productSchema = z.object({
  name: z.string().trim().min(1).max(FIELD_LIMITS.productName),
  price: z.string().trim().max(FIELD_LIMITS.productPrice).default(''),
  description: z.string().trim().max(FIELD_LIMITS.productDescription).default(''),
  features: z.string().trim().max(FIELD_LIMITS.productFeatures).default(''),
  deliveryCharges: z.string().trim().max(FIELD_LIMITS.deliveryCharges).default(''),
  deliveryTime: z.string().trim().max(FIELD_LIMITS.deliveryTime).default(''),
  stockStatus: z.string().trim().max(FIELD_LIMITS.stockStatus).default(''),
  discounts: z.string().trim().max(FIELD_LIMITS.discounts).default(''),
});

const subscribeSchema = z.object({
  pageId: z.string().trim().min(1).max(80),
  autoReplyEnabled: z.boolean().default(true),
  language: z.enum(RESPONSE_LANGUAGES),
  tone: z.enum(RESPONSE_TONES),
  fallbackMessage: z.string().trim().max(500).default(''),
  products: z.array(productSchema).max(50).default([]),
});

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getFacebookSession(sessionId);
  if (!session || !sessionId) {
    return NextResponse.json(
      { error: 'Please connect and approve your Facebook Page first.' },
      { status: 401 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid subscription request.' }, { status: 400 });
  }

  const { pageId, autoReplyEnabled, language, tone, fallbackMessage, products } = parsed.data;
  const page = session.pages.find((p) => p.id === pageId);
  if (!page) {
    return NextResponse.json(
      { error: 'Selected Facebook Page was not found in your approved pages.' },
      { status: 404 },
    );
  }

  try {
    // Subscribe the Meta App to receive Messenger webhook events for this approved Page
    const subRes = await fetch(`${GRAPH_API_BASE}/${encodeURIComponent(page.id)}/subscribed_apps`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${page.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        subscribed_fields: 'messages,messaging_postbacks',
      }),
    });

    const subJson = (await subRes.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (!subRes.ok || !subJson.success) {
      throw new Error(
        subJson.error?.message ||
          'Meta declined webhook subscription. Ensure Messenger webhooks and permissions are enabled on your Meta App.',
      );
    }

    page.subscribed = true;

    registerActivePageAutoResponder({
      pageId: page.id,
      pageName: page.name,
      pageAccessToken: page.accessToken,
      ownerSessionId: sessionId,
      autoReplyEnabled,
      language,
      tone,
      fallbackMessage,
      products,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      pageId: page.id,
      pageName: page.name,
      pageLink: page.link,
      subscribed: true,
      autoReplyEnabled,
      syncedProductCount: products.length,
    });
  } catch (err) {
    console.error('Facebook subscribe error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Could not subscribe this Facebook Page to automatic replies.',
      },
      { status: 400 },
    );
  }
}
