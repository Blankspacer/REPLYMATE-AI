'use client';

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { FIELD_LIMITS } from '@/lib/constants';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import type {
  ProductRecord,
  ReplyFormInput,
  SavedReplyRecord,
  SocialPageRecord,
  UserProfile,
} from '@/lib/types';

function clamp(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function toDateOrNull(ts: unknown): Date | null {
  if (!ts) return null;
  if (typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate();
  }
  return null;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      userId: String(d.userId ?? uid),
      displayName: String(d.displayName ?? ''),
      businessName: String(d.businessName ?? ''),
      email: String(d.email ?? ''),
      defaultLanguage: d.defaultLanguage ?? 'Banglish',
      defaultTone: d.defaultTone ?? 'Friendly',
      defaultDeliveryCharges: String(d.defaultDeliveryCharges ?? ''),
      defaultDeliveryTime: String(d.defaultDeliveryTime ?? ''),
      currency: d.currency ?? 'BDT',
      createdAt: toDateOrNull(d.createdAt),
      updatedAt: toDateOrNull(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(profile: Omit<UserProfile, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `users/${profile.userId}`;
  try {
    await setDoc(doc(db, 'users', profile.userId), {
      userId: profile.userId,
      displayName: clamp(profile.displayName, FIELD_LIMITS.displayName) || 'Seller',
      businessName: clamp(profile.businessName, FIELD_LIMITS.businessName),
      email: clamp(profile.email, FIELD_LIMITS.email),
      defaultLanguage: profile.defaultLanguage,
      defaultTone: profile.defaultTone,
      defaultDeliveryCharges: clamp(profile.defaultDeliveryCharges, FIELD_LIMITS.deliveryCharges),
      defaultDeliveryTime: clamp(profile.defaultDeliveryTime, FIELD_LIMITS.deliveryTime),
      currency: profile.currency,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Pick<
    UserProfile,
    | 'displayName'
    | 'businessName'
    | 'defaultLanguage'
    | 'defaultTone'
    | 'defaultDeliveryCharges'
    | 'defaultDeliveryTime'
    | 'currency'
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clamp(updates.displayName, FIELD_LIMITS.displayName) || 'Seller',
      businessName: clamp(updates.businessName, FIELD_LIMITS.businessName),
      defaultLanguage: updates.defaultLanguage,
      defaultTone: updates.defaultTone,
      defaultDeliveryCharges: clamp(updates.defaultDeliveryCharges, FIELD_LIMITS.deliveryCharges),
      defaultDeliveryTime: clamp(updates.defaultDeliveryTime, FIELD_LIMITS.deliveryTime),
      currency: updates.currency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserProducts(uid: string): Promise<ProductRecord[]> {
  const path = 'products';
  try {
    const q = query(collection(db, 'products'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        name: String(data.name ?? ''),
        price: String(data.price ?? ''),
        description: String(data.description ?? ''),
        features: String(data.features ?? ''),
        deliveryCharges: String(data.deliveryCharges ?? ''),
        deliveryTime: String(data.deliveryTime ?? ''),
        stockStatus: String(data.stockStatus ?? ''),
        discounts: String(data.discounts ?? ''),
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      };
    });
    return items.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createProduct(
  uid: string,
  data: Omit<ProductRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const path = 'products';
  try {
    const ref = await addDoc(collection(db, 'products'), {
      ownerId: uid,
      name: clamp(data.name, FIELD_LIMITS.productName),
      price: clamp(data.price, FIELD_LIMITS.productPrice),
      description: clamp(data.description, FIELD_LIMITS.productDescription),
      features: clamp(data.features, FIELD_LIMITS.productFeatures),
      deliveryCharges: clamp(data.deliveryCharges, FIELD_LIMITS.deliveryCharges),
      deliveryTime: clamp(data.deliveryTime, FIELD_LIMITS.deliveryTime),
      stockStatus: clamp(data.stockStatus, FIELD_LIMITS.stockStatus),
      discounts: clamp(data.discounts, FIELD_LIMITS.discounts),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  productId: string,
  data: Omit<ProductRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      name: clamp(data.name, FIELD_LIMITS.productName),
      price: clamp(data.price, FIELD_LIMITS.productPrice),
      description: clamp(data.description, FIELD_LIMITS.productDescription),
      features: clamp(data.features, FIELD_LIMITS.productFeatures),
      deliveryCharges: clamp(data.deliveryCharges, FIELD_LIMITS.deliveryCharges),
      deliveryTime: clamp(data.deliveryTime, FIELD_LIMITS.deliveryTime),
      stockStatus: clamp(data.stockStatus, FIELD_LIMITS.stockStatus),
      discounts: clamp(data.discounts, FIELD_LIMITS.discounts),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserReplies(uid: string): Promise<SavedReplyRecord[]> {
  const path = 'replies';
  try {
    const q = query(collection(db, 'replies'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        productName: String(data.productName ?? ''),
        productPrice: String(data.productPrice ?? ''),
        productDescription: String(data.productDescription ?? ''),
        productFeatures: String(data.productFeatures ?? ''),
        deliveryCharges: String(data.deliveryCharges ?? ''),
        deliveryTime: String(data.deliveryTime ?? ''),
        stockStatus: String(data.stockStatus ?? ''),
        discounts: String(data.discounts ?? ''),
        customerQuestion: String(data.customerQuestion ?? ''),
        language: data.language ?? 'Banglish',
        tone: data.tone ?? 'Friendly',
        category: data.category ?? 'General customer inquiry',
        generatedReply: String(data.generatedReply ?? ''),
        missingFacts: Array.isArray(data.missingFacts)
          ? data.missingFacts.filter((f): f is string => typeof f === 'string')
          : [],
        safetyNotice: String(data.safetyNotice ?? ''),
        isEdited: Boolean(data.isEdited),
        isPinned: Boolean(data.isPinned),
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      };
    });
    return items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSavedReply(
  uid: string,
  form: ReplyFormInput,
  generatedReply: string,
  missingFacts: string[],
  safetyNotice: string,
  isEdited: boolean,
): Promise<string> {
  const path = 'replies';
  try {
    const cleanFacts = missingFacts
      .map((f) => clamp(f, FIELD_LIMITS.missingFactLength))
      .filter(Boolean)
      .slice(0, FIELD_LIMITS.missingFactsCount);

    const ref = await addDoc(collection(db, 'replies'), {
      ownerId: uid,
      productName: clamp(form.productName, FIELD_LIMITS.productName),
      productPrice: clamp(form.productPrice, FIELD_LIMITS.productPrice),
      productDescription: clamp(form.productDescription, FIELD_LIMITS.productDescription),
      productFeatures: clamp(form.productFeatures, FIELD_LIMITS.productFeatures),
      deliveryCharges: clamp(form.deliveryCharges, FIELD_LIMITS.deliveryCharges),
      deliveryTime: clamp(form.deliveryTime, FIELD_LIMITS.deliveryTime),
      stockStatus: clamp(form.stockStatus, FIELD_LIMITS.stockStatus),
      discounts: clamp(form.discounts, FIELD_LIMITS.discounts),
      customerQuestion: clamp(form.customerQuestion, FIELD_LIMITS.customerQuestion),
      language: form.language,
      tone: form.tone,
      category: form.category,
      generatedReply: clamp(generatedReply, FIELD_LIMITS.generatedReply),
      missingFacts: cleanFacts,
      safetyNotice: clamp(safetyNotice, FIELD_LIMITS.safetyNotice),
      isEdited,
      isPinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavedReplyText(replyId: string, generatedReply: string): Promise<void> {
  const path = `replies/${replyId}`;
  try {
    await updateDoc(doc(db, 'replies', replyId), {
      generatedReply: clamp(generatedReply, FIELD_LIMITS.generatedReply),
      isEdited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleReplyPinned(replyId: string, isPinned: boolean): Promise<void> {
  const path = `replies/${replyId}`;
  try {
    await updateDoc(doc(db, 'replies', replyId), {
      isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedReply(replyId: string): Promise<void> {
  const path = `replies/${replyId}`;
  try {
    await deleteDoc(doc(db, 'replies', replyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserSocialPages(uid: string): Promise<SocialPageRecord[]> {
  const path = 'socialPages';
  try {
    const q = query(collection(db, 'socialPages'), where('ownerId', '==', uid), limit(25));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        platform: data.platform === 'instagram' ? 'instagram' : 'facebook',
        pageName: String(data.pageName ?? ''),
        pageUrl: String(data.pageUrl ?? ''),
        externalPageId: String(data.externalPageId ?? ''),
        connectionStatus:
          data.connectionStatus === 'connected' || data.connectionStatus === 'disconnected'
            ? data.connectionStatus
            : 'pending_approval',
        autoReplyEnabled: Boolean(data.autoReplyEnabled),
        replyLanguage: data.replyLanguage ?? 'Banglish',
        replyTone: data.replyTone ?? 'Friendly',
        fallbackMessage: String(data.fallbackMessage ?? ''),
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      } satisfies SocialPageRecord;
    });
    return items.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSocialPage(
  uid: string,
  data: Omit<SocialPageRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const path = 'socialPages';
  try {
    const ref = await addDoc(collection(db, 'socialPages'), {
      ownerId: uid,
      platform: data.platform,
      pageName: clamp(data.pageName, 160),
      pageUrl: clamp(data.pageUrl, 300),
      externalPageId: clamp(data.externalPageId, 80),
      connectionStatus: data.connectionStatus,
      autoReplyEnabled: Boolean(data.autoReplyEnabled),
      replyLanguage: data.replyLanguage,
      replyTone: data.replyTone,
      fallbackMessage: clamp(data.fallbackMessage, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSocialPage(
  pageDocId: string,
  data: Pick<
    SocialPageRecord,
    | 'pageName'
    | 'pageUrl'
    | 'externalPageId'
    | 'connectionStatus'
    | 'autoReplyEnabled'
    | 'replyLanguage'
    | 'replyTone'
    | 'fallbackMessage'
  >,
): Promise<void> {
  const path = `socialPages/${pageDocId}`;
  try {
    await updateDoc(doc(db, 'socialPages', pageDocId), {
      pageName: clamp(data.pageName, 160),
      pageUrl: clamp(data.pageUrl, 300),
      externalPageId: clamp(data.externalPageId, 80),
      connectionStatus: data.connectionStatus,
      autoReplyEnabled: Boolean(data.autoReplyEnabled),
      replyLanguage: data.replyLanguage,
      replyTone: data.replyTone,
      fallbackMessage: clamp(data.fallbackMessage, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSocialPage(pageDocId: string): Promise<void> {
  const path = `socialPages/${pageDocId}`;
  try {
    await deleteDoc(doc(db, 'socialPages', pageDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
