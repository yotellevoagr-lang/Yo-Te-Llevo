import test from 'node:test';
import assert from 'node:assert/strict';
import {
  interpretWmoCode,
  formatWindDirection,
  evaluateUvRisk,
  formatDurationSeconds,
  parseOpenMeteoForecast,
  getHourlyForDate,
  buildWeatherLogEntry,
  sanitizeRegistryEntries,
  exportWeatherRegistryCsv,
  buildOpenMeteoForecastUrl,
  POPULAR_TRAVEL_LOCATIONS,
} from './weather-service';

test('interpretWmoCode handles clear, rain, snow, storm, and unknown codes in ES and EN', () => {
  const clearEs = interpretWmoCode(0, 'es');
  assert.equal(clearEs.icon, 'sun');
  assert.equal(clearEs.severity, 'calm');
  assert.match(clearEs.label, /despejado/i);

  const stormEn = interpretWmoCode(99, 'en');
  assert.equal(stormEn.icon, 'thunderstorm');
  assert.equal(stormEn.severity, 'warning');
  assert.match(stormEn.label, /hail/i);

  const snowEs = interpretWmoCode(75, 'es');
  assert.equal(snowEs.icon, 'snow');
  assert.equal(snowEs.severity, 'warning');

  const fallback = interpretWmoCode(999, 'es');
  assert.equal(fallback.icon, 'cloudy');
});

test('formatWindDirection maps compass bearings accurately with wraparound', () => {
  assert.equal(formatWindDirection(0, 'es'), 'N');
  assert.equal(formatWindDirection(90, 'es'), 'E');
  assert.equal(formatWindDirection(225, 'es'), 'SO');
  assert.equal(formatWindDirection(225, 'en'), 'SW');
  assert.equal(formatWindDirection(315, 'es'), 'NO');
  assert.equal(formatWindDirection(360, 'es'), 'N');
  assert.equal(formatWindDirection(-45, 'en'), 'NW');
});

test('evaluateUvRisk and formatDurationSeconds compute accurate metrics', () => {
  assert.equal(evaluateUvRisk(1.5, 'es').level, 'low');
  assert.equal(evaluateUvRisk(4.2, 'es').level, 'moderate');
  assert.equal(evaluateUvRisk(7.1, 'es').level, 'high');
  assert.equal(evaluateUvRisk(9.5, 'en').level, 'very-high');
  assert.equal(evaluateUvRisk(12, 'es').level, 'extreme');
  assert.equal(formatDurationSeconds(51720), '14h 22m');
  assert.equal(formatDurationSeconds(0), '0h 0m');
});

test('parseOpenMeteoForecast parses full 16-day forecast, summary KPIs, hourly slices, and registry entries', () => {
  const dates = Array.from({ length: 16 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    return `2026-12-${day}`;
  });

  const mockRaw = {
    elevation: 893.4,
    timezone: 'America/Argentina/Salta',
    timezone_abbreviation: 'GMT-3',
    current: {
      time: '2026-12-01T14:00',
      temperature_2m: 18.44,
      apparent_temperature: 17.12,
      relative_humidity_2m: 54,
      is_day: 1,
      precipitation: 0,
      rain: 0,
      showers: 0,
      snowfall: 0,
      weather_code: 2,
      cloud_cover: 35,
      pressure_msl: 1016.2,
      surface_pressure: 918.5,
      wind_speed_10m: 22.6,
      wind_direction_10m: 270,
      wind_gusts_10m: 38.4,
    },
    daily: {
      time: dates,
      weather_code: dates.map((_, i) => (i === 5 ? 65 : 1)),
      temperature_2m_max: dates.map((_, i) => 15 + i),
      temperature_2m_min: dates.map((_, i) => 3 + (i % 4)),
      apparent_temperature_max: dates.map((_, i) => 14 + i),
      apparent_temperature_min: dates.map((_, i) => 1 + (i % 4)),
      sunrise: dates.map((d) => `${d}T06:05`),
      sunset: dates.map((d) => `${d}T21:15`),
      daylight_duration: dates.map(() => 54600),
      sunshine_duration: dates.map(() => 42000),
      uv_index_max: dates.map((_, i) => (i === 10 ? 10.4 : 6.2)),
      precipitation_sum: dates.map((_, i) => (i === 5 ? 24.5 : 0)),
      rain_sum: dates.map((_, i) => (i === 5 ? 24.5 : 0)),
      showers_sum: dates.map(() => 0),
      snowfall_sum: dates.map(() => 0),
      precipitation_hours: dates.map((_, i) => (i === 5 ? 8 : 0)),
      precipitation_probability_max: dates.map((_, i) => (i === 5 ? 90 : 10)),
      wind_speed_10m_max: dates.map((_, i) => (i === 5 ? 45.2 : 18.0)),
      wind_gusts_10m_max: dates.map((_, i) => (i === 5 ? 68.7 : 28.0)),
      wind_direction_10m_dominant: dates.map(() => 270),
      shortwave_radiation_sum: dates.map(() => 23.4),
    },
    hourly: {
      time: ['2026-12-01T12:00', '2026-12-01T13:00', '2026-12-02T09:00'],
      temperature_2m: [17.1, 18.5, 11.2],
      apparent_temperature: [16.0, 17.2, 10.0],
      relative_humidity_2m: [55, 52, 68],
      precipitation_probability: [10, 15, 25],
      precipitation: [0, 0, 0.2],
      weather_code: [1, 2, 3],
      wind_speed_10m: [20, 22, 14],
      uv_index: [7.2, 8.1, 3.4],
      visibility: [24000, 24000, 15000],
      cloud_cover: [25, 40, 75],
      is_day: [1, 1, 1],
    },
  };

  const bariloche = POPULAR_TRAVEL_LOCATIONS[1];
  const parsed = parseOpenMeteoForecast(mockRaw, bariloche, '2026-12-01T14:00:00.000Z');

  assert.equal(parsed.daily.length, 16);
  assert.equal(parsed.summary16d.daysCount, 16);
  assert.equal(parsed.summary16d.maxTemp16d, 30);
  assert.equal(parsed.summary16d.minTemp16d, 3);
  assert.equal(parsed.summary16d.rainyDaysCount, 1);
  assert.equal(parsed.summary16d.totalPrecipitationMm, 24.5);
  assert.equal(parsed.summary16d.rainiestDay.date, '2026-12-06');
  assert.equal(parsed.summary16d.maxUvIndex, 10.4);
  assert.equal(parsed.summary16d.maxGustKmh, 68.7);

  const day1Hours = getHourlyForDate(parsed.hourly, '2026-12-01');
  assert.equal(day1Hours.length, 2);
  assert.equal(day1Hours[0].visibilityKm, 24);

  const entry = buildWeatherLogEntry(parsed, {
    linkedTourId: 'tour_bariloche',
    linkedTourName: 'Bariloche Aventura',
    note: 'Revisar viento el día 6',
  });
  assert.equal(entry.dailyPreview.length, 16);
  assert.equal(entry.linkedTourName, 'Bariloche Aventura');

  const sanitized = sanitizeRegistryEntries([entry], 10);
  assert.equal(sanitized.length, 1);

  const csv = exportWeatherRegistryCsv(sanitized, 'es');
  assert.match(csv, /San Carlos de Bariloche/);
  assert.match(csv, /Bariloche Aventura/);

  const url = buildOpenMeteoForecastUrl(-41.14557, -71.30822);
  assert.match(url, /forecast_days=16/);
  assert.match(url, /api\.open-meteo\.com\/v1\/forecast/);
});
