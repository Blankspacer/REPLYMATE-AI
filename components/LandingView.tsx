'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  Globe,
  ShieldCheck,
  Store,
  MessageSquareText,
} from 'lucide-react';
import {
  RESPONSE_CATEGORIES,
  RESPONSE_TONES,
  TONE_DESCRIPTIONS,
  type ResponseLanguage,
} from '@/lib/constants';
import { useFirebaseAuth } from '@/components/FirebaseProvider';

const LANGUAGE_PREVIEWS: Record<
  ResponseLanguage,
  {
    customer: string;
    reply: string;
    product: string;
    facts: string;
    isBangla?: boolean;
  }
> = {
  Banglish: {
    product: 'Half-Silk Jamdani Saree · BDT 3,850',
    facts: 'Dhaka BDT 80 · Outside BDT 150 · 4 pcs left',
    customer: 'Price koto? Ar Mirpur e delivery charge koto lagbe?',
    reply:
      'Assalamu Alaikum! Amader Handloom Half-Silk Jamdani Saree (Forest Green)-er price BDT 3,850. Inside Dhaka (including Mirpur) delivery charge BDT 80, ar delivery time 24-48 hours. Bortomane 4 pieces stock e ache. Apni order details share korte chaile ami confirm korar age review kore nibo.',
  },
  Bangla: {
    product: 'Handloom Half-Silk Jamdani Saree · BDT 3,850',
    facts: 'ঢাকায় ৮০ টাকা · বাইরে ১৫০ টাকা · ৪ পিস স্টকে',
    customer: 'দাম কত? আর মিরপুরে ডেলিভারি চার্জ কত পড়বে?',
    reply:
      'আসসালামু আলাইকুম! আমাদের হ্যান্ডলুম হাফ-সিল্ক জামদানি শাড়ি (ফরেস্ট গ্রিন)-এর মূল্য ৩,৮৫০ টাকা। ঢাকার ভেতরে (মিরপুরসহ) ডেলিভারি চার্জ ৮০ টাকা এবং ডেলিভারি সময় ২৪-৪৮ ঘণ্টা। বর্তমানে ৪ পিস স্টকে রয়েছে। অর্ডারের জন্য আগ্রহী হলে আপনার ঠিকানা ও ফোন নম্বর দিলে আমি যাচাই করে পরবর্তী ধাপ জানিয়ে দেব।',
    isBangla: true,
  },
  English: {
    product: 'Handloom Half-Silk Jamdani Saree · BDT 3,850',
    facts: 'Dhaka BDT 80 · Outside BDT 150 · 4 pcs left',
    customer: 'What is the price, and how much is delivery to Mirpur?',
    reply:
      'Hello! The Handloom Half-Silk Jamdani Saree (Forest Green) is BDT 3,850. Delivery inside Dhaka, including Mirpur, is BDT 80 and typically arrives within 24–48 hours. We currently have 4 pieces available. Please share your preferred details if you would like us to proceed to the next step.',
  },
};

const SELLER_TYPES = [
  'Facebook page sellers',
  'Instagram shop owners',
  'Boutique & fashion brands',
  'Home-based entrepreneurs',
  'Small e-commerce teams',
  'Digital product creators',
  'Local retailers',
  'Freelancers handling client DMs',
];

export function LandingView() {
  const { signInWithGoogle, signingIn, authError, clearAuthError } = useFirebaseAuth();
  const [previewLang, setPreviewLang] = useState<ResponseLanguage>('Banglish');
  const [copiedPreview, setCopiedPreview] = useState(false);

  const preview = LANGUAGE_PREVIEWS[previewLang];

  const handleCopyPreview = async () => {
    try {
      await navigator.clipboard.writeText(preview.reply);
      setCopiedPreview(true);
      setTimeout(() => setCopiedPreview(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="flex flex-col shrink-0 leading-tight">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              ReplyMate AI
            </span>
            <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
              A product by DoublewAI
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#how-it-works"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#languages"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Languages
            </a>
            <a
              href="#categories"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Categories
            </a>
            <a
              href="#safety"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Safety
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={signingIn}
              className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {authError && (
          <div className="max-w-6xl mx-auto px-6 pt-4">
            <div
              role="alert"
              className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                className="text-xs font-medium underline whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-sm font-medium text-emerald-800 mb-3">
                Built for online sellers in Bangladesh &amp; worldwide
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
                Turn Every Customer Conversation Into an Opportunity.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Your AI-powered sales assistant for faster, smarter and more professional customer
                replies. Answer price, stock, delivery, and follow-up messages accurately in
                Bangla, English, or Banglish.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {signingIn ? 'Opening Google Sign-In...' : 'Get started with Google'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#languages"
                  className="inline-flex items-center px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  Preview reply examples
                </a>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                <span>Bangla · English · Banglish</span>
                <span aria-hidden="true">/</span>
                <span>12 Sales Categories</span>
                <span aria-hidden="true">/</span>
                <span>6 Tones</span>
                <span aria-hidden="true">/</span>
                <span>Zero invented facts</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden bg-slate-200 border border-slate-200"
            >
              <Image
                src="/images/hero_seller_studio_1798626510506.jpg"
                alt="Online boutique seller replying to customer inquiries beside wrapped orders at a sunlit desk"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                referrerPolicy="no-referrer"
                className="object-cover"
              />
            </motion.div>
          </div>
        </section>

        {/* Quiet Workflow Row */}
        <section id="how-it-works" className="bg-white border-y border-slate-200 py-16 lg:py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                Consistent, accurate replies in three quick steps
              </h2>
              <p className="mt-3 text-slate-600 leading-relaxed">
                Save your product catalog once, paste any customer question from Facebook,
                Instagram, or WhatsApp, and copy a ready-to-send answer in seconds.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-10">
              <div>
                <p className="font-mono text-xs font-medium text-emerald-800 mb-3 tabular-nums">
                  01.
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Add verified product facts
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Enter price, features, delivery fee, delivery time, stock status, and active
                  discounts. Reuse saved products for repeat inquiries.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-medium text-emerald-800 mb-3 tabular-nums">
                  02.
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Choose language, tone &amp; goal
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Match each buyer with Bangla, English, or Banglish, pick one of 6 tones, and
                  guide the reply across 12 everyday sales categories.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-medium text-emerald-800 mb-3 tabular-nums">
                  03.
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Edit, copy &amp; save history
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Review any missing-fact reminders, adjust phrasing if you like, regenerate for a
                  fresh version, and store best replies in your private account.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Language Preview */}
        <section id="languages" className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <div className="flex items-center gap-2 text-emerald-800 text-sm font-medium mb-3">
                <Globe className="w-4 h-4" />
                <span>Multilingual sales fluency</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
                Speak the way your customers actually message
              </h2>
              <p className="mt-3 text-slate-600 leading-relaxed">
                Whether your buyers write in crisp Bengali script, casual Romanized Banglish, or
                international English, ReplyMate AI adapts naturally while keeping every number
                grounded in your inputs.
              </p>

              <div className="mt-6 inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70">
                {(['Banglish', 'Bangla', 'English'] as ResponseLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setPreviewLang(lang);
                      setCopiedPreview(false);
                    }}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      previewLang === lang
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
              <p className="mt-4 text-xs text-slate-500">
                Example scenario illustrating output structure. Sign in to generate live replies for
                your own products.
              </p>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              <div className="pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-medium text-slate-700">{preview.product}</span>
                <span className="font-mono tabular-nums">{preview.facts}</span>
              </div>

              <div className="mt-5">
                <p className="text-xs font-medium text-slate-500 mb-1.5">Customer asked</p>
                <p
                  className={`text-sm text-slate-800 bg-slate-50 rounded-lg px-4 py-3 ${
                    preview.isBangla ? 'bangla-text text-[15px]' : ''
                  }`}
                >
                  {preview.customer}
                </p>
              </div>

              <div className="mt-5">
                <div className="flex items-center justify-between mb-1.5">
                  <p className="text-xs font-medium text-emerald-800">
                    Draft reply ({previewLang} · Friendly)
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyPreview}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                  >
                    {copiedPreview ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy example
                      </>
                    )}
                  </button>
                </div>
                <p
                  className={`text-sm sm:text-[15px] text-slate-900 leading-relaxed border border-emerald-200 bg-emerald-50/40 rounded-lg px-4 py-3.5 ${
                    preview.isBangla ? 'bangla-text text-[16px] leading-7' : ''
                  }`}
                >
                  {preview.reply}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Visual Showcase: Physical & Digital Sellers */}
        <section className="max-w-6xl mx-auto px-6 pb-16 lg:pb-24">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <article className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="relative aspect-[4/3] bg-slate-100">
                <Image
                  src="/images/category_boutique_1798626511492.jpg"
                  alt="Folded handloom boutique textiles on a clean stone surface"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              </div>
              <div className="p-6">
                <p className="text-xs text-slate-500 mb-1.5">Physical goods · Retail &amp; Boutiques</p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Handle sizing, delivery zones &amp; stock updates smoothly
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Keep exact Inside/Outside Dhaka charges, courier windows, and remaining stock
                  counts ready so every buyer receives clear, accurate details.
                </p>
              </div>
            </article>

            <article className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="relative aspect-[4/3] bg-slate-100">
                <Image
                  src="/images/category_digital_1798626510117.jpg"
                  alt="Minimalist digital workspace with tablet and notebook"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              </div>
              <div className="p-6">
                <p className="text-xs text-slate-500 mb-1.5">Digital products · Freelancers</p>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Explain features, access steps &amp; follow-ups professionally
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Share clear payment instruction drafts, onboarding notes, and polite upselling or
                  cross-selling suggestions without sounding pushy.
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* 12 Categories & 6 Tones */}
        <section id="categories" className="bg-white border-y border-slate-200 py-16 lg:py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
              <div className="lg:col-span-7">
                <div className="flex items-center gap-2 text-emerald-800 text-sm font-medium mb-3">
                  <MessageSquareText className="w-4 h-4" />
                  <span>Response categories</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                  12 ready workflows for daily selling
                </h2>
                <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
                  {RESPONSE_CATEGORIES.map((category, idx) => (
                    <div
                      key={category}
                      className="flex items-baseline gap-3 py-2.5 border-b border-slate-100 text-sm"
                    >
                      <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-slate-800 font-medium">{category}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 text-emerald-800 text-sm font-medium mb-3">
                  <Store className="w-4 h-4" />
                  <span>Communication tones</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                  6 adaptable brand voices
                </h2>
                <div className="mt-8 divide-y divide-slate-100">
                  {RESPONSE_TONES.map((tone) => (
                    <div key={tone} className="py-3 flex items-baseline justify-between gap-4">
                      <span className="text-sm font-semibold text-slate-900 shrink-0">{tone}</span>
                      <span className="text-xs text-slate-500 text-right">
                        {TONE_DESCRIPTIONS[tone]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Strict Safety & Who It Serves */}
        <section id="safety" className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-2 text-emerald-800 text-sm font-medium mb-3">
                <ShieldCheck className="w-4 h-4" />
                <span>Factuality guardrails</span>
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-900">
                Strict rules so your shop never makes a false promise
              </h2>
              <ul className="mt-6 space-y-3.5 text-sm text-slate-700 leading-relaxed">
                <li className="pb-3 border-b border-slate-100">
                  Never invents product prices, delivery charges, discount percentages, stock
                  availability, or warranties.
                </li>
                <li className="pb-3 border-b border-slate-100">
                  Flags any missing product facts alongside the generated reply so you can verify
                  and fill them in before sending.
                </li>
                <li className="pb-3 border-b border-slate-100">
                  Never claims an order has been placed, a payment has been received, or a message
                  has been delivered.
                </li>
                <li>
                  Your saved products and reply history are strictly private to your signed-in
                  account.
                </li>
              </ul>
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-6">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  Designed for growing sellers
                </h3>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-y-2.5 gap-x-4 text-sm text-slate-600">
                  {SELLER_TYPES.map((type) => (
                    <span key={type}>{type}</span>
                  ))}
                </div>
              </div>

              <div className="pt-6 border-t border-slate-200">
                <p className="text-sm text-slate-600 leading-relaxed">
                  Ready to save time across every customer inbox? Sign in securely with Google to
                  open your private ReplyMate AI workspace.
                </p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {signingIn ? 'Signing in...' : 'Open my workspace'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-col items-center sm:items-start leading-tight">
            <span className="font-display font-semibold text-slate-900 text-sm">ReplyMate AI</span>
            <span className="text-[11px] text-slate-500 mt-0.5">A product by DoublewAI</span>
          </div>
          <span>Turn Every Customer Conversation Into an Opportunity.</span>
          <span>@2026 Doublewbdai</span>
        </div>
      </footer>
    </div>
  );
}
