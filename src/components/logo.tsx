
"use client";

import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from './auth/auth-provider';
import { Skeleton } from './ui/skeleton';
import { getDisplayUrl } from '@/lib/utils';

// The default logo is now a placeholder URL.
const defaultLogo = "https://placehold.co/36x36/E95289/FFFFFF.png?text=YTL";

export function Logo({ inverted = false }: { inverted?: boolean } = {}) {
  const { logoUrl, loading } = useAuth();
  const textTone = inverted ? "text-white drop-shadow-sm" : "text-foreground";

  if (loading) {
      return (
         <Link href="/" className="flex items-center gap-2 shrink-0 whitespace-nowrap" prefetch={false}>
            <Skeleton className="w-9 h-9 rounded-full shrink-0" />
             <span className={`text-2xl font-bold tracking-tight font-headline whitespace-nowrap transition-colors ${textTone}`}>
                YO TE LLEVO
            </span>
         </Link>
      )
  }
  
  const imageSrc = logoUrl ? getDisplayUrl(logoUrl) : defaultLogo;

  return (
    <Link href="/" className="flex items-center gap-2 shrink-0 whitespace-nowrap" prefetch={false}>
      <Image
        src={imageSrc}
        alt="YO TE LLEVO Logo"
        width={36}
        height={36}
        loading="eager"
        className="rounded-full object-cover shrink-0 ring-1 ring-white/20"
        key={logoUrl || 'default-logo'} // Adding key forces re-render when src changes
      />
      <span className={`text-2xl font-bold tracking-tight font-headline whitespace-nowrap transition-colors ${textTone}`}>
        YO TE LLEVO
      </span>
    </Link>
  );
}
