import type {
  Employee,
  EmployeeAccessLevel,
  EmployeeTierPermissions,
  EmployeeTierPermissionsConfig,
  GeneralSettings,
  Tour,
} from "./types";

export const DEFAULT_EMPLOYEE_TIER_PERMISSIONS: {
  common: EmployeeTierPermissions;
  total: EmployeeTierPermissions;
} = {
  common: {
    canEditTripPrices: false,
    canEditTripCosts: false,
    canEditTripVisibility: false,
    canEditTripTransport: true,
    canEditTripGallery: true,
    canEditTripTicketInfo: true,
    canEditTripOnlineBooking: false,
    canDeleteTrips: false,
    canEditGlobalTripTexts: false,
  },
  total: {
    canEditTripPrices: true,
    canEditTripCosts: true,
    canEditTripVisibility: true,
    canEditTripTransport: true,
    canEditTripGallery: true,
    canEditTripTicketInfo: true,
    canEditTripOnlineBooking: true,
    canDeleteTrips: true,
    canEditGlobalTripTexts: true,
  },
};

export const FULL_ADMIN_TRIP_PERMISSIONS: EmployeeTierPermissions = {
  canEditTripPrices: true,
  canEditTripCosts: true,
  canEditTripVisibility: true,
  canEditTripTransport: true,
  canEditTripGallery: true,
  canEditTripTicketInfo: true,
  canEditTripOnlineBooking: true,
  canDeleteTrips: true,
  canEditGlobalTripTexts: true,
};

export interface EmployeePermissionMeta {
  key: keyof EmployeeTierPermissions;
  label: string;
  description: string;
}

export const EMPLOYEE_TRIP_PERMISSION_ITEMS: EmployeePermissionMeta[] = [
  {
    key: "canEditTripPrices",
    label: "Precios y tarifas diferenciales",
    description: "Definir o cambiar el precio base, moneda (ARS/USD) y tarifas por edad/jubilado.",
  },
  {
    key: "canEditTripCosts",
    label: "Costos internos del viaje",
    description: "Ver y editar costos de hotel, transporte y gastos extras internos.",
  },
  {
    key: "canEditTripVisibility",
    label: "Publicar, Destacado y Pop-up",
    description: "Publicar viajes en la web, marcarlos como destacados o mostrarlos en el pop-up.",
  },
  {
    key: "canEditTripTransport",
    label: "Transporte y coordinadores",
    description: "Agregar, quitar o modificar vehículos/aviones/cruceros y coordinadores asignados.",
  },
  {
    key: "canEditTripGallery",
    label: "Galería multimedia e imagen principal",
    description: "Subir o borrar fotos y videos del viaje y elegir la imagen de portada.",
  },
  {
    key: "canEditTripTicketInfo",
    label: "Información para tickets",
    description: "Editar origen, días, noches, empresa, embarque, plataforma y horarios.",
  },
  {
    key: "canEditTripOnlineBooking",
    label: "Reserva online (butacas y pagos)",
    description: "Habilitar selección de butacas en vivo y pasarela de pago online en el viaje.",
  },
  {
    key: "canDeleteTrips",
    label: "Eliminar viajes",
    description: "Borrar viajes existentes de forma permanente desde el listado.",
  },
  {
    key: "canEditGlobalTripTexts",
    label: "Observaciones y política global",
    description: "Modificar las observaciones y política de cancelación general de los viajes.",
  },
];

export function getEmployeeAccessLevel(
  employee?: Pick<Employee, "accessLevel"> | null
): EmployeeAccessLevel {
  return employee?.accessLevel === "total" ? "total" : "common";
}

export function getEmployeeAccessLevelLabel(level: EmployeeAccessLevel): string {
  return level === "total" ? "Empleado Total" : "Empleado Común";
}

export function resolveEmployeeTierPermissions(
  config?: Partial<EmployeeTierPermissionsConfig> | null
): { common: EmployeeTierPermissions; total: EmployeeTierPermissions } {
  const commonCfg = (config?.common || {}) as Partial<EmployeeTierPermissions>;
  const totalCfg = (config?.total || {}) as Partial<EmployeeTierPermissions>;

  const pickTier = (
    defaults: EmployeeTierPermissions,
    overrides: Partial<EmployeeTierPermissions>
  ): EmployeeTierPermissions => ({
    canEditTripPrices:
      typeof overrides.canEditTripPrices === "boolean"
        ? overrides.canEditTripPrices
        : defaults.canEditTripPrices,
    canEditTripCosts:
      typeof overrides.canEditTripCosts === "boolean"
        ? overrides.canEditTripCosts
        : defaults.canEditTripCosts,
    canEditTripVisibility:
      typeof overrides.canEditTripVisibility === "boolean"
        ? overrides.canEditTripVisibility
        : defaults.canEditTripVisibility,
    canEditTripTransport:
      typeof overrides.canEditTripTransport === "boolean"
        ? overrides.canEditTripTransport
        : defaults.canEditTripTransport,
    canEditTripGallery:
      typeof overrides.canEditTripGallery === "boolean"
        ? overrides.canEditTripGallery
        : defaults.canEditTripGallery,
    canEditTripTicketInfo:
      typeof overrides.canEditTripTicketInfo === "boolean"
        ? overrides.canEditTripTicketInfo
        : defaults.canEditTripTicketInfo,
    canEditTripOnlineBooking:
      typeof overrides.canEditTripOnlineBooking === "boolean"
        ? overrides.canEditTripOnlineBooking
        : defaults.canEditTripOnlineBooking,
    canDeleteTrips:
      typeof overrides.canDeleteTrips === "boolean"
        ? overrides.canDeleteTrips
        : defaults.canDeleteTrips,
    canEditGlobalTripTexts:
      typeof overrides.canEditGlobalTripTexts === "boolean"
        ? overrides.canEditGlobalTripTexts
        : defaults.canEditGlobalTripTexts,
  });

  return {
    common: pickTier(DEFAULT_EMPLOYEE_TIER_PERMISSIONS.common, commonCfg),
    total: pickTier(DEFAULT_EMPLOYEE_TIER_PERMISSIONS.total, totalCfg),
  };
}

export function resolveEffectiveEmployeePermissions(
  userRole: "admin" | "employee" | "client" | null | undefined,
  employee?: Pick<Employee, "accessLevel"> | null,
  settings?: Pick<GeneralSettings, "employeeTierPermissions"> | null
): EmployeeTierPermissions {
  if (userRole === "admin") {
    return { ...FULL_ADMIN_TRIP_PERMISSIONS };
  }
  if (userRole !== "employee") {
    return {
      canEditTripPrices: false,
      canEditTripCosts: false,
      canEditTripVisibility: false,
      canEditTripTransport: false,
      canEditTripGallery: false,
      canEditTripTicketInfo: false,
      canEditTripOnlineBooking: false,
      canDeleteTrips: false,
      canEditGlobalTripTexts: false,
    };
  }
  const tier = getEmployeeAccessLevel(employee);
  const resolved = resolveEmployeeTierPermissions(settings?.employeeTierPermissions);
  return { ...resolved[tier] };
}

export function hasAnyRestrictedTripFormPermission(
  perms: EmployeeTierPermissions
): boolean {
  return (
    !perms.canEditTripPrices ||
    !perms.canEditTripCosts ||
    !perms.canEditTripVisibility ||
    !perms.canEditTripTransport ||
    !perms.canEditTripGallery ||
    !perms.canEditTripTicketInfo ||
    !perms.canEditTripOnlineBooking
  );
}

/**
 * Guarantees that locked sections cannot be modified or accidentally erased
 * when an employee creates or edits a trip with granular restrictions.
 */
export function applyTripPermissionsOnSave(
  draft: Tour,
  originalTour: Tour | null,
  perms: EmployeeTierPermissions
): Tour {
  const result: Tour = { ...draft };

  if (!perms.canEditTripPrices) {
    if (originalTour) {
      result.price = originalTour.price ?? 0;
      result.currency = originalTour.currency || "ARS";
      result.pricingTiers = originalTour.pricingTiers || [];
    } else {
      result.price = 0;
      result.currency = result.currency || "ARS";
      result.pricingTiers = [];
    }
  }

  if (!perms.canEditTripCosts) {
    if (originalTour) {
      result.costs = originalTour.costs;
    } else {
      result.costs = {
        hotel: { amount: 0, currency: "ARS" },
        transport: [],
        extras: [],
      };
    }
  }

  if (!perms.canEditTripVisibility) {
    if (originalTour) {
      result.isPublic = originalTour.isPublic;
      result.isFeatured = originalTour.isFeatured;
      result.showAsPopup = originalTour.showAsPopup;
    } else {
      result.isPublic = false;
      result.isFeatured = false;
      result.showAsPopup = false;
    }
  }

  if (!perms.canEditTripTransport) {
    if (originalTour) {
      result.transportUnits = originalTour.transportUnits || [];
    } else {
      result.transportUnits = [];
    }
  }

  if (!perms.canEditTripGallery) {
    if (originalTour) {
      result.gallery = originalTour.gallery || [];
      result.backgroundImage = originalTour.backgroundImage;
    } else {
      result.gallery = [];
      result.backgroundImage = undefined;
    }
  }

  if (!perms.canEditTripTicketInfo) {
    if (originalTour) {
      result.origin = originalTour.origin || "";
      result.days = originalTour.days || 0;
      result.nights = originalTour.nights || 0;
      result.departurePoint = originalTour.departurePoint || "";
      result.platform = originalTour.platform || "";
      result.presentationTime = originalTour.presentationTime || "";
      result.departureTime = originalTour.departureTime || "";
      result.bus = originalTour.bus || "";
    } else {
      result.origin = "";
      result.days = 0;
      result.nights = 0;
      result.departurePoint = "";
      result.platform = "";
      result.presentationTime = "";
      result.departureTime = "";
      result.bus = "";
    }
  }

  if (!perms.canEditTripOnlineBooking) {
    if (originalTour) {
      result.allowClientSeatSelection = originalTour.allowClientSeatSelection;
      result.enableOnlinePayment = originalTour.enableOnlinePayment;
      result.onlineDepositPercent = originalTour.onlineDepositPercent;
      result.onlinePaymentLink = originalTour.onlinePaymentLink;
    } else {
      result.allowClientSeatSelection = false;
      result.enableOnlinePayment = false;
      result.onlineDepositPercent = 100;
      result.onlinePaymentLink = "";
    }
  }

  return result;
}

export interface PassengerRequiredInput {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  dni?: string | null;
  nationality?: string | null;
  province?: string | null;
}

export interface PassengerRequiredValidationResult {
  valid: boolean;
  missingFields: string[];
}

/**
 * Validates the 5 relevant passenger fields required to save:
 * Nombre, Apellido, DNI, Nacionalidad, Provincia.
 * Boarding point, phone, DOB, email, etc. are explicitly optional and editable anytime.
 */
export function validatePassengerRequiredFields(
  input: PassengerRequiredInput
): PassengerRequiredValidationResult {
  const missingFields: string[] = [];

  const firstName = String(input.firstName || "").trim();
  const lastName = String(input.lastName || "").trim();
  const fullNameTokens = String(input.fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const hasFirst = Boolean(firstName) || fullNameTokens.length >= 1;
  const hasLast = Boolean(lastName) || fullNameTokens.length >= 2;

  if (!hasFirst) missingFields.push("Nombre");
  if (!hasLast) missingFields.push("Apellido");
  if (!String(input.dni || "").trim()) missingFields.push("DNI");
  if (!String(input.nationality || "").trim()) missingFields.push("Nacionalidad");
  if (!String(input.province || "").trim()) missingFields.push("Provincia");

  return {
    valid: missingFields.length === 0,
    missingFields,
  };
}
