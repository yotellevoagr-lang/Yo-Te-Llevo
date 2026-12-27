"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import QRCode from "qrcode";
import { auth } from "@/lib/firebase";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle,
  MessageSquare,
  Download,
  ArrowLeft,
  QrCode,
  Compass,
  MapPin,
  Globe,
  Clock,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import type { Tour, TourCategory, Reservation, Seller, Passenger } from "@/lib/types";
import { generateDisplayID } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const CATEGORY_LABELS: Record<TourCategory, string> = {
  miniturismo: "Miniturismo",
  nacional: "Nacional",
  internacional: "Internacional",
};

type ConfirmationData = {
  reservation: Reservation;
  tour: Tour;
  seller?: Seller;
  mainPassenger: Passenger;
  accessToken?: string;
};

interface VerifiedPaymentStatus {
  reservationStatus: string;
  paymentStatus: string;
  onlinePaymentStatus: string;
  finalPrice: number;
  currency: string;
  paxCount: number;
  verifiedAt?: string | null;
}

function BookingConfirmationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [data, setData] = useState<ConfirmationData | null>(null);
  const [mainWhatsapp, setMainWhatsapp] = useState<string>("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [verifiedStatus, setVerifiedStatus] = useState<VerifiedPaymentStatus | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);

  const refParam = searchParams.get("ref") || "";
  const paymentHint = searchParams.get("payment") || "";

  useEffect(() => {
    let parsed: ConfirmationData | null = null;
    try {
      const storedData = sessionStorage.getItem("ytl_last_reservation");
      if (storedData) {
        parsed = JSON.parse(storedData) as ConfirmationData;
        setData(parsed);
      }
    } catch {
      parsed = null;
    }

    try {
      const storedSettings = localStorage.getItem("ytl_general_settings");
      if (storedSettings) {
        setMainWhatsapp(JSON.parse(storedSettings).mainWhatsappNumber || "");
      }
    } catch {}

    const targetReservationId = refParam || parsed?.reservation?.id || "";
    if (!parsed && !targetReservationId) {
      router.replace("/");
      return;
    }

    // Never trust `?payment=success` from redirect URL! Always query server-authoritative status.
    if (targetReservationId) {
      setCheckingPayment(true);
      (async () => {
        try {
          const headers: Record<string, string> = {};
          const currentUser = auth?.currentUser;
          if (currentUser) {
            const idToken = await currentUser.getIdToken();
            headers.Authorization = `Bearer ${idToken}`;
          }
          const bookingToken =
            parsed?.accessToken || sessionStorage.getItem(`ytl_booking_token_${targetReservationId}`) || "";
          if (bookingToken) {
            headers["x-booking-token"] = bookingToken;
          }
          const res = await fetch(
            `/api/payments/status?ref=${encodeURIComponent(targetReservationId)}`,
            { headers, cache: "no-store" }
          );
          const json = await res.json().catch(() => null);
          if (res.ok && json?.ok) {
            setVerifiedStatus({
              reservationStatus: json.reservationStatus,
              paymentStatus: json.paymentStatus,
              onlinePaymentStatus: json.onlinePaymentStatus,
              finalPrice: json.finalPrice,
              currency: json.currency,
              paxCount: json.paxCount,
              verifiedAt: json.verifiedAt,
            });
          }
        } catch {
          // Non-blocking fallback to reservation summary
        } finally {
          setCheckingPayment(false);
        }
      })();
    }
  }, [router, refParam]);

  const reservation = data?.reservation;
  const tour = data?.tour;
  const mainPassenger = data?.mainPassenger;

  const mainPhone = mainWhatsapp?.replace(/\D/g, "");
  const displayId =
    reservation && tour && mainPassenger
      ? generateDisplayID("R", reservation, tour, mainPassenger)
      : refParam || "—";

  const whatsappMessage = tour
    ? `¡Hola! Quiero consultar o coordinar mi reserva (N° ${displayId}) para el viaje a ${tour.destination}.`
    : `¡Hola! Quiero consultar el estado de mi reserva (N° ${displayId}).`;
  const whatsappLink = mainPhone
    ? `https://wa.me/${mainPhone}?text=${encodeURIComponent(whatsappMessage)}`
    : null;

  useEffect(() => {
    if (!whatsappLink) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(whatsappLink, { width: 180, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(""));
  }, [whatsappLink]);

  const handleDownload = () => {
    if (!data) return;

    const doc = new jsPDF();
    const { reservation: r, tour: t, mainPassenger: mp } = data;
    const dId = generateDisplayID("R", r, t, mp);
    const currencyPrefix = t.currency === "USD" ? "US$" : "$";

    doc.setFontSize(22);
    doc.text("Resumen de Reserva - YO TE LLEVO", 105, 20, { align: "center" });

    doc.setFontSize(12);
    doc.text(`Viaje a: ${t.destination}`, 14, 40);
    doc.text(`Fecha: ${new Date(t.date).toLocaleDateString("es-AR")}`, 14, 47);

    autoTable(doc, {
      startY: 55,
      head: [["Detalle", "Información"]],
      body: [
        ["Categoría", t.category ? CATEGORY_LABELS[t.category] : "General"],
        ["Pasajero Principal", r.passenger],
        ["Cantidad de Pasajeros", r.paxCount.toString()],
        ["ID de Reserva", dId],
        ["Estado de Pago", verifiedStatus?.paymentStatus || r.paymentStatus || "Pendiente"],
        ["Precio Final", `${currencyPrefix}${r.finalPrice.toLocaleString("es-AR")}`],
      ],
      theme: "striped",
    });

    doc.save(`Reserva_${dId}.pdf`);
  };

  if (!data && !refParam) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        Cargando confirmación...
      </div>
    );
  }

  const isServerApproved =
    verifiedStatus?.onlinePaymentStatus === "approved" ||
    verifiedStatus?.paymentStatus === "Pagado";
  const isServerRejected = verifiedStatus?.onlinePaymentStatus === "rejected";
  const currencyPrefix =
    (verifiedStatus?.currency || tour?.currency) === "USD" ? "US$" : "$";
  const displayPrice = verifiedStatus?.finalPrice ?? reservation?.finalPrice ?? 0;

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />
      <main className="flex-1 py-12 md:py-16">
        <div className="container max-w-2xl">
          <Card className="rounded-2xl border-border/80 shadow-xl animate-fade-in-up overflow-hidden">
            <CardHeader className="text-center items-center pb-6 border-b border-border/60 bg-muted/20">
              <div className="h-14 w-14 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-3">
                {isServerRejected ? (
                  <AlertTriangle className="w-8 h-8 text-amber-600" />
                ) : isServerApproved ? (
                  <CheckCircle className="w-8 h-8 text-emerald-600" />
                ) : paymentHint ? (
                  <Clock className="w-8 h-8 text-amber-600" />
                ) : (
                  <CheckCircle className="w-8 h-8" />
                )}
              </div>
              {tour?.category && (
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                  RESERVA · {CATEGORY_LABELS[tour.category]}
                </p>
              )}
              <CardTitle className="text-2xl sm:text-3xl font-headline">
                {isServerApproved
                  ? "¡Pago Confirmado y Reserva Activa!"
                  : isServerRejected || paymentHint === "failure"
                  ? "Reserva Registrada · Pago No Aprobado"
                  : paymentHint === "success" || paymentHint === "pending"
                  ? "Reserva Registrada · Verificando Pago"
                  : "¡Solicitud de Reserva Enviada!"}
              </CardTitle>
              <CardDescription className="text-base">
                {isServerApproved
                  ? "Recibimos la confirmación oficial de tu pago desde el servidor."
                  : paymentHint === "success" || paymentHint === "pending"
                  ? "Tu lugar quedó pre-reservado. El estado de pago se confirmará automáticamente cuando Mercado Pago valide la operación."
                  : tour
                  ? `Tu lugar para ${tour.destination} fue pre-reservado con éxito.`
                  : "Tu solicitud fue registrada. Podés ver el detalle en Mis Viajes o coordinar por WhatsApp."}
              </CardDescription>
              {checkingPayment && (
                <Badge variant="outline" className="mt-2 gap-1.5 text-xs">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Consultando estado oficial del pago...
                </Badge>
              )}
            </CardHeader>

            <CardContent className="space-y-6 pt-6">
              <div className="p-6 border border-border/70 rounded-2xl bg-background space-y-3.5 text-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-base">Resumen de tu reserva</h3>
                  <Badge variant={isServerApproved ? "default" : "secondary"}>
                    {verifiedStatus?.paymentStatus || reservation?.paymentStatus || "Pendiente"}
                  </Badge>
                </div>
                <Separator />
                {tour && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Destino:</span>
                    <span className="font-semibold">{tour.destination}</span>
                  </div>
                )}
                {reservation && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Pasajero Principal:</span>
                    <span className="font-semibold">{reservation.passenger}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cantidad de Pasajeros:</span>
                  <span className="font-semibold tabular-nums">
                    {verifiedStatus?.paxCount ?? reservation?.paxCount ?? 1}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Código de Reserva:</span>
                  <span className="font-mono text-xs font-bold bg-muted px-2.5 py-1 rounded-lg">
                    {displayId}
                  </span>
                </div>
                {displayPrice > 0 && (
                  <>
                    <Separator />
                    <div className="flex justify-between items-baseline pt-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Total Final
                      </span>
                      <span className="text-2xl font-extrabold font-headline text-primary tabular-nums">
                        {currencyPrefix}
                        {displayPrice.toLocaleString("es-AR")}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </CardContent>

            <CardFooter className="flex-col gap-4 p-6 pt-0">
              <p className="text-xs sm:text-sm text-muted-foreground text-center max-w-md leading-relaxed">
                {isServerApproved
                  ? "Ya podés consultar tu reserva confirmada en Mis Viajes o escribirnos por WhatsApp si necesitás asistencia."
                  : "El siguiente paso es coordinar o confirmar la seña. Si ya pagaste online, la acreditación puede demorar unos instantes."}
              </p>

              {whatsappLink ? (
                <>
                  <Button
                    asChild
                    size="lg"
                    className="h-12 text-base w-full rounded-xl font-semibold md:hidden"
                  >
                    <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                      <MessageSquare className="mr-2.5 w-4 h-4" />
                      Coordinar Pago por WhatsApp
                    </a>
                  </Button>

                  <div className="hidden md:flex flex-col items-center justify-center gap-3 w-full">
                    <div className="flex items-center gap-3 w-full max-w-md">
                      <Button asChild size="lg" className="h-12 text-sm font-semibold flex-1 rounded-xl">
                        <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                          <MessageSquare className="mr-2 w-4 h-4" />
                          Coordinar por WhatsApp
                        </a>
                      </Button>
                      {data && (
                        <Button
                          variant="outline"
                          size="lg"
                          className="h-12 text-sm font-semibold rounded-xl"
                          onClick={handleDownload}
                        >
                          <Download className="mr-2 w-4 h-4" />
                          Descargar PDF
                        </Button>
                      )}
                      {qrDataUrl && (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-12 w-12 rounded-xl shrink-0"
                              title="Escanear código QR"
                            >
                              <QrCode className="w-5 h-5" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-3 rounded-xl">
                            <Image
                              src={qrDataUrl}
                              alt="QR para contactar por WhatsApp"
                              width={180}
                              height={180}
                              unoptimized
                            />
                          </PopoverContent>
                        </Popover>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <p className="font-semibold text-sm p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-800">
                  No se ha configurado un número de WhatsApp. Por favor, comunicate con la agencia directamente.
                </p>
              )}

              <Separator className="my-2" />
              <div className="flex flex-wrap gap-2 justify-center">
                <Button asChild variant="ghost" size="sm" className="rounded-xl">
                  <Link href="/tours">
                    <ArrowLeft className="mr-1.5 h-4 w-4" />
                    Todos los viajes
                  </Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="rounded-xl">
                  <Link href="/tours?category=miniturismo">
                    <Compass className="mr-1.5 h-3.5 w-3.5 text-primary" />
                    Miniturismo
                  </Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="rounded-xl">
                  <Link href="/tours?category=nacional">
                    <MapPin className="mr-1.5 h-3.5 w-3.5 text-primary" />
                    Nacional
                  </Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="rounded-xl">
                  <Link href="/tours?category=internacional">
                    <Globe className="mr-1.5 h-3.5 w-3.5 text-primary" />
                    Internacional
                  </Link>
                </Button>
              </div>
            </CardFooter>
          </Card>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export default function BookingConfirmationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <BookingConfirmationContent />
    </Suspense>
  );
}
