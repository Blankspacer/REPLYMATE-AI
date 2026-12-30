'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Info,
  PackagePlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  LANGUAGE_LABELS,
  RESPONSE_CATEGORIES,
  RESPONSE_LANGUAGES,
  RESPONSE_TONES,
  SAMPLE_TEMPLATES,
  STOCK_PRESETS,
  TONE_DESCRIPTIONS,
  type CurrencyCode,
} from '@/lib/constants';
import { formatUserFriendlyFirestoreError } from '@/lib/firestore-errors';
import { createProduct, createSavedReply } from '@/lib/firestore-service';
import type { ProductRecord, ReplyFormInput } from '@/lib/types';

interface ReplyComposerProps {
  uid: string;
  currency: CurrencyCode;
  form: ReplyFormInput;
  onFormChange: (next: ReplyFormInput) => void;
  products: ProductRecord[];
  generatedReply: string;
  missingFacts: string[];
  sellerNote: string;
  isEdited: boolean;
  onGeneratedResult: (result: {
    reply: string;
    missingFacts: string[];
    sellerNote: string;
    isEdited: boolean;
  }) => void;
  onClearForm: () => void;
  onReplySaved: () => Promise<void>;
  onProductSaved: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function ReplyComposer({
  uid,
  currency,
  form,
  onFormChange,
  products,
  generatedReply,
  missingFacts,
  sellerNote,
  isEdited,
  onGeneratedResult,
  onClearForm,
  onReplySaved,
  onProductSaved,
  onNotify,
}: ReplyComposerProps) {
  const [generating, setGenerating] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingReply, setSavingReply] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const update = <K extends keyof ReplyFormInput>(key: K, value: ReplyFormInput[K]) => {
    onFormChange({ ...form, [key]: value });
  };

  const applyProduct = (productId: string) => {
    const found = products.find((p) => p.id === productId);
    if (!found) return;
    onFormChange({
      ...form,
      productName: found.name,
      productPrice: found.price,
      productDescription: found.description,
      productFeatures: found.features,
      deliveryCharges: found.deliveryCharges,
      deliveryTime: found.deliveryTime,
      stockStatus: found.stockStatus,
      discounts: found.discounts,
    });
    onNotify(`Loaded "${found.name}" into composer.`);
  };

  const applyTemplate = (idx: number) => {
    const tpl = SAMPLE_TEMPLATES[idx];
    if (!tpl) return;
    onFormChange({
      productName: tpl.productName,
      productPrice: tpl.productPrice,
      productDescription: tpl.productDescription,
      productFeatures: tpl.productFeatures,
      deliveryCharges: tpl.deliveryCharges,
      deliveryTime: tpl.deliveryTime,
      stockStatus: tpl.stockStatus,
      discounts: tpl.discounts,
      customerQuestion: tpl.customerQuestion,
      category: tpl.category,
      language: tpl.language,
      tone: tpl.tone,
    });
    setGenError(null);
    setSavedFlag(false);
    setEditing(false);
  };

  const runGenerate = async (isRegen: boolean) => {
    if (!form.productName.trim()) {
      setGenError('Please enter a product name before generating a reply.');
      return;
    }
    if (!form.customerQuestion.trim()) {
      setGenError('Please paste or enter the customer question.');
      return;
    }

    setGenError(null);
    setSavedFlag(false);
    setEditing(false);
    if (isRegen) setRegenerating(true);
    else setGenerating(true);

    try {
      const response = await fetch('/api/generate-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          regenerateNonce: isRegen ? `${Date.now()}` : undefined,
          previousReply: isRegen && generatedReply ? generatedReply : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not generate a reply right now. Please try again.');
      }
      onGeneratedResult({
        reply: data.reply,
        missingFacts: Array.isArray(data.missingFacts) ? data.missingFacts : [],
        sellerNote: typeof data.sellerNote === 'string' ? data.sellerNote : '',
        isEdited: false,
      });
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : 'Something went wrong while generating your reply.',
      );
    } finally {
      setGenerating(false);
      setRegenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedReply.trim()) return;
    try {
      await navigator.clipboard.writeText(generatedReply);
      setCopied(true);
      onNotify('Reply copied to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Could not copy automatically. Please select and copy the text.', 'error');
    }
  };

  const handleSaveReply = async () => {
    if (!generatedReply.trim() || !form.productName.trim() || !form.customerQuestion.trim()) return;
    setSavingReply(true);
    try {
      await createSavedReply(uid, form, generatedReply, missingFacts, sellerNote, isEdited);
      setSavedFlag(true);
      await onReplySaved();
      onNotify('Reply saved to your history.');
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSavingReply(false);
    }
  };

  const handleSaveAsProduct = async () => {
    if (!form.productName.trim()) {
      setGenError('Enter a product name to save it to your catalog.');
      return;
    }
    setSavingProduct(true);
    try {
      await createProduct(uid, {
        name: form.productName,
        price: form.productPrice,
        description: form.productDescription,
        features: form.productFeatures,
        deliveryCharges: form.deliveryCharges,
        deliveryTime: form.deliveryTime,
        stockStatus: form.stockStatus,
        discounts: form.discounts,
      });
      await onProductSaved();
      onNotify(`Saved "${form.productName}" to My Products.`);
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const wordCount = generatedReply.trim()
    ? generatedReply.trim().split(/\s+/).length
    : 0;
  const isBusy = generating || regenerating;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Reply Composer</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Supply your verified product facts and the buyer&apos;s question. Nothing will be
            invented.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Try sample:</span>
          {SAMPLE_TEMPLATES.map((tpl, idx) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(idx)}
              className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Form Column */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runGenerate(false);
          }}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          {/* Product Picker */}
          {products.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-5 border-b border-slate-100">
              <label
                htmlFor="saved-product-picker"
                className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0"
              >
                Load saved product
              </label>
              <select
                id="saved-product-picker"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyProduct(e.target.value);
                  e.target.value = '';
                }}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              >
                <option value="">Choose a product from My Products...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.price ? ` — ${p.price}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Section 1: Product Information */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                1. Product information
              </h3>
              <button
                type="button"
                onClick={handleSaveAsProduct}
                disabled={savingProduct || !form.productName.trim()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                {savingProduct ? 'Saving...' : 'Save as Product'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="productName"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Product name <span className="text-red-600">*</span>
                </label>
                <input
                  id="productName"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.productName}
                  value={form.productName}
                  onChange={(e) => update('productName', e.target.value)}
                  placeholder="e.g., Cotton Three-Piece Set (Navy)"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="productPrice"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Product price ({currency})
                </label>
                <input
                  id="productPrice"
                  type="text"
                  maxLength={FIELD_LIMITS.productPrice}
                  value={form.productPrice}
                  onChange={(e) => update('productPrice', e.target.value)}
                  placeholder={`e.g., ${currency} 1,650`}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="stockStatus"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Available stock status
                </label>
                <input
                  id="stockStatus"
                  type="text"
                  maxLength={FIELD_LIMITS.stockStatus}
                  value={form.stockStatus}
                  onChange={(e) => update('stockStatus', e.target.value)}
                  placeholder="e.g., In stock (6 left)"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                  {STOCK_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update('stockStatus', preset)}
                      className="text-[11px] text-slate-500 hover:text-emerald-800 transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="deliveryCharges"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Delivery charges
                </label>
                <input
                  id="deliveryCharges"
                  type="text"
                  maxLength={FIELD_LIMITS.deliveryCharges}
                  value={form.deliveryCharges}
                  onChange={(e) => update('deliveryCharges', e.target.value)}
                  placeholder="e.g., Inside Dhaka 80, Outside 150"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="deliveryTime"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Delivery time
                </label>
                <input
                  id="deliveryTime"
                  type="text"
                  maxLength={FIELD_LIMITS.deliveryTime}
                  value={form.deliveryTime}
                  onChange={(e) => update('deliveryTime', e.target.value)}
                  placeholder="e.g., 24-48 hrs Dhaka, 3-4 days outside"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="discounts"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Available discounts
                </label>
                <input
                  id="discounts"
                  type="text"
                  maxLength={FIELD_LIMITS.discounts}
                  value={form.discounts}
                  onChange={(e) => update('discounts', e.target.value)}
                  placeholder="e.g., 10% off on orders above BDT 3,000 (leave blank if none)"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="productDescription"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Product description
                </label>
                <textarea
                  id="productDescription"
                  rows={3}
                  maxLength={FIELD_LIMITS.productDescription}
                  value={form.productDescription}
                  onChange={(e) => update('productDescription', e.target.value)}
                  placeholder="What is the product and who is it for?"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y"
                />
              </div>

              <div>
                <label
                  htmlFor="productFeatures"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Product features
                </label>
                <textarea
                  id="productFeatures"
                  rows={3}
                  maxLength={FIELD_LIMITS.productFeatures}
                  value={form.productFeatures}
                  onChange={(e) => update('productFeatures', e.target.value)}
                  placeholder="Sizes, fabric/material, included items, care notes"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Customer Question & Reply Settings */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              2. Customer question &amp; reply style
            </h3>

            <div>
              <label
                htmlFor="customerQuestion"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Customer question <span className="text-red-600">*</span>
              </label>
              <textarea
                id="customerQuestion"
                rows={3}
                required
                maxLength={FIELD_LIMITS.customerQuestion}
                value={form.customerQuestion}
                onChange={(e) => update('customerQuestion', e.target.value)}
                placeholder="Paste the exact message from your customer (Bangla, English, or Banglish)..."
                className={`w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y ${
                  form.language === 'Bangla' ? 'bangla-text text-[15px]' : ''
                }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="category"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Response category
                </label>
                <select
                  id="category"
                  value={form.category}
                  onChange={(e) =>
                    update('category', e.target.value as ReplyFormInput['category'])
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                >
                  {RESPONSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Desired response language
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100">
                  {RESPONSE_LANGUAGES.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => update('language', lang)}
                      className={`py-2 px-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                        form.language === lang
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Desired communication tone
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {RESPONSE_TONES.map((tone) => {
                  const active = form.tone === tone;
                  return (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => update('tone', tone)}
                      title={TONE_DESCRIPTIONS[tone]}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-xs font-semibold whitespace-nowrap truncate">
                        {tone}
                      </span>
                      <span className="block text-[11px] text-slate-500 truncate mt-0.5">
                        {TONE_DESCRIPTIONS[tone]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {genError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{genError}</span>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {generating ? 'Generating reply...' : 'Generate Reply'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClearForm();
                setGenError(null);
                setSavedFlag(false);
                setEditing(false);
              }}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Clear form
            </button>
          </div>
        </form>

        {/* Output Column */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-5 min-h-[340px]">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Generated Reply
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {LANGUAGE_LABELS[form.language]} · {form.tone}
                </p>
              </div>
              {generatedReply && (
                <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                  {wordCount} {wordCount === 1 ? 'word' : 'words'}
                  {isEdited ? ' · Edited' : ''}
                </span>
              )}
            </div>

            {isBusy ? (
              <div className="flex-1 flex flex-col justify-center space-y-3 py-6">
                <div className="h-4 bg-slate-100 rounded w-5/6 animate-pulse" />
                <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                <div className="h-4 bg-slate-100 rounded w-11/12 animate-pulse" />
                <div className="h-4 bg-slate-100 rounded w-2/3 animate-pulse" />
                <p className="pt-2 text-xs text-slate-500">
                  {regenerating
                    ? 'Writing an alternative phrasing from your product facts...'
                    : 'Drafting a grounded reply using only your supplied facts...'}
                </p>
              </div>
            ) : !generatedReply ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
                <p className="font-display text-base font-medium text-slate-800">
                  Your ready-to-send reply appears here
                </p>
                <p className="mt-2 text-sm text-slate-500 max-w-xs leading-relaxed">
                  Fill in the product details and customer question, then click Generate Reply.
                  Missing facts will be flagged instead of guessed.
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1">
                  {editing ? (
                    <textarea
                      rows={9}
                      maxLength={FIELD_LIMITS.generatedReply}
                      value={generatedReply}
                      onChange={(e) => {
                        setSavedFlag(false);
                        onGeneratedResult({
                          reply: e.target.value,
                          missingFacts,
                          sellerNote,
                          isEdited: true,
                        });
                      }}
                      className={`w-full rounded-lg border border-emerald-700 bg-white px-4 py-3 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-700/20 resize-y ${
                        form.language === 'Bangla' ? 'bangla-text text-[16px] leading-7' : ''
                      }`}
                    />
                  ) : (
                    <div
                      className={`rounded-lg bg-slate-50 border border-slate-100 px-4 py-4 text-sm text-slate-900 leading-relaxed whitespace-pre-wrap ${
                        form.language === 'Bangla' ? 'bangla-text text-[16px] leading-7' : ''
                      }`}
                    >
                      {generatedReply}
                    </div>
                  )}
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {editing ? 'Done' : 'Edit'}
                  </button>

                  <button
                    type="button"
                    onClick={() => runGenerate(true)}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerate
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveReply}
                    disabled={savingReply || savedFlag}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {savedFlag ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 text-emerald-700" />
                        Saved
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" />
                        {savingReply ? 'Saving...' : 'Save'}
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Missing Facts Guardrail Callout */}
          {missingFacts.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Missing details were not invented</span>
              </div>
              <p className="text-xs text-amber-800 leading-relaxed">
                Add these details to the form and regenerate for a more complete answer:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-amber-900">
                {missingFacts.map((fact, idx) => (
                  <li key={`${fact}-${idx}`}>{fact}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Seller Reminder Note */}
          {sellerNote && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">Before sending: </span>
                {sellerNote}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
