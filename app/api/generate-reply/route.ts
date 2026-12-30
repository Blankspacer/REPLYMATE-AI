import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  FIELD_LIMITS,
  RESPONSE_CATEGORIES,
  RESPONSE_LANGUAGES,
  RESPONSE_TONES,
} from '@/lib/constants';
import { getGeminiClient, REPLY_AGENT_SYSTEM_INSTRUCTION } from '@/lib/gemini';

const generateReplySchema = z.object({
  productName: z.string().trim().min(1, 'Product name is required.').max(FIELD_LIMITS.productName),
  productPrice: z.string().trim().max(FIELD_LIMITS.productPrice).default(''),
  productDescription: z.string().trim().max(FIELD_LIMITS.productDescription).default(''),
  productFeatures: z.string().trim().max(FIELD_LIMITS.productFeatures).default(''),
  deliveryCharges: z.string().trim().max(FIELD_LIMITS.deliveryCharges).default(''),
  deliveryTime: z.string().trim().max(FIELD_LIMITS.deliveryTime).default(''),
  stockStatus: z.string().trim().max(FIELD_LIMITS.stockStatus).default(''),
  discounts: z.string().trim().max(FIELD_LIMITS.discounts).default(''),
  customerQuestion: z
    .string()
    .trim()
    .min(1, 'Customer question is required.')
    .max(FIELD_LIMITS.customerQuestion),
  language: z.enum(RESPONSE_LANGUAGES),
  tone: z.enum(RESPONSE_TONES),
  category: z.enum(RESPONSE_CATEGORIES),
  regenerateNonce: z.string().max(64).optional(),
  previousReply: z.string().max(FIELD_LIMITS.generatedReply).optional(),
});

const replyOutputJsonSchema = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'The ready-to-send customer response strictly using only supplied seller facts.',
    },
    missingFacts: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Short labels of any facts missing from the seller inputs that were needed to fully answer the customer question.',
    },
    sellerNote: {
      type: 'string',
      description:
        'Optional short tip for the seller before sending, such as reminding them to verify placeholders or add missing details. Empty string if none.',
    },
  },
  required: ['reply', 'missingFacts', 'sellerNote'],
};

function sanitizeList(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, FIELD_LIMITS.missingFactsCount)
    .map((item) => item.trim().slice(0, FIELD_LIMITS.missingFactLength));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const parsed = generateReplySchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        { error: firstIssue?.message || 'Please check the form fields and try again.' },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const formatField = (val: string) => (val.length > 0 ? val : '[NOT PROVIDED]');

    const userPromptParts = [
      'Generate a single customer reply for an online seller using ONLY the facts below.',
      '',
      `Response Category: ${input.category}`,
      `Desired Language: ${input.language}`,
      `Desired Tone: ${input.tone}`,
      '',
      'SELLER-SUPPLIED PRODUCT DETAILS:',
      `- Product name: ${formatField(input.productName)}`,
      `- Product price: ${formatField(input.productPrice)}`,
      `- Product description: ${formatField(input.productDescription)}`,
      `- Product features: ${formatField(input.productFeatures)}`,
      `- Delivery charges: ${formatField(input.deliveryCharges)}`,
      `- Delivery time: ${formatField(input.deliveryTime)}`,
      `- Available stock status: ${formatField(input.stockStatus)}`,
      `- Available discounts: ${formatField(input.discounts)}`,
      '',
      `CUSTOMER MESSAGE:\n${input.customerQuestion}`,
    ];

    if (input.previousReply) {
      userPromptParts.push(
        '',
        'REGENERATION INSTRUCTION: Produce a fresh alternative phrasing that is meaningfully different from the previous draft below while keeping all factual accuracy and strict safety rules.',
        `Previous draft:\n${input.previousReply.slice(0, 1200)}`,
      );
    }

    if (input.regenerateNonce) {
      userPromptParts.push(`Variation seed: ${input.regenerateNonce}`);
    }

    const ai = getGeminiClient();

    let interaction;
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: REPLY_AGENT_SYSTEM_INSTRUCTION,
          input: userPromptParts.join('\n'),
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: replyOutputJsonSchema,
          },
        });
        break;
      } catch (err) {
        lastError = err;
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
    }

    if (!interaction) {
      throw lastError ?? new Error('AI service did not return a response.');
    }

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'The AI returned an empty response. Please try again.' },
        { status: 502 },
      );
    }

    let resultObj: { reply?: unknown; missingFacts?: unknown; sellerNote?: unknown };
    try {
      resultObj = JSON.parse(rawText);
    } catch {
      return NextResponse.json({
        reply: rawText.slice(0, FIELD_LIMITS.generatedReply),
        missingFacts: [],
        sellerNote: 'Review details carefully before sending to your customer.',
      });
    }

    const reply =
      typeof resultObj.reply === 'string'
        ? resultObj.reply.trim().slice(0, FIELD_LIMITS.generatedReply)
        : '';

    if (!reply) {
      return NextResponse.json(
        { error: 'Could not extract a usable reply. Please try regenerating.' },
        { status: 502 },
      );
    }

    const missingFacts = sanitizeList(resultObj.missingFacts);
    const sellerNote =
      typeof resultObj.sellerNote === 'string'
        ? resultObj.sellerNote.trim().slice(0, FIELD_LIMITS.safetyNotice)
        : '';

    return NextResponse.json({
      reply,
      missingFacts,
      sellerNote,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    const lower = message.toLowerCase();

    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('not configured')) {
      return NextResponse.json(
        {
          error:
            'The AI service key is missing or invalid. Please check your GEMINI_API_KEY configuration in Settings > Secrets.',
        },
        { status: 503 },
      );
    }

    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      return NextResponse.json(
        {
          error: 'AI request limit reached right now. Please wait a moment and try again.',
        },
        { status: 429 },
      );
    }

    console.error('ReplyMate AI generation error:', error);
    return NextResponse.json(
      { error: 'Failed to generate reply right now. Please try again.' },
      { status: 500 },
    );
  }
}
