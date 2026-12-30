import type { Metadata } from 'next';
import { DM_Sans, Hind_Siliguri, IBM_Plex_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { FirebaseProvider } from '@/components/FirebaseProvider';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hind-siliguri',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ReplyMate AI — Turn Every Customer Conversation Into an Opportunity',
  description:
    'Your AI-powered sales assistant for faster, smarter and more professional customer replies in Bangla, English, and Banglish.',
  openGraph: {
    title: 'ReplyMate AI — Turn Every Customer Conversation Into an Opportunity',
    description:
      'Generate accurate, polite, and persuasive customer replies in Bangla, English, and Banglish using only your verified product details.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ReplyMate AI — Turn Every Customer Conversation Into an Opportunity',
    description:
      'Generate accurate, polite, and persuasive customer replies in Bangla, English, and Banglish using only your verified product details.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${plusJakarta.variable} ${hindSiliguri.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased" suppressHydrationWarning>
        <ErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
