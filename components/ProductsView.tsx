'use client';

import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Package, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { FIELD_LIMITS, STOCK_PRESETS } from '@/lib/constants';
import { formatUserFriendlyFirestoreError } from '@/lib/firestore-errors';
import { createProduct, deleteProduct, updateProduct } from '@/lib/firestore-service';
import type { ProductRecord } from '@/lib/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ProductsViewProps {
  uid: string;
  products: ProductRecord[];
  loading: boolean;
  defaultDeliveryCharges: string;
  defaultDeliveryTime: string;
  onProductsChanged: () => Promise<void>;
  onUseProduct: (product: ProductRecord) => void;
}

const EMPTY_PRODUCT = {
  name: '',
  price: '',
  description: '',
  features: '',
  deliveryCharges: '',
  deliveryTime: '',
  stockStatus: 'In stock',
  discounts: '',
};

export function ProductsView({
  uid,
  products,
  loading,
  defaultDeliveryCharges,
  defaultDeliveryTime,
  onProductsChanged,
  onUseProduct,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProductRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.price.toLowerCase().includes(q),
    );
  }, [products, search]);

  const openNew = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_PRODUCT,
      deliveryCharges: defaultDeliveryCharges,
      deliveryTime: defaultDeliveryTime,
    });
    setError(null);
    setEditorOpen(true);
  };

  const openEdit = (p: ProductRecord) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      price: p.price,
      description: p.description,
      features: p.features,
      deliveryCharges: p.deliveryCharges,
      deliveryTime: p.deliveryTime,
      stockStatus: p.stockStatus,
      discounts: p.discounts,
    });
    setError(null);
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Please enter a product name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await updateProduct(editingId, form);
      } else {
        await createProduct(uid, form);
      }
      await onProductsChanged();
      setEditorOpen(false);
      setEditingId(null);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteProduct(pendingDelete.id);
      await onProductsChanged();
      setPendingDelete(null);
    } catch (err) {
      setError(formatUserFriendlyFirestoreError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Saved Products</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Store your product details once and load them into the reply composer in one click.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {error && !editorOpen && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {editorOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              {editingId ? 'Edit Product' : 'New Product'}
            </h3>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Close product form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.productName}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Handloom Half-Silk Jamdani Saree"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product price
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.productPrice}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="e.g., BDT 3,850 or USD 29"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Available stock status
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.stockStatus}
                value={form.stockStatus}
                onChange={(e) => setForm({ ...form, stockStatus: e.target.value })}
                placeholder="e.g., In stock (5 pieces)"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {STOCK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setForm({ ...form, stockStatus: preset })}
                    className="text-[11px] text-slate-600 hover:text-emerald-800 underline-offset-2 hover:underline"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Delivery charges
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.deliveryCharges}
                value={form.deliveryCharges}
                onChange={(e) => setForm({ ...form, deliveryCharges: e.target.value })}
                placeholder="e.g., Inside Dhaka BDT 80, Outside BDT 150"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Delivery time
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.deliveryTime}
                value={form.deliveryTime}
                onChange={(e) => setForm({ ...form, deliveryTime: e.target.value })}
                placeholder="e.g., 24-48 hours in Dhaka, 3-4 days outside"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Available discounts
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.discounts}
                value={form.discounts}
                onChange={(e) => setForm({ ...form, discounts: e.target.value })}
                placeholder="e.g., BDT 200 off on 2+ pieces (or leave blank if none)"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product description
              </label>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.productDescription}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Brief factual overview of the product"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Product features
              </label>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.productFeatures}
                value={form.features}
                onChange={(e) => setForm({ ...form, features: e.target.value })}
                placeholder="Material, dimensions, care notes, what is included"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 resize-y"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Product'}
            </button>
          </div>
        </form>
      )}

      {products.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved products..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-40 rounded-xl border border-slate-200 bg-white p-5 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="mx-auto w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center mb-3">
            <Package className="w-5 h-5 text-slate-500" />
          </div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            {products.length === 0 ? 'No saved products yet' : 'No matching products'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            {products.length === 0
              ? 'Save your frequently sold items here so you can answer customer inquiries faster without re-typing details.'
              : 'Try a different search keyword or clear the search box.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openNew}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add First Product
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((product) => (
            <article
              key={product.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
                    {product.name}
                  </h3>
                  {product.price && (
                    <span className="font-mono text-xs font-medium text-emerald-800 tabular-nums whitespace-nowrap shrink-0">
                      {product.price}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {[product.stockStatus, product.deliveryCharges, product.deliveryTime]
                    .filter(Boolean)
                    .join(' · ') || 'No stock or delivery details added yet'}
                </p>
                {product.description && (
                  <p className="mt-3 text-sm text-slate-600 line-clamp-2 leading-relaxed">
                    {product.description}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onUseProduct(product)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 transition-colors whitespace-nowrap shrink-0"
                >
                  Use in reply
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(product)}
                    aria-label={`Edit ${product.name}`}
                    className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(product)}
                    aria-label={`Delete ${product.name}`}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete saved product?"
        description={
          pendingDelete
            ? `"${pendingDelete.name}" will be permanently removed from your product catalog.`
            : ''
        }
        confirmLabel="Delete Product"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
