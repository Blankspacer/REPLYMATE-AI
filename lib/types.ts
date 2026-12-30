import type {
  CurrencyCode,
  ResponseCategory,
  ResponseLanguage,
  ResponseTone,
} from '@/lib/constants';

export interface UserProfile {
  userId: string;
  displayName: string;
  businessName: string;
  email: string;
  defaultLanguage: ResponseLanguage;
  defaultTone: ResponseTone;
  defaultDeliveryCharges: string;
  defaultDeliveryTime: string;
  currency: CurrencyCode;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ProductRecord {
  id: string;
  ownerId: string;
  name: string;
  price: string;
  description: string;
  features: string;
  deliveryCharges: string;
  deliveryTime: string;
  stockStatus: string;
  discounts: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface SavedReplyRecord {
  id: string;
  ownerId: string;
  productName: string;
  productPrice: string;
  productDescription: string;
  productFeatures: string;
  deliveryCharges: string;
  deliveryTime: string;
  stockStatus: string;
  discounts: string;
  customerQuestion: string;
  language: ResponseLanguage;
  tone: ResponseTone;
  category: ResponseCategory;
  generatedReply: string;
  missingFacts: string[];
  safetyNotice: string;
  isEdited: boolean;
  isPinned: boolean;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ReplyFormInput {
  productName: string;
  productPrice: string;
  productDescription: string;
  productFeatures: string;
  deliveryCharges: string;
  deliveryTime: string;
  stockStatus: string;
  discounts: string;
  customerQuestion: string;
  language: ResponseLanguage;
  tone: ResponseTone;
  category: ResponseCategory;
}

export type SocialPlatform = 'facebook' | 'instagram';
export type ConnectionStatus = 'pending_approval' | 'connected' | 'disconnected';

export interface SocialPageRecord {
  id: string;
  ownerId: string;
  platform: SocialPlatform;
  pageName: string;
  pageUrl: string;
  externalPageId: string;
  connectionStatus: ConnectionStatus;
  autoReplyEnabled: boolean;
  replyLanguage: ResponseLanguage;
  replyTone: ResponseTone;
  fallbackMessage: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface FacebookApprovedPageSummary {
  id: string;
  name: string;
  category: string;
  link: string;
  subscribed: boolean;
  autoReplyEnabled: boolean;
  syncedProductCount: number;
}

export interface WebhookLogItem {
  id: string;
  pageId: string;
  pageName: string;
  senderIdMasked: string;
  incomingText: string;
  replyText: string;
  missingFacts: string[];
  status: 'sent' | 'failed' | 'skipped';
  errorMessage?: string;
  timestamp: string;
}
