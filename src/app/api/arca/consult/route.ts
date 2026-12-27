import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    buildConsultVoucherQuery,
    callWSFE,
    parseConsultVoucherResponse,
} from '@/lib/arca-service';
import { VOUCHER_TYPES, DOC_TYPES, buildArcaQrUrl } from '@/lib/arca-utils';
import {
    authorizeArcaAdmin,
    validateAuthorizedCuitAndMode,
    auditArcaOperation,
} from '@/lib/arca-server-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    const authRes = await authorizeArcaAdmin(req, {
        operation: 'consult',
        requireCert: true,
        maxPerMinute: 30,
    });
    if (!authRes.ok) {
        return NextResponse.json(
            { error: authRes.error, ...(authRes.code ? { code: authRes.code } : {}) },
            { status: authRes.status }
        );
    }

    try {
        const { mode = 'homo', cuit, puntoVenta, tipoComprobante, numeroComprobante } = await req.json();
        const cleanMode: 'homo' | 'prod' = mode === 'prod' ? 'prod' : 'homo';

        const cuitModeCheck = validateAuthorizedCuitAndMode({
            requestedCuit: String(cuit || ''),
            requestedMode: cleanMode,
            config: authRes.ctx.config,
            allowModeOverrideForTest: true,
        });
        if (!cuitModeCheck.ok) {
            return NextResponse.json({ error: cuitModeCheck.error }, { status: cuitModeCheck.status });
        }

        const pv = Number(puntoVenta);
        const tipo = Number(tipoComprobante);
        const nro = Number(numeroComprobante);
        if (!Number.isInteger(pv) || pv < 1 || pv > 99999 || !Number.isInteger(tipo) || tipo < 1 || !Number.isInteger(nro) || nro < 1) {
            return NextResponse.json(
                { error: 'Ingresá Punto de Venta, Tipo y Número de comprobante válidos.' },
                { status: 400 }
            );
        }

        const { token, sign } = await getTA(
            cleanMode,
            authRes.ctx.creds.certPem,
            authRes.ctx.creds.keyPem
        );
        const soap = buildConsultVoucherQuery({ token, sign, cuit: cuitModeCheck.cleanCuit }, pv, tipo, nro);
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
            cuitModeCheck.cleanCuit
        );

        await auditArcaOperation({
            admin: authRes.ctx.admin,
            action: 'arca_consult',
            detail: `Consulta de comprobante ARCA tipo ${tipo} PV ${pv} #${nro} (${cleanMode}).`,
        });

        return NextResponse.json(
            {
                success: true,
                voucher: {
                    ...v,
                    voucherTypeName: VOUCHER_TYPES[v.cbteTipo] || `Tipo ${v.cbteTipo}`,
                    docTypeName: DOC_TYPES[v.docTipo] || `Doc ${v.docTipo}`,
                    qrUrl,
                },
            },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Error consultando comprobante en ARCA.' },
            { status: 500 }
        );
    }
}
