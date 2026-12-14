import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    getCertAndKey,
    getCertMetadata,
    checkFEDummy,
    WSAA_URLS,
    WSFE_URLS,
} from '@/lib/arca-service';

export async function POST(req: NextRequest) {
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

        const creds = getCertAndKey();
        if (!creds) {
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

        const certInfo = getCertMetadata(creds.certPem);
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
            const ta = await getTA(mode, creds.certPem, creds.keyPem, forceRefresh);
            return NextResponse.json({
                success: true,
                hasCert: true,
                wsfeStatus,
                certInfo,
                tokenExpiration: ta.expiration,
                message: `Conexión y autenticación WSAA exitosas en modo ${mode === 'homo' ? 'Homologación (pruebas)' : 'Producción'}.`,
                wsaaUrl: WSAA_URLS[mode],
                wsfeUrl: WSFE_URLS[mode],
            });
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
