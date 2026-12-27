import { NextRequest, NextResponse } from 'next/server';
import { getTA } from '@/lib/arca-service';
import { authorizeArcaAdmin, auditArcaOperation } from '@/lib/arca-server-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/arca/auth
 * Admin-only WSAA ticket status check.
 * SECURITY: NEVER returns raw WSAA `token` or `sign` to any browser or client;
 * WSAA credentials remain strictly inside server memory.
 */
export async function POST(req: NextRequest) {
    const authRes = await authorizeArcaAdmin(req, {
        operation: 'auth',
        requireCert: true,
        maxPerMinute: 10,
    });
    if (!authRes.ok) {
        return NextResponse.json(
            { error: authRes.error, ...(authRes.code ? { code: authRes.code } : {}) },
            { status: authRes.status }
        );
    }

    try {
        const body = await req.json().catch(() => ({}));
        const mode: 'homo' | 'prod' = body?.mode === 'prod' ? 'prod' : 'homo';

        const ta = await getTA(mode, authRes.ctx.creds.certPem, authRes.ctx.creds.keyPem);

        await auditArcaOperation({
            admin: authRes.ctx.admin,
            action: 'arca_wsaa_check',
            detail: `Verificación de ticket WSAA (${mode}) completada sin exponer credenciales.`,
            metadata: { mode, expiration: ta.expiration },
        });

        return NextResponse.json(
            {
                success: true,
                authenticated: true,
                mode,
                expiration: ta.expiration,
            },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || 'Error de autenticación WSAA' },
            { status: 500 }
        );
    }
}
