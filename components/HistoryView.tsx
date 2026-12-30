'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  History,
  Pencil,
  Pin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  RESPONSE_CATEGORIES,
  RESPONSE_LANGUAGES,
  type ResponseCategory,
  type ResponseLanguage,
} from '@/lib/constants';
import { formatUserFriendlyFirestoreError } from '@/lib/firestore-errors';
import {
  deleteSavedReply,
  toggleReplyPinned,
  updateSavedReplyText,
} from '@/lib/firestore-service';
import type { SavedReplyRecord } from '@/lib/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface HistoryViewProps {
  replies: SavedReplyRecord[];
  loading: boolean;
  onRepliesChanged: () => Promise<void>;
  onLoadIntoComposer: (reply: SavedReplyRecord) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function formatDate(date: Date | null | undefined): string {
  if (!date) return 'Just now';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function HistoryView({
  replies,
  loading,
  onRepliesChanged,
  onLoadIntoComposer,
  onNotify,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState<ResponseLanguage | 'All'>('All');
  const [categoryFilter, setCategoryFilter] = useState<ResponseCategory | 'All'>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SavedReplyRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return replies.filter((r) => {
      if (langFilter !== 'All' && r.language !== langFilter) return false;
      if (categoryFilter !== 'All' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.productName.toLowerCase().includes(q) ||
        r.customerQuestion.toLowerCase().includes(q) ||
        r.generatedReply.toLowerCase().includes(q)
      );
    });
  }, [replies, search, langFilter, categoryFilter]);

  const handleCopy = async (item: SavedReplyRecord) => {
    try {
      await navigator.clipboard.writeText(item.generatedReply);
      setCopiedId(item.id);
      onNotify('Reply copied to clipboard.');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify('Could not copy automatically. Please copy the text manually.', 'error');
    }
  };

  const handleSaveEdit = async (replyId: string) => {
    if (!editText.trim()) return;
    setSavingEdit(true);
    try {
      await updateSavedReplyText(replyId, editText);
      await onRepliesChanged();
      setEditingId(null);
      setEditText('');
      onNotify('Saved reply updated.');
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePin = async (item: SavedReplyRecord) => {
    try {
      await toggleReplyPinned(item.id, !item.isPinned);
      await onRepliesChanged();
      onNotify(item.isPinned ? 'Reply unpinned.' : 'Reply pinned to top.');
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteSavedReply(pendingDelete.id);
      await onRepliesChanged();
      setPendingDelete(null);
      onNotify('History record deleted.');
    } catch (err) {
      onNotify(formatUserFriendlyFirestoreError(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Response History</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Review, edit, pin, reuse, or delete your saved customer replies.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {filtered.length} of {replies.length} saved
        </span>
      </div>

      {/* Filters */}
      {replies.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product, question, or reply..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/60 overflow-x-auto">
            {(['All', ...RESPONSE_LANGUAGES] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLangFilter(lang)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  langFilter === lang
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ResponseCategory | 'All')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          >
            <option value="All">All categories</option>
            {RESPONSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-36 rounded-xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="mx-auto w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center mb-3">
            <History className="w-5 h-5 text-slate-500" />
          </div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            {replies.length === 0 ? 'No saved replies yet' : 'No replies match your filters'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            {replies.length === 0
              ? 'Generate a customer reply in the Reply Composer and click Save to build your private library.'
              : 'Clear your search query or change the language and category filters.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isBangla = item.language === 'Bangla';
            const isEditing = editingId === item.id;

            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {item.productName}
                      {item.productPrice ? ` · ${item.productPrice}` : ''}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.language} · {item.tone} · {item.category}
                      {item.isEdited ? ' · Edited' : ''}
                      {item.isPinned ? ' · Pinned' : ''}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {formatDate(item.updatedAt)}
                  </span>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500 mb-1">Customer question</p>
                  <p
                    className={`text-sm text-slate-700 leading-relaxed ${
                      isBangla ? 'bangla-text text-[15px]' : ''
                    }`}
                  >
                    {item.customerQuestion}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-emerald-800 mb-1.5">Saved reply</p>
                  {isEditing ? (
                    <div className="space-y-3">
                      <textarea
                        rows={5}
                        maxLength={FIELD_LIMITS.generatedReply}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className={`w-full rounded-lg border border-emerald-700 px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-700/20 resize-y ${
                          isBangla ? 'bangla-text text-[16px] leading-7' : ''
                        }`}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={savingEdit}
                          className="px-4 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 transition-colors disabled:opacity-60"
                        >
                          {savingEdit ? 'Saving...' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditText('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`rounded-lg bg-slate-50 border border-slate-100 px-4 py-3 text-sm text-slate-900 leading-relaxed whitespace-pre-wrap ${
                        isBangla ? 'bangla-text text-[16px] leading-7' : ''
                      }`}
                    >
                      {item.generatedReply}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditText(item.generatedReply);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => onLoadIntoComposer(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-800 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      Reuse in composer
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(item)}
                      aria-label={item.isPinned ? 'Unpin reply' : 'Pin reply'}
                      className={`p-2 rounded-lg transition-colors ${
                        item.isPinned
                          ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(item)}
                      aria-label={`Delete saved reply for ${item.productName}`}
                      className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this saved reply?"
        description="This record will be permanently deleted from your response history."
        confirmLabel="Delete Reply"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
