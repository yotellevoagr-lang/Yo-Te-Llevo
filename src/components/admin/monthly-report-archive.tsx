
"use client"

import { useState, useMemo, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Loader2, Download } from "lucide-react"
import type { Tour, Reservation, Seller, CommissionSettings, CustomExpense, ExternalCommission, ExcursionIncome, PaymentMethod, TourCosts } from "@/lib/types"
import { endOfMonth } from "date-fns"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { toTitleCase } from "@/lib/utils"
import { parseFirestoreDate } from "@/lib/reservation-utils"
import { calculateReservationCommission, getReservationPaidEntries } from "@/lib/reports-utils"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { toPng } from 'html-to-image';


interface MonthlyReportArchiveProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  allData: {
    tours: Tour[]
    reservations: Reservation[]
    sellers: Seller[]
    commissionSettings: CommissionSettings | null
    customExpenses: CustomExpense[]
    externalCommissions: ExternalCommission[]
    excursionIncomes: ExcursionIncome[]
  } | null
}

type CurrencyTotal = { ARS: number; USD: number };
const INITIAL_CURRENCY_TOTAL: CurrencyTotal = { ARS: 0, USD: 0 };

const formatCurrency = (amount: number, currency: 'ARS' | 'USD' = 'ARS') => {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}

const addTotals = (t1: CurrencyTotal, t2: CurrencyTotal): CurrencyTotal => ({
    ARS: t1.ARS + t2.ARS,
    USD: t1.USD + t2.USD
});

export function MonthlyReportArchive({ isOpen, onOpenChange, allData }: MonthlyReportArchiveProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [chartData, setChartData] = useState<any[]>([]);

  const archivedMonths = useMemo(() => {
    if (!allData) return [];
    
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const relevantMonths = new Set<string>();
    
    allData.tours
      .forEach(tour => {
        const d = parseFirestoreDate(tour.date);
        if (!d || d >= now) return;
        const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        relevantMonths.add(monthKey);
    });
    
    return Array.from(relevantMonths)
        .sort((a, b) => b.localeCompare(a))
        .slice(0, 12);
  }, [allData]);

  const calculateReportForMonth = (monthKey: string) => {
    if (!allData) return null;
    const from = new Date(monthKey + '-01T00:00:00');
    const to = endOfMonth(from);

    const filterByDate = <T extends { date: Date }>(items: T[]) => items.filter(item => {
        const itemDate = parseFirestoreDate(item.date);
        return Boolean(itemDate && itemDate >= from && itemDate <= to);
    });
    
    const toursInMonth = allData.tours.filter(t => {
        const d = parseFirestoreDate(t.date);
        return Boolean(d && d >= from && d <= to);
    });
    
    const filteredData = {
        tours: toursInMonth,
        reservations: allData.reservations.filter(r => {
            const tour = allData.tours.find(t => t.id === r.tripId);
            if (!tour) return false;
            const tourDate = parseFirestoreDate(tour.date);
            return Boolean(tourDate && tourDate >= from && tourDate <= to);
        }),
        customExpenses: filterByDate(allData.customExpenses),
        externalCommissions: filterByDate(allData.externalCommissions),
        excursionIncomes: filterByDate(allData.excursionIncomes),
    };

    const calculateCommission = (reservation: Reservation): CurrencyTotal =>
        calculateReservationCommission(reservation, allData.tours, allData.sellers, allData.commissionSettings);

    const totalReservationIncome = filteredData.reservations.reduce((acc, res) => {
        const tour = allData.tours.find(t => t.id === res.tripId);
        const currency = tour?.currency === 'USD' ? 'USD' : 'ARS';
        const paidAmount = getReservationPaidEntries(res, parseFirestoreDate(tour?.date)).reduce((sum, e) => sum + e.amount, 0);
        return { ...acc, [currency]: (acc[currency] || 0) + paidAmount };
    }, { ...INITIAL_CURRENCY_TOTAL });
    
    const incomeByMethod = filteredData.reservations.reduce((acc, res) => {
        const tour = allData.tours.find(t => t.id === res.tripId);
        const currency = tour?.currency === 'USD' ? 'USD' : 'ARS';
        const paidEntries = getReservationPaidEntries(res, parseFirestoreDate(tour?.date));
        paidEntries.forEach(entry => {
            const method = entry.method;
            if (!acc[method]) acc[method] = {...INITIAL_CURRENCY_TOTAL};
            acc[method] = { ...acc[method], [currency]: (acc[method][currency] || 0) + entry.amount };
        });
        return acc;
    }, {} as Record<PaymentMethod, CurrencyTotal>);

    const totalExcursionIncome = filteredData.excursionIncomes.reduce((acc, item) => ({ ...acc, [item.currency || 'ARS']: (acc[item.currency || 'ARS'] || 0) + item.amount }), { ...INITIAL_CURRENCY_TOTAL });
    const totalExternalCommissions = filteredData.externalCommissions.reduce((acc, item) => ({ ...acc, [item.currency || 'ARS']: (acc[item.currency || 'ARS'] || 0) + item.amount }), { ...INITIAL_CURRENCY_TOTAL });
    const totalIncome = [totalReservationIncome, totalExcursionIncome, totalExternalCommissions].reduce(addTotals, { ...INITIAL_CURRENCY_TOTAL });
    
    const totalCommissionsPaid = filteredData.reservations.reduce((acc, res) => addTotals(acc, calculateCommission(res)), { ...INITIAL_CURRENCY_TOTAL });
    const totalHotelCosts = filteredData.tours.reduce((acc, tour) => {
            const costs: TourCosts = tour.costs || { transport: [], hotel: { amount: 0, currency: 'ARS' }, extras: [] };
            const hotelCost = { ...INITIAL_CURRENCY_TOTAL, [costs.hotel?.currency || 'ARS']: costs.hotel?.amount || 0 };
            return addTotals(acc, hotelCost);
    }, { ...INITIAL_CURRENCY_TOTAL });
    const totalTransportCosts = filteredData.tours.reduce((acc, tour) => {
            const costs: TourCosts = tour.costs || { transport: [], hotel: { amount: 0, currency: 'ARS' }, extras: [] };
            const transportCost = (costs.transport || []).reduce((sum, c) => ({...sum, [c.currency || 'ARS']: (sum[c.currency || 'ARS'] || 0) + c.amount}), {...INITIAL_CURRENCY_TOTAL});
            return addTotals(acc, transportCost);
    }, { ...INITIAL_CURRENCY_TOTAL });
    const totalTourFixedCosts = addTotals(totalHotelCosts, totalTransportCosts);
    const totalTourExtraCosts = filteredData.tours.reduce((acc, tour) => {
             const extrasCost = (tour.costs?.extras || []).reduce((sum, e) => ({...sum, [e.currency || 'ARS']: (sum[e.currency || 'ARS'] || 0) + e.amount}), {...INITIAL_CURRENCY_TOTAL});
             return addTotals(acc, extrasCost);
        }, { ...INITIAL_CURRENCY_TOTAL });
    const totalCustomExpenses = filteredData.customExpenses.reduce((acc, item) => ({ ...acc, [item.currency || 'ARS']: (acc[item.currency || 'ARS'] || 0) + item.amount }), { ...INITIAL_CURRENCY_TOTAL });
    const totalExpenses = [totalCommissionsPaid, totalTourFixedCosts, totalTourExtraCosts, totalCustomExpenses].reduce(addTotals, { ...INITIAL_CURRENCY_TOTAL });
    const netProfit = { ARS: totalIncome.ARS - totalExpenses.ARS, USD: totalIncome.USD - totalExpenses.USD };

    const tripReports = filteredData.tours.map(tour => {
        const tourReservations = allData.reservations.filter(r => r.tripId === tour.id);
        
        const tourIncomeByMethod = tourReservations.reduce((acc, res) => {
            const currency = tour.currency === 'USD' ? 'USD' : 'ARS';
            const paidEntries = getReservationPaidEntries(res, parseFirestoreDate(tour.date));
            paidEntries.forEach(entry => {
                const method = entry.method;
                if (!acc[method]) acc[method] = {...INITIAL_CURRENCY_TOTAL};
                acc[method] = { ...acc[method], [currency]: (acc[method][currency] || 0) + entry.amount };
            });
            return acc;
        }, {} as Record<PaymentMethod, CurrencyTotal>);

        const tourExcursionIncome = allData.excursionIncomes.filter(i => (i as ExcursionIncome & { tourId?: string }).tourId === tour.id).reduce((acc, item) => addTotals(acc, {ARS: item.currency === 'ARS' ? item.amount : 0, USD: item.currency === 'USD' ? item.amount : 0}), INITIAL_CURRENCY_TOTAL);
        const tourExternalCommissionIncome = allData.externalCommissions.filter(i => (i as ExternalCommission & { tourId?: string }).tourId === tour.id).reduce((acc, item) => addTotals(acc, {ARS: item.currency === 'ARS' ? item.amount : 0, USD: item.currency === 'USD' ? item.amount : 0}), INITIAL_CURRENCY_TOTAL);
        
        const tourReservationIncome = Object.values(tourIncomeByMethod).reduce(addTotals, INITIAL_CURRENCY_TOTAL);
        const tourIncome = addTotals(tourReservationIncome, addTotals(tourExcursionIncome, tourExternalCommissionIncome));

        const tourCommissions = tourReservations.reduce((acc, res) => addTotals(acc, calculateCommission(res)), { ...INITIAL_CURRENCY_TOTAL });
        const costs = tour.costs || { transport: [], hotel: { amount: 0, currency: 'ARS' }, extras: [] };
        const hotelCost = { ...INITIAL_CURRENCY_TOTAL, [costs.hotel?.currency || 'ARS']: costs.hotel?.amount || 0 };
        const transportCost = (costs.transport || []).reduce((sum, c) => ({...sum, [c.currency || 'ARS']: (sum[c.currency || 'ARS'] || 0) + c.amount}), {...INITIAL_CURRENCY_TOTAL});
        const extrasCost = (costs.extras || []).reduce((sum, e) => ({...sum, [e.currency || 'ARS']: (sum[e.currency || 'ARS'] || 0) + e.amount}), {...INITIAL_CURRENCY_TOTAL});
        const tourTotalExpenses = addTotals(addTotals(addTotals(hotelCost, transportCost), extrasCost), tourCommissions);
        const tourNetProfit = { ARS: tourIncome.ARS - tourTotalExpenses.ARS, USD: tourIncome.USD - tourTotalExpenses.USD };
        
        return { tour, tourIncome, tourIncomeByMethod, tourCommissions, hotelCost, transportCost, extrasCost, tourExcursionIncome, tourExternalCommissionIncome, tourTotalExpenses, tourNetProfit };
    });

    return { totalIncome, totalExpenses, netProfit, tripReports, filteredData, totalCommissionsPaid, totalTourFixedCosts, totalHotelCosts, totalTransportCosts, totalTourExtraCosts, totalCustomExpenses, totalExcursionIncome, totalExternalCommissions, incomeByMethod };
  }

  const generatePdf = async (monthKey: string, tripId?: string) => {
    setIsLoading(true);
    const report = calculateReportForMonth(monthKey);
    if (!report) {
        setIsLoading(false);
        return;
    }
    
    const doc = new jsPDF();
    let yPos = 20;

    const addText = (text: string, x: number, y: number, options: any = {}) => {
        doc.text(text, x, y, options);
    };

    if (tripId) {
        const tripReport = report.tripReports.find(tr => tr.tour.id === tripId);
        if (!tripReport) {
            setIsLoading(false);
            return;
        }
        addText(`Desglose del Viaje: ${tripReport.tour.destination}`, 105, yPos, { align: 'center' }); yPos += 15;
        
        autoTable(doc, {
            startY: yPos,
            head: [['Ingresos', 'ARS', 'USD']],
            body: [
                ['Reservas (Tarjeta)', formatCurrency(tripReport.tourIncomeByMethod['Tarjeta']?.ARS || 0), formatCurrency(tripReport.tourIncomeByMethod['Tarjeta']?.USD || 0, 'USD')],
                ['Reservas (Transferencia)', formatCurrency(tripReport.tourIncomeByMethod['Transferencia']?.ARS || 0), formatCurrency(tripReport.tourIncomeByMethod['Transferencia']?.USD || 0, 'USD')],
                ['Reservas (Efectivo)', formatCurrency(tripReport.tourIncomeByMethod['Efectivo']?.ARS || 0), formatCurrency(tripReport.tourIncomeByMethod['Efectivo']?.USD || 0, 'USD')],
                ['Ingresos por Excursiones', formatCurrency(tripReport.tourExcursionIncome.ARS), formatCurrency(tripReport.tourExcursionIncome.USD, 'USD')],
                ['Comisiones Externas Recibidas', formatCurrency(tripReport.tourExternalCommissionIncome.ARS), formatCurrency(tripReport.tourExternalCommissionIncome.USD, 'USD')],
            ],
            theme: 'striped', headStyles: { fillColor: [22, 163, 74] }
        });
        yPos = (doc as any).lastAutoTable.finalY + 10;
        
        autoTable(doc, {
            startY: yPos,
            head: [['Gastos', 'ARS', 'USD']],
            body: [
                ['Costo de Hotel', formatCurrency(tripReport.hotelCost.ARS), formatCurrency(tripReport.hotelCost.USD, 'USD')],
                ['Costo de Transporte', formatCurrency(tripReport.transportCost.ARS), formatCurrency(tripReport.transportCost.USD, 'USD')],
                ['Comisiones Pagadas a Vendedores', formatCurrency(tripReport.tourCommissions.ARS), formatCurrency(tripReport.tourCommissions.USD, 'USD')],
                ['Gastos Extras del Viaje', formatCurrency(tripReport.extrasCost.ARS), formatCurrency(tripReport.extrasCost.USD, 'USD')],
            ],
            theme: 'striped', headStyles: { fillColor: [220, 38, 38] }
        });
        yPos = (doc as any).lastAutoTable.finalY + 10;

        autoTable(doc, {
            startY: yPos,
            body: [
                [{content: 'Ingreso Neto Total', styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripReport.tourIncome.ARS), styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripReport.tourIncome.USD, 'USD'), styles:{fontStyle: 'bold'}}],
                [{content: 'Gasto Neto Total', styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripReport.tourTotalExpenses.ARS), styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripReport.tourTotalExpenses.USD, 'USD'), styles:{fontStyle: 'bold'}}],
                [{content: 'Ganancia Neta del Viaje', styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripReport.tourNetProfit.ARS), styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripReport.tourNetProfit.USD, 'USD'), styles:{fontStyle: 'bold'}}],
            ],
            theme: 'grid',
        });

        doc.save(`Desglose_${tripReport.tour.destination.replace(/ /g, '_')}.pdf`);
    } else {
        const monthName = toTitleCase(new Date(monthKey + '-02').toLocaleString('es-ES', { month: 'long', year: 'numeric' }));
        addText(`Reporte Mensual: ${monthName}`, 105, yPos, { align: 'center' }); yPos += 10;
        
        const profitMargin = report.totalIncome.ARS === 0 ? 0 : (report.netProfit.ARS / report.totalIncome.ARS) * 100;
        
        autoTable(doc, {
            startY: yPos,
            head: [['Resumen del Mes (ARS)', 'Total']],
            body: [
                ['Ingresos Totales', formatCurrency(report.totalIncome.ARS)],
                ['Gastos Totales', formatCurrency(report.totalExpenses.ARS)],
                [{content: 'Ganancia Neta', styles: {fontStyle: 'bold'}}, {content: formatCurrency(report.netProfit.ARS), styles: {fontStyle: 'bold'}}],
                ['Margen de Ganancia', `${profitMargin.toFixed(2)}%`],
            ],
            theme: 'grid', headStyles: { fillColor: [74, 85, 104] }
        });
        yPos = (doc as any).lastAutoTable.finalY + 10;

        const newChartData = [{ name: monthName, Ingresos: report.totalIncome.ARS, Gastos: report.totalExpenses.ARS }];
        setChartData(newChartData);

        await new Promise(resolve => setTimeout(resolve, 100));

        const chartElement = document.getElementById('pdf-chart-container');
        if (chartElement) {
            try {
                const chartImage = await toPng(chartElement, { width: 500, height: 250 });
                addText('Rendimiento (ARS)', 105, yPos, { align: 'center' }); yPos += 5;
                doc.addImage(chartImage, 'PNG', 15, yPos, 180, 65);
                yPos += 75;
            } catch (e) {
                console.error("Chart generation failed", e);
            }
        }
        
        if (yPos > 250) { doc.addPage(); yPos = 20; }

        addText('Desglose de Ingresos (ARS)', 14, yPos); yPos += 7;
        autoTable(doc, {
            startY: yPos, head: [['Categoría', 'Monto ARS']],
            body: [
                ['Reservas (Tarjeta)', formatCurrency(report.incomeByMethod['Tarjeta']?.ARS || 0)],
                ['Reservas (Transferencia)', formatCurrency(report.incomeByMethod['Transferencia']?.ARS || 0)],
                ['Reservas (Efectivo)', formatCurrency(report.incomeByMethod['Efectivo']?.ARS || 0)],
                ['Comisiones Externas Recibidas', formatCurrency(report.totalExternalCommissions.ARS)],
                ['Ingresos por Excursión', formatCurrency(report.totalExcursionIncome.ARS)],
            ],
            theme: 'striped', headStyles: { fillColor: [22, 163, 74] }
        });
        yPos = (doc as any).lastAutoTable.finalY + 10;
        
        addText('Desglose de Gastos (ARS)', 14, yPos); yPos += 7;
        autoTable(doc, {
            startY: yPos, head: [['Categoría', 'Monto ARS']],
            body: [
                ['Costo de Hotel', formatCurrency(report.totalHotelCosts.ARS)],
                ['Costo de Transporte', formatCurrency(report.totalTransportCosts.ARS)],
                ['Comisiones de Vendedores', formatCurrency(report.totalCommissionsPaid.ARS)],
                ['Costos Extras de Viajes', formatCurrency(report.totalTourExtraCosts.ARS)],
                ['Gastos Manuales', formatCurrency(report.totalCustomExpenses.ARS)],
            ],
            theme: 'striped', headStyles: { fillColor: [220, 38, 38] }
        });
        yPos = (doc as any).lastAutoTable.finalY + 10;
        
        if (report.tripReports.length > 0) {
            doc.addPage();
            yPos = 20;
            addText('Análisis por Viaje', 105, yPos, { align: 'center' }); yPos += 10;
            
            report.tripReports.forEach((tripRep, index) => {
                if (index > 0 && (doc as any).lastAutoTable.finalY + 40 > doc.internal.pageSize.getHeight()) {
                    doc.addPage();
                    yPos = 20;
                } else if (index > 0) {
                     yPos = (doc as any).lastAutoTable.finalY + 15;
                }
                
                addText(tripRep.tour.destination, 14, yPos); yPos += 7;
                autoTable(doc, {
                    startY: yPos,
                    head: [['Concepto', 'ARS', 'USD']],
                    body: [
                        ['Ingresos', formatCurrency(tripRep.tourIncome.ARS), formatCurrency(tripRep.tourIncome.USD, 'USD')],
                        ['Gastos Totales', formatCurrency(tripRep.tourTotalExpenses.ARS), formatCurrency(tripRep.tourTotalExpenses.USD, 'USD')],
                        [{content: 'Ganancia Neta', styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripRep.tourNetProfit.ARS), styles:{fontStyle: 'bold'}}, {content: formatCurrency(tripRep.tourNetProfit.USD, 'USD'), styles:{fontStyle: 'bold'}}],
                    ],
                    theme: 'grid'
                });
            });
        }
        
        doc.save(`Reporte_${monthKey}.pdf`);
    }

    setIsLoading(false);
  }

  const formatMonthKey = (monthKey: string) => {
    return toTitleCase(new Date(monthKey + '-02').toLocaleString('es-ES', { month: 'long', year: 'numeric' }));
  }

  return (
    <>
      <div id="pdf-chart-container" style={{ width: 500, height: 250, position: 'absolute', left: -9999, top: 0, backgroundColor: 'white', padding: '10px' }}>
            {chartData.length > 0 && (
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="name" />
                        <YAxis tickFormatter={(value) => `$${(value / 1000)}k`} />
                        <Tooltip formatter={(value: number) => formatCurrency(value)} />
                        <Legend />
                        <Bar dataKey="Ingresos" fill="#16a34a" />
                        <Bar dataKey="Gastos" fill="#dc2626" />
                    </BarChart>
                </ResponsiveContainer>
            )}
        </div>
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Historial de Reportes Mensuales</DialogTitle>
            <DialogDescription>
              Consulta y descarga reportes detallados en PDF de los meses finalizados.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-3 max-h-[60vh] overflow-y-auto">
            {archivedMonths.length > 0 ? (
              <Accordion type="multiple" className="w-full space-y-2">
              {archivedMonths.map(monthKey => {
                  const report = calculateReportForMonth(monthKey);
                  if (!report) return null;
                  return (
                      <AccordionItem key={monthKey} value={monthKey} className="border rounded-lg">
                          <div className="flex items-center p-3 hover:bg-muted/50">
                              <AccordionTrigger className="hover:no-underline font-semibold flex-1">
                                  <span>{formatMonthKey(monthKey)}</span>
                              </AccordionTrigger>
                              <Button size="sm" onClick={(e) => {e.stopPropagation(); generatePdf(monthKey)}} disabled={isLoading} className="ml-4">
                                  {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Download className="mr-2 h-4 w-4"/>}
                                  Descargar Mes
                              </Button>
                          </div>
                          <AccordionContent className="p-3 border-t bg-muted/30">
                            <div className="space-y-2">
                              {report.tripReports.map(({ tour, tourIncome, tourTotalExpenses, tourNetProfit }) => (
                                  <Accordion key={tour.id} type="single" collapsible className="bg-background rounded-md border">
                                      <AccordionItem value={tour.id} className="border-b-0">
                                          <div className="flex items-center p-2">
                                              <AccordionTrigger className="text-sm hover:no-underline flex-1">
                                                  <span>{tour.destination}</span>
                                              </AccordionTrigger>
                                              <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); generatePdf(monthKey, tour.id)}} disabled={isLoading}>
                                                  <Download className="mr-2 h-4 w-4"/>
                                                  Desglose
                                              </Button>
                                          </div>
                                          <AccordionContent className="p-3 border-t text-xs space-y-1">
                                              <p><strong>Ingresos:</strong> {formatCurrency(tourIncome.ARS)} | {formatCurrency(tourIncome.USD, 'USD')}</p>
                                              <p><strong>Gastos Totales:</strong> {formatCurrency(tourTotalExpenses.ARS)} | {formatCurrency(tourTotalExpenses.USD, 'USD')}</p>
                                              <p className="font-bold"><strong>Ganancia Neta:</strong> {formatCurrency(tourNetProfit.ARS)} | {formatCurrency(tourNetProfit.USD, 'USD')}</p>
                                          </AccordionContent>
                                      </AccordionItem>
                                  </Accordion>
                              ))}
                            </div>
                          </AccordionContent>
                      </AccordionItem>
                  )
              })}
              </Accordion>
            ) : (
              <p className="text-center text-muted-foreground p-4">No hay reportes archivados disponibles.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
