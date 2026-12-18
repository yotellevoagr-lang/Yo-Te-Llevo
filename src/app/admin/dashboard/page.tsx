
"use client"

import { useState } from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UploadCloud, MessageSquarePlus, Download, History } from "lucide-react";

const TemplateImporter = dynamic(
  () => import("@/components/admin/template-importer").then((m) => m.TemplateImporter),
  { ssr: false }
);
const ReservationFromTextImporter = dynamic(
  () => import("@/components/admin/reservation-from-text-importer").then((m) => m.ReservationFromTextImporter),
  { ssr: false }
);
const DataExporter = dynamic(
  () => import("@/app/admin/dashboard/data-exporter").then((m) => m.DataExporter),
  { ssr: false }
);
const HistoryDashboard = dynamic(
  () => import("@/components/admin/history-dashboard").then((m) => m.HistoryDashboard),
  { ssr: false }
);

export default function DashboardPage() {
  const [isImporterOpen, setIsImporterOpen] = useState(false);
  const [isTextImporterOpen, setIsTextImporterOpen] = useState(false);
  const [isExporterOpen, setIsExporterOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  return (
    <>
      {isImporterOpen && <TemplateImporter isOpen={isImporterOpen} onOpenChange={setIsImporterOpen} />}
      {isTextImporterOpen && <ReservationFromTextImporter isOpen={isTextImporterOpen} onOpenChange={setIsTextImporterOpen} />}
      {isExporterOpen && <DataExporter isOpen={isExporterOpen} onOpenChange={setIsExporterOpen} />}
      {isHistoryOpen && <HistoryDashboard isOpen={isHistoryOpen} onOpenChange={setIsHistoryOpen} />}
      
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>¡Bienvenida al Panel de Administración!</CardTitle>
            <CardDescription>
              Desde aquí podrás gestionar los viajes, las reservas, los pasajeros y la configuración de tu sitio web "YO TE LLEVO".
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p>
              Utiliza el menú de la izquierda para navegar por las diferentes secciones.
            </p>
            <div className="flex flex-col sm:flex-row flex-wrap gap-4">
                <Button onClick={() => setIsTextImporterOpen(true)}>
                  <MessageSquarePlus className="mr-2 h-4 w-4" />
                  Crear Reserva desde Texto
                </Button>
                <Button variant="outline" onClick={() => setIsImporterOpen(true)}>
                  <UploadCloud className="mr-2 h-4 w-4" />
                  Importar desde Plantilla
                </Button>
                 <Button variant="outline" onClick={() => setIsExporterOpen(true)}>
                  <Download className="mr-2 h-4 w-4" />
                  Exportar Datos
                </Button>
                 <Button variant="secondary" onClick={() => setIsHistoryOpen(true)}>
                  <History className="mr-2 h-4 w-4" />
                  Historial
                </Button>
            </div>
             <p className="text-sm text-muted-foreground pt-2">
              Usa estas opciones para cargar datos masivamente o exportar listas de pasajeros.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
