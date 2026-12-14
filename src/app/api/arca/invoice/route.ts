import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    getCertAndKey,
    buildFECAESolicitar,
    callWSFE,
    parseFECAEResponse,
    buildLastVoucherQuery,
    parseLastVoucherResponse,
    todayARCA,
} from '@/lib/arca-service';
import { validateCuit, VOUCHER_META, buildArcaQrUrl } from '@/lib/arca-utils';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const {
            mode = 'homo',
            cuit,
            puntoVenta,
            tipoComprobante,
            concepto = 2,
            docTipo,
            docNro,
            condicionIvaReceptorId,
            impTotal,
            impTotConc = 0,
            impNeto,
            impIVA = 0,
            impTrib = 0,
            impOpEx = 0,
            monId = 'PES',
            monCotiz = 1,
            fchServDesde,
            fchServHasta,
            fchVtoPago,
            ivaItems = [],
            tributos = [],
            associatedVoucher,
            fecha: fechaInput,
        } = body || {};

        const cleanMode: 'homo' | 'prod' = mode === 'prod' ? 'prod' : 'homo';
        const pv = Number(puntoVenta);
        const tipo = Number(tipoComprobante);
        const conc = Number(concepto);
        const total = Number(impTotal);

        const validationErrors: string[] = [];
        const cuitCheck = validateCuit(String(cuit || ''));
        if (!cuitCheck.valid) {
            validationErrors.push(`CUIT emisor inválido: ${cuitCheck.reason}`);
        }
        if (!Number.isInteger(pv) || pv < 1 || pv > 99999) {
            validationErrors.push('Punto de Venta inválido (debe estar entre 1 y 99999).');
        }
        const meta = VOUCHER_META[tipo];
        if (!meta) {
            validationErrors.push(`Tipo de comprobante inválido (${tipo}).`);
        }
        if (![1, 2, 3].includes(conc)) {
            validationErrors.push('Concepto inválido (debe ser 1, 2 o 3).');
        }
        if (!Number.isFinite(total) || total <= 0) {
            validationErrors.push('El importe total debe ser mayor a 0.');
        }
        if (meta?.requiresAssociatedVoucher) {
            if (!associatedVoucher?.tipo || !associatedVoucher?.ptoVta || !associatedVoucher?.nro) {
                validationErrors.push(`${meta.name} requiere comprobante asociado (Tipo, Punto de Venta y Número).`);
            }
        }
        if (validationErrors.length > 0) {
            return NextResponse.json(
                { error: validationErrors.join(' '), errors: validationErrors },
                { status: 400 }
            );
        }

        const creds = getCertAndKey();
        if (!creds) {
            return NextResponse.json(
                {
                    error: 'Certificado digital ARCA no configurado en variables de entorno del servidor (ARCA_CERT / ARCA_PRIVATE_KEY).',
                    code: 'NO_CERT',
                },
                { status: 400 }
            );
        }

        const { token, sign } = await getTA(cleanMode, creds.certPem, creds.keyPem);
        const auth = { token, sign, cuit: cuitCheck.clean };

        const lastSoap = buildLastVoucherQuery(auth, pv, tipo);
        const lastXml = await callWSFE(cleanMode, lastSoap, 'FECompUltimoAutorizado');
        const lastRes = parseLastVoucherResponse(lastXml);
        if (lastRes.errors.length > 0) {
            return NextResponse.json(
                { error: `Error consultando último comprobante: ${lastRes.errors.join(' | ')}` },
                { status: 422 }
            );
        }
        const nextNumber = lastRes.lastNumber + 1;

        const fecha =
            typeof fechaInput === 'string' && /^\d{8}$/.test(fechaInput)
                ? fechaInput
                : todayARCA();

        const normalizedDocTipo = Number(docTipo) === 0 ? 99 : Number(docTipo);
        const soap = buildFECAESolicitar(auth, {
            puntoVenta: pv,
            tipoComprobante: tipo,
            desde: nextNumber,
            hasta: nextNumber,
            concepto: conc,
            docTipo: normalizedDocTipo,
            docNro: normalizedDocTipo === 99 ? '0' : String(docNro || '0'),
            condicionIvaReceptorId: condicionIvaReceptorId ? Number(condicionIvaReceptorId) : undefined,
            fecha,
            impTotal: total,
            impTotConc: Number(impTotConc) || 0,
            impNeto: Number(impNeto) || 0,
            impIVA: meta.noIva ? 0 : Number(impIVA) || 0,
            impTrib: Number(impTrib) || 0,
            impOpEx: Number(impOpEx) || 0,
            monId: monId === 'DOL' ? 'DOL' : 'PES',
            monCotiz: monId === 'DOL' ? Number(monCotiz) || 1 : 1,
            fchServDesde: fchServDesde || fecha,
            fchServHasta: fchServHasta || fecha,
            fchVtoPago: fchVtoPago || fecha,
            ivaItems: meta.noIva ? [] : ivaItems,
            tributos,
            associatedVoucher,
        });

        const xml = await callWSFE(cleanMode, soap, 'FECAESolicitar');
        const result = parseFECAEResponse(xml);

        if (result.errors.length > 0 || result.result !== 'A' || !result.cae) {
            const detail = [...result.errors, ...result.observations].filter(Boolean).join(' | ');
            return NextResponse.json(
                {
                    error: detail || 'ARCA rechazó el comprobante sin asignar CAE.',
                    observations: result.observations,
                    result: result.result,
                },
                { status: 422 }
            );
        }

        const qrUrl = buildArcaQrUrl(
            {
                date: fecha,
                puntoVenta: pv,
                invoiceType: tipo,
                invoiceNumber: nextNumber,
                total,
                currency: monId === 'DOL' ? 'DOL' : 'PES',
                currencyRate: monId === 'DOL' ? Number(monCotiz) || 1 : 1,
                clientDocType: normalizedDocTipo,
                clientDocNumber: String(docNro || '0'),
                cae: result.cae,
            },
            cuitCheck.clean
        );

        return NextResponse.json({
            success: true,
            cae: result.cae,
            caeExpiration: result.caeExpiration,
            invoiceNumber: nextNumber,
            observations: result.observations,
            fecha,
            qrUrl,
        });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Error inesperado emitiendo el comprobante en ARCA.' },
            { status: 500 }
        );
    }
}
