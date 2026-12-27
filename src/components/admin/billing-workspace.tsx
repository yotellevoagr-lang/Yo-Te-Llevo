"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { auth } from "@/lib/firebase";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IsoDatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
    Receipt,
    Settings2,
    Plus,
    Download,
    CheckCircle2,
    XCircle,
    Loader2,
    Wifi,
    WifiOff,
    FileText,
    Building2,
    Hash,
    Calendar,
    User,
    DollarSign,
    RefreshCw,
    AlertTriangle,
    Info,
    Search,
    Trash2,
    Copy,
    QrCode,
    Undo2,
    FileSpreadsheet,
    Server,
    ShieldCheck,
    ExternalLink,
    Ticket,
    Palette,
} from "lucide-react";
import { getDocumentById, saveDocument, getAllFromCollection_client } from "@/lib/firestore-services";
import type {
    ArcaSettings,
    ArcaInvoice,
    ArcaInvoiceItem,
    ArcaTributo,
    GeneralSettings,
    Reservation,
    Tour,
    Passenger,
} from "@/lib/types";
import {
    VOUCHER_META,
    DOC_TYPES,
    IVA_CONDITIONS,
    IVA_RATE_OPTIONS,
    CONCEPT_TYPES,
    SALE_CONDITIONS,
    TRIBUTO_TYPES,
    formatCuit,
    validateCuit,
    formatVoucherNumber,
    formatCurrencyAr,
    arcaDateToDisplay,
    computeVoucherTotals,
    validateInvoiceBeforeEmit,
    computeBillingMetrics,
    buildArcaQrUrl,
    round2,
} from "@/lib/arca-utils";
import { downloadOfficialArcaPdf, generateArcaQrDataUrl } from "@/lib/arca-pdf";
import {
    downloadPrettyCsv,
    downloadPrettyExcel,
    type ExportSheetConfig,
} from "@/lib/pretty-export";
import { ExportMenuButton } from "@/components/admin/export-menu-button";

const InvoiceDesignStudio = dynamic(
    () => import("@/components/admin/invoice-design-studio").then((m) => m.InvoiceDesignStudio),
    { ssr: false }
);

const DEFAULT_SETTINGS: ArcaSettings = {
    razonSocial: "",
    nombreFantasia: "",
    cuit: "",
    ingresosBrutos: "",
    inicioActividades: "",
    domicilio: "",
    ciudad: "",
    provincia: "Buenos Aires",
    codigoPostal: "",
    ivaCondition: "6",
    puntoVenta: 1,
    defaultVoucherType: 11,
    defaultConcept: 2,
    defaultSaleCondition: "Contado",
    defaultCurrency: "PES",
    mode: "homo",
    footerNote: "",
    autoDownloadPdf: true,
    includeDuplicateCopy: false,
};

function todayInput(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function inputToArcaDate(s: string): string {
    return (s || "").replace(/-/g, "");
}

function createEmptyItem(defaultIvaRate = 21): ArcaInvoiceItem {
    return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        description: "",
        quantity: 1,
        unitPrice: 0,
        discountPercent: 0,
        ivaRate: defaultIvaRate,
        taxMode: "gravado",
        subtotal: 0,
    };
}

export interface BillingWorkspaceDemoData {
    settings: ArcaSettings;
    invoices: ArcaInvoice[];
    reservations?: Reservation[];
    tours?: Tour[];
    passengers?: Passenger[];
}

export interface BillingWorkspaceProps {
    initialTab?: "new" | "history" | "consult" | "design" | "config";
    initialDemoData?: BillingWorkspaceDemoData;
}

interface ConnectionTestResult {
    success: boolean;
    hasCert: boolean;
    message: string;
    wsfeStatus?: { appServer: string; dbServer: string; authServer: string; healthy: boolean } | null;
    certInfo?: {
        subject: string;
        issuer: string;
        validFrom: string;
        validTo: string;
        daysRemaining: number;
        isExpired: boolean;
    } | null;
    tokenExpiration?: string;
}

export function BillingWorkspace({ initialTab = "new", initialDemoData }: BillingWorkspaceProps) {
    const { toast } = useToast();
    const [tab, setTab] = useState<"new" | "history" | "consult" | "design" | "config">(initialTab);
    const [loading, setLoading] = useState(!initialDemoData);
    const [savingSettings, setSavingSettings] = useState(false);

    const [settings, setSettings] = useState<ArcaSettings>(
        initialDemoData ? { ...DEFAULT_SETTINGS, ...initialDemoData.settings } : DEFAULT_SETTINGS
    );
    const [siteLogoUrl, setSiteLogoUrl] = useState<string | null>(null);
    const [invoices, setInvoices] = useState<ArcaInvoice[]>(initialDemoData?.invoices || []);
    const [reservations, setReservations] = useState<Reservation[]>(initialDemoData?.reservations || []);
    const [tours, setTours] = useState<Tour[]>(initialDemoData?.tours || []);
    const [passengers, setPassengers] = useState<Passenger[]>(initialDemoData?.passengers || []);

    // Emission state
    const [voucherType, setVoucherType] = useState<number>(
        initialDemoData?.settings?.defaultVoucherType || 11
    );
    const [concept, setConcept] = useState<number>(initialDemoData?.settings?.defaultConcept || 2);
    const [currency, setCurrency] = useState<"PES" | "DOL">(
        initialDemoData?.settings?.defaultCurrency || "PES"
    );
    const [currencyRate, setCurrencyRate] = useState<string>("1");
    const [saleCondition, setSaleCondition] = useState<string>(
        initialDemoData?.settings?.defaultSaleCondition || "Contado"
    );
    const [docTipo, setDocTipo] = useState<number>(96);
    const [docNro, setDocNro] = useState<string>("");
    const [clientName, setClientName] = useState<string>("");
    const [clientAddress, setClientAddress] = useState<string>("");
    const [clientEmail, setClientEmail] = useState<string>("");
    const [clientIvaCondition, setClientIvaCondition] = useState<number>(5);
    const [serviceFrom, setServiceFrom] = useState<string>(todayInput());
    const [serviceTo, setServiceTo] = useState<string>(todayInput());
    const [paymentDueDate, setPaymentDueDate] = useState<string>(todayInput());
    const [observations, setObservations] = useState<string>("");
    const [items, setItems] = useState<ArcaInvoiceItem[]>([
        {
            id: "initial-1",
            description: "Servicio de viaje y turismo",
            quantity: 1,
            unitPrice: 0,
            discountPercent: 0,
            ivaRate: 21,
            taxMode: "gravado",
            subtotal: 0,
        },
    ]);
    const [tributos, setTributos] = useState<ArcaTributo[]>([]);
    const [assocTipo, setAssocTipo] = useState<string>("11");
    const [assocPtoVta, setAssocPtoVta] = useState<string>("1");
    const [assocNro, setAssocNro] = useState<string>("");
    const [linkedReservationId, setLinkedReservationId] = useState<string>("");
    const [linkedTripId, setLinkedTripId] = useState<string>("");
    const [linkedTripDestination, setLinkedTripDestination] = useState<string>("");
    const [selectedReservationKey, setSelectedReservationKey] = useState<string>("");
    const [fillAmountMode, setFillAmountMode] = useState<"total" | "paid">("total");

    const [issuingInvoice, setIssuingInvoice] = useState(false);
    const [nextNumberPreview, setNextNumberPreview] = useState<number | null>(null);
    const [loadingNextNumber, setLoadingNextNumber] = useState(false);
    const [justIssued, setJustIssued] = useState<ArcaInvoice | null>(null);

    // History filters & preview modal
    const [historySearch, setHistorySearch] = useState("");
    const [historyTypeFilter, setHistoryTypeFilter] = useState<string>("all");
    const [historyModeFilter, setHistoryModeFilter] = useState<string>("all");
    const [loadingInvoices, setLoadingInvoices] = useState(false);
    const [previewInvoice, setPreviewInvoice] = useState<ArcaInvoice | null>(null);
    const [previewQrDataUrl, setPreviewQrDataUrl] = useState<string>("");

    // Consult ARCA (FECompConsultar)
    const [consultPtoVta, setConsultPtoVta] = useState<string>(
        String(initialDemoData?.settings?.puntoVenta || 1)
    );
    const [consultTipo, setConsultTipo] = useState<string>("11");
    const [consultNro, setConsultNro] = useState<string>("1");
    const [consultingArca, setConsultingArca] = useState(false);
    const [consultResult, setConsultResult] = useState<any | null>(null);
    const [consultError, setConsultError] = useState<string | null>(null);

    // Config diagnostics & Points of Sale
    const [testingConn, setTestingConn] = useState(false);
    const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
    const [loadingPos, setLoadingPos] = useState(false);
    const [arcaPointsOfSale, setArcaPointsOfSale] = useState<
        Array<{ nro: number; emissionType: string; blocked: boolean; dropDate?: string }>
    >([]);

    const loadAllData = useCallback(async () => {
        if (initialDemoData) return;
        setLoading(true);
        try {
            const [s, generalS, invs, resvs, trs, paxs] = await Promise.all([
                getDocumentById<ArcaSettings>("settings", "arca").catch(() => null),
                getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
                getAllFromCollection_client<ArcaInvoice & { id: string }>("invoices").catch(() => []),
                getAllFromCollection_client<Reservation>("reservations").catch(() => []),
                getAllFromCollection_client<Tour>("tours").catch(() => []),
                getAllFromCollection_client<Passenger>("passengers").catch(() => []),
            ]);
            setSiteLogoUrl(generalS?.logoUrl || null);
            if (s) {
                const merged = { ...DEFAULT_SETTINGS, ...s };
                setSettings(merged);
                setVoucherType(merged.defaultVoucherType || 11);
                setConcept(merged.defaultConcept || 2);
                setSaleCondition(merged.defaultSaleCondition || "Contado");
                setCurrency(merged.defaultCurrency || "PES");
                setConsultPtoVta(String(merged.puntoVenta || 1));
                setAssocPtoVta(String(merged.puntoVenta || 1));
            }
            const sortedInvs = [...invs].sort((a, b) =>
                String(b.createdAt || b.date || "").localeCompare(String(a.createdAt || a.date || ""))
            );
            setInvoices(sortedInvs);
            setReservations(resvs);
            setTours(trs);
            setPassengers(paxs);
        } finally {
            setLoading(false);
        }
    }, [initialDemoData]);

    useEffect(() => {
        loadAllData();
    }, [loadAllData]);

    const refreshInvoices = useCallback(async () => {
        if (initialDemoData) return;
        setLoadingInvoices(true);
        try {
            const invs = await getAllFromCollection_client<ArcaInvoice & { id: string }>("invoices");
            const sorted = [...invs].sort((a, b) =>
                String(b.createdAt || b.date || "").localeCompare(String(a.createdAt || a.date || ""))
            );
            setInvoices(sorted);
        } catch {
            toast({ title: "Error", description: "No se pudo actualizar el historial.", variant: "destructive" });
        } finally {
            setLoadingInvoices(false);
        }
    }, [initialDemoData, toast]);

    useEffect(() => {
        if (!previewInvoice) {
            setPreviewQrDataUrl("");
            return;
        }
        const qrUrl = previewInvoice.qrUrl || buildArcaQrUrl(previewInvoice, settings.cuit || "");
        generateArcaQrDataUrl(qrUrl)
            .then(setPreviewQrDataUrl)
            .catch(() => setPreviewQrDataUrl(""));
    }, [previewInvoice, settings.cuit]);

    const currentMeta = VOUCHER_META[voucherType] || VOUCHER_META[11];

    const computedTotals = useMemo(
        () => computeVoucherTotals(items, voucherType, tributos),
        [items, voucherType, tributos]
    );

    const preflightErrors = useMemo(() => {
        return validateInvoiceBeforeEmit({
            emitterCuit: settings.cuit,
            puntoVenta: settings.puntoVenta,
            voucherType,
            concept,
            clientName,
            clientDocType: docTipo,
            clientDocNumber: docNro,
            clientIvaCondition,
            items: computedTotals.items,
            total: computedTotals.total,
            serviceFrom,
            serviceTo,
            associatedVoucher: currentMeta.requiresAssociatedVoucher
                ? {
                      tipo: Number(assocTipo) || 0,
                      ptoVta: Number(assocPtoVta) || 0,
                      nro: Number(assocNro) || 0,
                  }
                : undefined,
        });
    }, [
        settings.cuit,
        settings.puntoVenta,
        voucherType,
        concept,
        clientName,
        docTipo,
        docNro,
        clientIvaCondition,
        computedTotals.items,
        computedTotals.total,
        serviceFrom,
        serviceTo,
        currentMeta.requiresAssociatedVoucher,
        assocTipo,
        assocPtoVta,
        assocNro,
    ]);

    const emitterCuitCheck = useMemo(() => validateCuit(settings.cuit || ""), [settings.cuit]);
    const clientDocCheck = useMemo(
        () => (docTipo === 80 || docTipo === 86 ? validateCuit(docNro) : null),
        [docTipo, docNro]
    );

    const metrics = useMemo(() => computeBillingMetrics(invoices), [invoices]);

    const filteredInvoices = useMemo(() => {
        const q = historySearch.trim().toLowerCase();
        return invoices.filter((inv) => {
            if (historyTypeFilter !== "all" && String(inv.invoiceType) !== historyTypeFilter) return false;
            if (historyModeFilter !== "all" && inv.mode !== historyModeFilter) return false;
            if (!q) return true;
            const num = formatVoucherNumber(inv.puntoVenta, inv.invoiceNumber).toLowerCase();
            return (
                inv.clientName.toLowerCase().includes(q) ||
                (inv.clientDocNumber || "").toLowerCase().includes(q) ||
                (inv.cae || "").toLowerCase().includes(q) ||
                num.includes(q) ||
                (inv.invoiceTypeName || "").toLowerCase().includes(q)
            );
        });
    }, [invoices, historySearch, historyTypeFilter, historyModeFilter]);

    const toursById = useMemo(() => new Map(tours.map((t) => [t.id, t])), [tours]);
    const passengersById = useMemo(() => new Map(passengers.map((p) => [p.id, p])), [passengers]);

    const applyReservationQuickFill = (resId: string, modeOverride?: "total" | "paid") => {
        setSelectedReservationKey(resId);
        const res = reservations.find((r) => r.id === resId);
        if (!res) return;
        const tour = toursById.get(res.tripId);
        const leadPax = res.passengerIds?.[0] ? passengersById.get(res.passengerIds[0]) : undefined;
        const useMode = modeOverride || fillAmountMode;
        const paidSum = (res.installments?.details || [])
            .filter((i) => i.isPaid)
            .reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
        const amountToBill = useMode === "paid" && paidSum > 0 ? paidSum : Number(res.finalPrice) || 0;

        setClientName(leadPax?.fullName || res.passenger || "");
        if (leadPax?.dni) {
            setDocTipo(96);
            setDocNro(leadPax.dni);
        }
        if (leadPax?.email) setClientEmail(leadPax.email);
        const addr = [leadPax?.street, leadPax?.addressNumber, leadPax?.city, leadPax?.province]
            .filter(Boolean)
            .join(" ");
        if (addr) setClientAddress(addr);
        setClientIvaCondition(5);

        const defaultRate = currentMeta.noIva ? 0 : 21;
        const netUnit = defaultRate > 0 ? round2(amountToBill / (1 + defaultRate / 100)) : round2(amountToBill);
        const desc = tour
            ? `Paquete turístico ${tour.destination} (${res.paxCount} pasajero${res.paxCount > 1 ? "s" : ""})${useMode === "paid" ? " - Seña / Pago parcial" : ""}`
            : `Servicio de turismo (${res.paxCount} pasajero${res.paxCount > 1 ? "s" : ""})`;

        setItems([
            {
                id: `res-${res.id}`,
                description: desc,
                quantity: 1,
                unitPrice: netUnit,
                discountPercent: 0,
                ivaRate: defaultRate,
                taxMode: "gravado",
                subtotal: netUnit,
            },
        ]);
        setLinkedReservationId(res.id);
        setLinkedTripId(res.tripId);
        setLinkedTripDestination(tour?.destination || "");
        setObservations(`Reserva #${res.id.slice(0, 8)}${tour ? ` — ${tour.destination}` : ""}`);
        toast({
            title: "Reserva cargada",
            description: `Se completaron los datos de ${leadPax?.fullName || res.passenger}.`,
        });
    };

    const handleStartCreditNote = (inv: ArcaInvoice) => {
        const meta = VOUCHER_META[inv.invoiceType] || VOUCHER_META[11];
        setVoucherType(meta.creditNoteCode);
        setConcept(inv.concept || 2);
        setCurrency(inv.currency || "PES");
        setCurrencyRate(String(inv.currencyRate || 1));
        setSaleCondition(inv.saleCondition || "Contado");
        setDocTipo(inv.clientDocType || 96);
        setDocNro(inv.clientDocNumber || "");
        setClientName(inv.clientName || "");
        setClientAddress(inv.clientAddress || "");
        setClientEmail(inv.clientEmail || "");
        setClientIvaCondition(inv.clientIvaCondition || 5);
        setAssocTipo(String(inv.invoiceType));
        setAssocPtoVta(String(inv.puntoVenta));
        setAssocNro(String(inv.invoiceNumber));
        setItems(
            (inv.items && inv.items.length > 0 ? inv.items : [createEmptyItem(0)]).map((it, idx) => ({
                ...it,
                id: `nc-${idx}-${Date.now()}`,
            }))
        );
        setTributos(inv.tributos ? [...inv.tributos] : []);
        setObservations(
            `Anulación de ${inv.invoiceTypeName} ${formatVoucherNumber(inv.puntoVenta, inv.invoiceNumber)}`
        );
        setTab("new");
        toast({
            title: "Nota de Crédito preparada",
            description: `Asociada a ${inv.invoiceTypeName} ${formatVoucherNumber(inv.puntoVenta, inv.invoiceNumber)}.`,
        });
    };

    const getArcaAuthHeaders = async (extra?: Record<string, string>): Promise<Record<string, string>> => {
        const currentUser = auth?.currentUser;
        if (!currentUser) {
            throw new Error("Tu sesión administrativa expiró. Volvé a iniciar sesión para operar con ARCA.");
        }
        const idToken = await currentUser.getIdToken();
        return {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
            ...(extra || {}),
        };
    };

    const handleCheckNextNumber = async () => {
        if (!emitterCuitCheck.valid) {
            toast({ title: "CUIT inválido", description: emitterCuitCheck.reason, variant: "destructive" });
            return;
        }
        setLoadingNextNumber(true);
        try {
            const headers = await getArcaAuthHeaders();
            const res = await fetch("/api/arca/last-voucher", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    mode: settings.mode || "homo",
                    cuit: settings.cuit,
                    puntoVenta: settings.puntoVenta || 1,
                    tipoComprobante: voucherType,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "No se pudo consultar el próximo número.");
            setNextNumberPreview(data.nextNumber);
            toast({
                title: "Numeración consultada en ARCA",
                description: `Último autorizado: #${data.lastNumber} → Próximo: #${data.nextNumber}`,
            });
        } catch (err: any) {
            toast({ title: "Error consultando numeración", description: err.message, variant: "destructive" });
        } finally {
            setLoadingNextNumber(false);
        }
    };

    const handleIssueInvoice = async () => {
        if (preflightErrors.length > 0) {
            toast({
                title: "Revisá los datos antes de emitir",
                description: preflightErrors[0],
                variant: "destructive",
            });
            return;
        }

        setIssuingInvoice(true);
        try {
            const associatedVoucher = currentMeta.requiresAssociatedVoucher
                ? {
                      tipo: Number(assocTipo),
                      ptoVta: Number(assocPtoVta),
                      nro: Number(assocNro),
                  }
                : undefined;

            const payload = {
                mode: settings.mode || "homo",
                cuit: settings.cuit,
                puntoVenta: settings.puntoVenta || 1,
                tipoComprobante: voucherType,
                concepto: concept,
                docTipo,
                docNro: docTipo === 99 ? "0" : docNro,
                condicionIvaReceptorId: clientIvaCondition,
                impTotal: computedTotals.total,
                impTotConc: computedTotals.netoNoGravado,
                impNeto: computedTotals.netoGravado,
                impIVA: computedTotals.ivaAmount,
                impTrib: computedTotals.tributosAmount,
                impOpEx: computedTotals.netoExento,
                monId: currency,
                monCotiz: currency === "DOL" ? Number(currencyRate) || 1 : 1,
                fchServDesde: inputToArcaDate(serviceFrom),
                fchServHasta: inputToArcaDate(serviceTo),
                fchVtoPago: inputToArcaDate(paymentDueDate),
                ivaItems: computedTotals.ivaBreakdown.map((r) => ({
                    id: r.id,
                    baseImp: r.baseImp,
                    importe: r.importe,
                })),
                tributos,
                associatedVoucher,
                reservationId: linkedReservationId || undefined,
            };

            const headers = await getArcaAuthHeaders();
            const res = await fetch("/api/arca/invoice", {
                method: "POST",
                headers,
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "ARCA rechazó el comprobante.");

            const invoiceRecord: ArcaInvoice = {
                invoiceNumber: data.invoiceNumber,
                invoiceType: voucherType,
                invoiceTypeName: currentMeta.name,
                puntoVenta: settings.puntoVenta || 1,
                cae: data.cae,
                caeExpiration: data.caeExpiration,
                clientName: clientName.trim(),
                clientAddress: clientAddress.trim() || undefined,
                clientEmail: clientEmail.trim() || undefined,
                clientDocType: docTipo,
                clientDocTypeName: DOC_TYPES[docTipo] || String(docTipo),
                clientDocNumber: docTipo === 99 ? "0" : docNro.trim(),
                clientIvaCondition,
                clientIvaConditionName: IVA_CONDITIONS[clientIvaCondition] || "Consumidor Final",
                saleCondition,
                concept,
                currency,
                currencyRate: currency === "DOL" ? Number(currencyRate) || 1 : 1,
                items: computedTotals.items,
                subtotal: computedTotals.subtotal,
                netoGravado: computedTotals.netoGravado,
                netoNoGravado: computedTotals.netoNoGravado,
                netoExento: computedTotals.netoExento,
                ivaAmount: computedTotals.ivaAmount,
                tributosAmount: computedTotals.tributosAmount,
                tributos,
                ivaBreakdown: computedTotals.ivaBreakdown,
                total: computedTotals.total,
                date: data.fecha,
                serviceFrom: inputToArcaDate(serviceFrom),
                serviceTo: inputToArcaDate(serviceTo),
                paymentDueDate: inputToArcaDate(paymentDueDate),
                associatedVoucher,
                reservationId: linkedReservationId || undefined,
                tripId: linkedTripId || undefined,
                tripDestination: linkedTripDestination || undefined,
                mode: settings.mode || "homo",
                status: "authorized",
                observations: observations.trim() || undefined,
                arcaObservations: data.observations || [],
                qrUrl: data.qrUrl,
                createdAt: new Date().toISOString(),
            };

            if (!initialDemoData) {
                const savedId = await saveDocument("invoices", invoiceRecord);
                invoiceRecord.id = savedId;
            } else {
                invoiceRecord.id = `demo-${Date.now()}`;
            }

            setInvoices((prev) => [invoiceRecord, ...prev]);
            setJustIssued(invoiceRecord);
            setNextNumberPreview(data.invoiceNumber + 1);

            toast({
                title: "Comprobante autorizado por ARCA",
                description: `${currentMeta.name} ${formatVoucherNumber(invoiceRecord.puntoVenta, invoiceRecord.invoiceNumber)} · CAE ${data.cae}`,
            });

            if (settings.autoDownloadPdf !== false) {
                await downloadOfficialArcaPdf(invoiceRecord, settings, { siteLogoUrl });
            }

            setClientName("");
            setDocNro("");
            setClientAddress("");
            setClientEmail("");
            setObservations("");
            setAssocNro("");
            setLinkedReservationId("");
            setLinkedTripId("");
            setLinkedTripDestination("");
            setSelectedReservationKey("");
            setItems([createEmptyItem(currentMeta.noIva ? 0 : 21)]);
            setTributos([]);
        } catch (err: any) {
            toast({ title: "Error al emitir en ARCA", description: err.message, variant: "destructive" });
        } finally {
            setIssuingInvoice(false);
        }
    };

    const handleSaveSettings = async () => {
        if (settings.cuit && !validateCuit(settings.cuit).valid) {
            toast({
                title: "CUIT inválido",
                description: validateCuit(settings.cuit).reason,
                variant: "destructive",
            });
            return;
        }
        setSavingSettings(true);
        try {
            if (!initialDemoData) {
                await saveDocument("settings", settings, "arca");
            }
            toast({
                title: "Configuración fiscal guardada",
                description: "Los datos de facturación ARCA fueron actualizados.",
            });
        } catch {
            toast({ title: "Error", description: "No se pudo guardar la configuración.", variant: "destructive" });
        } finally {
            setSavingSettings(false);
        }
    };

    const handleTestConnection = async (forceRefresh = false) => {
        setTestingConn(true);
        setTestResult(null);
        try {
            const headers = await getArcaAuthHeaders();
            const res = await fetch("/api/arca/test-connection", {
                method: "POST",
                headers,
                body: JSON.stringify({ mode: settings.mode || "homo", forceRefresh }),
            });
            const data = await res.json();
            setTestResult(data);
        } catch (err: any) {
            setTestResult({
                success: false,
                hasCert: false,
                message: `Error de red: ${err.message}`,
            });
        } finally {
            setTestingConn(false);
        }
    };

    const handleFetchPointsOfSale = async () => {
        if (!emitterCuitCheck.valid) {
            toast({ title: "CUIT inválido", description: "Ingresá un CUIT emisor válido primero.", variant: "destructive" });
            return;
        }
        setLoadingPos(true);
        try {
            const headers = await getArcaAuthHeaders();
            const res = await fetch("/api/arca/points-of-sale", {
                method: "POST",
                headers,
                body: JSON.stringify({ mode: settings.mode || "homo", cuit: settings.cuit }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "No se pudieron obtener los puntos de venta.");
            setArcaPointsOfSale(data.pointsOfSale || []);
            toast({
                title: "Puntos de venta obtenidos",
                description: `Se encontraron ${data.pointsOfSale?.length || 0} punto(s) habilitados en ARCA.`,
            });
        } catch (err: any) {
            toast({ title: "Error consultando puntos de venta", description: err.message, variant: "destructive" });
        } finally {
            setLoadingPos(false);
        }
    };

    const handleConsultArca = async () => {
        setConsultingArca(true);
        setConsultResult(null);
        setConsultError(null);
        try {
            const headers = await getArcaAuthHeaders();
            const res = await fetch("/api/arca/consult", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    mode: settings.mode || "homo",
                    cuit: settings.cuit,
                    puntoVenta: Number(consultPtoVta),
                    tipoComprobante: Number(consultTipo),
                    numeroComprobante: Number(consultNro),
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "No se encontró el comprobante.");
            setConsultResult(data.voucher);
        } catch (err: any) {
            setConsultError(err.message);
        } finally {
            setConsultingArca(false);
        }
    };

    const handleImportConsultedVoucher = async () => {
        if (!consultResult) return;
        const alreadyExists = invoices.some(
            (i) =>
                i.puntoVenta === consultResult.ptoVta &&
                i.invoiceType === consultResult.cbteTipo &&
                i.invoiceNumber === consultResult.cbteDesde
        );
        if (alreadyExists) {
            toast({ title: "Ya existe en tu historial", description: "Ese comprobante ya está guardado." });
            return;
        }
        const imported: ArcaInvoice = {
            invoiceNumber: consultResult.cbteDesde,
            invoiceType: consultResult.cbteTipo,
            invoiceTypeName: consultResult.voucherTypeName,
            puntoVenta: consultResult.ptoVta,
            cae: consultResult.codAutorizacion,
            caeExpiration: consultResult.fchVto,
            clientName: `Cliente ${consultResult.docTypeName} ${consultResult.docNro}`,
            clientDocType: consultResult.docTipo,
            clientDocTypeName: consultResult.docTypeName,
            clientDocNumber: consultResult.docNro,
            concept: consultResult.concepto,
            currency: consultResult.monId === "DOL" ? "DOL" : "PES",
            currencyRate: consultResult.monCotiz || 1,
            items: [
                {
                    description: "Comprobante recuperado desde ARCA (FECompConsultar)",
                    quantity: 1,
                    unitPrice: consultResult.impNeto || consultResult.impTotal,
                    ivaRate: 0,
                    subtotal: consultResult.impNeto || consultResult.impTotal,
                    total: consultResult.impTotal,
                },
            ],
            subtotal: consultResult.impNeto,
            netoGravado: consultResult.impNeto,
            netoNoGravado: consultResult.impTotConc,
            netoExento: consultResult.impOpEx,
            ivaAmount: consultResult.impIVA,
            tributosAmount: consultResult.impTrib,
            total: consultResult.impTotal,
            date: consultResult.cbteFch,
            serviceFrom: consultResult.fchServDesde,
            serviceTo: consultResult.fchServHasta,
            paymentDueDate: consultResult.fchVtoPago,
            mode: settings.mode || "homo",
            status: "authorized",
            qrUrl: consultResult.qrUrl,
            createdAt: new Date().toISOString(),
        };
        if (!initialDemoData) {
            const id = await saveDocument("invoices", imported);
            imported.id = id;
        } else {
            imported.id = `imp-${Date.now()}`;
        }
        setInvoices((prev) => [imported, ...prev]);
        toast({ title: "Comprobante importado", description: "Se agregó correctamente a tu historial local." });
    };

    const buildLibroIvaSheet = (): ExportSheetConfig => {
        const filteredMetrics = computeBillingMetrics(filteredInvoices);
        const emitterParts: string[] = [];
        if (settings.razonSocial) emitterParts.push(`Emisor: ${settings.razonSocial}`);
        if (settings.cuit) emitterParts.push(`CUIT: ${formatCuit(settings.cuit)}`);
        if (historySearch.trim()) emitterParts.push(`Filtro: "${historySearch.trim()}"`);

        const rows = filteredInvoices.map((inv) => {
            const meta = VOUCHER_META[inv.invoiceType];
            const sign = meta?.kind === "nc" ? -1 : 1;
            return {
                date: arcaDateToDisplay(inv.date),
                voucherType: inv.invoiceTypeName || meta?.name || `Tipo ${inv.invoiceType}`,
                arcaCode: inv.invoiceType,
                puntoVenta: String(inv.puntoVenta).padStart(5, "0"),
                number: String(inv.invoiceNumber).padStart(8, "0"),
                docType: inv.clientDocTypeName || DOC_TYPES[inv.clientDocType] || String(inv.clientDocType),
                docNumber: inv.clientDocNumber || "0",
                clientName: inv.clientName || "Consumidor Final",
                ivaCondition:
                    inv.clientIvaConditionName ||
                    (inv.clientIvaCondition ? IVA_CONDITIONS[inv.clientIvaCondition] : "—"),
                currency: inv.currency || "PES",
                rate: Number(inv.currencyRate) || 1,
                netoGravado: round2((inv.netoGravado ?? inv.subtotal ?? 0) * sign),
                noGravado: round2((inv.netoNoGravado ?? 0) * sign),
                exento: round2((inv.netoExento ?? 0) * sign),
                iva: round2((inv.ivaAmount ?? 0) * sign),
                tributos: round2((inv.tributosAmount ?? 0) * sign),
                total: round2((inv.total ?? 0) * sign),
                cae: inv.cae || "—",
                caeExp: arcaDateToDisplay(inv.caeExpiration),
                mode: inv.mode === "prod" ? "Producción" : "Homologación",
            };
        });

        const sumField = (key: "netoGravado" | "noGravado" | "exento" | "iva" | "tributos" | "total") =>
            round2(rows.reduce((acc, r) => acc + r[key], 0));

        return {
            name: "Libro IVA Ventas",
            title: "Libro IVA Ventas — Facturación Electrónica ARCA",
            subtitle: emitterParts.join(" · ") || "Registro fiscal de comprobantes emitidos",
            kpis: [
                {
                    label: "Facturas / ND",
                    value: filteredMetrics.totalInvoicesCount.toLocaleString("es-AR"),
                    tone: "info",
                },
                {
                    label: "Notas de Crédito",
                    value: filteredMetrics.totalCreditNotesCount.toLocaleString("es-AR"),
                    tone: filteredMetrics.totalCreditNotesCount > 0 ? "warning" : "neutral",
                },
                {
                    label: "Facturado Neto",
                    value: formatCurrencyAr(filteredMetrics.netInvoiced, "PES"),
                    tone: "success",
                },
                {
                    label: "IVA Neto",
                    value: formatCurrencyAr(filteredMetrics.totalIva, "PES"),
                    tone: "neutral",
                },
            ],
            columns: [
                { key: "date", header: "Fecha", align: "center", minWidth: 12 },
                {
                    key: "voucherType",
                    header: "Tipo Comprobante",
                    minWidth: 18,
                    tone: (v) =>
                        String(v).toLowerCase().includes("crédito") ? "danger" : "info",
                },
                { key: "arcaCode", header: "Cód. ARCA", align: "center", format: "integer", minWidth: 10 },
                { key: "puntoVenta", header: "Pto. Vta.", align: "center", minWidth: 10 },
                { key: "number", header: "Número", align: "center", minWidth: 12 },
                { key: "docType", header: "Tipo Doc.", align: "center", minWidth: 11 },
                { key: "docNumber", header: "Nro. Documento", align: "center", minWidth: 15 },
                { key: "clientName", header: "Receptor / Razón Social", minWidth: 24, maxWidth: 36 },
                { key: "ivaCondition", header: "Condición IVA", minWidth: 20, maxWidth: 28 },
                { key: "currency", header: "Moneda", align: "center", minWidth: 9 },
                { key: "rate", header: "Cotiz.", format: "number", minWidth: 9 },
                { key: "netoGravado", header: "Neto Gravado", format: "currency_ars", minWidth: 16 },
                { key: "noGravado", header: "No Gravado", format: "currency_ars", minWidth: 14 },
                { key: "exento", header: "Exento", format: "currency_ars", minWidth: 14 },
                { key: "iva", header: "IVA", format: "currency_ars", minWidth: 15 },
                { key: "tributos", header: "Otros Tributos", format: "currency_ars", minWidth: 15 },
                {
                    key: "total",
                    header: "Total",
                    format: "currency_ars",
                    minWidth: 17,
                    tone: (v) => (Number(v) < 0 ? "danger" : "success"),
                },
                { key: "cae", header: "CAE", align: "center", minWidth: 17 },
                { key: "caeExp", header: "Vto. CAE", align: "center", minWidth: 12 },
                {
                    key: "mode",
                    header: "Ambiente",
                    align: "center",
                    minWidth: 14,
                    tone: (v) => (v === "Producción" ? "success" : "warning"),
                },
            ],
            rows,
            totalsRow:
                rows.length > 0
                    ? {
                          date: "TOTALES",
                          voucherType: `${rows.length} comp.`,
                          netoGravado: sumField("netoGravado"),
                          noGravado: sumField("noGravado"),
                          exento: sumField("exento"),
                          iva: sumField("iva"),
                          tributos: sumField("tributos"),
                          total: sumField("total"),
                      }
                    : undefined,
        };
    };

    const handleExportLibroIvaExcel = () => {
        if (filteredInvoices.length === 0) {
            toast({ title: "Sin datos", description: "No hay comprobantes para exportar." });
            return;
        }
        downloadPrettyExcel(`Libro_IVA_Ventas_${todayInput()}`, [buildLibroIvaSheet()]);
        toast({
            title: "Libro IVA Ventas descargado",
            description: `Se exportaron ${filteredInvoices.length} comprobante(s) en Excel con diseño y totales.`,
        });
    };

    const handleExportLibroIvaCsv = () => {
        if (filteredInvoices.length === 0) {
            toast({ title: "Sin datos", description: "No hay comprobantes para exportar." });
            return;
        }
        downloadPrettyCsv(`Libro_IVA_Ventas_${todayInput()}`, buildLibroIvaSheet());
        toast({
            title: "Libro IVA Ventas CSV exportado",
            description: `Se exportaron ${filteredInvoices.length} comprobante(s) en CSV prolijo (UTF-8).`,
        });
    };

    const copyText = (text: string, label: string) => {
        if (typeof navigator !== "undefined" && navigator.clipboard) {
            navigator.clipboard.writeText(text);
            toast({ title: "Copiado", description: `${label} copiado al portapapeles.` });
        }
    };

    const updateItem = (idx: number, patch: Partial<ArcaInvoiceItem>) => {
        setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
    };

    const removeItem = (idx: number) => {
        setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
    };

    const addTributo = () => {
        setTributos((prev) => [
            ...prev,
            { id: 7, desc: "Percepción IIBB", baseImp: computedTotals.netoGravado, alic: 3, importe: round2(computedTotals.netoGravado * 0.03) },
        ]);
    };

    const updateTributo = (idx: number, patch: Partial<ArcaTributo>) => {
        setTributos((prev) =>
            prev.map((t, i) => {
                if (i !== idx) return t;
                const next = { ...t, ...patch };
                if ("baseImp" in patch || "alic" in patch) {
                    next.importe = round2((Number(next.baseImp) || 0) * ((Number(next.alic) || 0) / 100));
                }
                return next;
            })
        );
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold flex items-center gap-2 tracking-tight">
                        <Receipt className="w-6 h-6 text-primary shrink-0" />
                        Facturación Electrónica ARCA
                    </h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        Emisión WSFEv1 con código QR oficial (RG 4892), Condición IVA Receptor (RG 5616), Notas de Crédito/Débito y Libro IVA Ventas.
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="font-mono text-xs px-2.5 py-1">
                        PV {String(settings.puntoVenta || 1).padStart(5, "0")}
                    </Badge>
                    <Badge
                        variant={settings.mode === "prod" ? "default" : "secondary"}
                        className="text-xs px-3 py-1"
                    >
                        {settings.mode === "prod" ? "Producción Fiscal" : "Homologación (Pruebas)"}
                    </Badge>
                </div>
            </div>

            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card>
                    <CardContent className="p-3.5 sm:p-4">
                        <p className="text-xs text-muted-foreground font-medium">Facturación Neta</p>
                        <p className="text-base sm:text-2xl font-bold mt-1 tabular-nums text-primary whitespace-nowrap">
                            {formatCurrencyAr(metrics.netInvoiced)}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            Bruto {formatCurrencyAr(metrics.grossInvoiced)}
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-3.5 sm:p-4">
                        <p className="text-xs text-muted-foreground font-medium">Comprobantes Emitidos</p>
                        <p className="text-base sm:text-2xl font-bold mt-1 tabular-nums">
                            {metrics.totalInvoicesCount}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {metrics.prodCount} prod · {metrics.homoCount} homo
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-3.5 sm:p-4">
                        <p className="text-xs text-muted-foreground font-medium">Notas de Crédito</p>
                        <p className="text-base sm:text-2xl font-bold mt-1 tabular-nums">
                            {metrics.totalCreditNotesCount}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            Acreditado {formatCurrencyAr(metrics.totalCredited)}
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="p-3.5 sm:p-4">
                        <p className="text-xs text-muted-foreground font-medium">IVA Débito Fiscal</p>
                        <p className="text-base sm:text-2xl font-bold mt-1 tabular-nums whitespace-nowrap">
                            {formatCurrencyAr(metrics.totalIva)}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            CUIT {settings.cuit ? formatCuit(settings.cuit) : "Sin configurar"}
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
                <TabsList className="grid grid-cols-2 sm:grid-cols-5 w-full max-w-3xl h-auto gap-1 p-1">
                    <TabsTrigger value="new" className="py-2">
                        <Plus className="w-4 h-4 mr-1.5" /> Emitir
                    </TabsTrigger>
                    <TabsTrigger value="history" className="py-2">
                        <FileText className="w-4 h-4 mr-1.5" /> Historial ({invoices.length})
                    </TabsTrigger>
                    <TabsTrigger value="consult" className="py-2">
                        <Search className="w-4 h-4 mr-1.5" /> Consultar ARCA
                    </TabsTrigger>
                    <TabsTrigger value="design" className="py-2">
                        <Palette className="w-4 h-4 mr-1.5" /> Diseño de Facturas
                    </TabsTrigger>
                    <TabsTrigger value="config" className="py-2">
                        <Settings2 className="w-4 h-4 mr-1.5" /> Configuración
                    </TabsTrigger>
                </TabsList>

                {/* TAB 1: EMITIR COMPROBANTE */}
                <TabsContent value="new" className="space-y-5 mt-4">
                    {justIssued && (
                        <Card className="border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30">
                            <CardContent className="pt-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="font-bold text-emerald-900 dark:text-emerald-200">
                                                ¡Comprobante autorizado con CAE!
                                            </p>
                                            <p className="text-sm text-emerald-800 dark:text-emerald-300">
                                                {justIssued.invoiceTypeName}{" "}
                                                <span className="font-mono font-semibold">
                                                    {formatVoucherNumber(justIssued.puntoVenta, justIssued.invoiceNumber)}
                                                </span>{" "}
                                                — CAE: <span className="font-mono">{justIssued.cae}</span> (Vto:{" "}
                                                {arcaDateToDisplay(justIssued.caeExpiration)})
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setPreviewInvoice(justIssued)}
                                        >
                                            <QrCode className="w-4 h-4 mr-1.5" /> Ver QR
                                        </Button>
                                        <Button
                                            size="sm"
                                            onClick={() => downloadOfficialArcaPdf(justIssued, settings)}
                                        >
                                            <Download className="w-4 h-4 mr-1.5" /> PDF Oficial
                                        </Button>
                                        <Button size="sm" variant="ghost" onClick={() => setJustIssued(null)}>
                                            Cerrar
                                        </Button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {settings.mode === "homo" && (
                        <div className="flex items-center gap-2.5 text-amber-800 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 rounded-lg px-4 py-3 text-sm">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>
                                Modo Homologación activo — Los comprobantes se autorizan en servidores de prueba de ARCA y no tienen validez fiscal real.
                            </span>
                        </div>
                    )}

                    {/* Quick-fill from reservation */}
                    {reservations.length > 0 && (
                        <Card className="border-dashed">
                            <CardContent className="pt-4 pb-4">
                                <div className="flex flex-col md:flex-row md:items-end gap-3">
                                    <div className="flex-1 space-y-1.5">
                                        <Label className="text-xs font-semibold flex items-center gap-1.5">
                                            <Ticket className="w-3.5 h-3.5 text-primary" />
                                            Autocompletar desde una Reserva (opcional)
                                        </Label>
                                        <Select
                                            value={selectedReservationKey}
                                            onValueChange={(v) => applyReservationQuickFill(v)}
                                        >
                                            <SelectTrigger>
                                                <SelectValue placeholder="Seleccioná una reserva para cargar cliente e importe..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {reservations.slice(0, 60).map((r) => {
                                                    const t = toursById.get(r.tripId);
                                                    return (
                                                        <SelectItem key={r.id} value={r.id}>
                                                            {r.passenger} · {t?.destination || "Viaje"} · {formatCurrencyAr(r.finalPrice)} ({r.paymentStatus})
                                                        </SelectItem>
                                                    );
                                                })}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={fillAmountMode === "total" ? "default" : "outline"}
                                            onClick={() => {
                                                setFillAmountMode("total");
                                                if (selectedReservationKey) applyReservationQuickFill(selectedReservationKey, "total");
                                            }}
                                        >
                                            Importe Total
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={fillAmountMode === "paid" ? "default" : "outline"}
                                            onClick={() => {
                                                setFillAmountMode("paid");
                                                if (selectedReservationKey) applyReservationQuickFill(selectedReservationKey, "paid");
                                            }}
                                        >
                                            Solo Abonado
                                        </Button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                        <div className="lg:col-span-2 space-y-5">
                            {/* Voucher Type & Currency */}
                            <Card>
                                <CardHeader className="pb-3">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <CardTitle className="text-base flex items-center gap-2">
                                            <FileText className="w-4 h-4 text-primary" /> Comprobante y Operación
                                        </CardTitle>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={handleCheckNextNumber}
                                            disabled={loadingNextNumber}
                                        >
                                            {loadingNextNumber ? (
                                                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                            ) : (
                                                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                                            )}
                                            {nextNumberPreview !== null
                                                ? `Próximo: #${String(nextNumberPreview).padStart(8, "0")}`
                                                : "Consultar próximo N°"}
                                        </Button>
                                    </div>
                                </CardHeader>
                                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label>Tipo de Comprobante</Label>
                                        <Select
                                            value={String(voucherType)}
                                            onValueChange={(v) => {
                                                const code = Number(v);
                                                setVoucherType(code);
                                                setNextNumberPreview(null);
                                                if (VOUCHER_META[code]?.letter === "A") {
                                                    setDocTipo(80);
                                                    setClientIvaCondition(1);
                                                }
                                            }}
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {Object.values(VOUCHER_META).map((m) => (
                                                    <SelectItem key={m.code} value={String(m.code)}>
                                                        {m.name} (Cód. {String(m.code).padStart(2, "0")})
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Concepto</Label>
                                        <Select value={String(concept)} onValueChange={(v) => setConcept(Number(v))}>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {Object.entries(CONCEPT_TYPES).map(([k, label]) => (
                                                    <SelectItem key={k} value={k}>
                                                        {label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Condición de Venta</Label>
                                        <Select value={saleCondition} onValueChange={setSaleCondition}>
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {SALE_CONDITIONS.map((sc) => (
                                                    <SelectItem key={sc} value={sc}>
                                                        {sc}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-1.5">
                                            <Label>Moneda</Label>
                                            <Select
                                                value={currency}
                                                onValueChange={(v) => {
                                                    setCurrency(v as "PES" | "DOL");
                                                    if (v === "PES") setCurrencyRate("1");
                                                }}
                                            >
                                                <SelectTrigger>
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="PES">ARS (Pesos)</SelectItem>
                                                    <SelectItem value="DOL">USD (Dólares)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Cotización</Label>
                                            <Input
                                                type="number"
                                                step="0.01"
                                                min={0.01}
                                                disabled={currency === "PES"}
                                                value={currency === "PES" ? "1" : currencyRate}
                                                onChange={(e) => setCurrencyRate(e.target.value)}
                                            />
                                        </div>
                                    </div>

                                    {currentMeta.requiresAssociatedVoucher && (
                                        <div className="sm:col-span-2 rounded-lg border bg-muted/30 p-3.5 space-y-3">
                                            <p className="text-xs font-semibold flex items-center gap-1.5">
                                                <Undo2 className="w-3.5 h-3.5 text-primary" />
                                                Comprobante Asociado (obligatorio para {currentMeta.name})
                                            </p>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                <div className="space-y-1">
                                                    <Label className="text-xs">Tipo Asociado</Label>
                                                    <Select value={assocTipo} onValueChange={setAssocTipo}>
                                                        <SelectTrigger>
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="1">Factura A (01)</SelectItem>
                                                            <SelectItem value="6">Factura B (06)</SelectItem>
                                                            <SelectItem value="11">Factura C (11)</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="space-y-1">
                                                    <Label className="text-xs">Punto de Venta</Label>
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        value={assocPtoVta}
                                                        onChange={(e) => setAssocPtoVta(e.target.value)}
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <Label className="text-xs">N° Comprobante *</Label>
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        value={assocNro}
                                                        onChange={(e) => setAssocNro(e.target.value)}
                                                        placeholder="Ej: 15"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            {/* Client / Receiver Data */}
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <User className="w-4 h-4 text-primary" /> Datos del Receptor (RG 5616)
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label>Condición frente al IVA del Receptor *</Label>
                                        <Select
                                            value={String(clientIvaCondition)}
                                            onValueChange={(v) => setClientIvaCondition(Number(v))}
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {Object.entries(IVA_CONDITIONS).map(([k, label]) => (
                                                    <SelectItem key={k} value={k}>
                                                        {label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Tipo de Documento</Label>
                                        <Select
                                            value={String(docTipo)}
                                            onValueChange={(v) => {
                                                const n = Number(v);
                                                setDocTipo(n);
                                                if (n === 99) setDocNro("");
                                            }}
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {Object.entries(DOC_TYPES).map(([k, label]) => (
                                                    <SelectItem key={k} value={k}>
                                                        {label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    {docTipo !== 99 && (
                                        <div className="space-y-1.5">
                                            <Label>N° de Documento *</Label>
                                            <Input
                                                value={docNro}
                                                onChange={(e) => setDocNro(e.target.value)}
                                                placeholder={docTipo === 80 ? "30-71234567-9" : "35123456"}
                                            />
                                            {clientDocCheck && docNro.trim().length > 0 && (
                                                <p
                                                    className={`text-xs ${
                                                        clientDocCheck.valid ? "text-emerald-600" : "text-destructive"
                                                    }`}
                                                >
                                                    {clientDocCheck.valid
                                                        ? `CUIT válido (${formatCuit(docNro)})`
                                                        : clientDocCheck.reason}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                    <div className={docTipo === 99 ? "sm:col-span-2 space-y-1.5" : "space-y-1.5"}>
                                        <Label>Nombre y Apellido / Razón Social *</Label>
                                        <Input
                                            value={clientName}
                                            onChange={(e) => setClientName(e.target.value)}
                                            placeholder="Juan Pérez / Agencia Turismo S.R.L."
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Domicilio (opcional)</Label>
                                        <Input
                                            value={clientAddress}
                                            onChange={(e) => setClientAddress(e.target.value)}
                                            placeholder="Av. Rivadavia 2500, CABA"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Email del cliente (opcional)</Label>
                                        <Input
                                            type="email"
                                            value={clientEmail}
                                            onChange={(e) => setClientEmail(e.target.value)}
                                            placeholder="cliente@correo.com"
                                        />
                                    </div>
                                </CardContent>
                            </Card>

                            {/* Line Items + Tributos + Service Dates */}
                            <Card>
                                <CardHeader className="pb-3">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <CardTitle className="text-base flex items-center gap-2">
                                            <DollarSign className="w-4 h-4 text-primary" /> Detalle de Ítems y Servicios
                                        </CardTitle>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                                setItems((prev) => [
                                                    ...prev,
                                                    createEmptyItem(currentMeta.noIva ? 0 : 21),
                                                ])
                                            }
                                        >
                                            <Plus className="w-3.5 h-3.5 mr-1" /> Agregar ítem
                                        </Button>
                                    </div>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="space-y-3">
                                        {items.map((item, idx) => {
                                            const computedItem = computedTotals.items[idx];
                                            return (
                                                <div
                                                    key={item.id || idx}
                                                    className="rounded-lg border p-3.5 space-y-3 bg-muted/20"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-semibold text-muted-foreground">
                                                            Ítem #{idx + 1}
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-semibold tabular-nums">
                                                                Total línea:{" "}
                                                                {formatCurrencyAr(computedItem?.total || 0, currency)}
                                                            </span>
                                                            {items.length > 1 && (
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-7 w-7 text-destructive"
                                                                    onClick={() => removeItem(idx)}
                                                                    aria-label={`Eliminar ítem ${idx + 1}`}
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <Input
                                                        value={item.description}
                                                        onChange={(e) => updateItem(idx, { description: e.target.value })}
                                                        placeholder="Ej: Paquete turístico Bariloche 5 noches — Media pensión"
                                                    />
                                                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                                                        <div className="space-y-1">
                                                            <Label className="text-xs">Cant.</Label>
                                                            <Input
                                                                type="number"
                                                                min={0.01}
                                                                step="any"
                                                                value={item.quantity}
                                                                onChange={(e) =>
                                                                    updateItem(idx, { quantity: parseFloat(e.target.value) || 0 })
                                                                }
                                                            />
                                                        </div>
                                                        <div className="space-y-1 sm:col-span-2">
                                                            <Label className="text-xs">
                                                                {currentMeta.noIva ? "Precio Unit." : "Precio Unit. Neto"} ({currency === "DOL" ? "USD" : "ARS"})
                                                            </Label>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                step="0.01"
                                                                value={item.unitPrice || ""}
                                                                onChange={(e) =>
                                                                    updateItem(idx, { unitPrice: parseFloat(e.target.value) || 0 })
                                                                }
                                                                placeholder="0.00"
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label className="text-xs">Bonif. %</Label>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                max={100}
                                                                step="0.5"
                                                                value={item.discountPercent || ""}
                                                                onChange={(e) =>
                                                                    updateItem(idx, {
                                                                        discountPercent: parseFloat(e.target.value) || 0,
                                                                    })
                                                                }
                                                                placeholder="0"
                                                            />
                                                        </div>
                                                        {!currentMeta.noIva && (
                                                            <div className="space-y-1">
                                                                <Label className="text-xs">Tratamiento IVA</Label>
                                                                <Select
                                                                    value={
                                                                        item.taxMode === "exento"
                                                                            ? "exento"
                                                                            : item.taxMode === "no_gravado"
                                                                            ? "no_gravado"
                                                                            : String(item.ivaRate)
                                                                    }
                                                                    onValueChange={(v) => {
                                                                        if (v === "exento" || v === "no_gravado") {
                                                                            updateItem(idx, { taxMode: v, ivaRate: 0 });
                                                                        } else {
                                                                            updateItem(idx, {
                                                                                taxMode: "gravado",
                                                                                ivaRate: Number(v),
                                                                            });
                                                                        }
                                                                    }}
                                                                >
                                                                    <SelectTrigger>
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        {IVA_RATE_OPTIONS.map((opt) => (
                                                                            <SelectItem key={opt.arcaId} value={String(opt.rate)}>
                                                                                IVA {opt.label}
                                                                            </SelectItem>
                                                                        ))}
                                                                        <SelectItem value="exento">Exento</SelectItem>
                                                                        <SelectItem value="no_gravado">No Gravado</SelectItem>
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Optional Otros Tributos */}
                                    <div className="space-y-2 pt-1">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs text-muted-foreground">
                                                Otros Tributos / Percepciones IIBB (opcional)
                                            </Label>
                                            <Button type="button" size="sm" variant="ghost" onClick={addTributo}>
                                                <Plus className="w-3.5 h-3.5 mr-1" /> Agregar tributo
                                            </Button>
                                        </div>
                                        {tributos.map((trib, idx) => (
                                            <div
                                                key={idx}
                                                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end border rounded-lg p-2.5 bg-muted/15"
                                            >
                                                <div className="sm:col-span-4 space-y-1">
                                                    <Label className="text-xs">Tipo</Label>
                                                    <Select
                                                        value={String(trib.id)}
                                                        onValueChange={(v) => {
                                                            const found = TRIBUTO_TYPES.find((t) => t.id === Number(v));
                                                            updateTributo(idx, {
                                                                id: Number(v),
                                                                desc: found?.label || trib.desc,
                                                            });
                                                        }}
                                                    >
                                                        <SelectTrigger className="h-8 text-xs">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {TRIBUTO_TYPES.map((t) => (
                                                                <SelectItem key={t.id} value={String(t.id)}>
                                                                    {t.label}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="sm:col-span-3 space-y-1">
                                                    <Label className="text-xs">Base Imp.</Label>
                                                    <Input
                                                        className="h-8 text-xs"
                                                        type="number"
                                                        step="0.01"
                                                        value={trib.baseImp}
                                                        onChange={(e) =>
                                                            updateTributo(idx, { baseImp: parseFloat(e.target.value) || 0 })
                                                        }
                                                    />
                                                </div>
                                                <div className="sm:col-span-2 space-y-1">
                                                    <Label className="text-xs">Alíc. %</Label>
                                                    <Input
                                                        className="h-8 text-xs"
                                                        type="number"
                                                        step="0.1"
                                                        value={trib.alic}
                                                        onChange={(e) =>
                                                            updateTributo(idx, { alic: parseFloat(e.target.value) || 0 })
                                                        }
                                                    />
                                                </div>
                                                <div className="sm:col-span-2 space-y-1">
                                                    <Label className="text-xs">Importe</Label>
                                                    <Input
                                                        className="h-8 text-xs"
                                                        type="number"
                                                        step="0.01"
                                                        value={trib.importe}
                                                        onChange={(e) =>
                                                            updateTributo(idx, { importe: parseFloat(e.target.value) || 0 })
                                                        }
                                                    />
                                                </div>
                                                <div className="sm:col-span-1 flex justify-end">
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-destructive"
                                                        onClick={() => setTributos((prev) => prev.filter((_, i) => i !== idx))}
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {concept !== 1 && (
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                                            <div className="space-y-1">
                                                <Label className="text-xs flex items-center gap-1">
                                                    <Calendar className="w-3 h-3" /> Servicio Desde
                                                </Label>
                                                <IsoDatePicker
                                                    value={serviceFrom}
                                                    onChange={setServiceFrom}
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-xs flex items-center gap-1">
                                                    <Calendar className="w-3 h-3" /> Servicio Hasta
                                                </Label>
                                                <IsoDatePicker
                                                    value={serviceTo}
                                                    onChange={setServiceTo}
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-xs flex items-center gap-1">
                                                    <Calendar className="w-3 h-3" /> Vto. para el Pago
                                                </Label>
                                                <IsoDatePicker
                                                    value={paymentDueDate}
                                                    onChange={setPaymentDueDate}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-1.5">
                                        <Label>Observaciones en el comprobante (opcional)</Label>
                                        <Textarea
                                            rows={2}
                                            value={observations}
                                            onChange={(e) => setObservations(e.target.value)}
                                            placeholder="Ej: Reserva #1234 — Salida 15/01/2027"
                                        />
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        {/* Right Sticky Fiscal Summary */}
                        <div className="space-y-4 lg:sticky lg:top-4">
                            <Card>
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base flex items-center justify-between">
                                        <span>Resumen Fiscal</span>
                                        <Badge variant="outline" className="font-mono">
                                            Letra {currentMeta.letter} · Cód. {String(currentMeta.code).padStart(2, "0")}
                                        </Badge>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-3 text-sm">
                                    <div className="space-y-1.5">
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Comprobante:</span>
                                            <span className="font-medium text-right">{currentMeta.name}</span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Receptor:</span>
                                            <span className="font-medium text-right truncate max-w-[160px]">
                                                {clientName || "—"}
                                            </span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Cond. IVA:</span>
                                            <span className="text-xs text-right truncate max-w-[160px]">
                                                {IVA_CONDITIONS[clientIvaCondition]}
                                            </span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Ítems:</span>
                                            <span className="tabular-nums">{items.length}</span>
                                        </div>
                                    </div>

                                    <Separator />

                                    <div className="space-y-1.5 tabular-nums">
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Neto Gravado:</span>
                                            <span>{formatCurrencyAr(computedTotals.netoGravado, currency)}</span>
                                        </div>
                                        {computedTotals.netoExento > 0 && (
                                            <div className="flex justify-between">
                                                <span className="text-muted-foreground">Exento:</span>
                                                <span>{formatCurrencyAr(computedTotals.netoExento, currency)}</span>
                                            </div>
                                        )}
                                        {computedTotals.netoNoGravado > 0 && (
                                            <div className="flex justify-between">
                                                <span className="text-muted-foreground">No Gravado:</span>
                                                <span>{formatCurrencyAr(computedTotals.netoNoGravado, currency)}</span>
                                            </div>
                                        )}
                                        {computedTotals.ivaBreakdown.map((b) => (
                                            <div key={b.id} className="flex justify-between">
                                                <span className="text-muted-foreground">IVA {b.rate}%:</span>
                                                <span>{formatCurrencyAr(b.importe, currency)}</span>
                                            </div>
                                        ))}
                                        {computedTotals.tributosAmount > 0 && (
                                            <div className="flex justify-between">
                                                <span className="text-muted-foreground">Otros Tributos:</span>
                                                <span>{formatCurrencyAr(computedTotals.tributosAmount, currency)}</span>
                                            </div>
                                        )}
                                    </div>

                                    <Separator />

                                    <div className="flex justify-between text-base font-bold tabular-nums">
                                        <span>TOTAL:</span>
                                        <span className="text-primary">
                                            {formatCurrencyAr(computedTotals.total, currency)}
                                        </span>
                                    </div>

                                    {preflightErrors.length > 0 && (
                                        <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-2.5 space-y-1">
                                            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Pendiente antes de emitir:
                                            </p>
                                            <ul className="text-xs text-amber-700 dark:text-amber-300/90 list-disc pl-4 space-y-0.5">
                                                {preflightErrors.slice(0, 3).map((err, i) => (
                                                    <li key={i}>{err}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    <div className="text-xs text-muted-foreground flex items-center gap-1.5 pt-1">
                                        <Info className="w-3.5 h-3.5 shrink-0" />
                                        PV {String(settings.puntoVenta || 1).padStart(5, "0")} ·{" "}
                                        {settings.mode === "prod" ? "Producción" : "Homologación"}
                                    </div>

                                    <Button
                                        className="w-full"
                                        size="lg"
                                        onClick={handleIssueInvoice}
                                        disabled={issuingInvoice}
                                    >
                                        {issuingInvoice ? (
                                            <>
                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Autorizando en ARCA...
                                            </>
                                        ) : (
                                            <>
                                                <Receipt className="w-4 h-4 mr-2" /> Emitir {currentMeta.shortName}
                                            </>
                                        )}
                                    </Button>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </TabsContent>

                {/* TAB 2: HISTORIAL Y LIBRO IVA */}
                <TabsContent value="history" className="mt-4 space-y-4">
                    <Card>
                        <CardHeader className="pb-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <CardTitle className="flex items-center gap-2 text-lg">
                                        <FileText className="w-5 h-5 text-primary" /> Historial de Comprobantes
                                    </CardTitle>
                                    <CardDescription>
                                        Buscá por cliente, documento, CAE o número; descargá el PDF oficial con QR o exportá el Libro IVA Ventas.
                                    </CardDescription>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <ExportMenuButton
                                        label="Libro IVA"
                                        onExportExcel={handleExportLibroIvaExcel}
                                        onExportCsv={handleExportLibroIvaCsv}
                                        disabled={filteredInvoices.length === 0}
                                    />
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={refreshInvoices}
                                        disabled={loadingInvoices}
                                    >
                                        <RefreshCw className={`w-4 h-4 ${loadingInvoices ? "animate-spin" : ""}`} />
                                    </Button>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                <div className="sm:col-span-2 relative">
                                    <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                                    <Input
                                        className="pl-9"
                                        value={historySearch}
                                        onChange={(e) => setHistorySearch(e.target.value)}
                                        placeholder="Buscar por cliente, DNI/CUIT, número o CAE..."
                                    />
                                </div>
                                <Select value={historyTypeFilter} onValueChange={setHistoryTypeFilter}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Tipo" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Todos los tipos</SelectItem>
                                        {Object.values(VOUCHER_META).map((m) => (
                                            <SelectItem key={m.code} value={String(m.code)}>
                                                {m.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Select value={historyModeFilter} onValueChange={setHistoryModeFilter}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Modo" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Todos los modos</SelectItem>
                                        <SelectItem value="prod">Producción</SelectItem>
                                        <SelectItem value="homo">Homologación</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {filteredInvoices.length === 0 ? (
                                <div className="text-center py-12 text-muted-foreground border rounded-lg border-dashed">
                                    <FileText className="w-10 h-10 mx-auto mb-2 opacity-30" />
                                    <p className="text-sm">No se encontraron comprobantes con los filtros actuales.</p>
                                </div>
                            ) : (
                                <div className="overflow-x-auto border rounded-lg">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                                                <th className="py-2.5 px-3">Comprobante</th>
                                                <th className="py-2.5 px-3">Tipo</th>
                                                <th className="py-2.5 px-3">Fecha</th>
                                                <th className="py-2.5 px-3">Receptor</th>
                                                <th className="py-2.5 px-3 text-right">Total</th>
                                                <th className="py-2.5 px-3">CAE</th>
                                                <th className="py-2.5 px-3">Modo</th>
                                                <th className="py-2.5 px-3 text-right">Acciones</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredInvoices.map((inv, idx) => {
                                                const meta = VOUCHER_META[inv.invoiceType];
                                                const isNc = meta?.kind === "nc";
                                                return (
                                                    <tr
                                                        key={inv.id || idx}
                                                        className="border-b last:border-0 hover:bg-muted/30"
                                                    >
                                                        <td className="py-2.5 px-3 font-mono text-xs font-semibold whitespace-nowrap">
                                                            {formatVoucherNumber(inv.puntoVenta, inv.invoiceNumber)}
                                                        </td>
                                                        <td className="py-2.5 px-3 whitespace-nowrap">
                                                            <Badge variant={isNc ? "destructive" : "outline"} className="text-xs">
                                                                {inv.invoiceTypeName || meta?.name}
                                                            </Badge>
                                                        </td>
                                                        <td className="py-2.5 px-3 text-xs text-muted-foreground whitespace-nowrap">
                                                            {arcaDateToDisplay(inv.date)}
                                                        </td>
                                                        <td className="py-2.5 px-3">
                                                            <p className="font-medium truncate max-w-[180px]">{inv.clientName}</p>
                                                            <p className="text-xs text-muted-foreground">
                                                                {inv.clientDocTypeName || DOC_TYPES[inv.clientDocType]} {inv.clientDocNumber}
                                                            </p>
                                                        </td>
                                                        <td
                                                            className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                                                                isNc ? "text-destructive" : ""
                                                            }`}
                                                        >
                                                            {formatCurrencyAr(isNc ? -inv.total : inv.total, inv.currency || "PES")}
                                                        </td>
                                                        <td className="py-2.5 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                                            {inv.cae}
                                                        </td>
                                                        <td className="py-2.5 px-3 whitespace-nowrap">
                                                            <Badge
                                                                variant={inv.mode === "prod" ? "default" : "secondary"}
                                                                className="text-xs"
                                                            >
                                                                {inv.mode === "prod" ? "Prod" : "Homo"}
                                                            </Badge>
                                                        </td>
                                                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                            <div className="flex items-center justify-end gap-1">
                                                                <Button
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-8 w-8"
                                                                    title="Ver comprobante y QR"
                                                                    onClick={() => setPreviewInvoice(inv)}
                                                                >
                                                                    <QrCode className="w-4 h-4" />
                                                                </Button>
                                                                <Button
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-8 w-8"
                                                                    title="Descargar PDF oficial"
                                                                    onClick={() => downloadOfficialArcaPdf(inv, settings)}
                                                                >
                                                                    <Download className="w-4 h-4" />
                                                                </Button>
                                                                {!isNc && (
                                                                    <Button
                                                                        size="icon"
                                                                        variant="ghost"
                                                                        className="h-8 w-8 text-amber-600"
                                                                        title="Emitir Nota de Crédito"
                                                                        onClick={() => handleStartCreditNote(inv)}
                                                                    >
                                                                        <Undo2 className="w-4 h-4" />
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* TAB 3: CONSULTAR ARCA (FECompConsultar) */}
                <TabsContent value="consult" className="mt-4 space-y-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Search className="w-5 h-5 text-primary" /> Consultar Comprobante en ARCA (FECompConsultar)
                            </CardTitle>
                            <CardDescription>
                                Verificá un comprobante ya autorizado directamente contra los servidores de ARCA y recuperalo en tu historial si falta.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                                <div className="space-y-1.5">
                                    <Label>Punto de Venta</Label>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={consultPtoVta}
                                        onChange={(e) => setConsultPtoVta(e.target.value)}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label>Tipo de Comprobante</Label>
                                    <Select value={consultTipo} onValueChange={setConsultTipo}>
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Object.values(VOUCHER_META).map((m) => (
                                                <SelectItem key={m.code} value={String(m.code)}>
                                                    {m.name} (Cód. {String(m.code).padStart(2, "0")})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Número</Label>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={consultNro}
                                        onChange={(e) => setConsultNro(e.target.value)}
                                    />
                                </div>
                            </div>

                            <Button onClick={handleConsultArca} disabled={consultingArca}>
                                {consultingArca ? (
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                ) : (
                                    <Search className="w-4 h-4 mr-2" />
                                )}
                                Consultar en ARCA
                            </Button>

                            {consultError && (
                                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive flex items-center gap-2">
                                    <XCircle className="w-4 h-4 shrink-0" />
                                    <span>{consultError}</span>
                                </div>
                            )}

                            {consultResult && (
                                <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div>
                                            <Badge variant="default" className="mb-1">
                                                Resultado: {consultResult.resultado === "A" ? "Aprobado" : consultResult.resultado}
                                            </Badge>
                                            <h3 className="font-bold text-base">
                                                {consultResult.voucherTypeName}{" "}
                                                {formatVoucherNumber(consultResult.ptoVta, consultResult.cbteDesde)}
                                            </h3>
                                        </div>
                                        <Button size="sm" onClick={handleImportConsultedVoucher}>
                                            <Plus className="w-4 h-4 mr-1.5" /> Importar al Historial
                                        </Button>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                                        <div>
                                            <p className="text-xs text-muted-foreground">CAE</p>
                                            <p className="font-mono font-semibold">{consultResult.codAutorizacion}</p>
                                        </div>
                                        <div>
                                            <p className="text-xs text-muted-foreground">Vto. CAE</p>
                                            <p className="font-medium">{arcaDateToDisplay(consultResult.fchVto)}</p>
                                        </div>
                                        <div>
                                            <p className="text-xs text-muted-foreground">Receptor</p>
                                            <p className="font-medium">
                                                {consultResult.docTypeName} {consultResult.docNro}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-xs text-muted-foreground">Importe Total</p>
                                            <p className="font-bold text-primary">
                                                {formatCurrencyAr(consultResult.impTotal, consultResult.monId === "DOL" ? "DOL" : "PES")}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* TAB 4: DISEÑO CORPORATIVO DE FACTURAS CON LOGO */}
                <TabsContent value="design" className="mt-4">
                    <InvoiceDesignStudio
                        settings={settings}
                        siteLogoUrl={siteLogoUrl}
                        saving={savingSettings}
                        onChangeDesign={(nextDesign) =>
                            setSettings((prev) => ({
                                ...prev,
                                invoiceDesign: nextDesign,
                            }))
                        }
                        onChangeFooterNote={(footerNote) =>
                            setSettings((prev) => ({
                                ...prev,
                                footerNote,
                            }))
                        }
                        onSaveSettings={handleSaveSettings}
                    />
                </TabsContent>

                {/* TAB 5: CONFIGURACIÓN FISCAL & DIAGNÓSTICO */}
                <TabsContent value="config" className="space-y-5 mt-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <Building2 className="w-5 h-5 text-primary" /> Datos Fiscales del Emisor
                            </CardTitle>
                            <CardDescription>
                                Información fiscal obligatoria para el encabezado del PDF oficial y la autenticación WSFEv1.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label>Razón Social *</Label>
                                    <Input
                                        value={settings.razonSocial || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, razonSocial: e.target.value }))}
                                        placeholder="YO TE LLEVO S.A.S."
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Nombre de Fantasía</Label>
                                    <Input
                                        value={settings.nombreFantasia || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, nombreFantasia: e.target.value }))}
                                        placeholder="Yo Te Llevo Turismo"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>CUIT *</Label>
                                    <Input
                                        value={settings.cuit || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, cuit: e.target.value }))}
                                        placeholder="30-71234567-9"
                                    />
                                    {settings.cuit && (
                                        <p className={`text-xs ${emitterCuitCheck.valid ? "text-emerald-600" : "text-destructive"}`}>
                                            {emitterCuitCheck.valid
                                                ? `CUIT verificado: ${formatCuit(settings.cuit)}`
                                                : emitterCuitCheck.reason}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Condición frente al IVA</Label>
                                    <Select
                                        value={settings.ivaCondition || "6"}
                                        onValueChange={(v) => setSettings((s) => ({ ...s, ivaCondition: v }))}
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="1">IVA Responsable Inscripto</SelectItem>
                                            <SelectItem value="6">Responsable Monotributo</SelectItem>
                                            <SelectItem value="4">IVA Sujeto Exento</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Ingresos Brutos (IIBB)</Label>
                                    <Input
                                        value={settings.ingresosBrutos || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, ingresosBrutos: e.target.value }))}
                                        placeholder="Ej: 901-123456-7 o Exento"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Fecha de Inicio de Actividades</Label>
                                    <Input
                                        value={settings.inicioActividades || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, inicioActividades: e.target.value }))}
                                        placeholder="Ej: 01/03/2021"
                                    />
                                </div>
                                <div className="space-y-1.5 md:col-span-2">
                                    <Label>Domicilio Comercial</Label>
                                    <Input
                                        value={settings.domicilio || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, domicilio: e.target.value }))}
                                        placeholder="Av. Corrientes 1234, Piso 3"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Ciudad</Label>
                                    <Input
                                        value={settings.ciudad || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, ciudad: e.target.value }))}
                                        placeholder="Buenos Aires"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Provincia</Label>
                                    <Input
                                        value={settings.provincia || ""}
                                        onChange={(e) => setSettings((s) => ({ ...s, provincia: e.target.value }))}
                                        placeholder="Buenos Aires"
                                    />
                                </div>
                            </div>

                            <Separator />

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-1.5">
                                    <Label>Punto de Venta *</Label>
                                    <Input
                                        type="number"
                                        min={1}
                                        max={99999}
                                        value={settings.puntoVenta || 1}
                                        onChange={(e) =>
                                            setSettings((s) => ({ ...s, puntoVenta: parseInt(e.target.value, 10) || 1 }))
                                        }
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Comprobante Predeterminado</Label>
                                    <Select
                                        value={String(settings.defaultVoucherType || 11)}
                                        onValueChange={(v) =>
                                            setSettings((s) => ({ ...s, defaultVoucherType: Number(v) }))
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="11">Factura C</SelectItem>
                                            <SelectItem value="6">Factura B</SelectItem>
                                            <SelectItem value="1">Factura A</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Condición de Venta</Label>
                                    <Select
                                        value={settings.defaultSaleCondition || "Contado"}
                                        onValueChange={(v) =>
                                            setSettings((s) => ({ ...s, defaultSaleCondition: v }))
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {SALE_CONDITIONS.map((sc) => (
                                                <SelectItem key={sc} value={sc}>
                                                    {sc}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Ambiente ARCA</Label>
                                    <Select
                                        value={settings.mode || "homo"}
                                        onValueChange={(v) =>
                                            setSettings((s) => ({ ...s, mode: v as "homo" | "prod" }))
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="homo">Homologación (Pruebas)</SelectItem>
                                            <SelectItem value="prod">Producción (Real)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex items-center justify-between border rounded-lg p-3">
                                    <div>
                                        <p className="text-sm font-medium">Descargar PDF automáticamente</p>
                                        <p className="text-xs text-muted-foreground">
                                            Descarga el PDF oficial apenas ARCA devuelve el CAE.
                                        </p>
                                    </div>
                                    <Switch
                                        checked={settings.autoDownloadPdf !== false}
                                        onCheckedChange={(v) => setSettings((s) => ({ ...s, autoDownloadPdf: v }))}
                                    />
                                </div>
                                <div className="flex items-center justify-between border rounded-lg p-3">
                                    <div>
                                        <p className="text-sm font-medium">Incluir copia DUPLICADO en PDF</p>
                                        <p className="text-xs text-muted-foreground">
                                            Genera un PDF de 2 páginas (ORIGINAL + DUPLICADO).
                                        </p>
                                    </div>
                                    <Switch
                                        checked={Boolean(settings.includeDuplicateCopy)}
                                        onCheckedChange={(v) => setSettings((s) => ({ ...s, includeDuplicateCopy: v }))}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label>Leyenda fija al pie de las facturas (opcional)</Label>
                                <Input
                                    value={settings.footerNote || ""}
                                    onChange={(e) => setSettings((s) => ({ ...s, footerNote: e.target.value }))}
                                    placeholder="Ej: Legajo EVyT N° 18420 — Gracias por viajar con nosotros."
                                />
                            </div>

                            <div className="flex items-center gap-3 flex-wrap">
                                <Button onClick={handleSaveSettings} disabled={savingSettings}>
                                    {savingSettings && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                    Guardar configuración fiscal
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleFetchPointsOfSale}
                                    disabled={loadingPos}
                                >
                                    {loadingPos ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : (
                                        <Server className="w-4 h-4 mr-2" />
                                    )}
                                    Sincronizar Puntos de Venta desde ARCA
                                </Button>
                            </div>

                            {arcaPointsOfSale.length > 0 && (
                                <div className="rounded-lg border p-3.5 bg-muted/20 space-y-2">
                                    <p className="text-xs font-semibold">Puntos de Venta habilitados en ARCA:</p>
                                    <div className="flex flex-wrap gap-2">
                                        {arcaPointsOfSale.map((pos) => (
                                            <Button
                                                key={pos.nro}
                                                type="button"
                                                size="sm"
                                                variant={settings.puntoVenta === pos.nro ? "default" : "outline"}
                                                disabled={pos.blocked}
                                                onClick={() => setSettings((s) => ({ ...s, puntoVenta: pos.nro }))}
                                            >
                                                PV {String(pos.nro).padStart(5, "0")} ({pos.emissionType})
                                                {pos.blocked ? " · Bloqueado" : ""}
                                            </Button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* Diagnostics & Digital Certificate Guide */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <ShieldCheck className="w-5 h-5 text-primary" /> Certificado Digital y Diagnóstico ARCA
                            </CardTitle>
                            <CardDescription>
                                El certificado (.crt) y la clave privada (.key) se leen únicamente desde variables de entorno del servidor (<code>ARCA_CERT</code> y <code>ARCA_PRIVATE_KEY</code>), nunca desde el navegador.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <Button variant="outline" onClick={() => handleTestConnection(false)} disabled={testingConn}>
                                    {testingConn ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : (
                                        <Wifi className="w-4 h-4 mr-2" />
                                    )}
                                    Probar servidores y certificado
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => handleTestConnection(true)} disabled={testingConn}>
                                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Renovar Ticket WSAA
                                </Button>
                            </div>

                            {testResult && (
                                <div className="space-y-3">
                                    <div
                                        className={`flex items-start gap-2.5 text-sm px-3.5 py-2.5 rounded-lg border ${
                                            testResult.success
                                                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
                                                : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/30 dark:text-red-300"
                                        }`}
                                    >
                                        {testResult.success ? (
                                            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                                        ) : testResult.hasCert ? (
                                            <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
                                        ) : (
                                            <WifiOff className="w-4 h-4 mt-0.5 shrink-0" />
                                        )}
                                        <span>{testResult.message}</span>
                                    </div>

                                    {testResult.wsfeStatus && (
                                        <div className="grid grid-cols-3 gap-2 text-xs">
                                            {(["appServer", "dbServer", "authServer"] as const).map((k) => {
                                                const val = testResult.wsfeStatus![k];
                                                return (
                                                    <div key={k} className="border rounded-md p-2 flex items-center justify-between">
                                                        <span className="text-muted-foreground">
                                                            {k === "appServer" ? "WSFE App" : k === "dbServer" ? "WSFE DB" : "WSFE Auth"}
                                                        </span>
                                                        <Badge variant={val === "OK" ? "default" : "destructive"} className="text-[11px]">
                                                            {val}
                                                        </Badge>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {testResult.certInfo && (
                                        <div className="rounded-md border p-3 text-xs space-y-1 bg-muted/20">
                                            <p className="font-semibold">Certificado X.509 detectado:</p>
                                            <p className="text-muted-foreground">Titular: {testResult.certInfo.subject}</p>
                                            <p className="text-muted-foreground">
                                                Vigencia: {new Date(testResult.certInfo.validTo).toLocaleDateString("es-AR")} ({testResult.certInfo.daysRemaining} días restantes)
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
                                <p className="font-semibold text-sm flex items-center gap-1.5">
                                    <Hash className="w-4 h-4 text-primary" /> Guía rápida OpenSSL para generar tu CSR y cargar secretos
                                </p>
                                {[
                                    {
                                        label: "1. Generar clave privada RSA 2048",
                                        cmd: "openssl genrsa -out arca_private.key 2048",
                                    },
                                    {
                                        label: "2. Generar solicitud CSR para subir al portal ARCA",
                                        cmd: `openssl req -new -key arca_private.key -subj "/C=AR/O=${settings.razonSocial || "MI EMPRESA"}/CN=wsfe/serialNumber=CUIT ${settings.cuit?.replace(/\D/g, "") || "30XXXXXXXX9"}" -out arca.csr`,
                                    },
                                    {
                                        label: "3. Convertir certificado descargado (.crt) y clave a Base64",
                                        cmd: "base64 -w0 certificado.crt && echo '' && base64 -w0 arca_private.key",
                                    },
                                ].map((step, i) => (
                                    <div key={i} className="space-y-1">
                                        <p className="text-xs font-medium text-muted-foreground">{step.label}</p>
                                        <div className="flex items-center gap-2">
                                            <code className="flex-1 text-xs bg-background border rounded px-2.5 py-1.5 overflow-x-auto whitespace-nowrap">
                                                {step.cmd}
                                            </code>
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="outline"
                                                className="h-8 w-8 shrink-0"
                                                onClick={() => copyText(step.cmd, step.label)}
                                            >
                                                <Copy className="w-3.5 h-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Official Voucher & RG 4892 QR Preview Dialog */}
            <Dialog open={!!previewInvoice} onOpenChange={(o) => !o && setPreviewInvoice(null)}>
                <DialogContent className="sm:max-w-lg">
                    {previewInvoice && (
                        <>
                            <DialogHeader>
                                <DialogTitle className="flex items-center gap-2">
                                    <Receipt className="w-5 h-5 text-primary" />
                                    {previewInvoice.invoiceTypeName}{" "}
                                    {formatVoucherNumber(previewInvoice.puntoVenta, previewInvoice.invoiceNumber)}
                                </DialogTitle>
                                <DialogDescription>
                                    Comprobante autorizado por ARCA · {arcaDateToDisplay(previewInvoice.date)}
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-3 text-sm rounded-lg border p-3 bg-muted/20">
                                    <div>
                                        <p className="text-xs text-muted-foreground">Receptor</p>
                                        <p className="font-semibold">{previewInvoice.clientName}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {previewInvoice.clientDocTypeName} {previewInvoice.clientDocNumber}
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-xs text-muted-foreground">Importe Total</p>
                                        <p className="text-lg font-bold text-primary tabular-nums">
                                            {formatCurrencyAr(previewInvoice.total, previewInvoice.currency || "PES")}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            CAE: <span className="font-mono">{previewInvoice.cae}</span>
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-col sm:flex-row items-center gap-4 border rounded-lg p-3">
                                    {previewQrDataUrl ? (
                                        <img
                                            src={previewQrDataUrl}
                                            alt="Código QR oficial ARCA RG 4892"
                                            className="w-32 h-32 rounded border bg-white p-1 shrink-0"
                                        />
                                    ) : (
                                        <div className="w-32 h-32 rounded border bg-muted flex items-center justify-center shrink-0">
                                            <Loader2 className="w-5 h-5 animate-spin" />
                                        </div>
                                    )}
                                    <div className="space-y-2 text-xs">
                                        <p className="font-semibold text-sm">Código QR Fiscal (RG 4892)</p>
                                        <p className="text-muted-foreground">
                                            Al escanear este QR con cualquier celular se valida el CAE, CUIT emisor e importe directamente en el portal de ARCA.
                                        </p>
                                        <p className="font-mono text-[11px]">
                                            Vencimiento CAE: {arcaDateToDisplay(previewInvoice.caeExpiration)}
                                        </p>
                                        <a
                                            href={
                                                previewInvoice.qrUrl ||
                                                buildArcaQrUrl(previewInvoice, settings.cuit || "")
                                            }
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                                        >
                                            Verificar en arca.gob.ar <ExternalLink className="w-3 h-3" />
                                        </a>
                                    </div>
                                </div>

                                <div className="flex justify-end gap-2">
                                    <Button
                                        variant="outline"
                                        onClick={() =>
                                            downloadOfficialArcaPdf(previewInvoice, settings, {
                                                includeDuplicate: true,
                                                siteLogoUrl,
                                            })
                                        }
                                    >
                                        <Download className="w-4 h-4 mr-1.5" /> Original + Duplicado
                                    </Button>
                                    <Button
                                        onClick={() =>
                                            downloadOfficialArcaPdf(previewInvoice, settings, {
                                                siteLogoUrl,
                                            })
                                        }
                                    >
                                        <Download className="w-4 h-4 mr-1.5" /> Descargar PDF
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
