"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  ShieldCheck,
  Printer,
  Lock,
  Database,
  UserCheck,
  Cookie,
  Phone,
  Mail,
  CheckCircle2,
  SlidersHorizontal,
} from "lucide-react";
import { openCookieSettingsModal } from "@/components/cookie-consent";
import type { GeneralSettings } from "@/lib/types";

const SECTIONS = [
  { id: "compromiso", label: "01. Nuestro Compromiso de Privacidad" },
  { id: "datos-recopilados", label: "02. Qué Datos Recopilamos y Por Qué" },
  { id: "uso-datos", label: "03. Uso de tu Información en los Viajes" },
  { id: "ubicacion-cache", label: "04. Zona Geográfica y Caché Offline (PWA)" },
  { id: "compartir-terceros", label: "05. Prestadores Turísticos y Confidencialidad" },
  { id: "seguridad", label: "06. Seguridad y Protección Técnica" },
  { id: "derechos-ley", label: "07. Tus Derechos (Ley 25.326 Argentina)" },
  { id: "cookies-resumen", label: "08. Cookies y Preferencias" },
];

export default function PrivacyPolicyPage() {
  const [settings, setSettings] = useState<GeneralSettings | null>(null);

  useEffect(() => {
    try {
      const cached = localStorage.getItem("ytl_general_settings");
      if (cached) setSettings(JSON.parse(cached));
    } catch {}
  }, []);

  const contactEmail = settings?.contact?.email || "soporte@yotellevo.cc";
  const contactPhone = settings?.mainWhatsappNumber || settings?.contact?.phone || "";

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
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap"
                >
                  Términos de Servicio
                </Link>
                <Link
                  href="/privacy"
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-background text-foreground shadow-sm transition-colors whitespace-nowrap"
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
                <span className="font-medium text-primary">Protección de Datos Personales</span>
                <span>·</span>
                <span>Conforme a la Ley N.º 25.326</span>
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
                Política de Privacidad y Protección de Datos
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                En <strong className="text-foreground">YO TE LLEVO</strong> cuidamos tu información
                personal con la misma dedicación con la que organizamos cada viaje. Acá te
                explicamos con total claridad qué datos te pedimos, para qué se usan y cómo
                protegemos tu cuenta.
              </p>
            </div>
          </div>
        </section>

        <section className="container max-w-6xl mx-auto px-4 md:px-6 pt-8 md:pt-12">
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div className="space-y-1">
                <h2 className="text-lg font-headline text-foreground">
                  Nuestra promesa de privacidad en 4 puntos
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Transparencia total sobre el manejo de los datos de nuestros pasajeros:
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
                <ShieldCheck className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Cero Venta de Datos</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Jamás vendemos, alquilamos ni cedemos tu teléfono, DNI o correo a bases
                  publicitarias de terceros.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <UserCheck className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Solo para tu Viaje</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tu DNI y fecha de nacimiento se solicitan únicamente para confeccionar la lista
                  oficial de pasajeros, seguros y reservas de hotel.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <Lock className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Acceso Protegido</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tus reservas, vouchers y beneficios están resguardados mediante autenticación
                  cifrada y reglas estrictas de seguridad.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                <Database className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Control en tus Manos</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Podés editar tus datos desde "Mi Perfil", configurar tus cookies en cualquier
                  momento o solicitar la baja de tu cuenta.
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
                  Contacto de Privacidad y Datos
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Para ejercer tus derechos de acceso, rectificación o actualización de tus datos
                  personales, podés escribirnos directamente:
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
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openCookieSettingsModal}
                  className="w-full text-xs mt-2"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                  Configurar mis Cookies
                </Button>
              </div>
            </aside>

            <div className="lg:col-span-8 space-y-6">
              <article
                id="compromiso"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  01. Nuestro Compromiso de Privacidad
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  En <strong className="text-foreground">YO TE LLEVO</strong> ("La Agencia"),
                  valoramos la confianza de cada pasajero y familia que viaja con nosotros. Esta
                  Política de Privacidad describe cómo recopilamos, utilizamos, almacenamos y
                  protegemos tu información personal cuando utilizás nuestro sitio web, nuestra
                  aplicación web instalable (PWA) y nuestros canales de atención.
                </p>
              </article>

              <article
                id="datos-recopilados"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  02. Qué Información Recopilamos y Por Qué
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Solicitamos únicamente los datos indispensables para gestionar tu cuenta de
                  pasajero y emitir la documentación reglamentaria de tus viajes:
                </p>
                <ul className="space-y-2.5 text-sm text-muted-foreground pt-1">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-foreground">
                        Datos de Identificación de Pasajeros:
                      </strong>{" "}
                      Nombre y apellido completo, Número de Documento (DNI), fecha de nacimiento y
                      nacionalidad (tanto del titular como de los acompañantes cargados en la
                      reserva). Estos datos son obligatorios por normativa de transporte terrestre
                      (CNRT), seguros de viajero y registros hoteleros.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-foreground">Datos de Contacto y Cuenta:</strong>{" "}
                      Dirección de correo electrónico, nombre de usuario, número de teléfono /
                      WhatsApp y localidad de residencia para enviarte confirmaciones, pases de
                      abordo y avisos importantes sobre horarios de embarque.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-foreground">Preferencias de Viaje:</strong> Punto de
                      embarque elegido, tipo de habitación, régimen de pensión y preferencia de
                      ubicación en el micro (Butaca Cama, Semicama, Panorámica o Cafetera).
                    </span>
                  </li>
                </ul>
              </article>

              <article
                id="uso-datos"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  03. Cómo Utilizamos tu Información
                </h2>
                <div className="space-y-2.5 text-sm text-muted-foreground leading-relaxed">
                  <p>Utilizamos tus datos personales exclusivamente para:</p>
                  <ul className="space-y-2 pl-5 list-disc">
                    <li>
                      Procesar tus solicitudes de reserva para salidas de Miniturismo, Nacionales o
                      Internacionales.
                    </li>
                    <li>
                      Generar y poner a tu disposición tus{" "}
                      <strong className="text-foreground">Pases de Abordo Digitales</strong> y
                      vouchers de viaje en tu perfil.
                    </li>
                    <li>
                      Acreditar y canjear tus cupones de descuento dentro del{" "}
                      <strong className="text-foreground">Club de Beneficios</strong>.
                    </li>
                    <li>
                      Emitir comprobantes y facturas electrónicas oficiales cuando corresponda.
                    </li>
                    <li>
                      Brindarte asistencia rápida a través de nuestros vendedores, coordinadores y
                      canal de WhatsApp.
                    </li>
                  </ul>
                </div>
              </article>

              <article
                id="ubicacion-cache"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  04. Verificación de Zona Geográfica y Caché Offline (PWA)
                </h2>
                <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
                  <p>
                    <strong className="text-foreground">Verificación de Zona de Cobertura:</strong>{" "}
                    Cuando iniciás una reserva, nuestro sistema te permite verificar si te
                    encontrás dentro del radio de cobertura de nuestras paradas de embarque (mediante
                    GPS opcional con tu permiso expreso o seleccionando manualmente tu provincia y
                    localidad, como Capitán Bermúdez, Rosario y alrededores). Tu ubicación exacta no
                    se comparte públicamente con otros usuarios.
                  </p>
                  <p>
                    <strong className="text-foreground">
                      Sistema de Caché Inteligente para Uso Offline:
                    </strong>{" "}
                    Para que la web y la aplicación PWA carguen al instante y puedas consultar los
                    viajes disponibles sin conexión, el navegador almacena temporalmente en caché
                    los destinos activos. Cuando un viaje finaliza o deja de estar disponible,
                    nuestro sistema depura y elimina automáticamente esos datos obsoletos de la
                    memoria caché de tu dispositivo para no ocupar espacio innecesario.
                  </p>
                </div>
              </article>

              <article
                id="compartir-terceros"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  05. Con Quién Compartimos tu Información
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  <strong className="text-foreground">
                    No vendemos ni comercializamos tus datos personales bajo ninguna circunstancia.
                  </strong>{" "}
                  Únicamente compartimos los datos estrictamente necesarios para la prestación de tu
                  viaje con:
                </p>
                <ul className="space-y-2 text-sm text-muted-foreground pl-5 list-disc">
                  <li>
                    <strong className="text-foreground">Empresas de Transporte y Hotelería:</strong>{" "}
                    Nómina de pasajeros (nombre, DNI y fecha de nacimiento) requerida para el
                    manifiesto del micro, ingreso al hotel (check-in) y parques o excursiones
                    contratadas.
                  </li>
                  <li>
                    <strong className="text-foreground">Compañías Aseguradoras:</strong> Para la
                    cobertura del seguro médico y asistencia al viajero durante la salida.
                  </li>
                  <li>
                    <strong className="text-foreground">Autoridades Regulatorias:</strong> Cuando
                    sea exigido por controles de ruta, organismos migratorios o normativa fiscal
                    (ARCA / AFIP).
                  </li>
                </ul>
              </article>

              <article
                id="seguridad"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  06. Seguridad de la Cuenta y Almacenamiento
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Implementamos autenticación segura mediante Google Firebase Authentication,
                  conexiones cifradas HTTPS/TLS y reglas de control de acceso por roles en nuestra
                  base de datos (Firestore y Cloud Storage) para garantizar que cada pasajero solo
                  pueda acceder a sus propios tickets, beneficios y datos de perfil.
                </p>
              </article>

              <article
                id="derechos-ley"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 scroll-mt-24"
              >
                <h2 className="text-xl font-headline text-foreground">
                  07. Tus Derechos según la Ley N.º 25.326
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  De conformidad con la Ley de Protección de los Datos Personales N.º 25.326 de la
                  República Argentina, el titular de los datos personales tiene la facultad de
                  ejercer en forma gratuita los derechos de{" "}
                  <strong className="text-foreground">
                    acceso, rectificación, actualización y supresión
                  </strong>{" "}
                  de su información. Podés actualizar tus datos directamente desde la sección{" "}
                  <em>"Mi Perfil"</em> tras iniciar sesión, o solicitarlo comunicándote con nuestro
                  equipo a través de <span className="font-mono text-foreground">{contactEmail}</span>.
                </p>
              </article>

              <article
                id="cookies-resumen"
                className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 scroll-mt-24"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-headline text-foreground">
                    08. Uso de Cookies y Gestión de Consentimiento
                  </h2>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={openCookieSettingsModal}
                    className="text-xs"
                  >
                    <Cookie className="w-3.5 h-3.5 mr-1.5" />
                    Abrir panel de Cookies
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Nuestro sitio utiliza cookies esenciales para el funcionamiento seguro de tu
                  sesión y opciones configurables para el caché offline y análisis de visitas. Para
                  ver el detalle completo de cada cookie y modificar tu elección de aceptación o
                  rechazo en cualquier momento, visitá nuestra{" "}
                  <Link href="/cookies" className="text-primary font-medium hover:underline">
                    Política de Cookies dedicada →
                  </Link>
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
