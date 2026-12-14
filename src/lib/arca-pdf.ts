'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { ArcaInvoice, ArcaSettings } from './types';
import {
    VOUCHER_META,
    DOC_TYPES,
    IVA_CONDITIONS,
    formatCuit,
    formatVoucherNumber,
    formatCurrencyAr,
    arcaDateToDisplay,
    buildArcaQrUrl,
} from './arca-utils';

export async function generateArcaQrDataUrl(qrUrl: string): Promise<string> {
    return QRCode.toDataURL(qrUrl, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 180,
        color: { dark: '#111827', light: '#FFFFFF' },
    });
}

async function renderVoucherPage(
    pdf: jsPDF,
    invoice: ArcaInvoice,
    settings: ArcaSettings,
    copyLabel: 'ORIGINAL' | 'DUPLICADO',
    qrDataUrl: string
) {
    const W = 210;
    const M = 12;
    const meta = VOUCHER_META[invoice.invoiceType] || VOUCHER_META[11];
    const currency = invoice.currency || 'PES';

    // Copy header strip
    pdf.setDrawColor(30, 41, 59);
    pdf.setLineWidth(0.4);
    pdf.rect(M, M, W - M * 2, 8);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text(copyLabel, W / 2, M + 5.5, { align: 'center' });

    // Homologation warning stripe
    let topY = M + 8;
    if (invoice.mode === 'homo') {
        pdf.setFillColor(254, 243, 199);
        pdf.rect(M, topY, W - M * 2, 7, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(180, 83, 9);
        pdf.text(
            'COMPROBANTE DE PRUEBA (HOMOLOGACION ARCA) - SIN VALIDEZ FISCAL',
            W / 2,
            topY + 4.8,
            { align: 'center' }
        );
        pdf.setTextColor(15, 23, 42);
        topY += 7;
    }

    // Emitter & Voucher box (2 columns + centered letter box)
    const headerH = 44;
    pdf.setDrawColor(30, 41, 59);
    pdf.rect(M, topY, W - M * 2, headerH);
    pdf.line(W / 2, topY + 16, W / 2, topY + headerH);

    // Center Letter Box (A / B / C + COD. XX)
    pdf.setFillColor(248, 250, 252);
    pdf.rect(W / 2 - 11, topY, 22, 16, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.text(meta.letter, W / 2, topY + 10.5, { align: 'center' });
    pdf.setFontSize(7.5);
    pdf.text(`COD. ${String(meta.code).padStart(2, '0')}`, W / 2, topY + 14.5, { align: 'center' });

    // Left column: Emitter info
    let ly = topY + 7;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text(
        (settings.nombreFantasia || settings.razonSocial || 'YO TE LLEVO').toUpperCase(),
        M + 4,
        ly,
        { maxWidth: 76 }
    );
    ly += 7;
    pdf.setFontSize(8.5);
    pdf.setFont('helvetica', 'bold');
    pdf.text('Razón Social:', M + 4, ly);
    pdf.setFont('helvetica', 'normal');
    pdf.text(settings.razonSocial || '—', M + 26, ly, { maxWidth: 56 });
    ly += 5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Domicilio:', M + 4, ly);
    pdf.setFont('helvetica', 'normal');
    const addr = [settings.domicilio, settings.ciudad, settings.provincia]
        .filter(Boolean)
        .join(', ');
    pdf.text(addr || '—', M + 22, ly, { maxWidth: 60 });
    ly += 6;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Condición IVA:', M + 4, ly);
    pdf.setFont('helvetica', 'normal');
    const emitterIva = IVA_CONDITIONS[Number(settings.ivaCondition || 6)] || 'Responsable Monotributo';
    pdf.text(emitterIva, M + 28, ly, { maxWidth: 54 });

    // Right column: Voucher metadata
    let ry = topY + 7;
    const rx = W / 2 + 15;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text(meta.name.toUpperCase(), rx, ry);
    ry += 7;
    pdf.setFontSize(8.5);
    pdf.text(
        `Punto de Venta: ${String(invoice.puntoVenta).padStart(5, '0')}   Comp. Nro: ${String(invoice.invoiceNumber).padStart(8, '0')}`,
        W / 2 + 4,
        ry
    );
    ry += 5;
    pdf.text(`Fecha de Emisión: ${arcaDateToDisplay(invoice.date)}`, W / 2 + 4, ry);
    ry += 6;
    pdf.setFont('helvetica', 'normal');
    pdf.text(`CUIT: ${formatCuit(settings.cuit || '')}`, W / 2 + 4, ry);
    ry += 4.5;
    pdf.text(`Ingresos Brutos: ${settings.ingresosBrutos || formatCuit(settings.cuit || '')}`, W / 2 + 4, ry);
    ry += 4.5;
    pdf.text(`Inicio de Actividades: ${settings.inicioActividades || '—'}`, W / 2 + 4, ry);

    // Service period bar (if concept !== 1)
    let curY = topY + headerH;
    if (invoice.concept !== 1) {
        pdf.rect(M, curY, W - M * 2, 8);
        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'bold');
        pdf.text(`Período Facturado Desde: ${arcaDateToDisplay(invoice.serviceFrom || invoice.date)}`, M + 4, curY + 5.2);
        pdf.text(`Hasta: ${arcaDateToDisplay(invoice.serviceTo || invoice.date)}`, W / 2 - 12, curY + 5.2);
        pdf.text(`Vto. para el pago: ${arcaDateToDisplay(invoice.paymentDueDate || invoice.serviceTo || invoice.date)}`, W - M - 4, curY + 5.2, { align: 'right' });
        curY += 8;
    }

    // Receiver info box
    const clientBoxH = invoice.associatedVoucher ? 28 : 22;
    pdf.rect(M, curY, W - M * 2, clientBoxH);
    let cy = curY + 5.5;
    pdf.setFontSize(8.5);
    pdf.setFont('helvetica', 'bold');
    const docLabel = DOC_TYPES[invoice.clientDocType] || invoice.clientDocTypeName || 'Doc.';
    pdf.text(`${docLabel}:`, M + 4, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.clientDocNumber || 'Consumidor Final', M + 24, cy);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Apellido y Nombre / Razón Social:', W / 2 - 15, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.clientName || '—', W / 2 + 37, cy, { maxWidth: 55 });

    cy += 5.5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Condición frente al IVA:', M + 4, cy);
    pdf.setFont('helvetica', 'normal');
    const clientIvaLabel =
        invoice.clientIvaConditionName ||
        (invoice.clientIvaCondition ? IVA_CONDITIONS[invoice.clientIvaCondition] : 'Consumidor Final');
    pdf.text(clientIvaLabel, M + 41, cy);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Condición de venta:', W / 2 - 15, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.saleCondition || 'Contado', W / 2 + 18, cy);

    cy += 5.5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Domicilio:', M + 4, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.clientAddress || '—', M + 22, cy, { maxWidth: 160 });

    if (invoice.associatedVoucher) {
        cy += 5.5;
        const assocMeta = VOUCHER_META[invoice.associatedVoucher.tipo];
        pdf.setFont('helvetica', 'bold');
        pdf.text('Comprobante Asociado:', M + 4, cy);
        pdf.setFont('helvetica', 'normal');
        pdf.text(
            `${assocMeta?.name || `Tipo ${invoice.associatedVoucher.tipo}`} N° ${formatVoucherNumber(invoice.associatedVoucher.ptoVta, invoice.associatedVoucher.nro)}`,
            M + 43,
            cy
        );
    }

    curY += clientBoxH + 3;

    // Items table via autoTable
    const showIvaCols = meta.discriminatesIva;
    const head = showIvaCols
        ? [['Descripción', 'Cant.', 'P. Unit.', 'Bonif.', 'Subtotal', 'Alíc. IVA', 'Subtotal c/IVA']]
        : [['Descripción', 'Cant.', 'Precio Unit.', 'Bonif.', 'Subtotal']];

    const body = (invoice.items || []).map((item) => {
        const bonus = item.discountPercent ? `${item.discountPercent}%` : '—';
        if (showIvaCols) {
            const ivaLabel =
                item.taxMode === 'exento'
                    ? 'Exento'
                    : item.taxMode === 'no_gravado'
                    ? 'No Grav.'
                    : `${item.ivaRate}%`;
            return [
                item.description,
                String(item.quantity),
                formatCurrencyAr(item.unitPrice, currency),
                bonus,
                formatCurrencyAr(item.subtotal, currency),
                ivaLabel,
                formatCurrencyAr(item.total ?? item.subtotal + (item.ivaAmount || 0), currency),
            ];
        }
        const unitShown =
            !meta.noIva && item.ivaRate > 0 && item.taxMode !== 'exento' && item.taxMode !== 'no_gravado'
                ? item.unitPrice * (1 + item.ivaRate / 100)
                : item.unitPrice;
        const subShown = item.total ?? item.subtotal + (item.ivaAmount || 0);
        return [
            item.description,
            String(item.quantity),
            formatCurrencyAr(unitShown, currency),
            bonus,
            formatCurrencyAr(subShown, currency),
        ];
    });

    autoTable(pdf, {
        startY: curY,
        margin: { left: M, right: M },
        head,
        body,
        theme: 'grid',
        styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', lineWidth: 0.2 },
        columnStyles: showIvaCols
            ? {
                  0: { cellWidth: 68 },
                  1: { halign: 'right', cellWidth: 14 },
                  2: { halign: 'right' },
                  3: { halign: 'right', cellWidth: 14 },
                  4: { halign: 'right' },
                  5: { halign: 'right', cellWidth: 18 },
                  6: { halign: 'right', fontStyle: 'bold' },
              }
            : {
                  0: { cellWidth: 96 },
                  1: { halign: 'right', cellWidth: 16 },
                  2: { halign: 'right' },
                  3: { halign: 'right', cellWidth: 16 },
                  4: { halign: 'right', fontStyle: 'bold' },
              },
    });

    const finalTableY = (pdf as any).lastAutoTable?.finalY || curY + 40;
    let footerStartY = Math.max(finalTableY + 6, 205);
    if (footerStartY > 228) {
        footerStartY = 228;
    }

    // Observations / Footer note
    if (invoice.observations || settings.footerNote) {
        pdf.setFontSize(8);
        pdf.setFont('helvetica', 'italic');
        pdf.setTextColor(71, 85, 105);
        const noteText = [invoice.observations, settings.footerNote].filter(Boolean).join(' · ');
        pdf.text(`Observaciones: ${noteText}`, M, Math.min(finalTableY + 6, footerStartY - 4), {
            maxWidth: W - M * 2,
        });
        pdf.setTextColor(15, 23, 42);
    }

    // Totals box
    pdf.setDrawColor(30, 41, 59);
    pdf.rect(M, footerStartY, W - M * 2, 34);
    let ty = footerStartY + 6;
    const labelX = 122;
    const valX = W - M - 4;
    pdf.setFontSize(8.5);

    if (meta.discriminatesIva) {
        pdf.setFont('helvetica', 'normal');
        pdf.text('Importe Neto Gravado:', labelX, ty);
        pdf.text(formatCurrencyAr(invoice.netoGravado ?? invoice.subtotal, currency), valX, ty, { align: 'right' });
        ty += 4.5;
        if ((invoice.netoExento || 0) > 0) {
            pdf.text('Importe Exento:', labelX, ty);
            pdf.text(formatCurrencyAr(invoice.netoExento || 0, currency), valX, ty, { align: 'right' });
            ty += 4.5;
        }
        if ((invoice.netoNoGravado || 0) > 0) {
            pdf.text('Importe No Gravado:', labelX, ty);
            pdf.text(formatCurrencyAr(invoice.netoNoGravado || 0, currency), valX, ty, { align: 'right' });
            ty += 4.5;
        }
        for (const row of invoice.ivaBreakdown || []) {
            pdf.text(`IVA ${row.rate}%:`, labelX, ty);
            pdf.text(formatCurrencyAr(row.importe, currency), valX, ty, { align: 'right' });
            ty += 4.5;
        }
    } else {
        pdf.setFont('helvetica', 'normal');
        pdf.text('Subtotal:', labelX, ty);
        pdf.text(formatCurrencyAr(invoice.total - (invoice.tributosAmount || 0), currency), valX, ty, { align: 'right' });
        ty += 5;
        if (!meta.noIva && invoice.ivaAmount > 0) {
            pdf.setFontSize(7.5);
            pdf.setTextColor(71, 85, 105);
            pdf.text(`IVA Contenido (Ley 27.743): ${formatCurrencyAr(invoice.ivaAmount, currency)}`, M + 4, footerStartY + 28);
            pdf.setTextColor(15, 23, 42);
            pdf.setFontSize(8.5);
        }
    }

    if ((invoice.tributosAmount || 0) > 0) {
        pdf.text('Otros Tributos:', labelX, ty);
        pdf.text(formatCurrencyAr(invoice.tributosAmount || 0, currency), valX, ty, { align: 'right' });
        ty += 4.5;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text('IMPORTE TOTAL:', labelX, footerStartY + 29);
    pdf.text(formatCurrencyAr(invoice.total, currency), valX, footerStartY + 29, { align: 'right' });

    if (currency === 'DOL' && invoice.currencyRate) {
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'normal');
        pdf.text(`Moneda: Dólar Estadounidense (Cotiz. $ ${invoice.currencyRate})`, M + 4, footerStartY + 8);
    }

    // Bottom ARCA CAE + RG 4892 QR Block
    const caeY = footerStartY + 38;
    if (qrDataUrl) {
        pdf.addImage(qrDataUrl, 'PNG', M, caeY, 30, 30);
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text('ARCA', M + 34, caeY + 8);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text('Comprobante Autorizado', M + 34, caeY + 13);
    pdf.text(
        'Esta Agencia no se responsabiliza por los datos ingresados en el detalle de la operación.',
        M + 34,
        caeY + 18,
        { maxWidth: 85 }
    );
    pdf.setTextColor(15, 23, 42);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`CAE N°: ${invoice.cae}`, W - M, caeY + 10, { align: 'right' });
    pdf.text(`Fecha de Vto. de CAE: ${arcaDateToDisplay(invoice.caeExpiration)}`, W - M, caeY + 16, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(`Pág. 1/1 · ${copyLabel}`, W - M, caeY + 24, { align: 'right' });
}

export async function downloadOfficialArcaPdf(
    invoice: ArcaInvoice,
    settings: ArcaSettings,
    options?: { includeDuplicate?: boolean }
) {
    const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
    const qrUrl = invoice.qrUrl || buildArcaQrUrl(invoice, settings.cuit || '');
    const qrDataUrl = await generateArcaQrDataUrl(qrUrl);

    await renderVoucherPage(pdf, invoice, settings, 'ORIGINAL', qrDataUrl);

    if (options?.includeDuplicate ?? settings.includeDuplicateCopy) {
        pdf.addPage();
        await renderVoucherPage(pdf, invoice, settings, 'DUPLICADO', qrDataUrl);
    }

    const meta = VOUCHER_META[invoice.invoiceType] || VOUCHER_META[11];
    const safeKind = meta.shortName.replace(/\s+/g, '_');
    const filename = `${safeKind}_${formatVoucherNumber(invoice.puntoVenta, invoice.invoiceNumber)}.pdf`;
    pdf.save(filename);
}
