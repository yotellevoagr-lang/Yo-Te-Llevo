import { getDocumentById, saveDocument } from './firestore-services';

export type WeatherIconKind =
  | 'sun'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'freezing-rain'
  | 'snow'
  | 'showers'
  | 'thunderstorm';

export type WeatherSeverity = 'calm' | 'caution' | 'warning';

export interface WmoInterpretation {
  code: number;
  label: string;
  icon: WeatherIconKind;
  severity: WeatherSeverity;
  travelTip: string;
}

export interface WeatherLocation {
  id?: number;
  name: string;
  admin1?: string;
  country: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
  population?: number;
}

export interface CurrentWeather {
  time: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  isDay: boolean;
  precipitation: number;
  rain: number;
  showers: number;
  snowfall: number;
  weatherCode: number;
  cloudCover: number;
  pressureMsl: number;
  surfacePressure: number;
  windSpeed: number;
  windDirection: number;
  windGusts: number;
}

export interface HourlyForecastPoint {
  time: string;
  dateKey: string;
  hourLabel: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipProbability: number;
  precipitation: number;
  weatherCode: number;
  windSpeed: number;
  uvIndex: number;
  visibilityKm: number | null;
  cloudCover: number;
  isDay: boolean;
}

export interface DailyForecastPoint {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  apparentTempMax: number;
  apparentTempMin: number;
  sunrise: string;
  sunset: string;
  daylightDurationSec: number;
  sunshineDurationSec: number;
  uvIndexMax: number;
  precipitationSum: number;
  rainSum: number;
  showersSum: number;
  snowfallSum: number;
  precipitationHours: number;
  precipProbabilityMax: number;
  windSpeedMax: number;
  windGustsMax: number;
  windDirectionDominant: number;
  shortwaveRadiationSum: number;
}

export interface Forecast16DaySummary {
  startDate: string;
  endDate: string;
  daysCount: number;
  minTemp16d: number;
  maxTemp16d: number;
  avgTempMax: number;
  avgTempMin: number;
  totalPrecipitationMm: number;
  rainyDaysCount: number;
  maxWindKmh: number;
  maxGustKmh: number;
  maxUvIndex: number;
  warmestDay: { date: string; tempMax: number };
  coldestDay: { date: string; tempMin: number };
  rainiestDay: { date: string; precipitationSum: number; precipProbabilityMax: number };
}

export interface OpenMeteoForecastResponse {
  location: WeatherLocation;
  fetchedAt: string;
  timezone: string;
  timezoneAbbreviation: string;
  elevation: number;
  current: CurrentWeather;
  daily: DailyForecastPoint[];
  hourly: HourlyForecastPoint[];
  summary16d: Forecast16DaySummary;
}

export interface WeatherLogDailyPreview {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipProbMax: number;
  precipSum: number;
  windMax: number;
  uvMax: number;
}

export interface WeatherLogEntry {
  id: string;
  savedAt: string;
  location: WeatherLocation;
  linkedTourId?: string;
  linkedTourName?: string;
  note?: string;
  currentSnapshot: CurrentWeather;
  summary16d: Forecast16DaySummary;
  dailyPreview: WeatherLogDailyPreview[];
}

export interface WeatherRegistryDoc {
  entries: WeatherLogEntry[];
  updatedAt: string;
}

export const POPULAR_TRAVEL_LOCATIONS: WeatherLocation[] = [
  {
    name: 'Buenos Aires',
    admin1: 'Ciudad Autónoma de Buenos Aires',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -34.61315,
    longitude: -58.37723,
    elevation: 25,
    timezone: 'America/Argentina/Buenos_Aires',
  },
  {
    name: 'San Carlos de Bariloche',
    admin1: 'Río Negro',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -41.14557,
    longitude: -71.30822,
    elevation: 893,
    timezone: 'America/Argentina/Salta',
  },
  {
    name: 'Mendoza',
    admin1: 'Mendoza',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -32.89084,
    longitude: -68.82717,
    elevation: 769,
    timezone: 'America/Argentina/Mendoza',
  },
  {
    name: 'Villa Carlos Paz',
    admin1: 'Córdoba',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -31.42414,
    longitude: -64.49778,
    elevation: 663,
    timezone: 'America/Argentina/Cordoba',
  },
  {
    name: 'Puerto Iguazú',
    admin1: 'Misiones',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -25.59912,
    longitude: -54.57355,
    elevation: 185,
    timezone: 'America/Argentina/Cordoba',
  },
  {
    name: 'Mar del Plata',
    admin1: 'Buenos Aires',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -38.00228,
    longitude: -57.55754,
    elevation: 38,
    timezone: 'America/Argentina/Buenos_Aires',
  },
  {
    name: 'Salta',
    admin1: 'Salta',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -24.7859,
    longitude: -65.41166,
    elevation: 1187,
    timezone: 'America/Argentina/Salta',
  },
  {
    name: 'Ushuaia',
    admin1: 'Tierra del Fuego',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -54.81084,
    longitude: -68.31591,
    elevation: 34,
    timezone: 'America/Argentina/Ushuaia',
  },
  {
    name: 'El Calafate',
    admin1: 'Santa Cruz',
    country: 'Argentina',
    countryCode: 'AR',
    latitude: -50.34075,
    longitude: -72.27682,
    elevation: 204,
    timezone: 'America/Argentina/Rio_Gallegos',
  },
  {
    name: 'Río de Janeiro',
    admin1: 'Río de Janeiro',
    country: 'Brasil',
    countryCode: 'BR',
    latitude: -22.90642,
    longitude: -43.18223,
    elevation: 11,
    timezone: 'America/Sao_Paulo',
  },
  {
    name: 'Santiago',
    admin1: 'Región Metropolitana',
    country: 'Chile',
    countryCode: 'CL',
    latitude: -33.45694,
    longitude: -70.64827,
    elevation: 570,
    timezone: 'America/Santiago',
  },
  {
    name: 'Punta del Este',
    admin1: 'Maldonado',
    country: 'Uruguay',
    countryCode: 'UY',
    latitude: -34.94747,
    longitude: -54.93382,
    elevation: 14,
    timezone: 'America/Montevideo',
  },
];

const round1 = (value: unknown): number => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 10) / 10;
};

const round0 = (value: unknown): number => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num);
};

export function interpretWmoCode(code: number, lang: 'es' | 'en' = 'es'): WmoInterpretation {
  const isEn = lang === 'en';
  const entry = (
    labelEs: string,
    labelEn: string,
    icon: WeatherIconKind,
    severity: WeatherSeverity,
    tipEs: string,
    tipEn: string
  ): WmoInterpretation => ({
    code,
    label: isEn ? labelEn : labelEs,
    icon,
    severity,
    travelTip: isEn ? tipEn : tipEs,
  });

  switch (code) {
    case 0:
      return entry(
        'Cielo despejado',
        'Clear sky',
        'sun',
        'calm',
        'Condiciones ideales para excursiones y traslados en ruta.',
        'Ideal conditions for excursions and road transfers.'
      );
    case 1:
      return entry(
        'Mayormente despejado',
        'Mainly clear',
        'partly-cloudy',
        'calm',
        'Excelente visibilidad para recorridos al aire libre.',
        'Great visibility for outdoor tours.'
      );
    case 2:
      return entry(
        'Parcialmente nublado',
        'Partly cloudy',
        'partly-cloudy',
        'calm',
        'Clima agradable con intervalos de sol y nubes.',
        'Pleasant weather with sun and cloud intervals.'
      );
    case 3:
      return entry(
        'Nublado',
        'Overcast',
        'cloudy',
        'calm',
        'Cielo cubierto; conviene prever abrigo liviano.',
        'Overcast skies; consider a light jacket.'
      );
    case 45:
    case 48:
      return entry(
        code === 48 ? 'Niebla con escarcha' : 'Niebla',
        code === 48 ? 'Depositing rime fog' : 'Fog',
        'fog',
        'caution',
        'Visibilidad reducida en ruta; contemplar margen horario en salidas.',
        'Reduced road visibility; allow extra travel buffer.'
      );
    case 51:
    case 53:
    case 55:
      return entry(
        code === 55 ? 'Llovizna intensa' : code === 53 ? 'Llovizna moderada' : 'Llovizna leve',
        code === 55 ? 'Dense drizzle' : code === 53 ? 'Moderate drizzle' : 'Light drizzle',
        'drizzle',
        'caution',
        'Recomendar impermeable o paraguas compacto a los pasajeros.',
        'Advise passengers to pack a raincoat or umbrella.'
      );
    case 56:
    case 57:
      return entry(
        'Llovizna helada',
        'Freezing drizzle',
        'freezing-rain',
        'warning',
        'Riesgo de calzada resbaladiza; extremar precaución en traslados.',
        'Risk of icy roads; exercise caution on road transfers.'
      );
    case 61:
    case 63:
    case 65:
      return entry(
        code === 65 ? 'Lluvia fuerte' : code === 63 ? 'Lluvia moderada' : 'Lluvia débil',
        code === 65 ? 'Heavy rain' : code === 63 ? 'Moderate rain' : 'Slight rain',
        'rain',
        code === 65 ? 'warning' : 'caution',
        code === 65
          ? 'Lluvias intensas previstas; evaluar plan alternativo bajo techo.'
          : 'Prever calzado impermeable y actividades opcionales cubiertas.',
        code === 65
          ? 'Heavy rainfall expected; consider indoor backup activities.'
          : 'Recommend waterproof footwear and indoor options.'
      );
    case 66:
    case 67:
      return entry(
        'Lluvia helada',
        'Freezing rain',
        'freezing-rain',
        'warning',
        'Alerta por congelamiento en rutas y senderos.',
        'Alert for icing on highways and walkways.'
      );
    case 71:
    case 73:
    case 75:
    case 77:
      return entry(
        code === 75
          ? 'Nevada intensa'
          : code === 73
            ? 'Nevada moderada'
            : code === 77
              ? 'Granizo fino / nieve granulada'
              : 'Nevada leve',
        code === 75
          ? 'Heavy snowfall'
          : code === 73
            ? 'Moderate snowfall'
            : code === 77
              ? 'Snow grains'
              : 'Slight snowfall',
        'snow',
        code === 75 ? 'warning' : 'caution',
        'Verificar portación de cadenas y ropa térmica para el grupo.',
        'Verify snow chains and thermal clothing for the group.'
      );
    case 80:
    case 81:
    case 82:
      return entry(
        code === 82 ? 'Chaparrones intensos' : code === 81 ? 'Chaparrones moderados' : 'Chaparrones aislados',
        code === 82 ? 'Violent rain showers' : code === 81 ? 'Moderate rain showers' : 'Slight rain showers',
        'showers',
        code === 82 ? 'warning' : 'caution',
        'Lluvias intermitentes; conviene coordinar horarios flexibles en excursiones.',
        'Intermittent showers; keep excursion timings flexible.'
      );
    case 85:
    case 86:
      return entry(
        code === 86 ? 'Chaparrones de nieve intensos' : 'Chaparrones de nieve',
        code === 86 ? 'Heavy snow showers' : 'Slight snow showers',
        'snow',
        code === 86 ? 'warning' : 'caution',
        'Posible acumulación repentina en zonas de montaña.',
        'Possible sudden accumulation in mountain passes.'
      );
    case 95:
    case 96:
    case 99:
      return entry(
        code === 99
          ? 'Tormenta eléctrica con granizo fuerte'
          : code === 96
            ? 'Tormenta con posible granizo'
            : 'Tormenta eléctrica',
        code === 99
          ? 'Thunderstorm with heavy hail'
          : code === 96
            ? 'Thunderstorm with slight hail'
            : 'Thunderstorm',
        'thunderstorm',
        'warning',
        'Alerta meteorológica: evitar excursiones expuestas y monitorear rutas.',
        'Weather alert: avoid exposed excursions and monitor highway status.'
      );
    default:
      return entry(
        'Condición variable',
        'Variable conditions',
        'cloudy',
        'calm',
        'Seguir evolución horaria antes de la salida.',
        'Monitor hourly updates prior to departure.'
      );
  }
}

export function formatWindDirection(degrees: number, lang: 'es' | 'en' = 'es'): string {
  if (!Number.isFinite(degrees)) return '—';
  const normalized = ((degrees % 360) + 360) % 360;
  const directionsEs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const directionsEn = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(normalized / 45) % 8;
  return (lang === 'en' ? directionsEn : directionsEs)[idx];
}

export function evaluateUvRisk(
  uv: number,
  lang: 'es' | 'en' = 'es'
): { level: 'low' | 'moderate' | 'high' | 'very-high' | 'extreme'; label: string } {
  const isEn = lang === 'en';
  if (uv < 3) return { level: 'low', label: isEn ? 'Low' : 'Bajo' };
  if (uv < 6) return { level: 'moderate', label: isEn ? 'Moderate' : 'Moderado' };
  if (uv < 8) return { level: 'high', label: isEn ? 'High' : 'Alto' };
  if (uv < 11) return { level: 'very-high', label: isEn ? 'Very High' : 'Muy alto' };
  return { level: 'extreme', label: isEn ? 'Extreme' : 'Extremo' };
}

export function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0h 0m';
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export function summarize16DayForecast(daily: DailyForecastPoint[]): Forecast16DaySummary {
  if (!daily || daily.length === 0) {
    return {
      startDate: '',
      endDate: '',
      daysCount: 0,
      minTemp16d: 0,
      maxTemp16d: 0,
      avgTempMax: 0,
      avgTempMin: 0,
      totalPrecipitationMm: 0,
      rainyDaysCount: 0,
      maxWindKmh: 0,
      maxGustKmh: 0,
      maxUvIndex: 0,
      warmestDay: { date: '', tempMax: 0 },
      coldestDay: { date: '', tempMin: 0 },
      rainiestDay: { date: '', precipitationSum: 0, precipProbabilityMax: 0 },
    };
  }

  let minTemp16d = daily[0].tempMin;
  let maxTemp16d = daily[0].tempMax;
  let sumMax = 0;
  let sumMin = 0;
  let totalPrecipitationMm = 0;
  let rainyDaysCount = 0;
  let maxWindKmh = 0;
  let maxGustKmh = 0;
  let maxUvIndex = 0;

  let warmestDay = { date: daily[0].date, tempMax: daily[0].tempMax };
  let coldestDay = { date: daily[0].date, tempMin: daily[0].tempMin };
  let rainiestDay = {
    date: daily[0].date,
    precipitationSum: daily[0].precipitationSum,
    precipProbabilityMax: daily[0].precipProbabilityMax,
  };

  for (const d of daily) {
    sumMax += d.tempMax;
    sumMin += d.tempMin;
    totalPrecipitationMm += d.precipitationSum;

    if (d.precipitationSum >= 1 || d.precipProbabilityMax >= 45) {
      rainyDaysCount++;
    }
    if (d.tempMin < minTemp16d) {
      minTemp16d = d.tempMin;
      coldestDay = { date: d.date, tempMin: d.tempMin };
    }
    if (d.tempMax > maxTemp16d) {
      maxTemp16d = d.tempMax;
      warmestDay = { date: d.date, tempMax: d.tempMax };
    }
    if (d.windSpeedMax > maxWindKmh) maxWindKmh = d.windSpeedMax;
    if (d.windGustsMax > maxGustKmh) maxGustKmh = d.windGustsMax;
    if (d.uvIndexMax > maxUvIndex) maxUvIndex = d.uvIndexMax;

    if (
      d.precipitationSum > rainiestDay.precipitationSum ||
      (d.precipitationSum === rainiestDay.precipitationSum &&
        d.precipProbabilityMax > rainiestDay.precipProbabilityMax)
    ) {
      rainiestDay = {
        date: d.date,
        precipitationSum: d.precipitationSum,
        precipProbabilityMax: d.precipProbabilityMax,
      };
    }
  }

  return {
    startDate: daily[0].date,
    endDate: daily[daily.length - 1].date,
    daysCount: daily.length,
    minTemp16d: round1(minTemp16d),
    maxTemp16d: round1(maxTemp16d),
    avgTempMax: round1(sumMax / daily.length),
    avgTempMin: round1(sumMin / daily.length),
    totalPrecipitationMm: round1(totalPrecipitationMm),
    rainyDaysCount,
    maxWindKmh: round1(maxWindKmh),
    maxGustKmh: round1(maxGustKmh),
    maxUvIndex: round1(maxUvIndex),
    warmestDay: { date: warmestDay.date, tempMax: round1(warmestDay.tempMax) },
    coldestDay: { date: coldestDay.date, tempMin: round1(coldestDay.tempMin) },
    rainiestDay: {
      date: rainiestDay.date,
      precipitationSum: round1(rainiestDay.precipitationSum),
      precipProbabilityMax: round0(rainiestDay.precipProbabilityMax),
    },
  };
}

export function getHourlyForDate(hourly: HourlyForecastPoint[], dateKey: string): HourlyForecastPoint[] {
  if (!hourly || !dateKey) return [];
  return hourly.filter((h) => h.dateKey === dateKey);
}

export function parseOpenMeteoForecast(
  raw: any,
  location: WeatherLocation,
  fetchedAt = new Date().toISOString()
): OpenMeteoForecastResponse {
  const c = raw?.current || {};
  const d = raw?.daily || {};
  const h = raw?.hourly || {};

  const current: CurrentWeather = {
    time: String(c.time || fetchedAt),
    temperature: round1(c.temperature_2m),
    apparentTemperature: round1(c.apparent_temperature),
    humidity: round0(c.relative_humidity_2m),
    isDay: Number(c.is_day ?? 1) === 1,
    precipitation: round1(c.precipitation),
    rain: round1(c.rain),
    showers: round1(c.showers),
    snowfall: round1(c.snowfall),
    weatherCode: round0(c.weather_code),
    cloudCover: round0(c.cloud_cover),
    pressureMsl: round1(c.pressure_msl),
    surfacePressure: round1(c.surface_pressure),
    windSpeed: round1(c.wind_speed_10m),
    windDirection: round0(c.wind_direction_10m),
    windGusts: round1(c.wind_gusts_10m),
  };

  const dailyTimes: string[] = Array.isArray(d.time) ? d.time : [];
  const daily: DailyForecastPoint[] = dailyTimes.slice(0, 16).map((dateStr, i) => ({
    date: String(dateStr),
    weatherCode: round0(d.weather_code?.[i]),
    tempMax: round1(d.temperature_2m_max?.[i]),
    tempMin: round1(d.temperature_2m_min?.[i]),
    apparentTempMax: round1(d.apparent_temperature_max?.[i]),
    apparentTempMin: round1(d.apparent_temperature_min?.[i]),
    sunrise: String(d.sunrise?.[i] || ''),
    sunset: String(d.sunset?.[i] || ''),
    daylightDurationSec: round0(d.daylight_duration?.[i]),
    sunshineDurationSec: round0(d.sunshine_duration?.[i]),
    uvIndexMax: round1(d.uv_index_max?.[i]),
    precipitationSum: round1(d.precipitation_sum?.[i]),
    rainSum: round1(d.rain_sum?.[i]),
    showersSum: round1(d.showers_sum?.[i]),
    snowfallSum: round1(d.snowfall_sum?.[i]),
    precipitationHours: round1(d.precipitation_hours?.[i]),
    precipProbabilityMax: round0(d.precipitation_probability_max?.[i]),
    windSpeedMax: round1(d.wind_speed_10m_max?.[i]),
    windGustsMax: round1(d.wind_gusts_10m_max?.[i]),
    windDirectionDominant: round0(d.wind_direction_10m_dominant?.[i]),
    shortwaveRadiationSum: round1(d.shortwave_radiation_sum?.[i]),
  }));

  const hourlyTimes: string[] = Array.isArray(h.time) ? h.time : [];
  const hourly: HourlyForecastPoint[] = hourlyTimes.map((timeStr, i) => {
    const str = String(timeStr);
    const [dateKey, timePart] = str.split('T');
    const rawVis = h.visibility?.[i];
    const visibilityKm =
      rawVis !== null && rawVis !== undefined && Number.isFinite(Number(rawVis))
        ? round1(Number(rawVis) / 1000)
        : null;
    return {
      time: str,
      dateKey: dateKey || '',
      hourLabel: timePart ? timePart.slice(0, 5) : '',
      temperature: round1(h.temperature_2m?.[i]),
      apparentTemperature: round1(h.apparent_temperature?.[i]),
      humidity: round0(h.relative_humidity_2m?.[i]),
      precipProbability: round0(h.precipitation_probability?.[i]),
      precipitation: round1(h.precipitation?.[i]),
      weatherCode: round0(h.weather_code?.[i]),
      windSpeed: round1(h.wind_speed_10m?.[i]),
      uvIndex: round1(h.uv_index?.[i]),
      visibilityKm,
      cloudCover: round0(h.cloud_cover?.[i]),
      isDay: Number(h.is_day?.[i] ?? 1) === 1,
    };
  });

  const elevation = round0(raw?.elevation ?? location.elevation ?? 0);
  const timezone = String(raw?.timezone || location.timezone || 'UTC');

  return {
    location: {
      ...location,
      elevation,
      timezone,
    },
    fetchedAt,
    timezone,
    timezoneAbbreviation: String(raw?.timezone_abbreviation || ''),
    elevation,
    current,
    daily,
    hourly,
    summary16d: summarize16DayForecast(daily),
  };
}

export function buildWeatherLogEntry(
  forecast: OpenMeteoForecastResponse,
  options?: {
    linkedTourId?: string;
    linkedTourName?: string;
    note?: string;
  }
): WeatherLogEntry {
  const cleanNote = options?.note?.trim().slice(0, 400) || undefined;
  return {
    id: `wlog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    savedAt: new Date().toISOString(),
    location: {
      name: forecast.location.name.trim().slice(0, 120),
      admin1: forecast.location.admin1?.trim().slice(0, 120),
      country: forecast.location.country.trim().slice(0, 100),
      countryCode: forecast.location.countryCode?.trim().slice(0, 8),
      latitude: Number(forecast.location.latitude.toFixed(5)),
      longitude: Number(forecast.location.longitude.toFixed(5)),
      elevation: forecast.elevation,
      timezone: forecast.timezone,
    },
    linkedTourId: options?.linkedTourId || undefined,
    linkedTourName: options?.linkedTourName?.trim().slice(0, 160) || undefined,
    note: cleanNote,
    currentSnapshot: { ...forecast.current },
    summary16d: { ...forecast.summary16d },
    dailyPreview: forecast.daily.slice(0, 16).map((d) => ({
      date: d.date,
      weatherCode: d.weatherCode,
      tempMax: d.tempMax,
      tempMin: d.tempMin,
      precipProbMax: d.precipProbabilityMax,
      precipSum: d.precipitationSum,
      windMax: d.windSpeedMax,
      uvMax: d.uvIndexMax,
    })),
  };
}

export function sanitizeRegistryEntries(entries: WeatherLogEntry[], maxEntries = 80): WeatherLogEntry[] {
  if (!Array.isArray(entries)) return [];
  return [...entries]
    .filter((item) => item && typeof item.id === 'string' && item.location?.name)
    .sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
    .slice(0, maxEntries);
}

export function buildOpenMeteoForecastUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    latitude: String(Number(latitude.toFixed(5))),
    longitude: String(Number(longitude.toFixed(5))),
    forecast_days: '16',
    timezone: 'auto',
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'is_day',
      'precipitation',
      'rain',
      'showers',
      'snowfall',
      'weather_code',
      'cloud_cover',
      'pressure_msl',
      'surface_pressure',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
    ].join(','),
    hourly: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'wind_speed_10m',
      'uv_index',
      'visibility',
      'cloud_cover',
      'is_day',
    ].join(','),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'apparent_temperature_max',
      'apparent_temperature_min',
      'sunrise',
      'sunset',
      'daylight_duration',
      'sunshine_duration',
      'uv_index_max',
      'precipitation_sum',
      'rain_sum',
      'showers_sum',
      'snowfall_sum',
      'precipitation_hours',
      'precipitation_probability_max',
      'wind_speed_10m_max',
      'wind_gusts_10m_max',
      'wind_direction_10m_dominant',
      'shortwave_radiation_sum',
    ].join(','),
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

export async function searchWeatherLocations(
  query: string,
  lang: 'es' | 'en' = 'es'
): Promise<WeatherLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    q: trimmed,
    lang,
  });

  const res = await fetch(`/api/weather/geocode?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Geocode request failed (${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetch16DayWeather(
  location: WeatherLocation
): Promise<OpenMeteoForecastResponse> {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
  });
  const res = await fetch(`/api/weather/forecast?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Forecast request failed (${res.status})`);
  }
  const raw = await res.json();
  return parseOpenMeteoForecast(raw, location);
}

const WEATHER_REGISTRY_DOC_ID = 'weather_registry';
const LOCAL_REGISTRY_BACKUP_KEY = 'ytl_weather_registry_backup';

export async function loadWeatherRegistry(): Promise<WeatherLogEntry[]> {
  try {
    const doc = await getDocumentById<WeatherRegistryDoc>('settings', WEATHER_REGISTRY_DOC_ID);
    if (doc && Array.isArray(doc.entries)) {
      const cleaned = sanitizeRegistryEntries(doc.entries);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(LOCAL_REGISTRY_BACKUP_KEY, JSON.stringify(cleaned));
        } catch {}
      }
      return cleaned;
    }
  } catch (err) {
    console.warn('[WeatherRegistry] Firestore read fallback:', err);
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_REGISTRY_BACKUP_KEY);
      if (raw) {
        return sanitizeRegistryEntries(JSON.parse(raw));
      }
    } catch {}
  }

  return [];
}

export async function saveWeatherRegistry(entries: WeatherLogEntry[]): Promise<WeatherLogEntry[]> {
  const cleaned = sanitizeRegistryEntries(entries);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_REGISTRY_BACKUP_KEY, JSON.stringify(cleaned));
    } catch {}
  }

  const payload: WeatherRegistryDoc = {
    entries: cleaned,
    updatedAt: new Date().toISOString(),
  };

  await saveDocument('settings', payload, WEATHER_REGISTRY_DOC_ID);
  return cleaned;
}

export function exportWeatherRegistryCsv(entries: WeatherLogEntry[], lang: 'es' | 'en' = 'es'): string {
  const headers =
    lang === 'en'
      ? [
          'Saved At',
          'Location',
          'Region',
          'Country',
          'Lat',
          'Lon',
          'Linked Trip',
          'Current Temp (°C)',
          'Condition',
          '16d Min (°C)',
          '16d Max (°C)',
          '16d Rain (mm)',
          'Rainy Days',
          'Max Wind (km/h)',
          'Max UV',
          'Note',
        ]
      : [
          'Fecha Registro',
          'Ubicación',
          'Provincia/Región',
          'País',
          'Latitud',
          'Longitud',
          'Viaje Asociado',
          'Temp. Actual (°C)',
          'Condición',
          'Mín. 16d (°C)',
          'Máx. 16d (°C)',
          'Lluvia 16d (mm)',
          'Días con Lluvia',
          'Viento Máx. (km/h)',
          'UV Máx.',
          'Observación',
        ];

  const escapeCsv = (val: unknown) => {
    let str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = entries.map((e) => {
    const cond = interpretWmoCode(e.currentSnapshot.weatherCode, lang).label;
    return [
      e.savedAt,
      e.location.name,
      e.location.admin1 || '',
      e.location.country,
      e.location.latitude,
      e.location.longitude,
      e.linkedTourName || '',
      e.currentSnapshot.temperature,
      cond,
      e.summary16d.minTemp16d,
      e.summary16d.maxTemp16d,
      e.summary16d.totalPrecipitationMm,
      e.summary16d.rainyDaysCount,
      e.summary16d.maxWindKmh,
      e.summary16d.maxUvIndex,
      e.note || '',
    ].map(escapeCsv);
  });

  return [headers.map(escapeCsv).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
