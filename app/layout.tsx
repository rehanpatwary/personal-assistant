import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Jarvis — Voice & SSH Coding Agent',
  description:
    'Always-on voice assistant that converses in real time while executing local and remote SSH coding agent tasks in the background.',
  openGraph: {
    title: 'Jarvis — Voice & SSH Coding Agent',
    description:
      'Always-on voice assistant that converses in real time while executing local and remote SSH coding agent tasks in the background.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Jarvis — Voice & SSH Coding Agent',
    description:
      'Always-on voice assistant that converses in real time while executing local and remote SSH coding agent tasks in the background.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#090B10] text-zinc-100 font-sans antialiased selection:bg-amber-500/30 selection:text-amber-100"
      >
        {children}
      </body>
    </html>
  );
}
