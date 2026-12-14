import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    getCertAndKey,
    buildLastVoucherQuery,
    callWSFE,
    parseLastVoucherResponse,
} from '@/lib/arca-service';
import { validateCuit } from '@/lib/arca-utils';

export async function POST(req: NextRequest) {
    try {
        const { mode = 'homo', cuit, puntoVenta, tipoComprobante } = await req.json();
        const cleanMode: 'homo' | 'prod' = mode === 'prod' ? 'prod' : 'homo';

        const cuitCheck = validateCuit(String(cuit || ''));
        if (!cuitCheck.valid) {
            return NextResponse.json({ error: cuitCheck.reason || 'CUIT inválido.' }, { status: 400 });
        }
        const pv = Number(puntoVenta);
        const tipo = Number(tipoComprobante);
        if (!Number.isInteger(pv) || pv < 1 || !Number.isInteger(tipo) || tipo < 1) {
            return NextResponse.json({ error: 'Punto de Venta o Tipo de Comprobante inválido.' }, { status: 400 });
        }

        const creds = getCertAndKey();
        if (!creds) {
            return NextResponse.json({ error: 'Certificado no configurado en el servidor.', code: 'NO_CERT' }, { status: 400 });
        }

        const { token, sign } = await getTA(cleanMode, creds.certPem, creds.keyPem);
        const soap = buildLastVoucherQuery({ token, sign, cuit: cuitCheck.clean }, pv, tipo);
        const xml = await callWSFE(cleanMode, soap, 'FECompUltimoAutorizado');
        const parsed = parseLastVoucherResponse(xml);

        if (parsed.errors.length > 0) {
            return NextResponse.json({ error: parsed.errors.join(' | ') }, { status: 422 });
        }

        return NextResponse.json({
            success: true,
            lastNumber: parsed.lastNumber,
            nextNumber: parsed.lastNumber + 1,
        });
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || 'Error consultando último comprobante.' }, { status: 500 });
    }
}
