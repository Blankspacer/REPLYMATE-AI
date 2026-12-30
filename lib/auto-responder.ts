import { getGeminiClient, REPLY_AGENT_SYSTEM_INSTRUCTION } from '@/lib/gemini';
import { FIELD_LIMITS, type ResponseLanguage, type ResponseTone } from '@/lib/constants';
import type { ServerProductSnapshot } from '@/lib/oauth';

export interface AutoReplyResult {
  reply: string;
  missingFacts: string[];
  sellerNote: string;
}

const autoReplyJsonSchema = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'The ready-to-send Messenger reply grounded strictly in the seller product catalog.',
    },
    missingFacts: {
      type: 'array',
      items: { type: 'string' },
      description: 'Any missing details requested by the customer that were not in the catalog.',
    },
    sellerNote: {
      type: 'string',
      description: 'Optional internal reminder for the seller (empty string if none).',
    },
  },
  required: ['reply', 'missingFacts', 'sellerNote'],
};

export async function generateCatalogAutoReply(params: {
  pageName: string;
  customerMessage: string;
  products: ServerProductSnapshot[];
  language: ResponseLanguage;
  tone: ResponseTone;
  fallbackMessage?: string;
}): Promise<AutoReplyResult> {
  const { pageName, customerMessage, products, language, tone, fallbackMessage } = params;

  if (products.length === 0) {
    return {
      reply:
        fallbackMessage?.trim() ||
        `Thank you for messaging ${pageName}! Our team will review your question and get back to you shortly with the exact product details.`,
      missingFacts: ['No saved products synced to this Facebook Page yet'],
      sellerNote: 'Add products in My Products and click Sync Products so the AI can answer with verified prices and delivery info.',
    };
  }

  const catalogLines = products.slice(0, 25).map((p, idx) => {
    const f = (v: string) => (v.trim() ? v.trim() : '[NOT PROVIDED]');
    return [
      `Product ${idx + 1}: ${f(p.name)}`,
      `  Price: ${f(p.price)}`,
      `  Stock status: ${f(p.stockStatus)}`,
      `  Delivery charges: ${f(p.deliveryCharges)}`,
      `  Delivery time: ${f(p.deliveryTime)}`,
      `  Discounts: ${f(p.discounts)}`,
      `  Description: ${f(p.description)}`,
      `  Features: ${f(p.features)}`,
    ].join('\n');
  });

  const prompt = [
    `You are replying automatically to a Facebook Messenger customer inquiry sent to the page "${pageName}".`,
    `Desired Language: ${language}`,
    `Desired Tone: ${tone}`,
    '',
    'VERIFIED PRODUCT CATALOG (use ONLY these facts; never invent prices, discounts, stock, COD, or payment numbers):',
    catalogLines.join('\n\n'),
    '',
    `CUSTOMER MESSAGE:\n${customerMessage.slice(0, FIELD_LIMITS.customerQuestion)}`,
    '',
    'If the customer asks about a product not listed in the catalog or asks for missing details (like exact size, COD, or payment number), politely let them know our team will confirm shortly without guessing.',
    'Never claim an order is placed or payment is received.',
  ].join('\n');

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: REPLY_AGENT_SYSTEM_INSTRUCTION,
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: autoReplyJsonSchema,
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response from Gemini auto-responder.');
  }

  const parsed = JSON.parse(raw) as {
    reply?: unknown;
    missingFacts?: unknown;
    sellerNote?: unknown;
  };

  const reply =
    typeof parsed.reply === 'string' && parsed.reply.trim()
      ? parsed.reply.trim().slice(0, 1900) // Messenger Send API limit is 2000 chars
      : fallbackMessage?.trim() ||
        `Thank you for messaging ${pageName}! Our team will reply with exact details shortly.`;

  const missingFacts = Array.isArray(parsed.missingFacts)
    ? parsed.missingFacts
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .slice(0, FIELD_LIMITS.missingFactsCount)
        .map((x) => x.trim().slice(0, FIELD_LIMITS.missingFactLength))
    : [];

  const sellerNote =
    typeof parsed.sellerNote === 'string'
      ? parsed.sellerNote.trim().slice(0, FIELD_LIMITS.safetyNotice)
      : '';

  return { reply, missingFacts, sellerNote };
}
