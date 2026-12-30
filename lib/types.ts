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
