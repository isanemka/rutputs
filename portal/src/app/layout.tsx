import type { Metadata, Viewport } from 'next';
import './globals.css';

// Allt i portalen är personligt och läses från databasen vid varje anrop.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'Rutputs portal', template: '%s · Rutputs' },
  description: 'Förfrågningar, bud och bokningar för Rutputs fönsterputs.',
  robots: { index: false, follow: false },
  icons: { icon: '/icons/favicon.png' },
};

export const viewport: Viewport = {
  themeColor: '#455a64',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sv">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Chakra+Petch:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
        />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
