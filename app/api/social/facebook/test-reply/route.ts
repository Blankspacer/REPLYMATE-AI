import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FIELD_LIMITS, RESPONSE_LANGUAGES, RESPONSE_TONES } from '@/lib/constants';
import { generateCatalogAutoReply } from '@/lib/auto-responder';
import { isAllowedRequestOrigin } from '@/lib/oauth';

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

const testReplySchema = z.object({
  pageName: z.string().trim().min(1).max(160),
  customerMessage: z.string().trim().min(1).max(FIELD_LIMITS.customerQuestion),
  language: z.enum(RESPONSE_LANGUAGES),
  tone: z.enum(RESPONSE_TONES),
  fallbackMessage: z.string().trim().max(500).default(''),
  products: z.array(productSchema).max(50).default([]),
});

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = testReplySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Please enter a sample customer message.' },
      { status: 400 },
    );
  }

  try {
    const result = await generateCatalogAutoReply(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    console.error('Test auto-reply error:', err);
    return NextResponse.json(
      { error: 'Could not generate preview reply right now. Please try again.' },
      { status: 500 },
    );
  }
}
