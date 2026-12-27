import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    buildLastVoucherQuery,
    callWSFE,
    parseLastVoucherResponse,
} from '@/lib/arca-service';
import {
    authorizeArcaAdmin,
    validateAuthorizedCuitAndMode,
} from '@/lib/arca-server-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    const authRes = await authorizeArcaAdmin(req, {
        operation: 'last_voucher',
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
        const { mode = 'homo', cuit, puntoVenta, tipoComprobante } = await req.json();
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
        if (!Number.isInteger(pv) || pv < 1 || pv > 99999 || !Number.isInteger(tipo) || tipo < 1) {
            return NextResponse.json({ error: 'Punto de Venta o Tipo de Comprobante inválido.' }, { status: 400 });
        }

        const { token, sign } = await getTA(
            cleanMode,
            authRes.ctx.creds.certPem,
            authRes.ctx.creds.keyPem
        );
        const soap = buildLastVoucherQuery({ token, sign, cuit: cuitModeCheck.cleanCuit }, pv, tipo);
        const xml = await callWSFE(cleanMode, soap, 'FECompUltimoAutorizado');
        const parsed = parseLastVoucherResponse(xml);

        if (parsed.errors.length > 0) {
            return NextResponse.json({ error: parsed.errors.join(' | ') }, { status: 422 });
        }

        return NextResponse.json(
            {
                success: true,
                lastNumber: parsed.lastNumber,
                nextNumber: parsed.lastNumber + 1,
            },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Error consultando último comprobante.' },
            { status: 500 }
        );
    }
}
