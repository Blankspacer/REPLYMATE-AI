'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  History,
  Languages,
  Link2,
  LogOut,
  Menu,
  MessageSquarePlus,
  Package,
  Settings,
  X,
} from 'lucide-react';
import { listUserProducts, listUserReplies, listUserSocialPages } from '@/lib/firestore-service';
import { formatUserFriendlyFirestoreError } from '@/lib/firestore-errors';
import type {
  ProductRecord,
  ReplyFormInput,
  SavedReplyRecord,
  SocialPageRecord,
  UserProfile,
} from '@/lib/types';
import { useFirebaseAuth } from '@/components/FirebaseProvider';
import { ReplyComposer } from '@/components/ReplyComposer';
import { HistoryView } from '@/components/HistoryView';
import { ProductsView } from '@/components/ProductsView';
import { SettingsView } from '@/components/SettingsView';
import { ConnectedPagesView } from '@/components/ConnectedPagesView';
import { LiveTranslatorView } from '@/components/LiveTranslatorView';

type TabId = 'composer' | 'history' | 'products' | 'pages' | 'translator' | 'settings';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'composer', label: 'Reply Composer', icon: MessageSquarePlus },
  { id: 'history', label: 'Saved History', icon: History },
  { id: 'products', label: 'My Products', icon: Package },
  { id: 'pages', label: 'Connected Pages', icon: Link2 },
  { id: 'translator', label: 'Live Translator', icon: Languages },
  { id: 'settings', label: 'Business Defaults', icon: Settings },
];

export function WorkspaceShell() {
  const { user, profile, signOut, setProfileLocal } = useFirebaseAuth();
  const [activeTab, setActiveTab] = useState<TabId>('composer');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [replies, setReplies] = useState<SavedReplyRecord[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(true);
  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [loadingPages, setLoadingPages] = useState(true);

  const buildDefaultForm = useCallback(
    (p: UserProfile | null): ReplyFormInput => ({
      productName: '',
      productPrice: '',
      productDescription: '',
      productFeatures: '',
      deliveryCharges: p?.defaultDeliveryCharges ?? '',
      deliveryTime: p?.defaultDeliveryTime ?? '',
      stockStatus: 'In stock',
      discounts: '',
      customerQuestion: '',
      language: p?.defaultLanguage ?? 'Banglish',
      tone: p?.defaultTone ?? 'Friendly',
      category: 'General customer inquiry',
    }),
    [],
  );

  const [form, setForm] = useState<ReplyFormInput>(() => buildDefaultForm(profile));
  const [generatedReply, setGeneratedReply] = useState('');
  const [missingFacts, setMissingFacts] = useState<string[]>([]);
  const [sellerNote, setSellerNote] = useState('');
  const [isEdited, setIsEdited] = useState(false);

  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3200);
  }, []);

  const uid = user?.uid;

  const refreshProducts = useCallback(async () => {
    if (!uid) return;
    setLoadingProducts(true);
    try {
      const list = await listUserProducts(uid);
      setProducts(list);
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setLoadingProducts(false);
    }
  }, [uid, notify]);

  const refreshReplies = useCallback(async () => {
    if (!uid) return;
    setLoadingReplies(true);
    try {
      const list = await listUserReplies(uid);
      setReplies(list);
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setLoadingReplies(false);
    }
  }, [uid, notify]);

  const refreshSocialPages = useCallback(async () => {
    if (!uid) return;
    setLoadingPages(true);
    try {
      const list = await listUserSocialPages(uid);
      setSocialPages(list);
    } catch (err) {
      notify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setLoadingPages(false);
    }
  }, [uid, notify]);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    listUserProducts(uid)
      .then((list) => {
        if (active) setProducts(list);
      })
      .catch((err) => {
        if (active) notify(formatUserFriendlyFirestoreError(err), 'error');
      })
      .finally(() => {
        if (active) setLoadingProducts(false);
      });

    listUserReplies(uid)
      .then((list) => {
        if (active) setReplies(list);
      })
      .catch((err) => {
        if (active) notify(formatUserFriendlyFirestoreError(err), 'error');
      })
      .finally(() => {
        if (active) setLoadingReplies(false);
      });

    listUserSocialPages(uid)
      .then((list) => {
        if (active) setSocialPages(list);
      })
      .catch((err) => {
        if (active) notify(formatUserFriendlyFirestoreError(err), 'error');
      })
      .finally(() => {
        if (active) setLoadingPages(false);
      });

    return () => {
      active = false;
    };
  }, [uid, notify]);

  if (!user) return null;

  const displayName = profile?.displayName || user.displayName || user.email || 'Seller';
  const businessLabel = profile?.businessName?.trim() || 'Seller Workspace';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleUseProduct = (product: ProductRecord) => {
    setForm((prev) => ({
      ...prev,
      productName: product.name,
      productPrice: product.price,
      productDescription: product.description,
      productFeatures: product.features,
      deliveryCharges: product.deliveryCharges,
      deliveryTime: product.deliveryTime,
      stockStatus: product.stockStatus,
      discounts: product.discounts,
    }));
    setActiveTab('composer');
    notify(`Loaded "${product.name}" into Reply Composer.`);
  };

  const handleLoadReplyIntoComposer = (reply: SavedReplyRecord) => {
    setForm({
      productName: reply.productName,
      productPrice: reply.productPrice,
      productDescription: reply.productDescription,
      productFeatures: reply.productFeatures,
      deliveryCharges: reply.deliveryCharges,
      deliveryTime: reply.deliveryTime,
      stockStatus: reply.stockStatus,
      discounts: reply.discounts,
      customerQuestion: reply.customerQuestion,
      language: reply.language,
      tone: reply.tone,
      category: reply.category,
    });
    setGeneratedReply(reply.generatedReply);
    setMissingFacts(reply.missingFacts);
    setSellerNote(reply.safetyNotice);
    setIsEdited(reply.isEdited);
    setActiveTab('composer');
    notify('Loaded saved reply into composer.');
  };

  const handleClearForm = () => {
    setForm(buildDefaultForm(profile));
    setGeneratedReply('');
    setMissingFacts([]);
    setSellerNote('');
    setIsEdited(false);
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Workspace';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-100">
        <div className="flex flex-col leading-tight min-w-0">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ReplyMate AI
          </span>
          <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
            A product by DoublewAI
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.id === 'history' && replies.length > 0 && (
                <span className="ml-auto font-mono text-[11px] text-slate-400 tabular-nums">
                  {replies.length}
                </span>
              )}
              {item.id === 'products' && products.length > 0 && (
                <span className="ml-auto font-mono text-[11px] text-slate-400 tabular-nums">
                  {products.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-100 space-y-3">
        <div className="flex items-center gap-3 px-1">
          <div className="w-9 h-9 rounded-full bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {initials || 'RM'}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">{displayName}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-900/40"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-64 max-w-[80vw] h-full"
            >
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 truncate max-w-[180px]">
                {businessLabel}
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'composer' && (
              <button
                type="button"
                onClick={() => setActiveTab('composer')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                New Reply
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'composer' && (
                <ReplyComposer
                  uid={user.uid}
                  currency={profile?.currency ?? 'BDT'}
                  form={form}
                  onFormChange={setForm}
                  products={products}
                  generatedReply={generatedReply}
                  missingFacts={missingFacts}
                  sellerNote={sellerNote}
                  isEdited={isEdited}
                  onGeneratedResult={({ reply, missingFacts: facts, sellerNote: note, isEdited: edited }) => {
                    setGeneratedReply(reply);
                    setMissingFacts(facts);
                    setSellerNote(note);
                    setIsEdited(edited);
                  }}
                  onClearForm={handleClearForm}
                  onReplySaved={refreshReplies}
                  onProductSaved={refreshProducts}
                  onNotify={notify}
                />
              )}

              {activeTab === 'history' && (
                <HistoryView
                  replies={replies}
                  loading={loadingReplies}
                  onRepliesChanged={refreshReplies}
                  onLoadIntoComposer={handleLoadReplyIntoComposer}
                  onNotify={notify}
                />
              )}

              {activeTab === 'products' && (
                <ProductsView
                  uid={user.uid}
                  products={products}
                  loading={loadingProducts}
                  defaultDeliveryCharges={profile?.defaultDeliveryCharges ?? ''}
                  defaultDeliveryTime={profile?.defaultDeliveryTime ?? ''}
                  onProductsChanged={refreshProducts}
                  onUseProduct={handleUseProduct}
                />
              )}

              {activeTab === 'pages' && (
                <ConnectedPagesView
                  uid={user.uid}
                  products={products}
                  socialPages={socialPages}
                  loadingPages={loadingPages}
                  defaultLanguage={profile?.defaultLanguage ?? 'Banglish'}
                  defaultTone={profile?.defaultTone ?? 'Friendly'}
                  onSocialPagesChanged={refreshSocialPages}
                  onNotify={notify}
                />
              )}

              {activeTab === 'translator' && (
                <LiveTranslatorView
                  onSendToComposer={(text) => {
                    setForm((prev) => ({ ...prev, customerQuestion: text }));
                    setActiveTab('composer');
                    notify('Translated text added to Customer Question.');
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  key={profile?.updatedAt?.getTime() ?? profile?.userId ?? user.uid}
                  uid={user.uid}
                  profile={profile}
                  email={user.email ?? ''}
                  onProfileUpdated={(next) => {
                    setProfileLocal(next);
                    setForm((prev) => ({
                      ...prev,
                      language: prev.productName ? prev.language : next.defaultLanguage,
                      tone: prev.productName ? prev.tone : next.defaultTone,
                      deliveryCharges: prev.deliveryCharges || next.defaultDeliveryCharges,
                      deliveryTime: prev.deliveryTime || next.defaultDeliveryTime,
                    }));
                  }}
                  onNotify={notify}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Inline Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.18 }}
            role="status"
            className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg text-sm font-medium shadow-lg border ${
              toast.tone === 'error'
                ? 'bg-red-50 text-red-900 border-red-200'
                : 'bg-slate-900 text-white border-slate-800'
            }`}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
