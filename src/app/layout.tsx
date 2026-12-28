
import type {Metadata, Viewport} from 'next';
import './globals.css';
import { Toaster } from "@/components/ui/toaster"
import { Plus_Jakarta_Sans, Lilita_One } from "next/font/google";
import { AuthProvider } from '@/components/auth/auth-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { I18nProvider } from '@/components/i18n-provider';
import { DynamicTheme } from '@/components/dynamic-theme';
import { RootDeferredWidgets } from '@/components/root-deferred-widgets';
import { PwaWelcomeSplash } from '@/components/pwa-welcome-splash';
import { ClientPageTransition } from '@/components/client/client-page-transition';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

const lilitaOne = Lilita_One({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-headline',
  display: 'swap',
});

// Default metadata
const defaultTitle = 'Yo Te Llevo';
const defaultDescription = 'Plataforma de viajes y turismo para gestión de reservas, excursiones, tickets y administración.';

export const metadata: Metadata = {
  title: defaultTitle,
  description: defaultDescription,
  openGraph: {
    title: defaultTitle,
    description: defaultDescription,
  },
  manifest: "/api/pwa/manifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Yo Te Llevo",
  },
  icons: {
    icon: [
      { url: "/api/pwa/icon?size=192", sizes: "192x192", type: "image/png" },
      { url: "/favicon.ico" },
    ],
    apple: [
      { url: "/api/pwa/icon?size=192", sizes: "192x192", type: "image/png" },
    ],
  },
};


export const viewport: Viewport = {
  themeColor: "#E95289",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const publicCatalogUrl =
    process.env.CF_PUBLIC_CATALOG_URL?.trim() ||
    process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL?.trim() ||
    "";
  let catalogOrigin = "";
  if (publicCatalogUrl) {
    try {
      catalogOrigin = new URL(publicCatalogUrl).origin;
    } catch {
      catalogOrigin = "";
    }
  }

  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {catalogOrigin ? (
          <>
            <link rel="preconnect" href={catalogOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={catalogOrigin} />
          </>
        ) : null}
        {publicCatalogUrl ? (
          <meta name="ytl-catalog-url" content={publicCatalogUrl} />
        ) : null}
      </head>
      <body className={`${plusJakarta.variable} ${lilitaOne.variable} font-body antialiased`}>
        <I18nProvider>
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="ytl-theme-client">
            <AuthProvider>
              <PwaWelcomeSplash />
              <DynamicTheme />
              <ClientPageTransition>{children}</ClientPageTransition>
              <RootDeferredWidgets />
              <Toaster />
            </AuthProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
