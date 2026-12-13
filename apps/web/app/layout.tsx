import type { Metadata } from 'next';
import { Nunito } from 'next/font/google';
import './globals.css';

const nunito = Nunito({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-body',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://play.luckysolanki.com'),
  title: 'Ghostplay — Fun Multiplayer Games with Friends',
  description:
    'Play Wordle and Scribble party games with friends instantly. No sign-up needed. Draw, guess, and compete in real-time multiplayer games.',
  keywords: [
    'ghostplay', 'multiplayer games', 'party games', 'wordle multiplayer', 'scribble game',
    'draw and guess', 'play with friends', 'online games', 'browser games',
    'word games', 'fun games', 'casual games', 'real-time games', 'no signup games'
  ],
  openGraph: {
    title: 'Ghostplay — Fun Multiplayer Games with Friends',
    description: 'Play Wordle and Scribble party games with friends. No sign-up needed!',
    type: 'website',
    siteName: 'Ghostplay',
    locale: 'en_US',
    images: [{ url: '/games.webp', width: 1254, height: 1254, alt: 'Ghostplay' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ghostplay — Fun Multiplayer Games',
    description: 'Play Wordle and Scribble with friends instantly!',
    images: ['/games.webp'],
  },
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: 'https://play.luckysolanki.com',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${nunito.variable}`}>
      <body className={`min-h-screen antialiased ${nunito.className}`}>
        {children}
      </body>
    </html>
  );
}
