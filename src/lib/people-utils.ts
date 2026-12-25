import type {
  BoardingPoint,
  CommissionRule,
  CommissionSettings,
  Employee,
  Passenger,
  Reservation,
  Seller,
} from "./types";

export type PassengerQuickFilter =
  | "all"
  | "retired"
  | "incomplete"
  | "with_account"
  | "no_account"
  | "duplicates"
  | "suspended"
  | "medical_notes";

export type PassengerSortBy = "name_asc" | "name_desc" | "family_asc" | "dni_asc";

export type EmployeeStatusFilter =
  | "all"
  | "active"
  | "total"
  | "common"
  | "suspended"
  | "with_2fa"
  | "no_account";

export type SellerFilter = "all" | "fixed" | "tiered" | "with_sales";
export type SellerSortBy = "sales_desc" | "pax_desc" | "name_asc";

/**
 * Safely parses Date, Firestore Timestamp (.toDate() or { seconds }), ISO string, or YYYY-MM-DD.
 * Never throws and never returns Invalid Date.
 */
export function toSafeDob(input: unknown): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === "object" && input !== null) {
    const maybeTs = input as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === "function") {
      try {
        const d = maybeTs.toDate();
        return Number.isNaN(d.getTime()) ? null : d;
      } catch {
        return null;
      }
    }
    if (typeof maybeTs.seconds === "number") {
      const d = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof input === "string" || typeof input === "number") {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function calculateAgeSafe(dob: unknown, now: Date = new Date()): number | null {
  const birthDate = toSafeDob(dob);
  if (!birthDate) return null;
  let age = now.getFullYear() - birthDate.getFullYear();
  const m = now.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}

export function formatDobSafe(dob: unknown): string {
  const date = toSafeDob(dob);
  if (!date) return "—";
  return date.toLocaleDateString("es-AR");
}

export function normalizeDigits(value?: string | null): string {
  if (!value) return "";
  return String(value).replace(/\D/g, "");
}

export function isPassengerIncomplete(p: Passenger): boolean {
  const first = String(p.firstName || "").trim();
  const last = String(p.lastName || "").trim();
  const tokens = String(p.fullName || "").trim().split(/\s+/).filter(Boolean);
  const hasName = (Boolean(first) && Boolean(last)) || tokens.length >= 2;
  return (
    !hasName ||
    !String(p.dni || "").trim() ||
    !String(p.nationality || "").trim() ||
    !String(p.province || "").trim()
  );
}

export function hasPassengerAccount(p: Passenger): boolean {
  return Boolean(String(p.email || "").trim() || String(p.username || "").trim());
}

export function buildDniCounts(
  passengers: Passenger[],
  employees: Employee[] = []
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of passengers) {
    const key = normalizeDigits(p.dni);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const e of employees) {
    const key = normalizeDigits(e.dni);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export interface PassengerStats {
  total: number;
  familiesCount: number;
  incomplete: number;
  retired: number;
  withAccount: number;
  suspended: number;
  duplicateDnis: number;
  withMedicalNotes: number;
}

export function computePassengerStats(
  passengers: Passenger[],
  dniCounts: Map<string, number>
): PassengerStats {
  const families = new Set<string>();
  let incomplete = 0;
  let retired = 0;
  let withAccount = 0;
  let suspended = 0;
  let duplicateDnis = 0;
  let withMedicalNotes = 0;

  for (const p of passengers) {
    const fam = String(p.family || "").trim();
    if (fam) families.add(fam);
    if (isPassengerIncomplete(p)) incomplete += 1;
    if (p.isRetired) retired += 1;
    if (hasPassengerAccount(p)) withAccount += 1;
    if (p.suspended) suspended += 1;
    if (String(p.dietaryOrMedicalNotes || "").trim()) withMedicalNotes += 1;
    const dniKey = normalizeDigits(p.dni);
    if (dniKey && (dniCounts.get(dniKey) || 0) > 1) {
      duplicateDnis += 1;
    }
  }

  return {
    total: passengers.length,
    familiesCount: families.size,
    incomplete,
    retired,
    withAccount,
    suspended,
    duplicateDnis,
    withMedicalNotes,
  };
}

export function filterPassengersList(params: {
  passengers: Passenger[];
  query?: string;
  quickFilter?: PassengerQuickFilter;
  boardingPointId?: string;
  sortBy?: PassengerSortBy;
  dniCounts?: Map<string, number>;
}): Passenger[] {
  const {
    passengers,
    query = "",
    quickFilter = "all",
    boardingPointId = "all",
    sortBy = "name_asc",
    dniCounts,
  } = params;

  const q = query.trim().toLowerCase();
  const qDigits = normalizeDigits(query);

  const filtered = passengers.filter((p) => {
    if (boardingPointId === "none" && p.boardingPointId) return false;
    if (
      boardingPointId !== "all" &&
      boardingPointId !== "none" &&
      p.boardingPointId !== boardingPointId
    ) {
      return false;
    }

    switch (quickFilter) {
      case "retired":
        if (!p.isRetired) return false;
        break;
      case "incomplete":
        if (!isPassengerIncomplete(p)) return false;
        break;
      case "with_account":
        if (!hasPassengerAccount(p)) return false;
        break;
      case "no_account":
        if (hasPassengerAccount(p)) return false;
        break;
      case "suspended":
        if (!p.suspended) return false;
        break;
      case "medical_notes":
        if (!String(p.dietaryOrMedicalNotes || "").trim()) return false;
        break;
      case "duplicates": {
        const key = normalizeDigits(p.dni);
        if (!key || !dniCounts || (dniCounts.get(key) || 0) <= 1) return false;
        break;
      }
      case "all":
      default:
        break;
    }

    if (!q) return true;

    const fullName = String(p.fullName || "").toLowerCase();
    const dni = String(p.dni || "").toLowerCase();
    const dniDigits = normalizeDigits(p.dni);
    const family = String(p.family || "").toLowerCase();
    const phone = String(p.phone || "").toLowerCase();
    const email = String(p.email || "").toLowerCase();
    const city = String(p.city || "").toLowerCase();
    const province = String(p.province || "").toLowerCase();
    const nationality = String(p.nationality || "").toLowerCase();
    const retiredMatch = p.isRetired && (q.includes("jubilad") || q === "jub");

    return (
      fullName.includes(q) ||
      dni.includes(q) ||
      (qDigits.length > 0 && dniDigits.includes(qDigits)) ||
      family.includes(q) ||
      phone.includes(q) ||
      email.includes(q) ||
      city.includes(q) ||
      province.includes(q) ||
      nationality.includes(q) ||
      retiredMatch
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    const nameA = String(a.fullName || "").toLowerCase();
    const nameB = String(b.fullName || "").toLowerCase();

    switch (sortBy) {
      case "name_desc":
        return nameB.localeCompare(nameA, "es");
      case "family_asc": {
        const famA = String(a.family || "zzz").toLowerCase();
        const famB = String(b.family || "zzz").toLowerCase();
        const cmp = famA.localeCompare(famB, "es");
        return cmp !== 0 ? cmp : nameA.localeCompare(nameB, "es");
      }
      case "dni_asc":
        return normalizeDigits(a.dni).localeCompare(normalizeDigits(b.dni), "es", {
          numeric: true,
        });
      case "name_asc":
      default:
        return nameA.localeCompare(nameB, "es");
    }
  });

  return sorted;
}

export interface FamilyGroup {
  familyName: string;
  isIndividualBucket: boolean;
  members: Passenger[];
}

export function groupPassengersByFamily(passengers: Passenger[]): FamilyGroup[] {
  const map = new Map<string, Passenger[]>();
  const INDIVIDUAL_KEY = "Pasajeros Individuales";

  for (const p of passengers) {
    const raw = String(p.family || "").trim();
    const key = raw || INDIVIDUAL_KEY;
    const list = map.get(key);
    if (list) list.push(p);
    else map.set(key, [p]);
  }

  const groups: FamilyGroup[] = Array.from(map.entries()).map(([familyName, members]) => ({
    familyName,
    isIndividualBucket: familyName === INDIVIDUAL_KEY,
    members,
  }));

  groups.sort((a, b) => {
    if (a.isIndividualBucket && !b.isIndividualBucket) return 1;
    if (!a.isIndividualBucket && b.isIndividualBucket) return -1;
    return a.familyName.localeCompare(b.familyName, "es");
  });

  return groups;
}

export function paginateArray<T>(
  items: T[],
  page: number,
  pageSize: number
): {
  items: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
} {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * safePageSize;
  const sliced = items.slice(start, start + safePageSize);

  return {
    items: sliced,
    currentPage,
    totalPages,
    totalItems,
    startIndex: totalItems === 0 ? 0 : start + 1,
    endIndex: Math.min(start + safePageSize, totalItems),
  };
}

export function buildPassengersCsv(
  passengers: Passenger[],
  boardingPointMap: Map<string, BoardingPoint>
): string {
  const escapeCsv = (val: unknown): string => {
    const str = String(val ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    "Nombre Completo",
    "DNI",
    "Fecha de Nacimiento",
    "Edad",
    "Teléfono",
    "Email",
    "Grupo Familiar",
    "Punto de Embarque",
    "Ciudad",
    "Contacto de Emergencia",
    "Notas Médicas / Alimentarias",
  ];

  const rows = passengers.map((p) => {
    const bp = p.boardingPointId ? boardingPointMap.get(p.boardingPointId)?.name || "" : "";
    const age = calculateAgeSafe(p.dob);
    const emergency = [p.emergencyContactName, p.emergencyContactPhone]
      .filter(Boolean)
      .join(" - ");
    return [
      p.fullName || "",
      p.dni || "",
      formatDobSafe(p.dob),
      age !== null ? String(age) : "",
      p.phone || "",
      p.email || "",
      p.family || "",
      bp,
      [p.city, p.province].filter(Boolean).join(", "),
      emergency,
      p.dietaryOrMedicalNotes || "",
    ]
      .map(escapeCsv)
      .join(",");
  });

  return "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\n");
}

// --- Employees Utilities ---

export interface EmployeeStats {
  active: number;
  archived: number;
  suspended: number;
  with2FA: number;
  withWarnings: number;
  withoutAccount: number;
  totalPayroll: number;
}

export function computeEmployeeStats(
  employees: Employee[],
  exEmployees: Employee[]
): EmployeeStats {
  let suspended = 0;
  let with2FA = 0;
  let withoutAccount = 0;
  let totalPayroll = 0;

  for (const e of employees) {
    if (e.suspended) suspended += 1;
    if (e.twoFactor?.enabled) with2FA += 1;
    if (!String(e.email || "").trim()) withoutAccount += 1;
    totalPayroll += Number(e.fixedSalary) || 0;
  }

  let withWarnings = 0;
  for (const ex of exEmployees) {
    if (String(ex.warning || "").trim()) withWarnings += 1;
  }

  return {
    active: employees.length,
    archived: exEmployees.length,
    suspended,
    with2FA,
    withWarnings,
    withoutAccount,
    totalPayroll,
  };
}

export function filterEmployeesList(
  employees: Employee[],
  query: string,
  statusFilter: EmployeeStatusFilter
): Employee[] {
  const q = query.trim().toLowerCase();
  const qDigits = normalizeDigits(query);

  return employees
    .filter((e) => {
      switch (statusFilter) {
        case "active":
          if (e.suspended) return false;
          break;
        case "total":
          if (e.accessLevel !== "total") return false;
          break;
        case "common":
          if (e.accessLevel === "total") return false;
          break;
        case "suspended":
          if (!e.suspended) return false;
          break;
        case "with_2fa":
          if (!e.twoFactor?.enabled) return false;
          break;
        case "no_account":
          if (String(e.email || "").trim()) return false;
          break;
        case "all":
        default:
          break;
      }

      if (!q) return true;
      const name = String(e.name || "").toLowerCase();
      const dni = String(e.dni || "").toLowerCase();
      const dniDigits = normalizeDigits(e.dni);
      const email = String(e.email || "").toLowerCase();
      const phone = String(e.phone || "").toLowerCase();

      return (
        name.includes(q) ||
        dni.includes(q) ||
        (qDigits.length > 0 && dniDigits.includes(qDigits)) ||
        email.includes(q) ||
        phone.includes(q)
      );
    })
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "es"));
}

// --- Sellers & Commission Utilities ---

export function resolveCommissionRate(
  seller: Seller,
  paxCount: number,
  rules: CommissionRule[]
): number {
  if (seller.useFixedCommission) {
    return Math.max(0, Number(seller.fixedCommissionRate) || 0);
  }
  if (!rules || rules.length === 0 || paxCount <= 0) return 0;

  const sortedRules = [...rules].sort((a, b) => (Number(a.from) || 0) - (Number(b.from) || 0));
  for (const rule of sortedRules) {
    const from = Number(rule.from) || 0;
    const to = rule.to === "infinite" ? Number.POSITIVE_INFINITY : Number(rule.to) || 0;
    if (paxCount >= from && paxCount <= to) {
      return Math.max(0, Number(rule.rate) || 0);
    }
  }
  return 0;
}

export interface SellerMetrics {
  seller: Seller;
  reservationCount: number;
  totalPax: number;
  totalSales: number;
  applicableRate: number;
  estimatedCommission: number;
  reservations: Reservation[];
}

export function computeSellerMetrics(
  sellers: Seller[],
  reservations: Reservation[],
  commissionSettings: CommissionSettings
): SellerMetrics[] {
  const resBySeller = new Map<string, Reservation[]>();

  for (const r of reservations) {
    if (!r.sellerId) continue;
    const statusText = String(r.status || "").toLowerCase();
    if (statusText.includes("cancel")) continue;
    const list = resBySeller.get(r.sellerId);
    if (list) list.push(r);
    else resBySeller.set(r.sellerId, [r]);
  }

  return sellers.map((seller) => {
    const sellerReservations = resBySeller.get(seller.id) || [];
    let totalPax = 0;
    let totalSales = 0;

    for (const r of sellerReservations) {
      totalPax += Number(r.paxCount) || r.passengerIds?.length || 0;
      totalSales += Number(r.finalPrice) || 0;
    }

    const applicableRate = resolveCommissionRate(
      seller,
      totalPax,
      commissionSettings?.rules || []
    );
    const estimatedCommission = Math.round((totalSales * applicableRate) / 100);

    return {
      seller,
      reservationCount: sellerReservations.length,
      totalPax,
      totalSales,
      applicableRate,
      estimatedCommission,
      reservations: sellerReservations,
    };
  });
}

export function validateCommissionRules(rules: CommissionRule[]): string | null {
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    if (Number.isNaN(Number(rule.from)) || Number(rule.from) < 0) {
      return `El rango #${i + 1} tiene un valor "Desde" inválido.`;
    }
    if (rule.to !== "infinite") {
      if (Number.isNaN(Number(rule.to)) || Number(rule.to) < Number(rule.from)) {
        return `En el rango #${i + 1}, "Hasta" debe ser mayor o igual que "Desde".`;
      }
    }
    if (Number.isNaN(Number(rule.rate)) || Number(rule.rate) < 0 || Number(rule.rate) > 100) {
      return `El porcentaje del rango #${i + 1} debe estar entre 0% y 100%.`;
    }
  }
  return null;
}

export function filterAndSortSellerMetrics(
  metrics: SellerMetrics[],
  query: string,
  filter: SellerFilter,
  sortBy: SellerSortBy
): SellerMetrics[] {
  const q = query.trim().toLowerCase();
  const qDigits = normalizeDigits(query);

  const filtered = metrics.filter((m) => {
    if (filter === "fixed" && !m.seller.useFixedCommission) return false;
    if (filter === "tiered" && m.seller.useFixedCommission) return false;
    if (filter === "with_sales" && m.reservationCount === 0) return false;

    if (!q) return true;
    const name = String(m.seller.name || "").toLowerCase();
    const dni = String(m.seller.dni || "").toLowerCase();
    const dniDigits = normalizeDigits(m.seller.dni);
    const phone = String(m.seller.phone || "").toLowerCase();

    return (
      name.includes(q) ||
      dni.includes(q) ||
      (qDigits.length > 0 && dniDigits.includes(qDigits)) ||
      phone.includes(q)
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sortBy) {
      case "sales_desc":
        return b.totalSales - a.totalSales || b.totalPax - a.totalPax;
      case "pax_desc":
        return b.totalPax - a.totalPax || b.totalSales - a.totalSales;
      case "name_asc":
      default:
        return String(a.seller.name || "").localeCompare(String(b.seller.name || ""), "es");
    }
  });

  return sorted;
}
