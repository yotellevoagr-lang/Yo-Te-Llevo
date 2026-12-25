import type { Tour, Reservation } from "./types";
import { toSafeDate } from "./ticket-checkin-utils";

export const HISTORICAL_ARCHIVE_DAYS = 180; // ~6 months

export function isTourHistorical(
  tour: Pick<Tour, "date" | "isArchived">,
  now: Date = new Date(),
  archiveThresholdDays: number = HISTORICAL_ARCHIVE_DAYS
): boolean {
  if (tour.isArchived === true) return true;
  const d = toSafeDate(tour.date);
  if (!d) return false;
  const cutoffMs = now.getTime() - archiveThresholdDays * 24 * 60 * 60 * 1000;
  return d.getTime() < cutoffMs;
}

export interface PartitionedTours {
  activeTours: Tour[];
  historicalTours: Tour[];
}

export function partitionToursByArchive(
  tours: Tour[],
  now: Date = new Date(),
  archiveThresholdDays: number = HISTORICAL_ARCHIVE_DAYS
): PartitionedTours {
  const activeTours: Tour[] = [];
  const historicalTours: Tour[] = [];

  for (const tour of tours) {
    if (isTourHistorical(tour, now, archiveThresholdDays)) {
      historicalTours.push(tour);
    } else {
      activeTours.push(tour);
    }
  }

  return { activeTours, historicalTours };
}

export interface PartitionedReservations {
  activeReservations: Reservation[];
  historicalReservations: Reservation[];
}

export function partitionReservationsByTourArchive(
  reservations: Reservation[],
  tours: Tour[],
  now: Date = new Date(),
  archiveThresholdDays: number = HISTORICAL_ARCHIVE_DAYS
): PartitionedReservations {
  const tourMap = new Map(tours.map((t) => [t.id, t]));
  const activeReservations: Reservation[] = [];
  const historicalReservations: Reservation[] = [];

  for (const res of reservations) {
    const tour = tourMap.get(res.tripId);
    if (tour && isTourHistorical(tour, now, archiveThresholdDays)) {
      historicalReservations.push(res);
    } else {
      activeReservations.push(res);
    }
  }

  return { activeReservations, historicalReservations };
}

export interface PaginatedSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number
): PaginatedSlice<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);

  return {
    items: items.slice(startIndex, endIndex),
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
  };
}
