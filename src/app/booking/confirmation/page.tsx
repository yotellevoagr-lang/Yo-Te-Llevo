"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { CheckCircle, MessageSquare, Download, ArrowLeft, QrCode, Compass, MapPin, Globe } from "lucide-react"
import type { Tour, TourCategory, Reservation, Seller, Passenger } from "@/lib/types"
import { generateDisplayID } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

const CATEGORY_LABELS: Record<TourCategory, string> = {
    miniturismo: 'Miniturismo',
    nacional: 'Nacional',
    internacional: 'Internacional',
}

type ConfirmationData = {
    reservation: Reservation;
    tour: Tour;
    seller?: Seller;
    mainPassenger: Passenger;
}

export default function BookingConfirmationPage() {
    const router = useRouter()
    const [data, setData] = useState<ConfirmationData | null>(null)
    const [mainWhatsapp, setMainWhatsapp] = useState<string>("");

    useEffect(() => {
        const storedData = sessionStorage.getItem('ytl_last_reservation');
        if (storedData) {
            setData(JSON.parse(storedData));
        } else {
            router.replace('/');
        }
        const storedSettings = localStorage.getItem("ytl_general_settings");
        if (storedSettings) {
             setMainWhatsapp(JSON.parse(storedSettings).mainWhatsappNumber || "");
        }
    }, [router]);

    const handleDownload = () => {
        if (!data) return;

        const doc = new jsPDF();
        const { reservation, tour, mainPassenger } = data;
        const displayId = generateDisplayID('R', reservation, tour, mainPassenger);

        doc.setFontSize(22);
        doc.text("Resumen de Reserva - YO TE LLEVO", 105, 20, { align: 'center' });

        doc.setFontSize(12);
        doc.text(`Viaje a: ${tour.destination}`, 14, 40);
        doc.text(`Fecha: ${new Date(tour.date).toLocaleDateString('es-AR')}`, 14, 47);

        autoTable(doc, {
            startY: 55,
            head: [['Detalle', 'Información']],
            body: [
                ['Categoría', tour.category ? CATEGORY_LABELS[tour.category] : 'General'],
                ['Pasajero Principal', reservation.passenger],
                ['Cantidad de Pasajeros', reservation.paxCount.toString()],
                ['ID de Reserva', displayId],
                ['Precio Final', `$${reservation.finalPrice.toLocaleString('es-AR')}`],
            ],
            theme: 'striped'
        });

        doc.save(`Reserva_${displayId}.pdf`);
    };

    if (!data) {
        return <div className="flex items-center justify-center min-h-screen">Cargando confirmación...</div>
    }

    const { reservation, tour, mainPassenger } = data;

    const mainPhone = mainWhatsapp?.replace(/\D/g, '');
    const whatsappNumber = mainPhone;
    
    const displayId = generateDisplayID('R', reservation, tour, mainPassenger);
    const message = `¡Hola! Quiero coordinar el pago de mi reserva (N° ${displayId}) para el viaje a ${tour.destination}.`;
    const whatsappLink = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}` : null;

    return (
        <div className="flex flex-col min-h-screen bg-background">
            <SiteHeader />
            <main className="flex-1 py-12 md:py-16">
                <div className="container max-w-2xl">
                    <Card className="rounded-2xl border-border/80 shadow-xl animate-fade-in-up overflow-hidden">
                        <CardHeader className="text-center items-center pb-6 border-b border-border/60 bg-muted/20">
                            <div className="h-14 w-14 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-3">
                                <CheckCircle className="w-8 h-8" />
                            </div>
                            {tour.category && (
                                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                                    RESERVA · {CATEGORY_LABELS[tour.category]}
                                </p>
                            )}
                            <CardTitle className="text-2xl sm:text-3xl font-headline">¡Solicitud de Reserva Enviada!</CardTitle>
                            <CardDescription className="text-base">
                                Tu lugar para <span className="font-semibold text-foreground">{tour.destination}</span> fue pre-reservado con éxito.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6 pt-6">
                            <div className="p-6 border border-border/70 rounded-2xl bg-background space-y-3.5 text-sm">
                                <div className="flex items-center justify-between">
                                    <h3 className="font-headline font-bold text-base">Resumen de tu reserva</h3>
                                    {tour.category && (
                                        <span className="text-xs font-semibold text-primary">
                                            {CATEGORY_LABELS[tour.category]}
                                        </span>
                                    )}
                                </div>
                                <Separator/>
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Destino:</span>
                                    <span className="font-semibold">{tour.destination}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Pasajero Principal:</span>
                                    <span className="font-semibold">{reservation.passenger}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Cantidad de Pasajeros:</span>
                                    <span className="font-semibold tabular-nums">{reservation.paxCount}</span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-muted-foreground">Código de Reserva:</span>
                                    <span className="font-mono text-xs font-bold bg-muted px-2.5 py-1 rounded-lg">{displayId}</span>
                                </div>
                                <Separator />
                                <div className="flex justify-between items-baseline pt-1">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Final</span>
                                    <span className="text-2xl font-extrabold font-headline text-primary tabular-nums">
                                        ${reservation.finalPrice.toLocaleString('es-AR')}
                                    </span>
                                </div>
                            </div>
                        </CardContent>
                        <CardFooter className="flex-col gap-4 p-6 pt-0">
                            <p className="text-xs sm:text-sm text-muted-foreground text-center max-w-md leading-relaxed">
                                El siguiente paso es coordinar la seña o el pago. Para dejar confirmados tus lugares, escribinos ahora por WhatsApp.
                            </p>

                            {whatsappLink ? (
                                <>
                                    <Button asChild size="lg" className="h-12 text-base w-full rounded-xl font-semibold md:hidden">
                                        <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                                            <MessageSquare className="mr-2.5 w-4 h-4"/>
                                            Coordinar Pago por WhatsApp
                                        </a>
                                    </Button>

                                    <div className="hidden md:flex flex-col items-center justify-center gap-3 w-full">
                                        <div className="flex items-center gap-3 w-full max-w-md">
                                            <Button asChild size="lg" className="h-12 text-sm font-semibold flex-1 rounded-xl">
                                                <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                                                    <MessageSquare className="mr-2 w-4 h-4"/>
                                                    Pagar por WhatsApp
                                                </a>
                                            </Button>
                                            <Button variant="outline" size="lg" className="h-12 text-sm font-semibold rounded-xl" onClick={handleDownload}>
                                                <Download className="mr-2 w-4 h-4"/>
                                                Descargar PDF
                                            </Button>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <Button variant="outline" size="icon" className="h-12 w-12 rounded-xl shrink-0" title="Escanear código QR">
                                                        <QrCode className="w-5 h-5"/>
                                                    </Button>
                                                </PopoverTrigger>
                                                <PopoverContent className="w-auto p-3 rounded-xl">
                                                    <Image
                                                        src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(whatsappLink)}`}
                                                        alt="QR para contactar por WhatsApp"
                                                        width={180}
                                                        height={180}
                                                    />
                                                </PopoverContent>
                                            </Popover>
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
                                       <ArrowLeft className="mr-1.5 h-4 w-4"/>
                                       Todos los viajes
                                   </Link>
                               </Button>
                               <Button asChild variant="ghost" size="sm" className="rounded-xl">
                                   <Link href="/tours?category=miniturismo">
                                       <Compass className="mr-1.5 h-3.5 w-3.5 text-primary"/>
                                       Miniturismo
                                   </Link>
                               </Button>
                               <Button asChild variant="ghost" size="sm" className="rounded-xl">
                                   <Link href="/tours?category=nacional">
                                       <MapPin className="mr-1.5 h-3.5 w-3.5 text-primary"/>
                                       Nacional
                                   </Link>
                               </Button>
                               <Button asChild variant="ghost" size="sm" className="rounded-xl">
                                   <Link href="/tours?category=internacional">
                                       <Globe className="mr-1.5 h-3.5 w-3.5 text-primary"/>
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
    )
}
