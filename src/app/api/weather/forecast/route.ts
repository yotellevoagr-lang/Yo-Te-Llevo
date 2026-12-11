import { NextRequest, NextResponse } from 'next/server';
import { buildOpenMeteoForecastUrl } from '@/lib/weather-service';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get('lat'));
  const lon = Number(searchParams.get('lon'));

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return NextResponse.json(
      { error: 'Coordenadas inválidas. Verificá latitud (-90 a 90) y longitud (-180 a 180).' },
      { status: 400 }
    );
  }

  try {
    const url = buildOpenMeteoForecastUrl(lat, lon);
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 600 },
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return NextResponse.json(
        { error: 'No se pudo obtener el pronóstico desde Open-Meteo.', detail: errText.slice(0, 200) },
        { status: 502 }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('[API/weather/forecast] Error:', error);
    return NextResponse.json(
      { error: 'Error de conexión al consultar Open-Meteo.' },
      { status: 500 }
    );
  }
}
