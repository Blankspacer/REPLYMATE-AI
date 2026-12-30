'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';
import { createUserProfile, getUserProfile } from '@/lib/firestore-service';
import type { UserProfile } from '@/lib/types';

interface FirebaseContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfileLocal: (profile: UserProfile) => void;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadOrCreateProfile = useCallback(async (firebaseUser: User) => {
    try {
      const existing = await getUserProfile(firebaseUser.uid);
      if (existing) {
        setProfile(existing);
        return;
      }
      if (!firebaseUser.email) return;
      const newProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
        userId: firebaseUser.uid,
        displayName: firebaseUser.displayName?.trim() || firebaseUser.email.split('@')[0] || 'Seller',
        businessName: '',
        email: firebaseUser.email,
        defaultLanguage: 'Banglish',
        defaultTone: 'Friendly',
        defaultDeliveryCharges: '',
        defaultDeliveryTime: '',
        currency: 'BDT',
      };
      await createUserProfile(newProfile);
      setProfile({ ...newProfile, createdAt: new Date(), updatedAt: new Date() });
    } catch (err) {
      console.error('Failed to load/create seller profile:', err);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        await loadOrCreateProfile(nextUser);
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [loadOrCreateProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        await loadOrCreateProfile(cred.user);
      }
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Your browser blocked the sign-in window. Please allow pop-ups and try again.');
      } else {
        setAuthError('Could not sign in with Google right now. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  }, [loadOrCreateProfile]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    await firebaseSignOut(auth);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const fresh = await getUserProfile(auth.currentUser.uid);
    if (fresh) setProfile(fresh);
  }, []);

  const setProfileLocal = useCallback((next: UserProfile) => {
    setProfile(next);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signOut,
        refreshProfile,
        setProfileLocal,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider.');
  }
  return ctx;
}
