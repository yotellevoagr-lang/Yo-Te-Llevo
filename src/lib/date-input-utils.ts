/**
 * Pure utilities for dd/mm/aaaa date input masking (auto-inserted slashes),
 * strict calendar validation, and ISO YYYY-MM-DD conversion.
 */

export function formatDateToDdMmYyyy(date: Date | null | undefined): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = String(date.getFullYear()).padStart(4, "0");
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Applies a dd/mm/aaaa mask while typing or pasting.
 * - Automatically inserts "/" after DD and MM when typing forward.
 * - Respects Backspace cleanly (does not re-insert trailing "/" when deleting).
 * - Normalizes pasted ISO strings ("YYYY-MM-DD") into "DD/MM/YYYY".
 * - Supports shorthand slash entry like "5/" -> "05/" and "05/3/" -> "05/03/".
 */
export function formatDateMaskInput(nextRaw: string, previousValue = ""): string {
  const trimmed = nextRaw.trim();
  if (!trimmed) return "";

  // Detect pasted ISO YYYY-MM-DD (e.g. "1995-03-15")
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  const isDeleting = nextRaw.length < previousValue.length;

  // Handle user explicitly typing "/" after a single-digit day ("5/" -> "05/") or month ("05/3/" -> "05/03/")
  if (!isDeleting && nextRaw.endsWith("/")) {
    const singleDay = /^(\d)\/$/.exec(trimmed);
    if (singleDay) {
      return `0${singleDay[1]}/`;
    }
    const singleMonth = /^(\d{2})\/(\d)\/$/.exec(trimmed);
    if (singleMonth) {
      return `${singleMonth[1]}/0${singleMonth[2]}/`;
    }
  }

  // If user pressed Backspace on a trailing slash ("15/" -> "15" or "15/03/" -> "15/03"),
  // also remove the digit right before the slash only if the slash itself was what got deleted,
  // or simply keep the clean digits without re-appending the trailing slash!
  const digits = nextRaw.replace(/\D/g, "").slice(0, 8);
  if (digits.length === 0) return "";

  if (digits.length < 2) {
    return digits;
  }
  if (digits.length === 2) {
    return isDeleting ? digits : `${digits}/`;
  }
  if (digits.length < 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  if (digits.length === 4) {
    return isDeleting
      ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}`
      : `${digits.slice(0, 2)}/${digits.slice(2, 4)}/`;
  }

  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

export interface ParseMaskedDateResult {
  status: "empty" | "incomplete" | "invalid" | "valid";
  date?: Date;
}

/**
 * Strictly parses a "dd/mm/aaaa" string into a local Date object, rejecting invalid
 * calendar days (e.g. 31/02/2025) and out-of-range years.
 */
export function parseMaskedDate(
  input: string,
  options?: { fromYear?: number; toYear?: number }
): ParseMaskedDateResult {
  const trimmed = input.trim();
  if (!trimmed) return { status: "empty" };

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 8) {
    return { status: "incomplete" };
  }

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) {
    return { status: "invalid" };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  const minYear = options?.fromYear ?? 1900;
  const maxYear = options?.toYear ?? 2100;

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < minYear || year > maxYear) {
    return { status: "invalid" };
  }

  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return { status: "invalid" };
  }

  return { status: "valid", date: candidate };
}

/**
 * Parses a "YYYY-MM-DD" string into a local Date without UTC off-by-one shifts.
 */
export function isoStringToLocalDate(iso: string | null | undefined): Date | undefined {
  if (!iso || typeof iso !== "string") return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return undefined;
  }
  return d;
}

/**
 * Formats a local Date into a "YYYY-MM-DD" string for ISO-string form fields.
 */
export function localDateToIsoString(date: Date | null | undefined): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  const yyyy = String(date.getFullYear()).padStart(4, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
