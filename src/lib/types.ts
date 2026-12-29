

import type { Layout, Cell } from './layouts';

export type LayoutCategory = 'vehicles' | 'airplanes' | 'cruises';

export type LayoutItemType = string;

export interface CustomLayoutConfig {
  name: string;
  capacity: number;
  layout: Layout;
}

export interface Pension {
  id: string;
  name: string;
  description: string;
  code?: string;
  includedMeals?: {
    breakfast?: boolean;
    lunch?: boolean;
    dinner?: boolean;
    snacks?: boolean;
    drinks?: boolean;
  };
  surchargePerDay?: number;
  isDefault?: boolean;
}

export interface RoomType {
  id: string;
  name: string;
  capacity?: number;
  bedsDescription?: string;
  surchargePercent?: number;
  category?: 'standard' | 'superior' | 'suite' | 'family' | 'shared';
  notes?: string;
}

export interface PricingTier {
  id: string;
  name: string;
  price: number;
  currency?: 'ARS' | 'USD';
  minAge?: number;
  maxAge?: number;
}

export interface ExtraCost {
    id: string;
    description: string;
    amount: number;
    currency: 'ARS' | 'USD';
}

export interface CustomExpense {
    id: string;
    description: string;
    amount: number;
    currency: 'ARS' | 'USD';
    date: Date;
}

export interface ExternalCommission {
    id: string;
    description: string;
    amount: number;
    currency: 'ARS' | 'USD';
    date: Date;
}

export interface ExcursionIncome {
    id: string;
    description: string;
    amount: number;
    currency: 'ARS' | 'USD';
    date: Date;
}

export interface TransportCost {
    unitId: number;
    category: LayoutCategory;
    amount: number;
    currency: 'ARS' | 'USD';
}

export interface TourCosts {
    transport: TransportCost[];
    hotel: {
        amount: number;
        currency: 'ARS' | 'USD';
    };
    extras: ExtraCost[];
}

export interface ContactSettings {
    address?: string;
    addressLink?: string;
    phone?: string;
    emergencyPhone?: string;
    email?: string;
    supportEmail?: string;
    hours?: string;
    instagram?: string;
    facebook?: string;
    tiktok?: string;
    youtube?: string;
    whatsappChannel?: string;
    legajoEvyt?: string;
    website?: string;
}

export interface DomainSettings {
    domains: string[];
    primaryDomain?: string;
    forceHttps?: boolean;
    corsOrigins?: string[];
}

export interface WhatsAppApiConfig {
    enabled?: boolean;
    autoReplyEnabled?: boolean;
    useAiFallback?: boolean;
    includeBookingLinks?: boolean;
    includePrices?: boolean;
    welcomeMessage?: string;
    awayMessage?: string;
    businessHoursNote?: string;
    displayPhoneNumber?: string;
    graphApiVersion?: string;
}

export interface GeneralSettings {
    mainWhatsappNumber?: string;
    whatsappApiNumber?: string;
    whatsappApiConfig?: WhatsAppApiConfig;
    contact?: ContactSettings;
    calendarDownloadFolder?: string;
    reportDownloadFolder?: string;
    observations?: string;
    cancellationPolicy?: string;
    logoUrl?: string;
    pwaIconUrl?: string;
    pwaScreenshots?: string[];
    splashVideoMobileUrl?: string;
    splashVideoDesktopUrl?: string;
    androidTwaDownloadUrl?: string;
    windowsDesktopDownloadUrl?: string;
    availableTags?: string[];
    companySlogan?: string;
    announcementBanner?: {
        enabled?: boolean;
        text?: string;
        bgColor?: string;
        textColor?: string;
        linkUrl?: string;
    };
    seo?: {
        metaTitle?: string;
        metaDescription?: string;
    };
    bookingDefaults?: {
        customPaymentParamsEnabled?: boolean;
        defaultCurrency?: 'ARS' | 'USD';
        defaultDepositPercent?: number;
        maxInstallments?: number;
        reservationHoldHours?: number;
        pendingHoldAlertEnabled?: boolean;
        minAgeWithoutAdult?: number;
        allowDirectBooking?: boolean;
        requireDniForBooking?: boolean;
        whatsappWelcomeTemplate?: string;
        maintenanceMode?: boolean;
        maintenanceMessage?: string;
    };
    whatsappTemplates?: WhatsAppTemplatesConfig;
    moduleVisibility?: AdminModuleVisibilityConfig;
    securityPolicies?: SecurityPoliciesConfig;
    tagMetadata?: Record<string, { color?: string; icon?: string; featured?: boolean }>;
    aboutUsMedia?: {
        url: string;
        type: 'image' | 'video';
    };
    aboutUsText?: {
        badge?: string;
        title?: string;
        blocks?: AboutUsBlock[];
        p1?: string;
        p2?: string;
        feature1?: string;
        feature2?: string;
    };
    aboutUsStyle?: {
        bgType?: 'none' | 'color' | 'gradient';
        bgColor?: string;
        bgColorMid?: string;
        bgColorTo?: string;
        bgDirection?: string;
    };
    devFeatures?: {
        showCommunity?: boolean;
        showBenefits?: boolean;
        showBilling?: boolean;
        // Modular Lab Switches (all default OFF until enabled or graduated in /dev/panel)
        realtimeSeatSelection?: boolean;
        onlinePaymentGateway?: boolean;
        coordinatorCheckinLink?: boolean;
        proTripManifest?: boolean;
        compactAdminDensity?: boolean;
        passenger360Drawer?: boolean;
        groupedAdminSections?: boolean;
        graduatedFlags?: string[];
    };
    featureVisibility?: {
        communityClients?: boolean;
        communityEmployees?: boolean;
        benefitsClients?: boolean;
        benefitsEmployees?: boolean;
        rafflesClients?: boolean;
        rafflesEmployees?: boolean;
    };
    themeColors?: {
        primaryHex?: string;
        darkPrimaryHex?: string;
    };
    fallbackCarouselImages?: FallbackCarouselImage[];
    offlineConfig?: OfflineDevicePolicyConfig;
    employeeTierPermissions?: EmployeeTierPermissionsConfig;
}

export interface WhatsAppTemplatesConfig {
    bookingConfirmation?: string;
    paymentReminder?: string;
    departureNotice?: string;
    postTripThanks?: string;
}

export interface AdminModuleVisibilityConfig {
    simplifiedNav?: boolean;
    weather?: boolean;
    flyers?: boolean;
    votes?: boolean;
    community?: boolean;
    benefits?: boolean;
    raffles?: boolean;
    whatsapp?: boolean;
    chatbot?: boolean;
    billing?: boolean;
    receipts?: boolean;
    analytics?: boolean;
    sellers?: boolean;
}

export type EmployeeAccessLevel = 'common' | 'total';

export interface EmployeeTierPermissions {
    canEditTripPrices: boolean;
    canEditTripCosts: boolean;
    canEditTripVisibility: boolean;
    canEditTripTransport: boolean;
    canEditTripGallery: boolean;
    canEditTripTicketInfo: boolean;
    canEditTripOnlineBooking: boolean;
    canDeleteTrips: boolean;
    canEditGlobalTripTexts: boolean;
}

export interface EmployeeTierPermissionsConfig {
    common: EmployeeTierPermissions;
    total: EmployeeTierPermissions;
    updatedAt?: string;
}

export interface AuthorizedOfflineDevice {
    deviceId: string;
    label: string;
    deviceInfo?: string;
    allowedForEmployees: boolean;
    authorizedAt: string;
    authorizedBy?: string;
    authorizedById?: string;
    lastSeenAt?: string;
    revoked?: boolean;
    revokedAt?: string;
}

export interface OfflineDevicePolicyConfig {
    authorizedDevices: AuthorizedOfflineDevice[];
    autoSyncOnReconnect?: boolean;
    updatedAt?: string;
}

export interface FallbackCarouselImage {
    id: string;
    url: string;
    title?: string;
    subtitle?: string;
    linkUrl?: string;
}

export type ArcaInvoiceTemplate = 'ejecutivo' | 'moderno' | 'clasico' | 'turismo';

export interface ArcaInvoiceDesign {
    template: ArcaInvoiceTemplate;
    primaryColor?: string;
    secondaryColor?: string;
    logoUrl?: string;
    useSiteLogo?: boolean;
    showLogo?: boolean;
    tagline?: string;
    showVoucherColorIdentity?: boolean;
    showCornerAccent?: boolean;
    showSummaryBanner?: boolean;
}

export interface ArcaSettings {
    razonSocial?: string;
    nombreFantasia?: string;
    cuit?: string;
    ingresosBrutos?: string;
    inicioActividades?: string;
    domicilio?: string;
    ciudad?: string;
    provincia?: string;
    codigoPostal?: string;
    ivaCondition?: string;
    puntoVenta?: number;
    defaultVoucherType?: number;
    defaultConcept?: number;
    defaultSaleCondition?: string;
    defaultCurrency?: 'PES' | 'DOL';
    mode?: 'homo' | 'prod';
    logoUrl?: string;
    footerNote?: string;
    autoDownloadPdf?: boolean;
    includeDuplicateCopy?: boolean;
    invoiceDesign?: ArcaInvoiceDesign;
}

export interface ArcaInvoiceItem {
    id?: string;
    code?: string;
    description: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    discountPercent?: number;
    ivaRate: number;
    taxMode?: 'gravado' | 'exento' | 'no_gravado';
    subtotal: number;
    ivaAmount?: number;
    total?: number;
}

export interface ArcaAssociatedVoucher {
    tipo: number;
    ptoVta: number;
    nro: number;
    cuit?: string;
    cbteFch?: string;
}

export interface ArcaTributo {
    id: number;
    desc: string;
    baseImp: number;
    alic: number;
    importe: number;
}

export interface ArcaInvoice {
    id?: string;
    invoiceNumber: number;
    invoiceType: number;
    invoiceTypeName: string;
    puntoVenta: number;
    cae: string;
    caeExpiration: string;
    clientName: string;
    clientAddress?: string;
    clientEmail?: string;
    clientDocType: number;
    clientDocTypeName: string;
    clientDocNumber: string;
    clientIvaCondition?: number;
    clientIvaConditionName?: string;
    saleCondition?: string;
    concept: number;
    currency?: 'PES' | 'DOL';
    currencyRate?: number;
    items: ArcaInvoiceItem[];
    subtotal: number;
    netoGravado?: number;
    netoNoGravado?: number;
    netoExento?: number;
    ivaAmount: number;
    tributosAmount?: number;
    tributos?: ArcaTributo[];
    ivaBreakdown?: Array<{ id: number; rate: number; baseImp: number; importe: number }>;
    total: number;
    date: string;
    serviceFrom?: string;
    serviceTo?: string;
    paymentDueDate?: string;
    associatedVoucher?: ArcaAssociatedVoucher;
    reservationId?: string;
    tripId?: string;
    tripDestination?: string;
    mode: 'homo' | 'prod';
    status?: 'authorized' | 'credited';
    creditedByInvoiceId?: string;
    observations?: string;
    arcaObservations?: string[];
    qrUrl?: string;
    createdAt?: string;
}

export interface AboutUsBlock {
    id: string;
    type: 'paragraph' | 'feature' | 'subtitle';
    text: string;
    icon?: string;
    color?: string;
}

export interface GeoSettings {
    latitude: number;
    longitude: number;
    radiusKm: number;
    zoneName?: string;
    restrictedMessage?: string;
    allowOutsideInquiry?: boolean;
    notifyOutOfRange?: boolean;
    coveredProvinces?: string[];
}

export interface BoardingPoint {
    id: string;
    name: string;
    address?: string;
    city?: string;
    reference?: string;
    defaultTimeOffsetMinutes?: number;
    mapsUrl?: string;
    active?: boolean;
}

export interface TransportUnit {
    id: number;
    category: LayoutCategory;
    type: LayoutItemType;
    count: number;
    coordinator?: string;
    coordinatorPhone?: string;
}

export interface Insurance {
    active: boolean;
    cost: number;
    minAge: number;
    maxAge: number;
}

export interface GalleryItem {
  id: string;
  url: string;
  type: 'image' | 'video';
}

export type TourCategory = 'miniturismo' | 'nacional' | 'internacional';

export const TOUR_CATEGORY_LABELS: Record<TourCategory, string> = {
  miniturismo: 'Miniturismo',
  nacional: 'Nacional',
  internacional: 'Internacional',
};

export interface TourMapLocation {
  lat: number;
  lng: number;
  label?: string;
}

export interface Tour {
  id: string;
  destination: string;
  mapLocation?: TourMapLocation;
  date: Date;
  price: number;
  currency?: 'ARS' | 'USD';
  category?: TourCategory;
  isPublic?: boolean; 
  isFeatured?: boolean;
  showAsPopup?: boolean;
  tags?: string[];
  
  backgroundImage?: string;
  gallery?: GalleryItem[];
  description?: string; 

  origin?: string;
  days?: number;
  nights?: number;
  departurePoint?: string;
  platform?: string;
  presentationTime?: string;
  departureTime?: string;
  bus?: string;
  coordinator?: string;
  coordinatorPhone?: string;
  roomType?: string; 
  insurance?: Insurance;

  pricingTiers?: PricingTier[];
  costs?: TourCosts;
  
  observations?: string;
  cancellationPolicy?: string;
  
  transportUnits?: TransportUnit[];

  // Per-trip modular options (used when corresponding dev lab flags are active)
  allowClientSeatSelection?: boolean;
  enableOnlinePayment?: boolean;
  onlineDepositPercent?: number;
  onlinePaymentLink?: string;
  isArchived?: boolean;
}

export type ReservationStatus = "Confirmado" | "Pendiente";
export type PaymentStatus = "Pagado" | "Parcial" | "Pendiente";
export type PaymentMethod = "Tarjeta" | "Transferencia" | "Efectivo";

export type AssignedSeat = { 
  seatId: string; 
  unit: number; 
};

export type AssignedCabin = {
  cabinId: string;
  unit: number;
}

export interface Installment {
    amount: number;
    isPaid: boolean;
    paidAt?: Date;
    paymentMethod?: PaymentMethod;
    transactionId?: string;
}

export interface Passenger {
  id: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  email?: string;
  password?: string;
  dni: string;
  dob?: Date | null;
  phone?: string;
  family?: string;
  familyOwner?: string;
  nationality: string;
  tierId: string;
  boardingPointId?: string;
  // Address fields
  province?: string;
  city?: string;
  street?: string;
  addressNumber?: string;
  // Security fields
  twoFactor?: AccountTwoFactorConfig;
  suspended?: boolean;
  suspendedReason?: string;
  lastLoginAt?: string;
  passwordUpdatedAt?: string;
  // Traveler assistance & safety preferences
  isRetired?: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  seatPreference?: 'sin_preferencia' | 'ventana' | 'pasillo' | 'planta_baja' | 'planta_alta';
  dietaryOrMedicalNotes?: string;
}

export type CreatorContext = {
    by: string; // The UID of the creator
    role: 'client' | 'employee' | 'admin';
};

export type SeatLocationPreference = 'sin_preferencia' | 'cama' | 'panoramica' | 'cafetera' | 'semicama';

export const SEAT_LOCATION_LABELS: Record<SeatLocationPreference, string> = {
    sin_preferencia: 'Sin preferencia',
    cama: 'Butaca Cama',
    panoramica: 'Panorámica',
    cafetera: 'Cafetera',
    semicama: 'Butaca Semicama',
};

export type BoardingCheckinStatus = 'boarded' | 'absent';

export interface BoardingCheckinRecord {
    status: BoardingCheckinStatus;
    checkedInAt: string;
    checkedInBy?: string;
    method?: 'qr' | 'manual';
    boardingPointId?: string;
}

export type Reservation = {
    id: string;
    tripId: string;
    passenger: string; 
    passengerIds: string[]; 
    passengerSeatTypes?: Record<string, SeatLocationPreference>;
    insuredPassengerIds?: string[];
    releasedPassengerIds?: string[];
    paxCount: number; 
    assignedSeats: AssignedSeat[];
    assignedCabins: AssignedCabin[];
    status: ReservationStatus;
    paymentStatus: PaymentStatus;
    sellerId: string;
    pensionId?: string;
    finalPrice: number;
    boardingPointId?: string;
    roomTypeId?: string;
    installments?: {
        count: number;
        details: Installment[];
    };
    boardingCheckins?: Record<string, BoardingCheckinRecord>;
    onlinePayment?: {
        provider?: 'mercadopago' | 'custom_link';
        status?: 'pending' | 'approved' | 'rejected';
        amount?: number;
        depositPercent?: number;
        checkoutUrl?: string;
        externalRef?: string;
        createdAt?: string;
    };
    createdBy?: CreatorContext;
}

export interface CoordinatorCheckinEntry {
    status: 'boarded' | 'absent';
    checkedInAt: string;
    method: 'qr' | 'manual';
}

export interface CoordinatorCheckinRound {
    id: string;
    label: string;
    type: 'ida' | 'vuelta' | 'parada';
    createdAt: string;
    checkins: Record<string, CoordinatorCheckinEntry>;
}

export interface CoordinatorManifestSnapshotItem {
    key: string; // `${reservationId}:${passengerId}`
    reservationId: string;
    passengerId: string;
    fullName: string;
    dni: string;
    age: number | null;
    isMinor: boolean;
    phone: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    dietaryOrMedicalNotes?: string;
    boardingPointName: string;
    seatLabel: string;
    unitLabel: string;
    roomTypeName: string;
    pensionName: string;
}

export interface CoordinatorCheckinLink {
    id: string; // unguessable 32-char token
    tripId: string;
    tripDestination: string;
    tripDateIso: string;
    coordinatorName: string;
    coordinatorPhone?: string;
    active: boolean;
    expiresAt: string; // ISO string
    createdAt: string;
    createdByUid: string;
    updatedAt: string;
    passengersSnapshot: CoordinatorManifestSnapshotItem[];
    rounds: CoordinatorCheckinRound[];
}

export type Ticket = {
  id: string; 
  passengerId: string;
  reservationId: string;
  tripId: string;
  passengerName: string;
  passengerDni: string;
  qrCodeUrl: string;
  reservation: Reservation;
  boardingPointId?: string;
}


// --- New Employee and Seller Types ---

export interface Employee {
  id: string;
  name: string;
  username?: string;
  dni: string;
  phone: string;
  password?: string;
  fixedSalary?: number;
  email?: string;
  accessLevel?: EmployeeAccessLevel;
  warning?: string;
  twoFactor?: AccountTwoFactorConfig;
  suspended?: boolean;
  suspendedReason?: string;
  lastLoginAt?: string;
  passwordUpdatedAt?: string;
}

export type TwoFactorMethod = 'passkey' | 'totp' | 'email' | 'whatsapp' | 'backup';

export interface TwoFactorPasskey {
  id: string; // base64url credential ID
  publicKeySpki: string; // base64url DER SPKI public key
  algorithm: number; // COSE alg (-7 ES256, -257 RS256)
  label: string;
  createdAt: string;
  lastUsedAt?: string;
  transports?: string[];
}

export interface AccountTwoFactorConfig {
  enabled: boolean;
  totpEnabled?: boolean;
  secret?: string;
  passkeys?: TwoFactorPasskey[];
  emailOtpEnabled?: boolean;
  whatsappOtpEnabled?: boolean;
  whatsappPhone?: string;
  preferredMethod?: Exclude<TwoFactorMethod, 'backup'>;
  backupCodeHashes?: string[];
  hasBackupCodes?: boolean;
  backupCodesRemaining?: number;
  enabledAt?: string;
  lastVerifiedAt?: string;
}

export interface AdminSecurityPolicy {
  twoFactorEnabled?: boolean;
  actionPinEnabled?: boolean;
  actionPinHash?: string;
  sessionTimeoutMinutes?: number;
  maxFailedLoginAttempts?: number;
  lockoutMinutes?: number;
  requireStrongPasswords?: boolean;
  minPasswordLength?: number;
  notifyOnNewLogin?: boolean;
  notifyOnFailedAttempts?: boolean;
  restrictAccessHours?: boolean;
  accessHoursStart?: string;
  accessHoursEnd?: string;
  blockGoogleLoginForAdmin?: boolean;
  requireReauthForCriticalChanges?: boolean;
  auditLogEnabled?: boolean;
  allowedAdminEmails?: string[];
  forceLogoutAfter?: string;
}

export interface EmployeeSecurityPolicy {
  twoFactorMode?: 'disabled' | 'optional' | 'required';
  sessionTimeoutMinutes?: number;
  maxFailedLoginAttempts?: number;
  lockoutMinutes?: number;
  requireStrongPasswords?: boolean;
  minPasswordLength?: number;
  passwordRotationDays?: number;
  restrictWorkSchedule?: boolean;
  workDays?: number[];
  workHoursStart?: string;
  workHoursEnd?: string;
  allowEmployeeExports?: boolean;
  allowDeleteReservations?: boolean;
  allowModifyPrices?: boolean;
  allowAccessBilling?: boolean;
  allowViewFinancialReports?: boolean;
  maskClientContactInfo?: boolean;
  auditEmployeeActions?: boolean;
  forceLogoutAfter?: string;
}

export interface ClientSecurityPolicy {
  twoFactorOptional?: boolean;
  allowSelfRegistration?: boolean;
  allowGoogleAuth?: boolean;
  requireEmailVerification?: boolean;
  requireDniUnique?: boolean;
  requireStrongPasswords?: boolean;
  minPasswordLength?: number;
  maxFailedLoginAttempts?: number;
  lockoutMinutes?: number;
  sessionTimeoutMinutes?: number;
  allowDniEditInProfile?: boolean;
  maskPiiOnPublicTickets?: boolean;
  allowSelfCancelBooking?: boolean;
  antiSpamDelaySeconds?: number;
  notifyOnPasswordChange?: boolean;
  forceLogoutAfter?: string;
}

export interface SecurityPoliciesConfig {
  // Legacy top-level fields kept for backward compatibility
  sessionTimeoutMinutes?: number;
  requireStrongPasswords?: boolean;
  allowEmployeeExports?: boolean;
  auditLogEnabled?: boolean;
  allowedAdminEmails?: string[];
  // Granular per-role policies
  admin?: AdminSecurityPolicy;
  employees?: EmployeeSecurityPolicy;
  clients?: ClientSecurityPolicy;
}

export interface SecurityAuditLog {
  id?: string;
  timestamp: string;
  role: 'admin' | 'employee' | 'client';
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  action:
    | 'login_success'
    | 'login_failed'
    | 'login_blocked'
    | '2fa_enabled'
    | '2fa_disabled'
    | '2fa_verified'
    | '2fa_failed'
    | 'pin_updated'
    | 'policy_updated'
    | 'force_logout'
    | 'password_changed'
    | 'account_suspended';
  detail: string;
  severity: 'info' | 'warning' | 'critical';
  userAgent?: string;
}

export interface Seller {
  id: string;
  name: string;
  username?: string;
  dni: string;
  phone: string;
  useFixedCommission: boolean;
  fixedCommissionRate?: number;
}

export interface CommissionRule {
    id: string;
    from: number;
    to: number | 'infinite';
    rate: number;
}

export interface CommissionSettings {
    rules: CommissionRule[];
}

export interface Flyer {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'video';
  tourId: string | null;
  isGeneralPromotion: boolean;
  description?: string;
  promoLabel?: string;
  isActive?: boolean;
  isPinned?: boolean;
  order?: number;
  validUntil?: string | null;
  ctaLabel?: string;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}


// --- History & Archiving Types ---
export interface HistoryItem {
  id: string; // Can be tour id for reports, or a custom id for calendars
  name: string; // Display name, e.g., "Bariloche - 15/08/2025" or "Calendario 2025"
  data: any; // The actual data, e.g., ReportData or Bubble[]
  savedAt: string; // ISO date string
}


export type TransactionCategory =
  | 'Reservation Payment'
  | 'Transport Cost'
  | 'Hotel Cost'
  | 'Extra Cost'
  | 'Manual Expense'
  | 'External Commission'
  | 'Excursion Income';

export interface Transaction {
  id: string;
  amount: number;
  currency: 'ARS' | 'USD';
  date: Date;
  description: string;
  type: 'income' | 'expense';
  category: TransactionCategory;
  relatedId?: string;
  method?: string;
}

export type ActionType = 
  | 'fetchFeaturedTours' 
  | 'fetchAllTours' 
  | 'fetchPassengerByDNI' 
  | 'fetchFamilyGroup'
  | 'getFaqAnswer'
  | 'fetchTripDetailsByName'
  | 'searchTripsByAttribute'
  | 'fetchActiveReservations'
  | 'fetchPaymentStatus'
  | 'fetchBoardingPass'
  | 'getTripStatus'
  | 'askForChildren'
  | 'calculatePrebookingPrice'
  | 'fetchContactInfo'
  | 'fetchAvailableTags';
  
export interface ActionDescription {
  label: string;
  description: string;
}

export const actionDescriptions: Record<ActionType, ActionDescription> = {
  fetchFeaturedTours: {
    label: "Obtener Viajes Destacados",
    description: "Busca y muestra solo los viajes marcados como 'destacados'.",
  },
  fetchAllTours: {
    label: "Obtener Todos los Viajes",
    description: "Muestra un catálogo con todos los viajes activos y públicos.",
  },
  fetchPassengerByDNI: {
    label: "Buscar Pasajero por DNI",
    description: "Busca un pasajero usando el DNI ingresado y muestra su información.",
  },
  fetchFamilyGroup: {
    label: "Obtener Grupo Familiar",
    description: "Muestra todos los miembros del grupo familiar del usuario que ha iniciado sesión.",
  },
  getFaqAnswer: {
    label: "Obtener Respuesta de FAQ",
    description: "Proporciona una respuesta predefinida a una pregunta frecuente.",
  },
  fetchTripDetailsByName: {
    label: "Buscar Viaje por Nombre",
    description: "Busca un viaje cuyo destino coincida con el texto ingresado por el usuario.",
  },
  searchTripsByAttribute: {
    label: "Buscar Viajes por Etiqueta",
    description: "Filtra y muestra viajes que conten_gan las etiquetas temáticas seleccionadas.",
  },
  fetchActiveReservations: {
    label: "Obtener Reservas Activas",
    description: "Muestra los próximos viajes del usuario que ha iniciado sesión.",
  },
  fetchPaymentStatus: {
    label: "Obtener Estado de Pago",
    description: "Muestra el detalle de pagos y el saldo pendiente de una reserva seleccionada.",
  },
  fetchBoardingPass: {
    label: "Obtener Pase de Abordo",
    description: "Genera y muestra un resumen del pase de abordo para una reserva.",
  },
  getTripStatus: {
    label: "Obtener Estado de un Viaje (Admin)",
    description: "Muestra la capacidad total, ocupada y disponible de un viaje específico.",
  },
  askForChildren: {
    label: "Iniciar Pre-reserva (paso 1)",
    description: "Inicia el flujo para cotizar una reserva, preguntando por la cantidad total de pasajeros.",
  },
  calculatePrebookingPrice: {
    label: "Calcular Precio de Pre-reserva (paso 2)",
    description: "Calcula el precio final basado en el número de adultos y niños ingresado.",
  },
  fetchContactInfo: {
    label: "Obtener Información de Contacto",
    description: "Muestra el teléfono y email de contacto de la agencia.",
  },
  fetchAvailableTags: {
    label: "Cargar Etiquetas Disponibles",
    description: "Carga y muestra las etiquetas temáticas de los viajes como opciones.",
  },
};


export interface ChatbotNode {
  id: string;
  message: string;
  options: {
    text: string;
    next: string;
    action?: ActionType | undefined; // Allow undefined
    actionContext?: any;
    requiresAuth?: boolean;
    isExternalLink?: boolean;
  }[];
  isUserInput?: boolean;
  action?: ActionType;
  position?: { x: number, y: number };
}

export interface ChatbotState {
    selectedTags: string[];
}

export type LocationVoteSource = 'booking_geo' | 'public_page' | 'admin_manual';

export interface LocationVote {
    id?: string;
    province: string;
    city: string;
    neighborhood?: string;
    voterName?: string;
    voterWhatsapp?: string;
    voterEmail?: string;
    desiredDestination?: string;
    tourId?: string;
    estimatedPassengers?: number;
    preferredFrequency?: 'escapada' | 'vacaciones' | 'frecuente';
    comment?: string;
    source?: LocationVoteSource;
    latitude?: number;
    longitude?: number;
    createdAt: Date | string;
}

export type ZoneExpansionStatus = 'new' | 'evaluating' | 'planned' | 'enabled' | 'dismissed';

export interface ZoneExpansionMeta {
    status: ZoneExpansionStatus;
    targetVotes?: number;
    notes?: string;
    boardingPointId?: string;
    updatedAt?: string;
}

export interface ZoneExpansionSettings {
    defaultTargetVotes: number;
    zones: Record<string, ZoneExpansionMeta>;
}

export type ReactionType = 'like' | 'love' | 'fire' | 'party';

export type CommunityPostCategory =
    | 'novedad'
    | 'promo'
    | 'viaje'
    | 'encuesta'
    | 'galeria'
    | 'aviso';

export interface CommunityPollOption {
    id: string;
    label: string;
    votes: number;
}

export interface CommunityPoll {
    question: string;
    options: CommunityPollOption[];
    totalVotes: number;
    closesAt?: Date | string | null;
}

export interface CommunityReaction {
    id: string;
    type: ReactionType;
    userId: string;
    userName: string;
    createdAt: Date;
}

export interface CommunityComment {
    id: string;
    content: string;
    userId: string;
    userName: string;
    userAvatar?: string;
    userRole?: 'admin' | 'employee' | 'client';
    createdAt: Date;
    parentId?: string;
}

export interface CommunityPost {
    id: string;
    title?: string;
    content: string;
    category?: CommunityPostCategory;
    pinned?: boolean;
    commentsEnabled?: boolean;
    media?: {
        url: string;
        type: 'image' | 'video';
    }[];
    benefitId?: string;
    tripId?: string;
    poll?: CommunityPoll | null;
    visibility: 'public' | 'registered';
    status: 'active' | 'archived';
    createdBy: {
        uid: string;
        role: 'admin' | 'employee';
        name: string;
    };
    createdAt: Date;
    updatedAt: Date;
    reactionSummary: {
        likes: number;
        loves: number;
        fires?: number;
        parties?: number;
    };
    commentCount: number;
}

export type DiscountType = 'percentage' | 'fixed';
export type BenefitStatus = 'active' | 'inactive' | 'expired' | 'exhausted' | 'draft';
export type VisibilityScope = 'public' | 'registered' | 'private';
export type EligibleAudience = 'all' | 'selected' | 'recurrent';
export type BenefitCategory =
    | 'temporada'
    | 'bienvenida'
    | 'fidelidad'
    | 'cumpleanos'
    | 'grupos'
    | 'relampago'
    | 'general';

export type CouponLayoutPreset = 'minimal' | 'bold' | 'elegant' | 'ticket' | 'promo';
export type CouponPatternStyle = 'none' | 'dots' | 'stripes' | 'waves' | 'grid';

export interface BenefitDesign {
    backgroundColor?: string;
    secondaryColor?: string;
    textColor?: string;
    accentColor?: string;
    backgroundImageUrl?: string;
    layoutPreset?: CouponLayoutPreset;
    pattern?: CouponPatternStyle;
    badgeText?: string;
    footerText?: string;
    showLogo?: boolean;
    showDashedCut?: boolean;
}

export interface Benefit {
    id: string;
    code: string;
    title: string;
    description: string;
    category?: BenefitCategory;
    discountType: DiscountType;
    discountValue: number;
    minPurchaseAmount?: number;
    minPassengers?: number;
    applicableCategories?: string[];
    stackable?: boolean;
    featured?: boolean;
    terms?: string;
    maxUsesTotal: number;
    currentUsesTotal: number;
    maxUsesPerPassenger: number;
    maxPassengersPerUse: number;
    applicableTripIds: string[];
    eligibleAudience: EligibleAudience;
    selectedPassengerIds: string[];
    visibilityScope: VisibilityScope;
    publishToCommunity?: boolean;
    communityPostId?: string;
    status: BenefitStatus;
    validFrom: Date;
    validUntil: Date;
    autoApply?: boolean;
    design?: BenefitDesign;
    createdAt: Date;
    createdBy: string | { uid: string; name: string };
}

export interface BenefitRedemption {
    id: string;
    benefitId: string;
    benefitCode: string;
    passengerId: string;
    passengerName: string;
    bookingId?: string;
    tripId?: string;
    discountApplied: number;
    discountType: DiscountType;
    orderAmount?: number;
    savingsAmount?: number;
    usedAt: Date;
    appliedAt?: Date;
    appliedBy: string;
    source: 'manual' | 'auto' | 'booking';
}

export interface PassengerBenefit {
    id: string;
    benefitId: string;
    benefitCode: string;
    title: string;
    description: string;
    category?: BenefitCategory;
    discountType: DiscountType;
    discountValue: number;
    minPurchaseAmount?: number;
    minPassengers?: number;
    terms?: string;
    featured?: boolean;
    giftedBy?: string;
    design?: BenefitDesign;
    status: 'available' | 'used' | 'expired';
    applicableTripIds: string[];
    remainingUses: number;
    claimedAt: Date;
    expiresAt: Date;
    usedAt?: Date;
    usedInBookingId?: string;
}

export interface PassengerStats {
    totalTrips: number;
    completedTrips: number;
    totalSpent: number;
    lastTripDate?: Date;
}

// ==========================================
// SISTEMA DE SORTEO ÚNICO Y PUNTOS DE VIAJES
// ==========================================

export type RafflePrizeCategory =
    | 'trip'
    | 'benefit'
    | 'appliance'
    | 'experience'
    | 'cash_voucher'
    | 'custom';

export type RaffleStatus = 'draft' | 'active' | 'closed' | 'drawn' | 'cancelled';

export type RaffleLoyaltyTierRequirement = 'explorador' | 'viajero' | 'aventurero' | 'embajador';

export type RaffleEntryMethod =
    | 'points'
    | 'free'
    | 'code'
    | 'trip_holder'
    | 'paid_reservation'
    | 'min_spend'
    | 'loyalty_tier'
    | 'trivia_question'
    | 'birthday_month'
    | 'invite_friend'
    | 'referral_mission'
    | 'custom_method'
    | 'admin_grant';

export interface RaffleSecretCodeRule {
    code: string;
    ticketsGranted: number;
    description?: string;
    maxRedemptions?: number;
}

export interface RaffleWinnerRecord {
    rank: number;
    ticketNumber: number;
    entryId: string;
    passengerId: string;
    passengerName: string;
    passengerDniMasked?: string;
    prizeLabel: string;
    drawnAt: Date;
    verificationHash: string;
    isAlternate?: boolean;
}

export interface Raffle {
    id: string;
    title: string;
    subtitle?: string;
    description: string;
    prizeCategory: RafflePrizeCategory;
    prizeName: string;
    prizeValueLabel?: string;
    prizeImageUrl?: string;
    linkedTripId?: string;
    linkedTripDestination?: string;
    linkedBenefitId?: string;
    linkedBenefitCode?: string;
    accentColor?: string;
    featured?: boolean;

    // Participation methods configured by admin
    allowedMethods: RaffleEntryMethod[];
    pointsPerTicket: number;
    freeTicketsPerUser: number;
    tripHolderMinTrips: number;
    tripHolderRequiredTripId?: string;
    tripHolderTicketsGranted: number;
    paidReservationMinCount?: number;
    paidReservationTicketsGranted?: number;
    minSpendAmount?: number;
    minSpendTicketsGranted?: number;
    requiredLoyaltyTier?: RaffleLoyaltyTierRequirement;
    loyaltyTierTicketsGranted?: number;
    triviaQuestion?: string;
    triviaAcceptedAnswers?: string[];
    triviaHint?: string;
    triviaTicketsGranted?: number;
    birthdayTicketsGranted?: number;
    inviteFriendTicketsGranted?: number;
    inviteFriendMaxPerUser?: number;
    secretCodes: RaffleSecretCodeRule[];
    missionTitle?: string;
    missionInstructions?: string;
    missionTicketsGranted: number;
    customMethodTitle?: string;
    customMethodInstructions?: string;
    customMethodInputPlaceholder?: string;
    customMethodTicketsGranted?: number;

    // Limits & schedule
    maxTicketsPerUser: number; // 0 = sin límite
    maxTotalTickets: number; // 0 = sin límite
    winnersCount: number;
    allowMultipleWinsPerUser?: boolean;
    startsAt: Date;
    endsAt: Date;
    drawScheduledAt?: Date;
    terms?: string;

    // Live state
    status: RaffleStatus;
    totalTicketsIssued: number;
    uniqueParticipantsCount: number;
    lastTicketNumber: number;
    winners: RaffleWinnerRecord[];
    drawSeed?: string;
    drawVerificationCode?: string;
    drawnAt?: Date;
    drawnBy?: string;

    createdAt: Date;
    createdBy: string;
    updatedAt?: Date;
}

export type RaffleEntryStatus = 'approved' | 'pending' | 'rejected';

export interface RaffleEntry {
    id: string;
    raffleId: string;
    passengerId: string;
    passengerName: string;
    passengerDniMasked?: string;
    method: RaffleEntryMethod;
    ticketsCount: number;
    ticketNumbers: number[];
    pointsSpent: number;
    codeUsed?: string;
    missionNote?: string;
    status: RaffleEntryStatus;
    grantedBy?: string;
    createdAt: Date;
    approvedAt?: Date;
}

export interface TravelPointsConfig {
    pointsPerConfirmedTrip: number;
    pointsPerPaidReservationBonus: number;
    pointsPerSpentStep: number;
    pointsPerSpentUnit: number;
    welcomePoints: number;
    updatedAt?: Date;
    updatedBy?: string;
}

export type RafflePointTxType =
    | 'admin_bonus'
    | 'admin_deduct'
    | 'raffle_spend'
    | 'raffle_refund';

export interface RafflePointTransaction {
    id: string;
    passengerId: string;
    passengerName?: string;
    type: RafflePointTxType;
    points: number; // positive for credit, negative for spend/deduct
    reason: string;
    raffleId?: string;
    raffleTitle?: string;
    createdAt: Date;
    createdBy?: string;
}

