import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    getCertAndKey,
    buildConsultVoucherQuery,
    callWSFE,
    parseConsultVoucherResponse,
} from '@/lib/arca-service';
import { validateCuit, VOUCHER_TYPES, DOC_TYPES, buildArcaQrUrl } from '@/lib/arca-utils';

export async function POST(req: NextRequest) {
    try {
        const { mode = 'homo', cuit, puntoVenta, tipoComprobante, numeroComprobante } = await req.json();
        const cleanMode: 'homo' | 'prod' = mode === 'prod' ? 'prod' : 'homo';

        const cuitCheck = validateCuit(String(cuit || ''));
        if (!cuitCheck.valid) {
            return NextResponse.json({ error: cuitCheck.reason || 'CUIT inválido.' }, { status: 400 });
        }

        const pv = Number(puntoVenta);
        const tipo = Number(tipoComprobante);
        const nro = Number(numeroComprobante);
        if (!Number.isInteger(pv) || pv < 1 || !Number.isInteger(tipo) || tipo < 1 || !Number.isInteger(nro) || nro < 1) {
            return NextResponse.json(
                { error: 'Ingresá Punto de Venta, Tipo y Número de comprobante válidos.' },
                { status: 400 }
            );
        }

        const creds = getCertAndKey();
        if (!creds) {
            return NextResponse.json({ error: 'Certificado digital no configurado en el servidor.', code: 'NO_CERT' }, { status: 400 });
        }

        const { token, sign } = await getTA(cleanMode, creds.certPem, creds.keyPem);
        const soap = buildConsultVoucherQuery({ token, sign, cuit: cuitCheck.clean }, pv, tipo, nro);
        const xml = await callWSFE(cleanMode, soap, 'FECompConsultar');
        const parsed = parseConsultVoucherResponse(xml);

        if (!parsed.found || !parsed.voucher) {
            return NextResponse.json(
                { error: parsed.errors.join(' | ') || 'No se encontró ese comprobante en ARCA.' },
                { status: 404 }
            );
        }

        const v = parsed.voucher;
        const qrUrl = buildArcaQrUrl(
            {
                date: v.cbteFch,
                puntoVenta: v.ptoVta,
                invoiceType: v.cbteTipo,
                invoiceNumber: v.cbteDesde,
                total: v.impTotal,
                currency: v.monId === 'DOL' ? 'DOL' : 'PES',
                currencyRate: v.monCotiz,
                clientDocType: v.docTipo,
                clientDocNumber: v.docNro,
                cae: v.codAutorizacion,
            },
            cuitCheck.clean
        );

        return NextResponse.json({
            success: true,
            voucher: {
                ...v,
                voucherTypeName: VOUCHER_TYPES[v.cbteTipo] || `Tipo ${v.cbteTipo}`,
                docTypeName: DOC_TYPES[v.docTipo] || `Doc ${v.docTipo}`,
                qrUrl,
            },
        });
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || 'Error consultando comprobante en ARCA.' }, { status: 500 });
    }
}
