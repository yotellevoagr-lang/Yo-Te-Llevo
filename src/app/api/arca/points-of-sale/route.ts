import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    getCertAndKey,
    buildPointsOfSaleQuery,
    callWSFE,
    parsePointsOfSaleResponse,
} from '@/lib/arca-service';
import { validateCuit } from '@/lib/arca-utils';

export async function POST(req: NextRequest) {
    try {
        const { mode = 'homo', cuit } = await req.json();
        const cleanMode: 'homo' | 'prod' = mode === 'prod' ? 'prod' : 'homo';

        const cuitCheck = validateCuit(String(cuit || ''));
        if (!cuitCheck.valid) {
            return NextResponse.json({ error: cuitCheck.reason || 'CUIT inválido.' }, { status: 400 });
        }

        const creds = getCertAndKey();
        if (!creds) {
            return NextResponse.json({ error: 'Certificado digital no configurado en el servidor.', code: 'NO_CERT' }, { status: 400 });
        }

        const { token, sign } = await getTA(cleanMode, creds.certPem, creds.keyPem);
        const soap = buildPointsOfSaleQuery({ token, sign, cuit: cuitCheck.clean });
        const xml = await callWSFE(cleanMode, soap, 'FEParamGetPtosVenta');
        const parsed = parsePointsOfSaleResponse(xml);

        if (parsed.errors.length > 0 && parsed.pointsOfSale.length === 0) {
            return NextResponse.json({ error: parsed.errors.join(' | ') }, { status: 422 });
        }

        return NextResponse.json({
            success: true,
            pointsOfSale: parsed.pointsOfSale,
            warnings: parsed.errors,
        });
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || 'Error consultando puntos de venta en ARCA.' }, { status: 500 });
    }
}
