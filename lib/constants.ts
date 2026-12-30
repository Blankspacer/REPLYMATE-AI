export const RESPONSE_LANGUAGES = ['Bangla', 'English', 'Banglish'] as const;
export type ResponseLanguage = (typeof RESPONSE_LANGUAGES)[number];

export const RESPONSE_TONES = [
  'Professional',
  'Friendly',
  'Persuasive',
  'Premium',
  'Casual',
  'Short and direct',
] as const;
export type ResponseTone = (typeof RESPONSE_TONES)[number];

export const RESPONSE_CATEGORIES = [
  'General customer inquiry',
  'Product price inquiry',
  'Product feature explanation',
  'Delivery inquiry',
  'Stock availability inquiry',
  'Discount inquiry',
  'Order confirmation',
  'Payment instruction',
  'Complaint response',
  'Customer follow-up',
  'Upselling recommendation',
  'Cross-selling recommendation',
] as const;
export type ResponseCategory = (typeof RESPONSE_CATEGORIES)[number];

export const CURRENCIES = ['BDT', 'USD', 'GBP', 'EUR', 'INR'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export const STOCK_PRESETS = [
  'In stock',
  'Limited stock',
  'Pre-order only',
  'Out of stock',
] as const;

export const FIELD_LIMITS = {
  displayName: 120,
  businessName: 120,
  email: 180,
  productName: 160,
  productPrice: 80,
  productDescription: 1500,
  productFeatures: 1500,
  deliveryCharges: 200,
  deliveryTime: 160,
  stockStatus: 120,
  discounts: 240,
  customerQuestion: 1500,
  generatedReply: 4000,
  safetyNotice: 500,
  missingFactsCount: 12,
  missingFactLength: 120,
} as const;

export const LANGUAGE_LABELS: Record<ResponseLanguage, string> = {
  Bangla: 'Bangla (বাংলা)',
  English: 'English',
  Banglish: 'Banglish',
};

export const TONE_DESCRIPTIONS: Record<ResponseTone, string> = {
  Professional: 'Polite, trustworthy, clear structure',
  Friendly: 'Warm, approachable, conversational',
  Persuasive: 'Value-focused with gentle buying CTA',
  Premium: 'Refined, calm, high-end brand voice',
  Casual: 'Relaxed, natural social-inbox style',
  'Short and direct': 'Concise answer with key facts only',
};

export const SAMPLE_TEMPLATES: Array<{
  label: string;
  productName: string;
  productPrice: string;
  productDescription: string;
  productFeatures: string;
  deliveryCharges: string;
  deliveryTime: string;
  stockStatus: string;
  discounts: string;
  customerQuestion: string;
  category: ResponseCategory;
  language: ResponseLanguage;
  tone: ResponseTone;
}> = [
  {
    label: 'Boutique Jamdani (Banglish)',
    productName: 'Handloom Half-Silk Jamdani Saree (Forest Green)',
    productPrice: 'BDT 3,850',
    productDescription: 'Handwoven half-silk Jamdani saree crafted by Narayanganj artisans with fine geometric motif border.',
    productFeatures: '12 hat length with unstitched blouse piece; breathable lightweight drape; gentle dry clean recommended.',
    deliveryCharges: 'Inside Dhaka BDT 80, Outside Dhaka BDT 150',
    deliveryTime: 'Inside Dhaka 24-48 hours, Outside Dhaka 3-4 working days',
    stockStatus: 'Limited stock (4 pieces available)',
    discounts: 'BDT 200 off on orders of 2 or more sarees',
    customerQuestion: 'Price koto? Ar Mirpur e delivery charge koto lagbe? Cash on delivery ache?',
    category: 'Product price inquiry',
    language: 'Banglish',
    tone: 'Friendly',
  },
  {
    label: 'Skincare Serum (Bangla)',
    productName: 'Vitamin C Brightening Face Serum 30ml',
    productPrice: 'BDT 1,250',
    productDescription: 'হালকা ও দ্রুত শোষিত হওয়া ডেইলি ভিটামিন সি সিরাম, সব ধরনের ত্বকের জন্য উপযোগী।',
    productFeatures: '30ml ড্রপার বোতল; প্যারাবেন-ফ্রি; প্রতিদিনের সকালের স্কিনকেয়ার রুটিনে ব্যবহারযোগ্য।',
    deliveryCharges: 'ঢাকার ভেতরে ৭০ টাকা, ঢাকার বাইরে ১৩০ টাকা',
    deliveryTime: 'ঢাকায় ২ দিন, বাইরে ৩-৫ কার্যদিবস',
    stockStatus: 'In stock',
    discounts: 'নেই',
    customerQuestion: 'এই সিরামটা কি স্টকে আছে? ডিসকাউন্ট দেওয়া যাবে কি?',
    category: 'Discount inquiry',
    language: 'Bangla',
    tone: 'Professional',
  },
  {
    label: 'Digital Planner (English)',
    productName: '2026 Small Business Order & Inventory Tracker (Notion + Sheets)',
    productPrice: 'USD 19',
    productDescription: 'Ready-to-use digital template built for online sellers to track customer orders, stock counts, and daily profit.',
    productFeatures: 'Includes Google Sheets and Notion versions; automated monthly summary; instant download link after manual verification.',
    deliveryCharges: 'Free (digital delivery via email)',
    deliveryTime: 'Sent manually within 2 hours after payment confirmation',
    stockStatus: 'Available (digital product)',
    discounts: '15% launch discount with code SAVE15',
    customerQuestion: 'How do I receive this after buying, and does it work on my phone?',
    category: 'Delivery inquiry',
    language: 'English',
    tone: 'Persuasive',
  },
];
