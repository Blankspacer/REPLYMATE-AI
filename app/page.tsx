'use client';

import React from 'react';
import { useFirebaseAuth } from '@/components/FirebaseProvider';
import { LandingView } from '@/components/LandingView';
import { WorkspaceShell } from '@/components/WorkspaceShell';

export default function HomePage() {
  const { user, authReady } = useFirebaseAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <p className="font-display text-lg font-bold tracking-tight text-slate-900">
            ReplyMate AI
          </p>
          <p className="text-sm text-slate-500">Loading your workspace...</p>
        </div>
      </div>
    );
  }

  return user ? <WorkspaceShell /> : <LandingView />;
}
