"use client"

import { useState, useEffect, useCallback, useRef } from "react";
import type { GeoSettings, GeneralSettings, Passenger } from "@/lib/types";
import { getDocumentById, savePassenger } from "@/lib/firestore-services";
import { getPublicCatalog, isPublicCatalogConfigured } from "@/lib/public-catalog-client";
import { useAuth } from "@/components/auth/auth-provider";

export type GeoAccessStatus = "loading" | "allowed" | "denied" | "prompting" | "checking";

const getDistanceInKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const normalizeName = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// Coordenadas (lat, lon) de localidades normalizadas (sin tildes) para cálculo exacto de distancia al centro configurado en Admin
const CITY_COORDINATES: Record<string, [number, number]> = {
  // Santa Fe - Cordón Industrial, Gran Rosario y alrededores
  "capitan bermudez": [-32.8228, -60.7186],
  "san lorenzo": [-32.7478, -60.7364],
  "granadero baigorria": [-32.8569, -60.7081],
  "fray luis beltran": [-32.7897, -60.7289],
  "puerto general san martin": [-32.7161, -60.7356],
  "rosario": [-32.9442, -60.6505],
  "ricardone": [-32.7711, -60.7931],
  "timbues": [-32.6581, -60.7786],
  "villa gobernador galvez": [-33.0289, -60.6386],
  "roldan": [-32.8986, -60.9069],
  "funes": [-32.9158, -60.8100],
  "perez": [-32.9983, -60.7797],
  "arroyo seco": [-33.1547, -60.5086],
  "villa constitucion": [-33.2278, -60.3297],
  "carcarana": [-32.8567, -61.1533],
  "canada de gomez": [-32.8164, -61.3949],
  "casilda": [-33.0442, -61.1681],
  "oliveros": [-32.5744, -60.8492],
  "maciel": [-32.4572, -60.8878],
  "coronda": [-31.9725, -60.9197],
  "santo tome": [-31.6628, -60.7653],
  "santa fe": [-31.6107, -60.6973],
  "venado tuerto": [-33.7456, -61.9689],
  "rafaela": [-31.2503, -61.4867],
  "sunchales": [-30.9444, -61.5614],
  "reconquista": [-29.1500, -59.6500],
  "vera": [-29.4592, -60.2125],
  // Entre Ríos
  "parana": [-31.7320, -60.5238],
  "victoria": [-32.6186, -60.1547],
  "diamante": [-32.0667, -60.6383],
  "gualeguay": [-33.1419, -59.3097],
  "gualeguaychu": [-33.0094, -58.5172],
  "concepcion del uruguay": [-32.4825, -58.2372],
  "colon": [-32.2239, -58.1414],
  "concordia": [-31.3930, -58.0209],
  "villaguay": [-31.8653, -59.0269],
  "la paz": [-30.7417, -59.6417],
  "federacion": [-30.9869, -57.9206],
  "chajari": [-30.7519, -57.9844],
  // Buenos Aires Norte y principales
  "san nicolas de los arroyos": [-33.3358, -60.2252],
  "pergamino": [-33.8899, -60.5736],
  "zarate": [-34.0981, -59.0286],
  "campana": [-34.1687, -58.9591],
  "escobar": [-34.3491, -58.7931],
  "pilar": [-34.4587, -58.9142],
  "tigre": [-34.4260, -58.5796],
  "san isidro": [-34.4721, -58.5278],
  "vicente lopez": [-34.5265, -58.4775],
  "la plata": [-34.9205, -57.9536],
  "mar del plata": [-38.0055, -57.5426],
  "bahia blanca": [-38.7183, -62.2663],
  // Córdoba y otras capitales
  "cordoba": [-31.4201, -64.1888],
  "villa carlos paz": [-31.4241, -64.4978],
  "villa maria": [-32.4075, -63.2402],
  "rio cuarto": [-33.1232, -64.3493],
  "san francisco": [-31.4280, -62.0827],
  "marcos juarez": [-32.6978, -62.1067],
};

const evaluateCityAgainstGeoSettings = async (
  province: string,
  city: string,
  geo: GeoSettings | null
): Promise<boolean> => {
  if (!geo || typeof geo.latitude !== "number" || typeof geo.longitude !== "number") {
    return true;
  }

  const radius = Number(geo.radiusKm) > 0 ? Number(geo.radiusKm) : 100;
  const normalizedCity = normalizeName(city);

  const coords = CITY_COORDINATES[normalizedCity];
  if (coords) {
    const distance = getDistanceInKm(coords[0], coords[1], Number(geo.latitude), Number(geo.longitude));
    return distance <= radius;
  }

  // Fallback: consultar geocodificación de Nominatim si la localidad no está en el diccionario local
  try {
    const query = encodeURIComponent(`${city}, ${province}, Argentina`);
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${query}&limit=1`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0].lat && data[0].lon) {
        const lat = parseFloat(data[0].lat);
        const lon = parseFloat(data[0].lon);
        const distance = getDistanceInKm(lat, lon, Number(geo.latitude), Number(geo.longitude));
        return distance <= radius;
      }
    }
  } catch {
    // Ignore network error on fallback geocoding
  }

  return false;
};

export const useGeoAccess = () => {
  const [status, setStatus] = useState<GeoAccessStatus>("loading");
  const [mainWhatsappNumber, setMainWhatsappNumber] = useState<string | undefined>();
  const [geoSettings, setGeoSettings] = useState<GeoSettings | null>(null);
  const [manualLocation, setManualLocation] = useState<{ province: string; city: string } | null>(null);
  const { user, loading: authLoading } = useAuth();
  const hasCheckedRef = useRef(false);

  useEffect(() => {
    if (authLoading) return;
    if (hasCheckedRef.current) return;
    
    const checkAccess = async () => {
      hasCheckedRef.current = true;

      if (typeof window !== 'undefined' && !window.navigator.onLine) {
        const cachedStatus = localStorage.getItem('ytl_geo_status');
        setStatus(cachedStatus === 'denied' ? 'denied' : 'allowed');
        return;
      }
      
      try {
        let general: GeneralSettings | null = null;
        let geo: GeoSettings | null = null;
        if (isPublicCatalogConfigured()) {
          const catalog = await getPublicCatalog();
          general = catalog?.settings?.general ?? null;
          geo = catalog?.settings?.geo ?? null;
        } else {
          const [g1, g2] = await Promise.all([
            getDocumentById<GeneralSettings>('settings', 'general'),
            getDocumentById<GeoSettings>('settings', 'geo')
          ]);
          general = g1;
          geo = g2;
        }
        
        if (general) setMainWhatsappNumber(general.mainWhatsappNumber);
        if (geo) setGeoSettings(geo);
        
        if (!geo) {
          localStorage.setItem('ytl_geo_status', 'allowed');
          setStatus("allowed");
          return;
        }
        
        const userAsPassenger = user as Passenger | undefined;
        if (userAsPassenger?.province && userAsPassenger?.city) {
          const isAllowed = await evaluateCityAgainstGeoSettings(
            userAsPassenger.province,
            userAsPassenger.city,
            geo
          );
          setManualLocation({ province: userAsPassenger.province, city: userAsPassenger.city });
          const nextStatus = isAllowed ? "allowed" : "denied";
          localStorage.setItem('ytl_geo_status', nextStatus);
          setStatus(nextStatus);
          return;
        }

        // Si en esta sesión ya se había verificado manualmente una localidad, re-evaluarla contra la configuración actual de geo
        if (typeof window !== 'undefined') {
          const savedManual = localStorage.getItem('ytl_geo_manual_location');
          if (savedManual) {
            try {
              const parsed = JSON.parse(savedManual);
              if (parsed?.province && parsed?.city) {
                setManualLocation({ province: parsed.province, city: parsed.city });
                const isAllowed = await evaluateCityAgainstGeoSettings(parsed.province, parsed.city, geo);
                const nextStatus = isAllowed ? "allowed" : "denied";
                localStorage.setItem('ytl_geo_status', nextStatus);
                setStatus(nextStatus);
                return;
              }
            } catch {}
          }
          if (localStorage.getItem('ytl_geo_status') === 'allowed') {
            setStatus("allowed");
            return;
          }
        }
        
        setStatus("prompting");
      } catch (error) {
        console.error("Error checking geo access:", error);
        setStatus("allowed");
      }
    };
    
    checkAccess();
  }, [authLoading, user]);

  const checkBrowserPermission = useCallback(async () => {
    if (typeof window !== 'undefined' && !window.navigator.onLine) {
      setStatus("allowed");
      return;
    }

    let settings = geoSettings;
    if (!settings) {
      try {
        if (isPublicCatalogConfigured()) {
          const catalog = await getPublicCatalog();
          settings = catalog?.settings?.geo ?? null;
        } else {
          settings = await getDocumentById<GeoSettings>('settings', 'geo');
        }
        if (settings) setGeoSettings(settings);
      } catch {
        setStatus("allowed");
        return;
      }
    }
    
    if (!settings) {
      setStatus("allowed");
      return;
    }
    
    setStatus("checking");
    
    if (typeof navigator !== 'undefined' && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const distance = getDistanceInKm(
            position.coords.latitude,
            position.coords.longitude,
            Number(settings!.latitude),
            Number(settings!.longitude)
          );
          const radius = Number(settings!.radiusKm) > 0 ? Number(settings!.radiusKm) : 100;
          const nextStatus = distance <= radius ? "allowed" : "denied";
          localStorage.setItem('ytl_geo_status', nextStatus);
          setStatus(nextStatus);
        },
        () => {
          setStatus("prompting"); 
        }
      );
    } else {
      setStatus("prompting"); 
    }
  }, [geoSettings]);

  const checkManualLocation = useCallback(async (province: string, city: string) => {
    setStatus("checking");
    setManualLocation({ province, city });
    if (typeof window !== 'undefined') {
      localStorage.setItem('ytl_geo_manual_location', JSON.stringify({ province, city }));
    }

    let settings = geoSettings;
    if (!settings) {
      try {
        if (isPublicCatalogConfigured()) {
          const catalog = await getPublicCatalog();
          settings = catalog?.settings?.geo ?? null;
        } else {
          settings = await getDocumentById<GeoSettings>('settings', 'geo');
        }
        if (settings) setGeoSettings(settings);
      } catch {}
    }

    const isAllowed = await evaluateCityAgainstGeoSettings(province, city, settings);
    
    if (user?.id) {
        try {
            await savePassenger({ province, city }, user.id);
        } catch (error) {
            console.error("Failed to save user location:", error);
        }
    }
    
    const nextStatus = isAllowed ? "allowed" : "denied";
    localStorage.setItem('ytl_geo_status', nextStatus);
    setStatus(nextStatus);
  }, [user, geoSettings]);

  const resetLocation = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('ytl_geo_status');
      localStorage.removeItem('ytl_geo_manual_location');
    }
    setStatus("prompting");
  }, []);

  return { status, mainWhatsappNumber, manualLocation, checkBrowserPermission, checkManualLocation, resetLocation };
};
