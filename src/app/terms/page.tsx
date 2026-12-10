"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Printer,
  Bus,
  CreditCard,
  UserCheck,
  Sparkles,
  Phone,
  Mail,
  CheckCircle2,
} from "lucide-react";
import type { GeneralSettings } from "@/lib/types";

const SECTIONS = [
  { id: "identificacion", label: "01. Identificación y Alcance" },
  { id: "categorias-viaje", label: "02. Modalidades de Viaje" },
  { id: "reservas-pagos", label: "03. Proceso de Reserva y Pagos" },
  { id: "butacas-embarque", label: "04. Asignación de Butacas y Embarque" },
  { id: "pases-beneficios", label: "05. Pases de Abordo y Club de Beneficios" },
  { id: "cancelaciones", label: "06. Cambios, Reprogramación y Cancelaciones" },
  { id: "documentacion", label: "07. Documentación y Obligaciones del Pasajero" },
  { id: "responsabilidad", label: "08. Responsabilidad y Cobertura" },
  { id: "propiedad-jurisdiccion", label: "09. Propiedad Intelectual y Consultas" },
];

export default function TermsPage() {
  const [settings, setSettings] = useState<GeneralSettings | null>(null);

  useEffect(() => {
    try {
      const cached = localStorage.getItem("ytl_general_settings");
      if (cached) setSettings(JSON.parse(cached));
    } catch {}
  }, []);

  const contactEmail = settings?.contact?.email || "soporte@yotellevo.cc";
  const contactPhone = settings?.mainWhatsappNumber || settings?.contact?.phone || "";
  const contactAddress = settings?.contact?.address || "Capitán Bermúdez, Santa Fe, Argentina";

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />

      <main className="flex-1">
        <section className="border-b border-border/80 bg-card/60">
          <div className="container max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-14 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
                <Link href="/">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Volver al Inicio
                </Link>
              </Button>

              <div className="flex items-center gap-1 p-1 bg-muted rounded-xl border border-border/70">
                <Link
                  href="/terms"
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-background text-foreground shadow-sm transition-colors whitespace-nowrap"
                >
                  Términos de Servicio
                </Link>
                <Link
                  href="/privacy"
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                >
                  Política de Privacidad
                </Link>
                <Link
                  href="/cookies"
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                >
                  Política de Cookies
                </Link>
              </div>
            </div>

            <div className="space-y-3 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-primary">Marco Legal del Pasajero</span>
                <span>·</span>
                <span>Lectura estimada: 5 min</span>
                <span>·</span>
                <span>
                  Actualizado en{" "}
                  {new Date().toLocaleDateString("es-AR", {
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </div>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-headline text-foreground">
                Términos y Condiciones Generales del Servicio
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                Estas condiciones regulan el uso de la plataforma web y aplicación de{" "}
                <strong className="text-foreground">YO TE LLEVO</strong>, así como la solicitud,
                reserva y contratación de nuestras excursiones de Miniturismo, viajes Nacionales y
                salidas Internacionales.
              </p>
            </div>
          </div>
        </section>

        <section className="container max-w-6xl mx-auto px-4 md:px-6 pt-8 md:pt-12">
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div className="space-y-1">
                <h2 className="text-lg font-headline text-foreground">
                  Resumen rápido para el pasajero
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Los 4 puntos esenciales que tenés que conocer antes de reservar tu próximo viaje:
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="self-start sm:self-auto text-xs whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Imprimir / Guardar PDF
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <CreditCard className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Confirmación con Seña</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  La solicitud online inicia tu gestión. Tu lugar queda confirmado de forma firme
                  al acreditarse la seña o pago acordado con nuestros asesores.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <Bus className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Butacas y Ubicación</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Podés elegir o indicar preferencia de Butaca Cama, Semicama, Panorámica o zona
                  Cafetera según la configuración de la unidad asignada.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <UserCheck className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Documentación al Día</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Cada pasajero debe presentarse en la parada elegida con su DNI físico vigente (o
                  Pasaporte/permisos de menor en salidas internacionales).
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <Sparkles className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Pase Digital y Beneficios</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tus pases de abordo se emiten en tu cuenta (con acceso offline en la app/web) y
                  sumás recompensas en nuestro Club de Beneficios.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="container max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
              <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                <h2 className="text-xs font-semibold text-muted-foreground tracking-wide">
                  Índice de lectura
                </h2>
                <nav className="space-y-1">
                  {SECTIONS.map((sec) => (
                    <a
                      key={sec.id}
                      href={`#${sec.id}`}
                      className="block px-3 py-2 rounded-lg text-xs sm:text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      {sec.label}
                    </a>
                  ))}
                </nav>
              </div>

              <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-foreground">
                  ¿Tenés alguna consulta sobre una reserva?
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Nuestro equipo de atención al viajero está disponible para explicarte cualquier
                  cláusula o condición particular de tu excursión.
                </p>
                <div className="space-y-2 pt-1 text-xs">
                  {contactPhone && (
                    <div className="flex items-center gap-2 text-foreground">
                      <Phone className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{contactPhone}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-foreground">
                    <Mail className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="break-all">{contactEmail}</span>
                  </div>
                </div>
                <Button asChild variant="outline" size="sm" className="w-full text-xs mt-2">
                  <Link href="/contact">Ir a la página de Contacto</Link>
                </Button>
              </div>
            </aside>

            <div className="lg:col-span-8 space-y-6">
              <article
                id="identificacion"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  01. Identificación de la Agencia y Aceptación
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Bienvenido a <strong className="text-foreground">YO TE LLEVO</strong> ("La
                  Agencia", "Nosotros"). Al navegar por nuestro sitio web, instalar nuestra
                  aplicación web progresiva (PWA), registrarse como pasajero o solicitar una
                  reserva, usted ("El Pasajero", "El Cliente") declara haber leído, comprendido y
                  aceptado estos Términos y Condiciones Generales.
                </p>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Nuestros servicios están orientados a pasajeros residentes dentro de nuestra zona
                  de cobertura operativa (con centro en {contactAddress} y localidades de embarque
                  habilitadas) o aquellos que coordinen su ascenso en las paradas oficiales
                  publicadas en cada salida.
                </p>
              </article>

              <article
                id="categorias-viaje"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  02. Modalidades y Categorías de Viaje
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  YO TE LLEVO organiza, comercializa y coordina tres categorías principales de
                  experiencias turísticas, cuyas condiciones específicas se detallan en la ficha de
                  cada viaje:
                </p>
                <ul className="space-y-2.5 text-sm text-muted-foreground pt-1">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-foreground">Miniturismo y Escapadas:</strong> Salidas
                      de día completo o fin de semana corto hacia parques termales, fiestas
                      regionales, eventos culturales y destinos de cercanía.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-foreground">Destinos Nacionales:</strong> Paquetes
                      turísticos dentro de la República Argentina que combinan traslado, alojamiento
                      según el tipo de habitación elegida, régimen de pensión (Desayuno, Media
                      Pensión o Pensión Completa) y coordinación permanente.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-foreground">Viajes Internacionales:</strong> Salidas
                      grupales al exterior con itinerarios programados, asistencia al viajero y
                      requisitos migratorios específicos informados previamente.
                    </span>
                  </li>
                </ul>
              </article>

              <article
                id="reservas-pagos"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  03. Proceso de Reserva, Precios y Pagos
                </h2>
                <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
                  <p>
                    <strong className="text-foreground">Solicitud Inicial:</strong> El envío del
                    formulario de reserva en el sitio web registra la intención de viaje del
                    Pasajero y sus acompañantes (incluyendo nombre completo, DNI, fecha de
                    nacimiento, punto de embarque y preferencias de servicio).
                  </p>
                  <p>
                    <strong className="text-foreground">Confirmación Firme:</strong> La reserva
                    pasa a estado <em>Confirmado</em> únicamente cuando un representante o vendedor
                    autorizado de YO TE LLEVO valida la disponibilidad de lugares y se acredita el
                    pago de la seña o del importe total acordado.
                  </p>
                  <p>
                    <strong className="text-foreground">Moneda, Cuotas y Facturación:</strong> Los
                    valores publicados en cada viaje expresan la moneda correspondiente (Pesos
                    Argentinos o Dólares Estadounidenses según se indique). Los planes de pago en
                    cuotas deben encontrarse saldados en su totalidad antes de la fecha límite
                    previa a la salida informada por la administración. Los comprobantes y facturas
                    electrónicas se emiten conforme a la normativa vigente de ARCA / AFIP.
                  </p>
                </div>
              </article>

              <article
                id="butacas-embarque"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  04. Asignación de Butacas, Ubicaciones y Puntos de Embarque
                </h2>
                <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
                  <p>
                    <strong className="text-foreground">
                      Preferencia y Selección de Ubicación:
                    </strong>{" "}
                    Al gestionar la reserva, el Pasajero o el personal de YO TE LLEVO puede
                    registrar la preferencia de ubicación de cada integrante del grupo (tales como{" "}
                    <strong className="text-foreground">
                      Butaca Cama, Butaca Semicama, Ubicación Panorámica o Zona Cafetera
                    </strong>
                    ) y el número de asiento o cabina en el plano de la unidad.
                  </p>
                  <p>
                    <strong className="text-foreground">Reconfiguración Operativa:</strong> En caso
                    de que por razones operativas o de mantenimiento del proveedor de transporte se
                    deba sustituir la unidad (por ejemplo, cambio de configuración de micro de
                    doble piso o cantidad de filas), La Agencia reubicará a los pasajeros
                    respetando la categoría y preferencia seleccionada o la ubicación más próxima
                    equivalente.
                  </p>
                  <p>
                    <strong className="text-foreground">Puntualidad en el Embarque:</strong> El
                    Pasajero debe presentarse en el Punto de Embarque seleccionado al menos 20
                    minutos antes del horario indicado en su Pase de Abordo. Por respeto al resto
                    del contingente y al cronograma de ruta, la no presentación a horario
                    (<em>no-show</em>) implicará la pérdida del traslado sin derecho a reintegro.
                  </p>
                </div>
              </article>

              <article
                id="pases-beneficios"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  05. Pases de Abordo Digitales y Club de Beneficios
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Una vez confirmada la reserva y asignados los lugares, el Pasajero tendrá
                  disponible en la sección <em>"Mis Viajes"</em> su{" "}
                  <strong className="text-foreground">Pase de Abordo Digital</strong> con código QR
                  de validación, detalle de butacas, pensión, habitación y parada de ascenso.
                </p>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Los cupones y recompensas otorgados a través del{" "}
                  <strong className="text-foreground">Club de Beneficios de YO TE LLEVO</strong> son
                  personales, intransferibles, no canjeables por dinero en efectivo y están sujetos
                  a las condiciones de vigencia y uso único o múltiple detalladas en cada cupón.
                </p>
              </article>

              <article
                id="cancelaciones"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  06. Política de Modificaciones, Reprogramación y Cancelaciones
                </h2>
                <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
                  <p>
                    <strong className="text-foreground">Cancelación por parte del Pasajero:</strong>{" "}
                    Toda solicitud de baja o cambio de fecha deberá notificarse de manera
                    fehaciente a nuestro equipo. Los porcentajes de retención o crédito a favor
                    dependerán de la anticipación respecto a la fecha de salida y de las políticas
                    de los prestadores comprometidos (hotelería, transporte terrestre o aéreo y
                    entradas a parques o complejos).
                  </p>
                  <p>
                    <strong className="text-foreground">
                      Fuerza Mayor, Clima o Cupo Mínimo:
                    </strong>{" "}
                    Las salidas grupales están sujetas a reunir el cupo mínimo operativo de
                    pasajeros y a condiciones climáticas o sanitarias seguras. Si una salida debiera
                    reprogramarse o cancelarse por disposición de La Agencia o causas de fuerza
                    mayor, el Pasajero podrá optar entre la nueva fecha asignada, dejar el saldo a
                    favor para otro destino del catálogo o solicitar el reintegro de las sumas
                    abonadas.
                  </p>
                </div>
              </article>

              <article
                id="documentacion"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  07. Documentación Personal y Convivencia Grupal
                </h2>
                <ul className="space-y-2.5 text-sm text-muted-foreground">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      Es responsabilidad exclusiva de cada viajero portar su{" "}
                      <strong className="text-foreground">
                        DNI físico o Pasaporte vigente y en buen estado
                      </strong>
                      . En caso de viajar con menores de 18 años, se deberá contar con las partidas
                      de nacimiento o autorizaciones ante escribano exigidas por las autoridades de
                      transporte y migraciones.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      Para mantener un ambiente familiar, seguro y agradable en todas nuestras
                      salidas, los pasajeros se comprometen a respetar las indicaciones del
                      coordinador a bordo y las normas de convivencia en las unidades y hoteles.
                    </span>
                  </li>
                </ul>
              </article>

              <article
                id="responsabilidad"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  08. Alcance de Responsabilidad
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  YO TE LLEVO coordina y selecciona cuidadosamente a los prestadores de transporte,
                  alojamiento y gastronomía. La Agencia actúa como organizadora e intermediaria
                  entre los pasajeros y dichos prestadores habilitados, brindando asistencia y
                  acompañamiento directo ante cualquier eventualidad climática, técnica o de ruta,
                  sin asumir responsabilidad por hechos fortuitos ajenos a su control o por el
                  extravío de objetos personales no declarados en guarda.
                </p>
              </article>

              <article
                id="propiedad-jurisdiccion"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  09. Propiedad Intelectual, Vigencia y Contacto
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  La marca <strong className="text-foreground">YO TE LLEVO</strong>, su diseño
                  visual, flyers promocionales, fotografías de comunidad y el software de reservas y
                  pases de abordo son propiedad exclusiva de La Agencia. Podremos actualizar estos
                  Términos para reflejar nuevas funcionalidades o disposiciones turísticas,
                  publicando siempre la versión vigente en esta dirección.
                </p>
              </article>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
