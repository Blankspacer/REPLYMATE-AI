import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FIELD_LIMITS, RESPONSE_LANGUAGES, RESPONSE_TONES } from '@/lib/constants';
import {
  SESSION_COOKIE_NAME,
  getActivePageAutoResponder,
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

const syncSchema = z.object({
  pageId: z.string().trim().min(1).max(80),
  autoReplyEnabled: z.boolean(),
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
    return NextResponse.json({ error: 'Facebook session expired. Please reconnect.' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = syncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid sync payload.' }, { status: 400 });
  }

  const { pageId, autoReplyEnabled, language, tone, fallbackMessage, products } = parsed.data;
  const page = session.pages.find((p) => p.id === pageId);
  if (!page) {
    return NextResponse.json({ error: 'Page not found in your approved session.' }, { status: 404 });
  }

  const existing = getActivePageAutoResponder(pageId);
  if (!existing && !page.subscribed) {
    return NextResponse.json({ error: 'Please activate this Page webhook first.' }, { status: 400 });
  }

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
    pageId,
    autoReplyEnabled,
    syncedProductCount: products.length,
  });
}
