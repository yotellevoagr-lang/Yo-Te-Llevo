"use client";

import { useEffect, useState } from "react";
import type { GeneralSettings } from "./types";
import { getDocumentById } from "./firestore-services";
import { getPublicCatalog, isPublicCatalogConfigured } from "./public-catalog-client";

export type DevLabFlagKey =
  | "realtimeSeatSelection"
  | "onlinePaymentGateway"
  | "coordinatorCheckinLink"
  | "proTripManifest"
  | "compactAdminDensity"
  | "passenger360Drawer"
  | "groupedAdminSections";

export type DevSystemModuleKey =
  | "showCommunity"
  | "showBenefits"
  | "showBilling";

export type GraduatableFlagKey = DevLabFlagKey | DevSystemModuleKey;

export interface DevLabFlagMeta {
  key: DevLabFlagKey;
  title: string;
  shortLabel: string;
  description: string;
  whereItApplies: string;
  category: "clientes" | "operacion" | "panel";
  confirmWord: string;
}

export interface DevSystemModuleMeta {
  key: DevSystemModuleKey;
  title: string;
  shortLabel: string;
  description: string;
  confirmWord: string;
}

export const DEV_SYSTEM_MODULES: DevSystemModuleMeta[] = [
  {
    key: "showCommunity",
    title: "Comunidad",
    shortLabel: "Comunidad",
    description: "Feed de publicaciones, reacciones y comentarios",
    confirmWord: "FIJAR",
  },
  {
    key: "showBenefits",
    title: "Beneficios",
    shortLabel: "Beneficios",
    description: "Cupones y descuentos para clientes",
    confirmWord: "FIJAR",
  },
  {
    key: "showBilling",
    title: "Facturación ARCA",
    shortLabel: "Facturación ARCA",
    description: "Módulo de facturación electrónica",
    confirmWord: "FIJAR",
  },
];

export const DEV_LAB_FLAGS: DevLabFlagMeta[] = [
  {
    key: "realtimeSeatSelection",
    title: "Asientos en tiempo real y selección de butaca",
    shortLabel: "Butacas en vivo",
    description:
      "Muestra disponibilidad real y urgencia en tarjetas de viajes, y permite habilitar por viaje que el cliente elija sus butacas al reservar.",
    whereItApplies: "Viajes públicos, Formulario de Viajes y Reserva (/booking)",
    category: "clientes",
    confirmWord: "FIJAR",
  },
  {
    key: "onlinePaymentGateway",
    title: "Pasarela de pago online por viaje",
    shortLabel: "Pago online",
    description:
      "Habilita por viaje el pago online directo (Mercado Pago / enlace de cobro) al lado del flujo habitual de WhatsApp, sin reemplazarlo.",
    whereItApplies: "Formulario de Viajes y Checkout de Reserva (/booking)",
    category: "clientes",
    confirmWord: "FIJAR",
  },
  {
    key: "coordinatorCheckinLink",
    title: "Check-in QR temporal para coordinador sin cuenta",
    shortLabel: "Link coordinador QR",
    description:
      "Genera un enlace temporal exclusivo por viaje para que el coordinador controle Ida, Vuelta y paradas con escáner QR sin tener cuenta.",
    whereItApplies: "Boletos y Embarque + página móvil /coordinator/checkin/[token]",
    category: "operacion",
    confirmWord: "FIJAR",
  },
  {
    key: "proTripManifest",
    title: "Planillas profesionales Chofer y Coordinador (PDF/Excel)",
    shortLabel: "Planillas Pro",
    description:
      "Agrega plantillas listas para imprimir y Excel dedicadas para Chofer (resumen por parada + casillas Ida/Vuelta) y Coordinador (habitaciones, pensiones, notas médicas y emergencia).",
    whereItApplies: "Exportar Datos del Dashboard y Boletos / Manifiesto",
    category: "operacion",
    confirmWord: "FIJAR",
  },
  {
    key: "compactAdminDensity",
    title: "Vista compacta / tabla rápida alternable",
    shortLabel: "Tabla compacta",
    description:
      "Agrega un selector en Reservas para alternar entre las tarjetas actuales y una tabla densa con expansión rápida por fila.",
    whereItApplies: "Panel de Reservas (/admin/dashboard/reservations)",
    category: "panel",
    confirmWord: "FIJAR",
  },
  {
    key: "passenger360Drawer",
    title: "Vista unificada de pasajero (Ficha 360°)",
    shortLabel: "Ficha 360°",
    description:
      "Panel lateral deslizable con perfil completo, historial de viajes y pagos, alertas médicas/preferencias y acceso rápido al grupo familiar.",
    whereItApplies: "Pasajeros y Reservas",
    category: "panel",
    confirmWord: "FIJAR",
  },
  {
    key: "groupedAdminSections",
    title: "Agrupar secciones del menú en centros con pestañas",
    shortLabel: "Secciones agrupadas",
    description:
      "Oculta las secciones secundarias dentro de 3 centros unificados (Finanzas, Marketing y Mensajería) con barra superior de pestañas. Apagado muestra todas las secciones desplegadas en el menú lateral como antes.",
    whereItApplies: "Menú lateral y barra superior del Panel de Administración",
    category: "panel",
    confirmWord: "FIJAR",
  },
];

export type ResolvedDevFeatureFlags = Record<DevLabFlagKey, boolean>;

export const DEFAULT_RESOLVED_DEV_FLAGS: ResolvedDevFeatureFlags = {
  realtimeSeatSelection: false,
  onlinePaymentGateway: false,
  coordinatorCheckinLink: false,
  proTripManifest: false,
  compactAdminDensity: false,
  passenger360Drawer: false,
  groupedAdminSections: false,
};

export type DevFeaturesConfig = NonNullable<GeneralSettings["devFeatures"]>;

/**
 * Pure resolver: every lab flag defaults to OFF unless explicitly enabled
 * OR permanently graduated (switch removed).
 */
export function resolveFeatureFlags(
  devFeatures?: DevFeaturesConfig | null
): ResolvedDevFeatureFlags {
  const graduated = new Set<string>(
    Array.isArray(devFeatures?.graduatedFlags) ? devFeatures!.graduatedFlags : []
  );

  return {
    realtimeSeatSelection:
      graduated.has("realtimeSeatSelection") || Boolean(devFeatures?.realtimeSeatSelection),
    onlinePaymentGateway:
      graduated.has("onlinePaymentGateway") || Boolean(devFeatures?.onlinePaymentGateway),
    coordinatorCheckinLink:
      graduated.has("coordinatorCheckinLink") || Boolean(devFeatures?.coordinatorCheckinLink),
    proTripManifest:
      graduated.has("proTripManifest") || Boolean(devFeatures?.proTripManifest),
    compactAdminDensity:
      graduated.has("compactAdminDensity") || Boolean(devFeatures?.compactAdminDensity),
    passenger360Drawer:
      graduated.has("passenger360Drawer") || Boolean(devFeatures?.passenger360Drawer),
    groupedAdminSections:
      graduated.has("groupedAdminSections") || Boolean(devFeatures?.groupedAdminSections),
  };
}

export function isFlagGraduated(
  devFeatures: DevFeaturesConfig | null | undefined,
  flagKey: GraduatableFlagKey
): boolean {
  return Array.isArray(devFeatures?.graduatedFlags)
    ? devFeatures!.graduatedFlags.includes(flagKey)
    : false;
}

export interface GraduateResult {
  ok: boolean;
  error?: string;
  nextDevFeatures?: DevFeaturesConfig;
}

/**
 * Permanently locks a feature flag or system module ON and removes its toggle switch
 * once the programmer enters the exact confirmation word.
 */
export function graduateFeatureFlag(
  current: DevFeaturesConfig | null | undefined,
  flagKey: GraduatableFlagKey,
  typedWord: string
): GraduateResult {
  const meta =
    DEV_LAB_FLAGS.find((f) => f.key === flagKey) ||
    DEV_SYSTEM_MODULES.find((m) => m.key === flagKey);
  if (!meta) {
    return { ok: false, error: "Función desconocida." };
  }

  const normalized = (typedWord || "").trim().toUpperCase();
  if (normalized !== meta.confirmWord) {
    return {
      ok: false,
      error: `Debés escribir exactamente "${meta.confirmWord}" para confirmar.`,
    };
  }

  const base: DevFeaturesConfig = { ...(current || {}) };
  const prevGraduated = Array.isArray(base.graduatedFlags) ? base.graduatedFlags : [];
  const nextGraduated = prevGraduated.includes(flagKey)
    ? prevGraduated
    : [...prevGraduated, flagKey];

  const nextDevFeatures: DevFeaturesConfig = {
    ...base,
    [flagKey]: true,
    graduatedFlags: nextGraduated,
  };

  return { ok: true, nextDevFeatures };
}

function readCachedDevFeatures(): DevFeaturesConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("ytl_general_settings");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeneralSettings;
    return parsed?.devFeatures || null;
  } catch {
    return null;
  }
}

/**
 * Zero-extra-read React hook for consuming dev lab feature flags anywhere in the app.
 * Reads from cached settings/general immediately and stays in sync via the `storage` event.
 */
export function useDevFeatureFlags(): {
  flags: ResolvedDevFeatureFlags;
  loaded: boolean;
} {
  const [flags, setFlags] = useState<ResolvedDevFeatureFlags>(() =>
    resolveFeatureFlags(readCachedDevFeatures())
  );
  const [loaded, setLoaded] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    const syncFromLocal = () => {
      if (!active) return;
      const cached = readCachedDevFeatures();
      if (cached) {
        setFlags(resolveFeatureFlags(cached));
      }
    };

    const hydrate = async () => {
      try {
        const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
        const isStaffRoute =
          pathname.startsWith("/admin") ||
          pathname.startsWith("/employee") ||
          pathname.startsWith("/dev");

        let settings: GeneralSettings | null = null;
        if (!isStaffRoute && isPublicCatalogConfigured()) {
          const catalog = await getPublicCatalog();
          settings = catalog?.settings?.general ?? null;
        } else {
          settings = await getDocumentById<GeneralSettings>("settings", "general");
        }
        if (!active) return;
        setFlags(resolveFeatureFlags(settings?.devFeatures));
      } catch {
        syncFromLocal();
      } finally {
        if (active) setLoaded(true);
      }
    };

    hydrate();
    window.addEventListener("storage", syncFromLocal);
    return () => {
      active = false;
      window.removeEventListener("storage", syncFromLocal);
    };
  }, []);

  return { flags, loaded };
}
