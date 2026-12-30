'use client';

import React, { useState } from 'react';
import { Check } from 'lucide-react';
import {
  CURRENCIES,
  FIELD_LIMITS,
  LANGUAGE_LABELS,
  RESPONSE_LANGUAGES,
  RESPONSE_TONES,
  type CurrencyCode,
  type ResponseLanguage,
  type ResponseTone,
} from '@/lib/constants';
import { formatUserFriendlyFirestoreError } from '@/lib/firestore-errors';
import { updateUserProfile } from '@/lib/firestore-service';
import type { UserProfile } from '@/lib/types';

interface SettingsViewProps {
  uid: string;
  profile: UserProfile | null;
  email: string;
  onProfileUpdated: (next: UserProfile) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function SettingsView({
  uid,
  profile,
  email,
  onProfileUpdated,
  onNotify,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [businessName, setBusinessName] = useState(profile?.businessName ?? '');
  const [defaultLanguage, setDefaultLanguage] = useState<ResponseLanguage>(
    profile?.defaultLanguage ?? 'Banglish',
  );
  const [defaultTone, setDefaultTone] = useState<ResponseTone>(
    profile?.defaultTone ?? 'Friendly',
  );
  const [defaultDeliveryCharges, setDefaultDeliveryCharges] = useState(
    profile?.defaultDeliveryCharges ?? '',
  );
  const [defaultDeliveryTime, setDefaultDeliveryTime] = useState(
    profile?.defaultDeliveryTime ?? '',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(profile?.currency ?? 'BDT');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const updates = {
        displayName: displayName.trim() || 'Seller',
        businessName: businessName.trim(),
        defaultLanguage,
        defaultTone,
        defaultDeliveryCharges: defaultDeliveryCharges.trim(),
        defaultDeliveryTime: defaultDeliveryTime.trim(),
        currency,
      };
      await updateUserProfile(uid, updates);
      onProfileUpdated({
        userId: uid,
        email,
        ...updates,
        createdAt: profile?.createdAt ?? new Date(),
        updatedAt: new Date(),
      });
      setSavedNotice(true);
      onNotify('Business defaults saved.');
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">Business Defaults</h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Save your shop&apos;s default delivery terms, language, and tone so new replies start
          ready.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="displayName"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Your name
            </label>
            <input
              id="displayName"
              type="text"
              required
              maxLength={FIELD_LIMITS.displayName}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor="businessName"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Shop or page name
            </label>
            <input
              id="businessName"
              type="text"
              maxLength={FIELD_LIMITS.businessName}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g., Dhaka Loom Studio"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Account email
            </label>
            <input
              type="email"
              value={email}
              disabled
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
            />
          </div>

          <div>
            <label htmlFor="currency" className="block text-xs font-medium text-slate-700 mb-1.5">
              Primary currency
            </label>
            <select
              id="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="defaultLanguage"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default reply language
            </label>
            <select
              id="defaultLanguage"
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as ResponseLanguage)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            >
              {RESPONSE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang]}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="defaultTone"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default communication tone
            </label>
            <select
              id="defaultTone"
              value={defaultTone}
              onChange={(e) => setDefaultTone(e.target.value as ResponseTone)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            >
              {RESPONSE_TONES.map((tone) => (
                <option key={tone} value={tone}>
                  {tone}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="defaultDeliveryCharges"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default delivery charges
            </label>
            <input
              id="defaultDeliveryCharges"
              type="text"
              maxLength={FIELD_LIMITS.deliveryCharges}
              value={defaultDeliveryCharges}
              onChange={(e) => setDefaultDeliveryCharges(e.target.value)}
              placeholder="e.g., Inside Dhaka BDT 80, Outside BDT 150"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor="defaultDeliveryTime"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default delivery time
            </label>
            <input
              id="defaultDeliveryTime"
              type="text"
              maxLength={FIELD_LIMITS.deliveryTime}
              value={defaultDeliveryTime}
              onChange={(e) => setDefaultDeliveryTime(e.target.value)}
              placeholder="e.g., 24-48 hours Dhaka, 3-4 days outside"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
        </div>

        <div className="pt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Defaults'}
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <Check className="w-4 h-4" />
              Saved
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
