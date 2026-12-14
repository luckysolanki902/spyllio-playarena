import {Preferences} from "@/components/Settings";
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const nunito = localFont({
  src: './nunito.woff2',
  weight: '200 1000',
  variable: '--font-body',
});

const shareImage = {
  url: '/ghostplay-games.png',
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: 'Ghostplay — Wordle letter tiles and a Scribble sailboat sketch beneath two smiling ghosts.',
};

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
    images: [shareImage],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ghostplay — Fun Multiplayer Games',
    description: 'Play Wordle and Scribble with friends instantly!',
    images: [shareImage],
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
    <html lang="en" className={nunito.variable}>
      <body className={`min-h-screen antialiased ${nunito.className}`}>
        <Preferences>{children}</Preferences>
      </body>
    </html>
  );
}
