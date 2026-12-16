'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { ArcaInvoice, ArcaSettings, GeneralSettings } from './types';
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
import {
    resolveInvoiceDesignSpec,
    type ResolvedArcaInvoiceDesign,
} from './arca-invoice-design';
import { getDocumentById } from './firestore-services';
import { getDisplayUrl } from './utils';

export async function generateArcaQrDataUrl(qrUrl: string): Promise<string> {
    return QRCode.toDataURL(qrUrl, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 180,
        color: { dark: '#111827', light: '#FFFFFF' },
    });
}

interface LoadedLogoAsset {
    dataUrl: string;
    width: number;
    height: number;
}

async function loadImageAsPngDataUrl(rawUrl?: string | null): Promise<LoadedLogoAsset | null> {
    if (!rawUrl || typeof window === 'undefined' || typeof document === 'undefined') {
        return null;
    }
    const displayUrl = getDisplayUrl(rawUrl);
    if (!displayUrl) return null;

    const toCanvasAsset = (img: HTMLImageElement): LoadedLogoAsset | null => {
        try {
            const w = img.naturalWidth || img.width || 200;
            const h = img.naturalHeight || img.height || 200;
            const maxDim = 420;
            const scale = Math.min(1, maxDim / Math.max(w, h));
            const targetW = Math.max(1, Math.round(w * scale));
            const targetH = Math.max(1, Math.round(h * scale));
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            ctx.drawImage(img, 0, 0, targetW, targetH);
            return { dataUrl: canvas.toDataURL('image/png'), width: targetW, height: targetH };
        } catch {
            return null;
        }
    };

    const loadImg = (src: string, crossOrigin?: string): Promise<HTMLImageElement | null> =>
        new Promise((resolve) => {
            const img = new Image();
            if (crossOrigin) img.crossOrigin = crossOrigin;
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });

    // Try direct Image with CORS first
    const directImg = await loadImg(displayUrl, 'anonymous');
    if (directImg) {
        const asset = toCanvasAsset(directImg);
        if (asset) return asset;
    }

    // Fallback: fetch as blob -> objectURL
    try {
        const res = await fetch(displayUrl, { mode: 'cors' });
        if (!res.ok) return null;
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
            const blobImg = await loadImg(objectUrl);
            if (!blobImg) return null;
            return toCanvasAsset(blobImg);
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    } catch {
        return null;
    }
}

function drawFittedLogo(
    pdf: jsPDF,
    logo: LoadedLogoAsset,
    boxX: number,
    boxY: number,
    maxW: number,
    maxH: number,
    withWhiteBackdrop: boolean
) {
    const ratio = Math.min(maxW / logo.width, maxH / logo.height);
    const drawW = logo.width * ratio;
    const drawH = logo.height * ratio;
    const offsetX = boxX + (maxW - drawW) / 2;
    const offsetY = boxY + (maxH - drawH) / 2;

    if (withWhiteBackdrop) {
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(boxX - 1, boxY - 1, maxW + 2, maxH + 2, 2.5, 2.5, 'F');
    }

    pdf.addImage(logo.dataUrl, 'PNG', offsetX, offsetY, drawW, drawH);
}

async function renderVoucherPage(
    pdf: jsPDF,
    invoice: ArcaInvoice,
    settings: ArcaSettings,
    copyLabel: 'ORIGINAL' | 'DUPLICADO',
    qrDataUrl: string,
    spec: ResolvedArcaInvoiceDesign,
    logoAsset: LoadedLogoAsset | null
) {
    const W = 210;
    const M = 12;
    const contentW = W - M * 2;
    const meta = VOUCHER_META[invoice.invoiceType] || VOUCHER_META[11];
    const currency = invoice.currency || 'PES';
    const [accR, accG, accB] = spec.voucherAccentRgb;
    const [secR, secG, secB] = spec.secondaryRgb;
    const [tintR, tintG, tintB] = spec.softTintRgb;
    const [brdR, brdG, brdB] = spec.borderRgb;
    const isDarkHeader = spec.template === 'ejecutivo' || spec.template === 'turismo';

    // Decorative top accent bar & optional corner ribbon
    if (spec.template === 'turismo' || spec.template === 'moderno') {
        pdf.setFillColor(accR, accG, accB);
        pdf.rect(0, 0, W, 3.2, 'F');
        if (spec.showCornerAccent && spec.template === 'turismo') {
            pdf.setFillColor(secR, secG, secB);
            pdf.rect(0, 0, W * 0.36, 3.2, 'F');
        }
    } else if (spec.template === 'clasico') {
        pdf.setDrawColor(secR, secG, secB);
        pdf.setLineWidth(0.5);
        pdf.rect(8, 8, W - 16, 281);
        pdf.setDrawColor(accR, accG, accB);
        pdf.setLineWidth(0.2);
        pdf.rect(9.5, 9.5, W - 19, 278);
    }

    // Copy label strip
    let topY = M;
    if (isDarkHeader) {
        pdf.setFillColor(secR, secG, secB);
        pdf.roundedRect(M, topY, contentW, 7.5, 1.5, 1.5, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.setTextColor(255, 255, 255);
        pdf.text(
            `${copyLabel}  ·  ${spec.documentKindLabel} (${spec.voucherBadgeSubtitle.toUpperCase()})`,
            W / 2,
            topY + 5,
            { align: 'center' }
        );
    } else {
        pdf.setFillColor(tintR, tintG, tintB);
        pdf.setDrawColor(accR, accG, accB);
        pdf.setLineWidth(0.35);
        pdf.rect(M, topY, contentW, 7.5, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.setTextColor(accR, accG, accB);
        pdf.text(
            `${copyLabel}  ·  ${spec.documentKindLabel} (${spec.voucherBadgeSubtitle.toUpperCase()})`,
            W / 2,
            topY + 5,
            { align: 'center' }
        );
    }
    pdf.setTextColor(15, 23, 42);
    topY += 7.5;

    // Homologation warning stripe
    if (invoice.mode === 'homo') {
        pdf.setFillColor(254, 243, 199);
        pdf.setDrawColor(217, 119, 6);
        pdf.setLineWidth(0.25);
        pdf.rect(M, topY, contentW, 6.5, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(146, 64, 14);
        pdf.text(
            'COMPROBANTE DE PRUEBA (HOMOLOGACIÓN ARCA) — SIN VALIDEZ FISCAL',
            W / 2,
            topY + 4.4,
            { align: 'center' }
        );
        pdf.setTextColor(15, 23, 42);
        topY += 6.5;
    }

    // Emitter & Voucher Header Block
    const headerH = 49;
    if (spec.template === 'turismo') {
        pdf.setFillColor(250, 251, 253);
        pdf.setDrawColor(brdR, brdG, brdB);
        pdf.setLineWidth(0.35);
        pdf.rect(M, topY, contentW, headerH, 'FD');
        // Left subtle accent edge strip on header (strictly PDF document motif)
        pdf.setFillColor(accR, accG, accB);
        pdf.rect(M, topY, 2.4, headerH, 'F');
    } else if (spec.template === 'ejecutivo') {
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(secR, secG, secB);
        pdf.setLineWidth(0.35);
        pdf.rect(M, topY, contentW, headerH, 'FD');
        pdf.setFillColor(tintR, tintG, tintB);
        pdf.rect(W / 2, topY, contentW / 2, headerH, 'F');
    } else if (spec.template === 'moderno') {
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(brdR, brdG, brdB);
        pdf.setLineWidth(0.35);
        pdf.rect(M, topY, contentW, headerH, 'FD');
    } else {
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(30, 41, 59);
        pdf.setLineWidth(0.4);
        pdf.rect(M, topY, contentW, headerH, 'FD');
    }

    // Center divider below letter box
    pdf.setDrawColor(brdR, brdG, brdB);
    pdf.setLineWidth(0.3);
    pdf.line(W / 2, topY + 19, W / 2, topY + headerH);

    // Center Letter Badge Box (A / B / C + COD. XX) with distinctive voucher color
    const badgeW = 22;
    const badgeH = 18;
    const badgeX = W / 2 - badgeW / 2;
    pdf.setFillColor(accR, accG, accB);
    pdf.setDrawColor(accR, accG, accB);
    if (spec.template === 'clasico') {
        pdf.rect(badgeX, topY, badgeW, badgeH, 'FD');
    } else {
        pdf.roundedRect(badgeX, topY + 1, badgeW, badgeH, 2.5, 2.5, 'FD');
    }
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.text(meta.letter, W / 2, topY + 11.5, { align: 'center' });
    pdf.setFontSize(7.2);
    pdf.text(`COD. ${String(meta.code).padStart(2, '0')}`, W / 2, topY + 16.5, { align: 'center' });
    pdf.setTextColor(15, 23, 42);

    // Left Column: Company Logo + Brand Name + Tagline + Fiscal Details
    const leftPadX = M + (spec.template === 'turismo' ? 5.5 : 4);
    let textStartX = leftPadX;
    let ly = topY + 7.5;
    const brandDisplayName = (
        settings.nombreFantasia ||
        settings.razonSocial ||
        'YO TE LLEVO'
    ).toUpperCase();

    if (logoAsset) {
        drawFittedLogo(pdf, logoAsset, leftPadX, topY + 4, 18, 18, true);
        textStartX = leftPadX + 21;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11.5);
    pdf.setTextColor(secR, secG, secB);
    pdf.text(brandDisplayName, textStartX, ly, {
        maxWidth: W / 2 - 14 - textStartX,
    });

    if (spec.tagline) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.3);
        pdf.setTextColor(accR, accG, accB);
        pdf.text(spec.tagline, textStartX, ly + 4.8, {
            maxWidth: W / 2 - 14 - textStartX,
        });
    }

    pdf.setTextColor(15, 23, 42);
    ly = topY + (logoAsset ? 26.5 : 21);

    pdf.setFontSize(8);
    pdf.setFont('helvetica', 'bold');
    pdf.text('Razón Social:', leftPadX, ly);
    pdf.setFont('helvetica', 'normal');
    pdf.text(settings.razonSocial || '—', leftPadX + 21, ly, { maxWidth: 62 });

    ly += 5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Domicilio:', leftPadX, ly);
    pdf.setFont('helvetica', 'normal');
    const addr = [settings.domicilio, settings.ciudad, settings.provincia]
        .filter(Boolean)
        .join(', ');
    pdf.text(addr || '—', leftPadX + 17, ly, { maxWidth: 66 });

    ly += 5.5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Condición IVA:', leftPadX, ly);
    pdf.setFont('helvetica', 'normal');
    const emitterIva =
        IVA_CONDITIONS[Number(settings.ivaCondition || 6)] || 'Responsable Monotributo';
    pdf.text(emitterIva, leftPadX + 23, ly, { maxWidth: 60 });

    // Right Column: Voucher Title + Numbers + Fiscal Metadata
    const rightTitleX = W / 2 + 14.5;
    const rightBodyX = W / 2 + 5;
    let ry = topY + 8;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12.5);
    pdf.setTextColor(accR, accG, accB);
    pdf.text(meta.name.toUpperCase(), rightTitleX, ry);

    ry += 5;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
        `N° ${formatVoucherNumber(invoice.puntoVenta, invoice.invoiceNumber)}`,
        rightTitleX,
        ry
    );

    pdf.setTextColor(15, 23, 42);
    ry = topY + 23.5;
    pdf.setFontSize(8.2);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`Punto de Venta: `, rightBodyX, ry);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${String(invoice.puntoVenta).padStart(5, '0')}`, rightBodyX + 25, ry);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`Comp. Nro: `, rightBodyX + 44, ry);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${String(invoice.invoiceNumber).padStart(8, '0')}`, rightBodyX + 62, ry);

    ry += 5.2;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Fecha de Emisión:', rightBodyX, ry);
    pdf.setFont('helvetica', 'normal');
    pdf.text(arcaDateToDisplay(invoice.date), rightBodyX + 28, ry);

    ry += 5.5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('CUIT:', rightBodyX, ry);
    pdf.setFont('helvetica', 'normal');
    pdf.text(formatCuit(settings.cuit || '') || '—', rightBodyX + 11, ry);

    ry += 4.6;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Ingresos Brutos:', rightBodyX, ry);
    pdf.setFont('helvetica', 'normal');
    pdf.text(settings.ingresosBrutos || formatCuit(settings.cuit || '') || '—', rightBodyX + 26, ry);

    ry += 4.6;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Inicio de Actividades:', rightBodyX, ry);
    pdf.setFont('helvetica', 'normal');
    pdf.text(settings.inicioActividades || '—', rightBodyX + 33, ry);

    // Service Period Bar
    let curY = topY + headerH + 2;
    if (invoice.concept !== 1) {
        pdf.setFillColor(tintR, tintG, tintB);
        pdf.setDrawColor(brdR, brdG, brdB);
        pdf.setLineWidth(0.3);
        pdf.rect(M, curY, contentW, 8, 'FD');
        pdf.setFontSize(8);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(secR, secG, secB);
        pdf.text(
            `Período Facturado Desde: ${arcaDateToDisplay(invoice.serviceFrom || invoice.date)}`,
            M + 4,
            curY + 5.2
        );
        pdf.text(
            `Hasta: ${arcaDateToDisplay(invoice.serviceTo || invoice.date)}`,
            W / 2 - 10,
            curY + 5.2
        );
        pdf.text(
            `Vto. para el pago: ${arcaDateToDisplay(invoice.paymentDueDate || invoice.serviceTo || invoice.date)}`,
            W - M - 4,
            curY + 5.2,
            { align: 'right' }
        );
        pdf.setTextColor(15, 23, 42);
        curY += 10;
    }

    // Receiver Information Box
    const clientBoxH = invoice.associatedVoucher ? 28 : 22;
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(brdR, brdG, brdB);
    pdf.setLineWidth(0.3);
    pdf.rect(M, curY, contentW, clientBoxH, 'FD');

    let cy = curY + 5.5;
    pdf.setFontSize(8.2);
    pdf.setFont('helvetica', 'bold');
    const docLabel = DOC_TYPES[invoice.clientDocType] || invoice.clientDocTypeName || 'Doc.';
    pdf.text(`${docLabel}:`, M + 4, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.clientDocNumber || 'Consumidor Final', M + 22, cy);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Apellido y Nombre / Razón Social:', W / 2 - 16, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.clientName || '—', W / 2 + 35, cy, { maxWidth: 56 });

    cy += 5.5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Condición frente al IVA:', M + 4, cy);
    pdf.setFont('helvetica', 'normal');
    const clientIvaLabel =
        invoice.clientIvaConditionName ||
        (invoice.clientIvaCondition ? IVA_CONDITIONS[invoice.clientIvaCondition] : 'Consumidor Final');
    pdf.text(clientIvaLabel, M + 40, cy);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Condición de venta:', W / 2 - 16, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.saleCondition || 'Contado', W / 2 + 16, cy);

    cy += 5.5;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Domicilio:', M + 4, cy);
    pdf.setFont('helvetica', 'normal');
    pdf.text(invoice.clientAddress || '—', M + 22, cy, { maxWidth: 158 });

    if (invoice.associatedVoucher) {
        cy += 5.5;
        const assocMeta = VOUCHER_META[invoice.associatedVoucher.tipo];
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(accR, accG, accB);
        pdf.text('Comprobante Asociado:', M + 4, cy);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(15, 23, 42);
        pdf.text(
            `${assocMeta?.name || `Tipo ${invoice.associatedVoucher.tipo}`} N° ${formatVoucherNumber(
                invoice.associatedVoucher.ptoVta,
                invoice.associatedVoucher.nro
            )}`,
            M + 42,
            cy
        );
    }

    curY += clientBoxH + 4;

    // Items Table via autoTable with corporate branding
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
            !meta.noIva &&
            item.ivaRate > 0 &&
            item.taxMode !== 'exento' &&
            item.taxMode !== 'no_gravado'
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

    const tableHeadFill: [number, number, number] =
        spec.template === 'clasico'
            ? [241, 245, 249]
            : spec.template === 'moderno'
            ? [accR, accG, accB]
            : [secR, secG, secB];
    const tableHeadText: [number, number, number] =
        spec.template === 'clasico' ? [15, 23, 42] : [255, 255, 255];

    autoTable(pdf, {
        startY: curY,
        margin: { left: M, right: M },
        head,
        body,
        theme: spec.template === 'clasico' ? 'grid' : 'striped',
        styles: {
            fontSize: 8.3,
            cellPadding: 2.8,
            textColor: [15, 23, 42],
            lineColor: [226, 232, 240],
            lineWidth: 0.2,
        },
        headStyles: {
            fillColor: tableHeadFill,
            textColor: tableHeadText,
            fontStyle: 'bold',
            lineWidth: 0.2,
        },
        alternateRowStyles: {
            fillColor: [248, 250, 252],
        },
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
    let footerStartY = Math.max(finalTableY + 8, 204);
    if (footerStartY > 226) {
        footerStartY = 226;
    }

    // Observations / Footer note
    if (invoice.observations || settings.footerNote) {
        pdf.setFontSize(7.8);
        pdf.setFont('helvetica', 'italic');
        pdf.setTextColor(71, 85, 105);
        const noteText = [invoice.observations, settings.footerNote].filter(Boolean).join(' · ');
        pdf.text(`Observaciones: ${noteText}`, M, Math.min(finalTableY + 6, footerStartY - 3), {
            maxWidth: contentW,
        });
        pdf.setTextColor(15, 23, 42);
    }

    // Totals Box
    const totalsBoxH = 34;
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(brdR, brdG, brdB);
    pdf.setLineWidth(0.35);
    pdf.rect(M, footerStartY, contentW, totalsBoxH, 'FD');

    let ty = footerStartY + 6;
    const labelX = 118;
    const valX = W - M - 4;
    pdf.setFontSize(8.4);

    if (meta.discriminatesIva) {
        pdf.setFont('helvetica', 'normal');
        pdf.text('Importe Neto Gravado:', labelX, ty);
        pdf.text(
            formatCurrencyAr(invoice.netoGravado ?? invoice.subtotal, currency),
            valX,
            ty,
            { align: 'right' }
        );
        ty += 4.5;
        if ((invoice.netoExento || 0) > 0) {
            pdf.text('Importe Exento:', labelX, ty);
            pdf.text(formatCurrencyAr(invoice.netoExento || 0, currency), valX, ty, {
                align: 'right',
            });
            ty += 4.5;
        }
        if ((invoice.netoNoGravado || 0) > 0) {
            pdf.text('Importe No Gravado:', labelX, ty);
            pdf.text(formatCurrencyAr(invoice.netoNoGravado || 0, currency), valX, ty, {
                align: 'right',
            });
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
        pdf.text(
            formatCurrencyAr(invoice.total - (invoice.tributosAmount || 0), currency),
            valX,
            ty,
            { align: 'right' }
        );
        ty += 5;
        if (!meta.noIva && invoice.ivaAmount > 0) {
            pdf.setFontSize(7.5);
            pdf.setTextColor(71, 85, 105);
            pdf.text(
                `IVA Contenido (Ley 27.743): ${formatCurrencyAr(invoice.ivaAmount, currency)}`,
                M + 4,
                footerStartY + 28
            );
            pdf.setTextColor(15, 23, 42);
            pdf.setFontSize(8.4);
        }
    }

    if ((invoice.tributosAmount || 0) > 0) {
        pdf.text('Otros Tributos:', labelX, ty);
        pdf.text(formatCurrencyAr(invoice.tributosAmount || 0, currency), valX, ty, {
            align: 'right',
        });
        ty += 4.5;
    }

    // Highlighted Total Bar
    if (spec.showSummaryBanner) {
        pdf.setFillColor(accR, accG, accB);
        pdf.rect(labelX - 4, footerStartY + 22, W - M - (labelX - 4), 12, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10.5);
        pdf.text('IMPORTE TOTAL:', labelX, footerStartY + 29.5);
        pdf.text(formatCurrencyAr(invoice.total, currency), valX, footerStartY + 29.5, {
            align: 'right',
        });
        pdf.setTextColor(15, 23, 42);
    } else {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(accR, accG, accB);
        pdf.text('IMPORTE TOTAL:', labelX, footerStartY + 29);
        pdf.text(formatCurrencyAr(invoice.total, currency), valX, footerStartY + 29, {
            align: 'right',
        });
        pdf.setTextColor(15, 23, 42);
    }

    // Left info inside totals box (currency / brand thank you)
    if (currency === 'DOL' && invoice.currencyRate) {
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(71, 85, 105);
        pdf.text(
            `Moneda: Dólar Estadounidense (Cotiz. $ ${invoice.currencyRate})`,
            M + 4,
            footerStartY + 8
        );
        pdf.setTextColor(15, 23, 42);
    } else {
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(secR, secG, secB);
        pdf.text(brandDisplayName, M + 4, footerStartY + 8);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(100, 116, 139);
        pdf.text(
            spec.tagline || 'Comprobante electrónico emitido bajo normativa ARCA.',
            M + 4,
            footerStartY + 13,
            { maxWidth: 96 }
        );
        pdf.setTextColor(15, 23, 42);
    }

    // Bottom ARCA CAE + RG 4892 QR Block
    const caeY = footerStartY + 37.5;
    if (qrDataUrl) {
        pdf.setDrawColor(brdR, brdG, brdB);
        pdf.rect(M, caeY, 30, 30);
        pdf.addImage(qrDataUrl, 'PNG', M + 0.5, caeY + 0.5, 29, 29);
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(secR, secG, secB);
    pdf.text('ARCA', M + 34, caeY + 7.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text('Comprobante Autorizado', M + 34, caeY + 12.5);
    pdf.text(
        'Esta Agencia no se responsabiliza por los datos ingresados en el detalle de la operación.',
        M + 34,
        caeY + 17.5,
        { maxWidth: 82 }
    );
    pdf.setTextColor(15, 23, 42);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`CAE N°: ${invoice.cae}`, W - M, caeY + 9.5, { align: 'right' });
    pdf.text(
        `Fecha de Vto. de CAE: ${arcaDateToDisplay(invoice.caeExpiration)}`,
        W - M,
        caeY + 15.5,
        { align: 'right' }
    );
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Pág. 1/1 · ${copyLabel}`, W - M, caeY + 23.5, { align: 'right' });
    pdf.setTextColor(15, 23, 42);
}

export async function downloadOfficialArcaPdf(
    invoice: ArcaInvoice,
    settings: ArcaSettings,
    options?: { includeDuplicate?: boolean; siteLogoUrl?: string | null }
) {
    const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
    const qrUrl = invoice.qrUrl || buildArcaQrUrl(invoice, settings.cuit || '');

    let resolvedSiteLogo = options?.siteLogoUrl;
    if (resolvedSiteLogo === undefined) {
        try {
            const general = await getDocumentById<GeneralSettings>('settings', 'general');
            resolvedSiteLogo = general?.logoUrl || null;
        } catch {
            resolvedSiteLogo = null;
        }
    }

    const spec = resolveInvoiceDesignSpec(invoice.invoiceType, settings.invoiceDesign, {
        siteLogoUrl: resolvedSiteLogo,
        legacySettingsLogoUrl: settings.logoUrl,
    });

    const [qrDataUrl, logoAsset] = await Promise.all([
        generateArcaQrDataUrl(qrUrl),
        spec.logoUrl ? loadImageAsPngDataUrl(spec.logoUrl) : Promise.resolve(null),
    ]);

    await renderVoucherPage(pdf, invoice, settings, 'ORIGINAL', qrDataUrl, spec, logoAsset);

    if (options?.includeDuplicate ?? settings.includeDuplicateCopy) {
        pdf.addPage();
        await renderVoucherPage(pdf, invoice, settings, 'DUPLICADO', qrDataUrl, spec, logoAsset);
    }

    const meta = VOUCHER_META[invoice.invoiceType] || VOUCHER_META[11];
    const safeKind = meta.shortName.replace(/\s+/g, '_');
    const filename = `${safeKind}_${formatVoucherNumber(invoice.puntoVenta, invoice.invoiceNumber)}.pdf`;
    pdf.save(filename);
}
