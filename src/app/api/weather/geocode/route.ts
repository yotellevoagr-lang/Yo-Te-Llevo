import { NextRequest, NextResponse } from 'next/server';
import { checkServerRateLimit, getTrustedClientIp } from '@/lib/server-rate-limit';

export async function GET(req: NextRequest) {
  const ip = getTrustedClientIp(req);
  const rl = checkServerRateLimit({
    key: `weather:geocode:${ip}`,
    maxRequests: 60,
    windowMs: 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Demasiadas búsquedas seguidas. Intentá nuevamente en un minuto.', results: [] },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get('q') || '').trim();
  const lang = searchParams.get('lang') === 'en' ? 'en' : 'es';

  if (query.length < 2 || query.length > 120) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }

  try {
    const upstreamUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
    upstreamUrl.searchParams.set('name', query);
    upstreamUrl.searchParams.set('count', '10');
    upstreamUrl.searchParams.set('language', lang);
    upstreamUrl.searchParams.set('format', 'json');

    const response = await fetch(upstreamUrl.toString(), {
      headers: { Accept: 'application/json' },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: 'Open-Meteo geocoding service unavailable', results: [] },
        { status: 502 }
      );
    }

    const data = await response.json();
    const rawResults = Array.isArray(data?.results) ? data.results : [];

    const results = rawResults.map((item: any) => ({
      id: item.id,
      name: String(item.name || ''),
      admin1: item.admin1 ? String(item.admin1) : undefined,
      country: String(item.country || ''),
      countryCode: item.country_code ? String(item.country_code) : undefined,
      latitude: Number(item.latitude),
      longitude: Number(item.longitude),
      elevation: typeof item.elevation === 'number' ? Math.round(item.elevation) : undefined,
      timezone: item.timezone ? String(item.timezone) : undefined,
      population: typeof item.population === 'number' ? item.population : undefined,
    }));

    return NextResponse.json(
      { results },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=600',
        },
      }
    );
  } catch (error) {
    console.error('[API/weather/geocode] Error:', error);
    return NextResponse.json(
      { error: 'Failed to search locations', results: [] },
      { status: 500 }
    );
  }
}
