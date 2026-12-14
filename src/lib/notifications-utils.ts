import type {
  Tour,
  Reservation,
  Passenger,
  Employee,
  GeneralSettings,
  SecurityAuditLog,
} from './types';
import type { NormalizedSecurityPolicies } from './security-utils';

export type NotificationAudience = 'client' | 'admin' | 'employee';

export type NotificationCategory =
  | 'trip'
  | 'booking'
  | 'payment'
  | 'security'
  | 'account'
  | 'announcement';

export type NotificationPriority = 'urgent' | 'important' | 'info';

export interface AppNotification {
  id: string;
  audience: NotificationAudience;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  description: string;
  timestamp: string;
  href?: string;
  actionLabel?: string;
  source: 'smart' | 'manual';
  createdBy?: string;
}

export interface ManualNotificationDoc {
  id: string;
  target: 'clients' | 'employees' | 'admin' | 'all_staff' | 'all';
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  description: string;
  href?: string;
  actionLabel?: string;
  createdAt: string;
  expiresAt?: string;
  createdBy?: string;
}

const PRIORITY_RANK: Record<NotificationPriority, number> = {
  urgent: 0,
  important: 1,
  info: 2,
};

export function toValidDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as any).toDate === 'function') {
    const d = (raw as any).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const secs = Number((raw as any).seconds);
    if (!Number.isNaN(secs)) return new Date(secs * 1000);
  }
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    const [y, m, d] = raw.trim().split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  const d = new Date(raw as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function daysBetween(from: Date, to: Date): number {
  const startOfFrom = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const startOfTo = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((startOfTo - startOfFrom) / (24 * 60 * 60 * 1000));
}

/**
 * A tour is upcoming strictly when it has a valid date that is today or in the future (diffDays >= 0).
 * Past trips or tours without a valid date are never eligible for notifications.
 */
export function isTourUpcoming(tour: Tour | undefined | null, now: Date): boolean {
  if (!tour) return false;
  const d = toValidDate(tour.date);
  if (!d) return false;
  return daysBetween(now, d) >= 0;
}

/**
 * A tour is open to the public only when `isPublic` is explicitly `true`.
 */
export function isTourOpenToPublic(tour: Tour | undefined | null): boolean {
  return Boolean(tour && tour.isPublic === true);
}

/**
 * Checks whether a reservation actually has passengers boarding and a real unpaid balance.
 */
export function getReservationPendingBalance(res: Reservation): {
  balance: number;
  unpaidInstallments: number;
  hasPendingPayment: boolean;
} {
  if (res.paymentStatus === 'Pagado') {
    return { balance: 0, unpaidInstallments: 0, hasPendingPayment: false };
  }
  const passengerIds = Array.isArray(res.passengerIds) ? res.passengerIds.filter(Boolean) : [];
  if (passengerIds.length === 0 || (res.paxCount || 0) <= 0) {
    return { balance: 0, unpaidInstallments: 0, hasPendingPayment: false };
  }
  const released = new Set(res.releasedPassengerIds || []);
  const allReleased = passengerIds.every((pid) => released.has(pid));
  if (allReleased) {
    return { balance: 0, unpaidInstallments: 0, hasPendingPayment: false };
  }

  const details = res.installments?.details || [];
  const paidSum = details
    .filter((inst) => inst.isPaid)
    .reduce((acc, inst) => acc + (inst.amount || 0), 0);
  const unpaidInstallments = details.filter(
    (inst) => !inst.isPaid && (inst.amount || 0) > 0
  ).length;
  const finalPrice = res.finalPrice || 0;
  const balance = Math.max(0, finalPrice - paidSum);
  const hasPendingPayment = balance > 0 || unpaidInstallments > 0;
  return { balance, unpaidInstallments, hasPendingPayment };
}

export function formatShortDateAr(date: Date): string {
  return date.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatCurrencyAr(amount: number, currency: 'ARS' | 'USD' = 'ARS'): string {
  const prefix = currency === 'USD' ? 'US$' : '$';
  return `${prefix}${Math.round(amount).toLocaleString('es-AR')}`;
}

export function formatRelativeTimeEs(isoTimestamp: string, now: Date = new Date()): string {
  const dt = toValidDate(isoTimestamp);
  if (!dt) return 'Reciente';
  const diffMs = now.getTime() - dt.getTime();
  if (diffMs < 60_000) return 'Ahora';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Hace ${days} d`;
  return formatShortDateAr(dt);
}

export function sortNotifications(items: AppNotification[]): AppNotification[] {
  return [...items].sort((a, b) => {
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;
    return Date.parse(b.timestamp || '0') - Date.parse(a.timestamp || '0');
  });
}

function isManualActive(doc: ManualNotificationDoc, now: Date): boolean {
  if (!doc.expiresAt) return true;
  const exp = toValidDate(doc.expiresAt);
  if (!exp) return true;
  return exp.getTime() >= now.getTime();
}

export interface BuildClientNotificationsInput {
  now?: Date;
  user: Passenger | Employee | null;
  tours: Tour[];
  reservations: Reservation[];
  generalSettings?: GeneralSettings | null;
  securityPolicies?: NormalizedSecurityPolicies;
  manualNotifications?: ManualNotificationDoc[];
}

export function buildClientNotifications(input: BuildClientNotificationsInput): AppNotification[] {
  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const items: AppNotification[] = [];
  const tourMap = new Map<string, Tour>();
  for (const t of input.tours) tourMap.set(t.id, t);

  // 1. Manual announcements targeted to clients or all
  for (const m of input.manualNotifications || []) {
    if ((m.target === 'clients' || m.target === 'all') && isManualActive(m, now)) {
      items.push({
        id: `manual_${m.id}`,
        audience: 'client',
        category: m.category || 'announcement',
        priority: m.priority || 'info',
        title: m.title,
        description: m.description,
        timestamp: m.createdAt || nowIso,
        href: m.href || '/tours',
        actionLabel: m.actionLabel || 'Ver detalles',
        source: 'manual',
        createdBy: m.createdBy,
      });
    }
  }

  // 2. Agency announcement banner if active
  const banner = input.generalSettings?.announcementBanner;
  if (banner?.enabled && banner.text?.trim()) {
    items.push({
      id: `client_banner_${banner.text.trim().slice(0, 24)}`,
      audience: 'client',
      category: 'announcement',
      priority: 'info',
      title: 'Novedad de la agencia',
      description: banner.text.trim(),
      timestamp: nowIso,
      href: banner.linkUrl || '/tours',
      actionLabel: 'Explorar',
      source: 'smart',
    });
  }

  // 3. Personal reservation & trip alerts (when logged in)
  const bookedTourIds = new Set<string>();
  if (input.user) {
    const uid = input.user.id;
    // Only reservations where this person is actually a passenger boarding the trip
    const myReservations = input.reservations.filter(
      (r) =>
        Array.isArray(r.passengerIds) &&
        r.passengerIds.includes(uid) &&
        (r.paxCount || 0) > 0
    );

    for (const res of myReservations) {
      const tour = tourMap.get(res.tripId);
      // Skip missing, non-public, undated, or past trips
      if (!tour || !isTourOpenToPublic(tour) || !isTourUpcoming(tour, now)) continue;
      const tripDate = toValidDate(tour.date)!;
      const diffDays = daysBetween(now, tripDate);
      bookedTourIds.add(tour.id);

      if (diffDays >= 0 && diffDays <= 14) {
        const isUrgent = diffDays <= 2;
        const whenLabel =
          diffDays === 0
            ? 'hoy'
            : diffDays === 1
            ? 'mañana'
            : `en ${diffDays} días (${formatShortDateAr(tripDate)})`;
        const extra = tour.presentationTime
          ? ` Presentación ${tour.presentationTime}${tour.departurePoint ? ` · ${tour.departurePoint}` : ''}.`
          : '';
        items.push({
          id: `client_trip_soon_${res.id}_${diffDays <= 2 ? 'u' : 'i'}`,
          audience: 'client',
          category: 'trip',
          priority: isUrgent ? 'urgent' : 'important',
          title: isUrgent
            ? `¡Tu viaje a ${tour.destination} sale ${whenLabel}!`
            : `Faltan ${diffDays} días para ${tour.destination}`,
          description: `Revisá tu horario, punto de embarque y documentación antes de salir.${extra}`,
          timestamp: nowIso,
          href: `/profile/my-trips?notifHighlight=${encodeURIComponent(`res:${res.id}`)}`,
          actionLabel: 'Ver mi viaje',
          source: 'smart',
        });
      }

      if (res.status === 'Pendiente') {
        items.push({
          id: `client_res_pending_${res.id}`,
          audience: 'client',
          category: 'booking',
          priority: 'important',
          title: `Reserva pendiente: ${tour.destination}`,
          description: `Tu reserva para ${res.paxCount} pasajero(s) aún está pendiente de confirmación por la agencia.`,
          timestamp: nowIso,
          href: `/profile/my-trips?notifHighlight=${encodeURIComponent(`res:${res.id}`)}`,
          actionLabel: 'Ver estado',
          source: 'smart',
        });
      }

      const paymentInfo = getReservationPendingBalance(res);
      if (paymentInfo.hasPendingPayment) {
        const detail =
          paymentInfo.unpaidInstallments > 0
            ? `Tenés ${paymentInfo.unpaidInstallments} cuota(s) pendiente(s) de pago para tu viaje a ${tour.destination}.`
            : `El pago de tu viaje a ${tour.destination} figura como ${res.paymentStatus.toLowerCase()}.`;
        items.push({
          id: `client_payment_${res.id}_${res.paymentStatus}`,
          audience: 'client',
          category: 'payment',
          priority: diffDays <= 7 ? 'urgent' : 'important',
          title: `Pago pendiente · ${tour.destination}`,
          description: detail,
          timestamp: nowIso,
          href: `/profile/my-trips?notifHighlight=${encodeURIComponent(`res:${res.id}`)}`,
          actionLabel: 'Ver cuotas',
          source: 'smart',
        });
      }
    }

    // Account completeness reminder
    const passenger = input.user as Passenger;
    if (!passenger.dni || !passenger.phone) {
      items.push({
        id: `client_profile_incomplete_${uid}`,
        audience: 'client',
        category: 'account',
        priority: 'info',
        title: 'Completá los datos de tu perfil',
        description:
          'Agregá tu DNI y teléfono para agilizar futuras reservas y recibir tus comprobantes sin demoras.',
        timestamp: nowIso,
        href: '/profile?notifHighlight=profile-data',
        actionLabel: 'Ir a Mi Perfil',
        source: 'smart',
      });
    }

    // Optional 2FA reminder for client
    if (
      input.securityPolicies?.clients.twoFactorOptional &&
      !passenger.twoFactor?.enabled
    ) {
      items.push({
        id: `client_2fa_tip_${uid}`,
        audience: 'client',
        category: 'security',
        priority: 'info',
        title: 'Protegé tu cuenta con verificación en 2 pasos',
        description:
          'Podés activar 2FA opcional con Google Authenticator desde tu perfil para mayor seguridad.',
        timestamp: nowIso,
        href: '/profile?notifHighlight=profile-2fa',
        actionLabel: 'Configurar 2FA',
        source: 'smart',
      });
    }
  }

  // 4. Upcoming public featured trips (max 3; strictly isPublic === true and upcoming, excluding already booked)
  const upcomingPublicTours = input.tours
    .filter((t) => {
      if (!isTourOpenToPublic(t) || !isTourUpcoming(t, now)) return false;
      if (bookedTourIds.has(t.id)) return false;
      const d = toValidDate(t.date)!;
      const diff = daysBetween(now, d);
      return diff >= 1 && diff <= 60;
    })
    .sort((a, b) => {
      if (Boolean(a.isFeatured) !== Boolean(b.isFeatured)) {
        return a.isFeatured ? -1 : 1;
      }
      const da = toValidDate(a.date)?.getTime() || 0;
      const db = toValidDate(b.date)?.getTime() || 0;
      return da - db;
    })
    .slice(0, 3);

  for (const tour of upcomingPublicTours) {
    const d = toValidDate(tour.date)!;
    const diff = daysBetween(now, d);
    items.push({
      id: `client_upcoming_tour_${tour.id}`,
      audience: 'client',
      category: 'trip',
      priority: 'info',
      title: tour.isFeatured
        ? `Viaje destacado: ${tour.destination}`
        : `Próxima salida: ${tour.destination}`,
      description: `Salida el ${formatShortDateAr(d)} (en ${diff} días) · Desde ${formatCurrencyAr(
        tour.price || 0,
        tour.currency || 'ARS'
      )}. ¡Asegurá tu lugar!`,
      timestamp: nowIso,
      href: `/booking/${tour.id}?notifHighlight=booking-card`,
      actionLabel: 'Ver paquete',
      source: 'smart',
    });
  }

  return sortNotifications(items);
}

export interface BuildStaffNotificationsInput {
  now?: Date;
  role: 'admin' | 'employee';
  user: Employee | Passenger | null;
  tours: Tour[];
  reservations: Reservation[];
  passengers?: Passenger[];
  securityLogs?: SecurityAuditLog[];
  securityPolicies?: NormalizedSecurityPolicies;
  manualNotifications?: ManualNotificationDoc[];
}

export function buildStaffNotifications(input: BuildStaffNotificationsInput): AppNotification[] {
  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const isAdmin = input.role === 'admin';
  const basePath = isAdmin ? '/admin/dashboard' : '/employee/dashboard';
  const items: AppNotification[] = [];

  const tourMap = new Map<string, Tour>();
  const activeTourIds = new Set<string>();

  for (const t of input.tours) {
    tourMap.set(t.id, t);
    // For Admin & Employees: ALL upcoming trips (public, private/closed, charter, or draft)
    // require operational management. Only truly past or undated trips are excluded.
    if (isTourUpcoming(t, now)) {
      activeTourIds.add(t.id);
    }
  }

  // 1. Manual announcements targeted to staff
  for (const m of input.manualNotifications || []) {
    const matchesTarget =
      m.target === 'all' ||
      m.target === 'all_staff' ||
      (isAdmin && m.target === 'admin') ||
      (!isAdmin && m.target === 'employees');
    if (matchesTarget && isManualActive(m, now)) {
      items.push({
        id: `manual_${m.id}`,
        audience: input.role,
        category: m.category || 'announcement',
        priority: m.priority || 'info',
        title: m.title,
        description: m.description,
        timestamp: m.createdAt || nowIso,
        href: m.href || basePath,
        actionLabel: m.actionLabel || 'Abrir',
        source: 'manual',
        createdBy: m.createdBy,
      });
    }
  }

  // Scope reservations: all active reservations on upcoming trips (public or closed/private)
  const activeReservations = input.reservations.filter(
    (r) => activeTourIds.has(r.tripId) && (r.paxCount || 0) > 0
  );
  const relevantReservations =
    isAdmin || !input.user
      ? activeReservations
      : activeReservations.filter(
          (r) =>
            r.sellerId === input.user!.id ||
            r.createdBy?.by === input.user!.id ||
            !r.sellerId
        );

  // 2. Imminent trip departures (next 14 days — both public & closed/private upcoming trips)
  const upcomingTrips = input.tours
    .filter((t) => {
      if (!activeTourIds.has(t.id)) return false;
      const d = toValidDate(t.date)!;
      const diff = daysBetween(now, d);
      return diff >= 0 && diff <= 14;
    })
    .sort((a, b) => (toValidDate(a.date)?.getTime() || 0) - (toValidDate(b.date)?.getTime() || 0));

  for (const tour of upcomingTrips.slice(0, 6)) {
    const d = toValidDate(tour.date)!;
    const diff = daysBetween(now, d);
    const tripRes = activeReservations.filter((r) => r.tripId === tour.id);
    const totalPax = tripRes.reduce((acc, r) => acc + (r.paxCount || 0), 0);
    const unpaidCount = tripRes.filter((r) => getReservationPendingBalance(r).hasPendingPayment).length;
    const pendingConf = tripRes.filter((r) => r.status === 'Pendiente').length;

    const whenText = diff === 0 ? 'HOY' : diff === 1 ? 'mañana' : `en ${diff} días`;
    const alerts: string[] = [`${totalPax} pasajero(s)`];
    if (!isTourOpenToPublic(tour)) alerts.push('Cerrado al público');
    if (pendingConf > 0) alerts.push(`${pendingConf} sin confirmar`);
    if (unpaidCount > 0) alerts.push(`${unpaidCount} con saldo pendiente`);

    items.push({
      id: `staff_trip_departure_${tour.id}_${diff <= 2 ? 'u' : 'i'}`,
      audience: input.role,
      category: 'trip',
      priority: diff <= 2 ? 'urgent' : 'important',
      title: `Salida ${whenText}: ${tour.destination}`,
      description: `${formatShortDateAr(d)} · ${alerts.join(' · ')}.`,
      timestamp: nowIso,
      href: `${basePath}/trips?notifHighlight=${encodeURIComponent(`trip:${tour.id}`)}`,
      actionLabel: 'Ver viaje',
      source: 'smart',
    });

    // Boarding check-in & CNRT manifest readiness for departures today or tomorrow with passengers
    if (diff <= 1 && totalPax > 0) {
      let boardedCount = 0;
      for (const r of tripRes) {
        const checkins = r.boardingCheckins || {};
        boardedCount += Object.values(checkins).filter((c) => c.status === 'boarded').length;
      }
      if (boardedCount < totalPax) {
        items.push({
          id: `staff_boarding_ready_${tour.id}`,
          audience: input.role,
          category: 'trip',
          priority: diff === 0 ? 'urgent' : 'important',
          title: `Embarque y Planilla CNRT · ${tour.destination}`,
          description: `${
            diff === 0 ? 'Salida hoy' : 'Salida mañana'
          }: ${boardedCount}/${totalPax} abordados. Abrí Check-in en vivo o descargá el manifiesto.`,
          timestamp: nowIso,
          href: `${basePath}/tickets`,
          actionLabel: 'Ir a Check-in',
          source: 'smart',
        });
      }
    }
  }

  // 3. Pending confirmation reservations (public & closed upcoming trips)
  const pendingReservations = relevantReservations.filter((r) => r.status === 'Pendiente');
  if (pendingReservations.length > 0) {
    const firstPending = pendingReservations[0];
    const hasNearTrip = pendingReservations.some((r) => {
      const t = tourMap.get(r.tripId);
      const d = t ? toValidDate(t.date) : null;
      return d ? daysBetween(now, d) <= 7 : false;
    });
    const sampleDest = tourMap.get(firstPending.tripId)?.destination;
    items.push({
      id: `staff_pending_res_${pendingReservations.length}_${input.role}`,
      audience: input.role,
      category: 'booking',
      priority: hasNearTrip ? 'urgent' : 'important',
      title: `${pendingReservations.length} reserva${pendingReservations.length === 1 ? '' : 's'} pendiente${pendingReservations.length === 1 ? '' : 's'} de confirmar`,
      description: sampleDest
        ? `Incluye ${firstPending.passenger || 'pasajero'} en ${sampleDest}. Revisalas para asegurar disponibilidad.`
        : 'Hay reservas esperando confirmación operativa.',
      timestamp: nowIso,
      href: `${basePath}/reservations?notifHighlight=res-pending&tripId=${encodeURIComponent(firstPending.tripId)}&resId=${encodeURIComponent(firstPending.id)}`,
      actionLabel: 'Gestionar reservas',
      source: 'smart',
    });
  }

  // 4. Unpaid / Partial payments summary across all active upcoming trips
  const unpaidReservations = relevantReservations.filter(
    (r) => getReservationPendingBalance(r).hasPendingPayment
  );
  if (unpaidReservations.length > 0) {
    const firstUnpaid = unpaidReservations[0];
    let pendingAmountArs = 0;
    let pendingAmountUsd = 0;
    for (const r of unpaidReservations) {
      const tour = tourMap.get(r.tripId);
      const { balance } = getReservationPendingBalance(r);
      if (tour?.currency === 'USD') pendingAmountUsd += balance;
      else pendingAmountArs += balance;
    }

    const amounts: string[] = [];
    if (pendingAmountArs > 0) amounts.push(formatCurrencyAr(pendingAmountArs, 'ARS'));
    if (pendingAmountUsd > 0) amounts.push(formatCurrencyAr(pendingAmountUsd, 'USD'));

    items.push({
      id: `staff_unpaid_${unpaidReservations.length}_${Math.round(pendingAmountArs + pendingAmountUsd)}`,
      audience: input.role,
      category: 'payment',
      priority: 'important',
      title: `${unpaidReservations.length} cobranza${unpaidReservations.length === 1 ? '' : 's'} pendiente${unpaidReservations.length === 1 ? '' : 's'}`,
      description:
        amounts.length > 0
          ? `Saldo pendiente estimado en viajes próximos: ${amounts.join(' + ')}.`
          : 'Hay reservas con pago pendiente o parcial en viajes próximos.',
      timestamp: nowIso,
      href: `${basePath}/reservations?notifHighlight=res-unpaid&tripId=${encodeURIComponent(firstUnpaid.tripId)}&resId=${encodeURIComponent(firstUnpaid.id)}`,
      actionLabel: 'Ver pagos',
      source: 'smart',
    });
  }

  // 5. Confirmed reservations missing seat/cabin assignments
  const missingSeats = relevantReservations.filter(
    (r) =>
      r.status === 'Confirmado' &&
      (r.paxCount || 0) > 0 &&
      (r.assignedSeats?.length || 0) + (r.assignedCabins?.length || 0) < (r.paxCount || 0)
  );
  if (missingSeats.length > 0) {
    const firstMissing = missingSeats[0];
    items.push({
      id: `staff_missing_seats_${missingSeats.length}`,
      audience: input.role,
      category: 'booking',
      priority: 'important',
      title: `${missingSeats.length} reserva${missingSeats.length === 1 ? '' : 's'} sin butaca completa`,
      description:
        'Reservas confirmadas que todavía necesitan asignación de asiento o camarote antes de la salida.',
      timestamp: nowIso,
      href: `${basePath}/reservations?notifHighlight=res-seats&tripId=${encodeURIComponent(firstMissing.tripId)}&resId=${encodeURIComponent(firstMissing.id)}`,
      actionLabel: 'Asignar butacas',
      source: 'smart',
    });
  }

  // 6. Active passengers missing DNI or phone (relevant for BOTH Admin and Employees!)
  if (input.passengers && input.passengers.length > 0) {
    const activePaxIds = new Set<string>();
    for (const r of relevantReservations) {
      for (const pid of r.passengerIds || []) activePaxIds.add(pid);
    }
    const incompleteCount = input.passengers.filter(
      (p) => activePaxIds.has(p.id) && (!p.dni || !p.phone)
    ).length;

    if (incompleteCount > 0) {
      items.push({
        id: `staff_incomplete_pax_${incompleteCount}_${input.role}`,
        audience: input.role,
        category: 'account',
        priority: 'info',
        title: `${incompleteCount} pasajero${incompleteCount === 1 ? '' : 's'} con datos incompletos`,
        description:
          'Pasajeros en viajes próximos a los que les falta DNI o teléfono de contacto para embarcar.',
        timestamp: nowIso,
        href: `${basePath}/passengers?notifHighlight=pax-incomplete`,
        actionLabel: 'Revisar pasajeros',
        source: 'smart',
      });
    }
  }

  // 7. Admin-only operational & security intelligence
  if (isAdmin) {
    // Draft / unpublished upcoming trips without reservations yet
    const draftUpcomingTours = input.tours.filter((t) => {
      if (!activeTourIds.has(t.id) || isTourOpenToPublic(t)) return false;
      const hasRes = activeReservations.some((r) => r.tripId === t.id);
      return !hasRes;
    });
    if (draftUpcomingTours.length > 0) {
      const sample = draftUpcomingTours[0];
      items.push({
        id: `admin_draft_tours_${draftUpcomingTours.length}`,
        audience: 'admin',
        category: 'trip',
        priority: 'info',
        title: `${draftUpcomingTours.length} viaje${draftUpcomingTours.length === 1 ? '' : 's'} próximo${draftUpcomingTours.length === 1 ? '' : 's'} sin publicar`,
        description: `Incluye ${sample.destination}. Sigue oculto para clientes hasta habilitar su visibilidad pública.`,
        timestamp: nowIso,
        href: `/admin/dashboard/trips?notifHighlight=${encodeURIComponent(`trip:${sample.id}`)}`,
        actionLabel: 'Revisar viajes',
        source: 'smart',
      });
    }

    const recentThreshold = now.getTime() - 72 * 60 * 60 * 1000;
    const recentCriticalLogs = (input.securityLogs || []).filter((log) => {
      if (log.severity !== 'critical' && log.severity !== 'warning') return false;
      const t = Date.parse(log.timestamp || '');
      return !Number.isNaN(t) && t >= recentThreshold;
    });

    if (recentCriticalLogs.length > 0) {
      const hasCritical = recentCriticalLogs.some((l) => l.severity === 'critical');
      const latest = recentCriticalLogs[0];
      items.push({
        id: `admin_sec_logs_${latest.id || latest.timestamp}`,
        audience: 'admin',
        category: 'security',
        priority: hasCritical ? 'urgent' : 'important',
        title: `${recentCriticalLogs.length} alerta${recentCriticalLogs.length === 1 ? '' : 's'} de seguridad reciente${recentCriticalLogs.length === 1 ? '' : 's'}`,
        description: latest.detail,
        timestamp: latest.timestamp || nowIso,
        href: '/admin/dashboard/settings?notifHighlight=sec-audit',
        actionLabel: 'Ver auditoría',
        source: 'smart',
      });
    }

    if (input.user && !(input.user as Employee).twoFactor?.enabled) {
      items.push({
        id: `admin_2fa_rec_${input.user.id}`,
        audience: 'admin',
        category: 'security',
        priority: 'info',
        title: 'Activá 2FA en tu cuenta de Administrador',
        description:
          'Sumá verificación en dos pasos opcional con Google Authenticator para blindar el panel.',
        timestamp: nowIso,
        href: '/admin/dashboard/settings?notifHighlight=sec-admin-2fa',
        actionLabel: 'Configurar 2FA',
        source: 'smart',
      });
    }
  }

  // 8. Employee-only security notice
  if (!isAdmin && input.user) {
    const empHas2fa = Boolean((input.user as Employee).twoFactor?.enabled);
    if (input.securityPolicies?.employees.twoFactorMode === 'required' && !empHas2fa) {
      items.push({
        id: `emp_2fa_required_${input.user.id}`,
        audience: 'employee',
        category: 'security',
        priority: 'urgent',
        title: 'Configuración 2FA obligatoria pendiente',
        description:
          'El administrador requiere activar la autenticación en dos pasos en tu cuenta de empleado.',
        timestamp: nowIso,
        href: '/employee/dashboard/settings?notifHighlight=emp-2fa',
        actionLabel: 'Activar 2FA',
        source: 'smart',
      });
    } else if (input.securityPolicies?.employees.twoFactorMode === 'optional' && !empHas2fa) {
      items.push({
        id: `emp_2fa_optional_${input.user.id}`,
        audience: 'employee',
        category: 'security',
        priority: 'info',
        title: 'Protegé tu acceso con 2FA opcional',
        description:
          'Podés vincular una app autenticadora desde tu perfil de empleado.',
        timestamp: nowIso,
        href: '/employee/dashboard/settings?notifHighlight=emp-2fa',
        actionLabel: 'Configurar',
        source: 'smart',
      });
    }
  }

  return sortNotifications(items);
}
