import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    getCertMetadata,
    checkFEDummy,
    WSAA_URLS,
    WSFE_URLS,
} from '@/lib/arca-service';
import { authorizeArcaAdmin, auditArcaOperation } from '@/lib/arca-server-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    const authRes = await authorizeArcaAdmin(req, {
        operation: 'test_connection',
        requireCert: false,
        maxPerMinute: 6,
    });
    if (!authRes.ok) {
        return NextResponse.json({ success: false, error: authRes.error }, { status: authRes.status });
    }

    try {
        const body = await req.json().catch(() => ({}));
        const mode: 'homo' | 'prod' = body?.mode === 'prod' ? 'prod' : 'homo';
        const forceRefresh = Boolean(body?.forceRefresh);

        let wsfeStatus: { appServer: string; dbServer: string; authServer: string; healthy: boolean } | null = null;
        try {
            wsfeStatus = await checkFEDummy(mode);
        } catch {
            wsfeStatus = { appServer: 'ERR', dbServer: 'ERR', authServer: 'ERR', healthy: false };
        }

        const hasCreds = Boolean(authRes.ctx.creds.certPem && authRes.ctx.creds.keyPem);
        if (!hasCreds) {
            return NextResponse.json({
                success: false,
                hasCert: false,
                wsfeStatus,
                certInfo: null,
                message:
                    'Los servidores de ARCA responden, pero aún faltan los secretos ARCA_CERT y ARCA_PRIVATE_KEY en el servidor.',
                wsaaUrl: WSAA_URLS[mode],
                wsfeUrl: WSFE_URLS[mode],
            });
        }

        const certInfo = getCertMetadata(authRes.ctx.creds.certPem);
        if (certInfo?.isExpired) {
            return NextResponse.json({
                success: false,
                hasCert: true,
                wsfeStatus,
                certInfo,
                message: 'El certificado digital cargado en ARCA_CERT se encuentra vencido. Renovalo en ARCA.',
                wsaaUrl: WSAA_URLS[mode],
                wsfeUrl: WSFE_URLS[mode],
            });
        }

        try {
            const ta = await getTA(mode, authRes.ctx.creds.certPem, authRes.ctx.creds.keyPem, forceRefresh);
            await auditArcaOperation({
                admin: authRes.ctx.admin,
                action: 'arca_test_connection',
                detail: `Prueba de conexión WSAA/WSFE exitosa (${mode}, forceRefresh=${forceRefresh}).`,
            });
            return NextResponse.json(
                {
                    success: true,
                    hasCert: true,
                    wsfeStatus,
                    certInfo,
                    tokenExpiration: ta.expiration,
                    message: `Conexión y autenticación WSAA exitosas en modo ${mode === 'homo' ? 'Homologación (pruebas)' : 'Producción'}.`,
                    wsaaUrl: WSAA_URLS[mode],
                    wsfeUrl: WSFE_URLS[mode],
                },
                { headers: { 'Cache-Control': 'no-store' } }
            );
        } catch (err: any) {
            return NextResponse.json({
                success: false,
                hasCert: true,
                wsfeStatus,
                certInfo,
                message: `Error autenticando con WSAA: ${err?.message || 'Error de conexión'}`,
                wsaaUrl: WSAA_URLS[mode],
                wsfeUrl: WSFE_URLS[mode],
            });
        }
    } catch {
        return NextResponse.json({ success: false, message: 'Solicitud inválida.' }, { status: 400 });
    }
}
