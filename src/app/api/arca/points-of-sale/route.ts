import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    buildPointsOfSaleQuery,
    callWSFE,
    parsePointsOfSaleResponse,
} from '@/lib/arca-service';
import {
    authorizeArcaAdmin,
    validateAuthorizedCuitAndMode,
} from '@/lib/arca-server-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    const authRes = await authorizeArcaAdmin(req, {
        operation: 'points_of_sale',
        requireCert: true,
        maxPerMinute: 20,
    });
    if (!authRes.ok) {
        return NextResponse.json(
            { error: authRes.error, ...(authRes.code ? { code: authRes.code } : {}) },
            { status: authRes.status }
        );
    }

    try {
        const { mode = 'homo', cuit } = await req.json();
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

        const { token, sign } = await getTA(
            cleanMode,
            authRes.ctx.creds.certPem,
            authRes.ctx.creds.keyPem
        );
        const soap = buildPointsOfSaleQuery({ token, sign, cuit: cuitModeCheck.cleanCuit });
        const xml = await callWSFE(cleanMode, soap, 'FEParamGetPtosVenta');
        const parsed = parsePointsOfSaleResponse(xml);

        if (parsed.errors.length > 0 && parsed.pointsOfSale.length === 0) {
            return NextResponse.json({ error: parsed.errors.join(' | ') }, { status: 422 });
        }

        return NextResponse.json(
            {
                success: true,
                pointsOfSale: parsed.pointsOfSale,
                warnings: parsed.errors,
            },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Error consultando puntos de venta en ARCA.' },
            { status: 500 }
        );
    }
}
