import { NextRequest, NextResponse } from 'next/server';
import {
    getTA,
    buildFECAESolicitar,
    callWSFE,
    parseFECAEResponse,
    buildLastVoucherQuery,
    parseLastVoucherResponse,
    todayARCA,
    IVA_RATES,
} from '@/lib/arca-service';
import { VOUCHER_META, DOC_TYPES, IVA_CONDITIONS, buildArcaQrUrl } from '@/lib/arca-utils';
import {
    authorizeArcaAdmin,
    validateAuthorizedCuitAndMode,
    buildArcaIdempotencyKey,
    acquireArcaIdempotencyLock,
    completeArcaIdempotencyLock,
    releaseArcaIdempotencyLock,
    auditArcaOperation,
} from '@/lib/arca-server-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
    const authRes = await authorizeArcaAdmin(req, {
        operation: 'invoice',
        requireCert: true,
        maxPerMinute: 15,
    });
    if (!authRes.ok) {
        return NextResponse.json(
            { error: authRes.error, ...(authRes.code ? { code: authRes.code } : {}) },
            { status: authRes.status }
        );
    }

    let idempotencyKey: string | null = null;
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
            reservationId,
            idempotencyKey: bodyIdempotencyKey,
        } = body || {};

        const cleanMode: 'homo' | 'prod' = mode === 'prod' ? 'prod' : 'homo';
        const cuitModeCheck = validateAuthorizedCuitAndMode({
            requestedCuit: String(cuit || ''),
            requestedMode: cleanMode,
            config: authRes.ctx.config,
        });
        if (!cuitModeCheck.ok) {
            await auditArcaOperation({
                admin: authRes.ctx.admin,
                action: 'arca_invoice_rejected',
                detail: `Bloqueo de autorización comercial ARCA: ${cuitModeCheck.error}`,
                severity: 'warning',
                metadata: { requestedMode: cleanMode },
            });
            return NextResponse.json({ error: cuitModeCheck.error }, { status: cuitModeCheck.status });
        }

        const pv = Number(puntoVenta);
        const tipo = Number(tipoComprobante);
        const conc = Number(concepto);
        const total = Number(impTotal);
        const totConc = Number(impTotConc) || 0;
        const neto = Number(impNeto) || 0;
        const iva = Number(impIVA) || 0;
        const trib = Number(impTrib) || 0;
        const opEx = Number(impOpEx) || 0;
        const cleanMonId: 'PES' | 'DOL' = monId === 'DOL' ? 'DOL' : 'PES';
        const cleanMonCotiz = cleanMonId === 'DOL' ? Number(monCotiz) : 1;
        const normalizedDocTipo = Number(docTipo) === 0 ? 99 : Number(docTipo);
        const cleanDocNro = normalizedDocTipo === 99 ? '0' : String(docNro || '0').replace(/\D/g, '');

        const validationErrors: string[] = [];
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
        if (!Number.isInteger(normalizedDocTipo) || !DOC_TYPES[normalizedDocTipo]) {
            validationErrors.push('Tipo de documento del receptor inválido.');
        }
        if (normalizedDocTipo !== 99 && (!cleanDocNro || cleanDocNro === '0')) {
            validationErrors.push('Número de documento del receptor requerido.');
        }
        if (condicionIvaReceptorId !== undefined && condicionIvaReceptorId !== null) {
            const condId = Number(condicionIvaReceptorId);
            if (!Number.isInteger(condId) || !IVA_CONDITIONS[condId]) {
                validationErrors.push('Condición IVA del receptor inválida.');
            }
        }
        if (
            !Number.isFinite(total) || total <= 0 ||
            !Number.isFinite(totConc) || totConc < 0 ||
            !Number.isFinite(neto) || neto < 0 ||
            !Number.isFinite(iva) || iva < 0 ||
            !Number.isFinite(trib) || trib < 0 ||
            !Number.isFinite(opEx) || opEx < 0
        ) {
            validationErrors.push('Los importes del comprobante deben ser finitos y no negativos.');
        } else {
            const effectiveIva = meta?.noIva ? 0 : iva;
            const computedSum = Math.round((totConc + neto + opEx + trib + effectiveIva) * 100) / 100;
            if (Math.abs(computedSum - total) > 0.05) {
                validationErrors.push(
                    `El importe total (${total.toFixed(2)}) no coincide con la suma de subtotales (${computedSum.toFixed(2)}).`
                );
            }
        }
        if (!Number.isFinite(cleanMonCotiz) || cleanMonCotiz <= 0) {
            validationErrors.push('Cotización de moneda inválida.');
        }

        const fecha =
            typeof fechaInput === 'string' && /^\d{8}$/.test(fechaInput)
                ? fechaInput
                : todayARCA();

        const safeDateOrUndefined = (val: unknown, label: string): string | undefined => {
            if (val === undefined || val === null || val === '') return undefined;
            const str = String(val).trim();
            if (!/^\d{8}$/.test(str)) {
                validationErrors.push(`${label} debe tener formato YYYYMMDD.`);
                return undefined;
            }
            return str;
        };

        const safeFchServDesde = safeDateOrUndefined(fchServDesde, 'Fecha servicio desde');
        const safeFchServHasta = safeDateOrUndefined(fchServHasta, 'Fecha servicio hasta');
        const safeFchVtoPago = safeDateOrUndefined(fchVtoPago, 'Fecha vencimiento pago');

        if (meta?.requiresAssociatedVoucher) {
            const aTipo = Number(associatedVoucher?.tipo);
            const aPtoVta = Number(associatedVoucher?.ptoVta);
            const aNro = Number(associatedVoucher?.nro);
            if (!Number.isInteger(aTipo) || aTipo < 1 || !Number.isInteger(aPtoVta) || aPtoVta < 1 || !Number.isInteger(aNro) || aNro < 1) {
                validationErrors.push(`${meta.name} requiere comprobante asociado válido (Tipo, Punto de Venta y Número).`);
            }
        }

        const cleanIvaItems = !meta?.noIva && Array.isArray(ivaItems)
            ? ivaItems.slice(0, 10).map((i: any) => ({
                  id: Number(i?.id),
                  baseImp: Number(i?.baseImp),
                  importe: Number(i?.importe),
              }))
            : [];
        for (const item of cleanIvaItems) {
            if (!Number.isInteger(item.id) || !IVA_RATES[item.id] || !Number.isFinite(item.baseImp) || item.baseImp < 0 || !Number.isFinite(item.importe) || item.importe < 0) {
                validationErrors.push('Alícuota de IVA inválida.');
                break;
            }
        }

        const cleanTributos = Array.isArray(tributos)
            ? tributos.slice(0, 10).map((t: any) => ({
                  id: Number(t?.id),
                  desc: String(t?.desc || '').slice(0, 80),
                  baseImp: Number(t?.baseImp),
                  alic: Number(t?.alic),
                  importe: Number(t?.importe),
              }))
            : [];
        for (const t of cleanTributos) {
            if (!Number.isInteger(t.id) || t.id < 1 || !Number.isFinite(t.baseImp) || !Number.isFinite(t.alic) || !Number.isFinite(t.importe)) {
                validationErrors.push('Tributo fiscal inválido.');
                break;
            }
        }

        if (validationErrors.length > 0) {
            return NextResponse.json(
                { error: validationErrors.join(' '), errors: validationErrors },
                { status: 400 }
            );
        }

        // Idempotency / duplicate emission protection
        const headerIdempKey = req.headers.get('x-idempotency-key') || undefined;
        idempotencyKey = buildArcaIdempotencyKey({
            explicitKey: typeof bodyIdempotencyKey === 'string' ? bodyIdempotencyKey : headerIdempKey,
            cuit: cuitModeCheck.cleanCuit,
            mode: cleanMode,
            puntoVenta: pv,
            tipoComprobante: tipo,
            docTipo: normalizedDocTipo,
            docNro: cleanDocNro,
            impTotal: total,
            fecha,
            reservationId: typeof reservationId === 'string' ? reservationId : undefined,
        });

        const lockState = await acquireArcaIdempotencyLock(idempotencyKey);
        if (lockState.state === 'completed') {
            return NextResponse.json({
                ...lockState.response,
                idempotentReplay: true,
            });
        }
        if (lockState.state === 'in_progress') {
            idempotencyKey = null; // Don't release another request's active lock
            return NextResponse.json(
                { error: 'Ya hay una emisión idéntica en curso. Esperá unos segundos antes de reintentar.' },
                { status: 409 }
            );
        }

        const { token, sign } = await getTA(
            cleanMode,
            authRes.ctx.creds.certPem,
            authRes.ctx.creds.keyPem
        );
        const auth = { token, sign, cuit: cuitModeCheck.cleanCuit };

        const lastSoap = buildLastVoucherQuery(auth, pv, tipo);
        const lastXml = await callWSFE(cleanMode, lastSoap, 'FECompUltimoAutorizado');
        const lastRes = parseLastVoucherResponse(lastXml);
        if (lastRes.errors.length > 0) {
            await releaseArcaIdempotencyLock(idempotencyKey);
            idempotencyKey = null;
            return NextResponse.json(
                { error: `Error consultando último comprobante: ${lastRes.errors.join(' | ')}` },
                { status: 422 }
            );
        }
        const nextNumber = lastRes.lastNumber + 1;

        const cleanAssoc = associatedVoucher?.tipo
            ? {
                  tipo: Number(associatedVoucher.tipo),
                  ptoVta: Number(associatedVoucher.ptoVta),
                  nro: Number(associatedVoucher.nro),
                  ...(associatedVoucher.cuit ? { cuit: String(associatedVoucher.cuit).replace(/\D/g, '') } : {}),
                  ...(associatedVoucher.cbteFch ? { cbteFch: String(associatedVoucher.cbteFch).replace(/\D/g, '') } : {}),
              }
            : undefined;

        const soap = buildFECAESolicitar(auth, {
            puntoVenta: pv,
            tipoComprobante: tipo,
            desde: nextNumber,
            hasta: nextNumber,
            concepto: conc,
            docTipo: normalizedDocTipo,
            docNro: cleanDocNro,
            condicionIvaReceptorId: condicionIvaReceptorId ? Number(condicionIvaReceptorId) : undefined,
            fecha,
            impTotal: total,
            impTotConc: totConc,
            impNeto: neto,
            impIVA: meta.noIva ? 0 : iva,
            impTrib: trib,
            impOpEx: opEx,
            monId: cleanMonId,
            monCotiz: cleanMonCotiz,
            fchServDesde: safeFchServDesde || fecha,
            fchServHasta: safeFchServHasta || fecha,
            fchVtoPago: safeFchVtoPago || fecha,
            ivaItems: cleanIvaItems,
            tributos: cleanTributos,
            associatedVoucher: cleanAssoc,
        });

        const xml = await callWSFE(cleanMode, soap, 'FECAESolicitar');
        const result = parseFECAEResponse(xml);

        if (result.errors.length > 0 || result.result !== 'A' || !result.cae) {
            const detail = [...result.errors, ...result.observations].filter(Boolean).join(' | ');
            await releaseArcaIdempotencyLock(idempotencyKey);
            idempotencyKey = null;
            await auditArcaOperation({
                admin: authRes.ctx.admin,
                action: 'arca_invoice_rejected',
                detail: `ARCA rechazó comprobante tipo ${tipo} PV ${pv} (${cleanMode}): ${detail || 'sin CAE'}`,
                severity: 'warning',
                metadata: { mode: cleanMode, tipo, pv, total },
            });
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
                currency: cleanMonId,
                currencyRate: cleanMonCotiz,
                clientDocType: normalizedDocTipo,
                clientDocNumber: cleanDocNro,
                cae: result.cae,
            },
            cuitModeCheck.cleanCuit
        );

        const successPayload = {
            success: true,
            cae: result.cae,
            caeExpiration: result.caeExpiration,
            invoiceNumber: nextNumber,
            observations: result.observations,
            fecha,
            qrUrl,
        };

        await completeArcaIdempotencyLock(idempotencyKey, successPayload);
        idempotencyKey = null;

        await auditArcaOperation({
            admin: authRes.ctx.admin,
            action: 'arca_invoice_issued',
            detail: `Comprobante ${meta.name} #${pv}-${nextNumber} emitido (${cleanMode}) por ${cleanMonId} ${total.toFixed(2)} · CAE ${result.cae}`,
            severity: 'info',
            metadata: {
                mode: cleanMode,
                cuit: cuitModeCheck.cleanCuit,
                puntoVenta: pv,
                tipoComprobante: tipo,
                invoiceNumber: nextNumber,
                cae: result.cae,
                total,
                currency: cleanMonId,
            },
        });

        return NextResponse.json(successPayload, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err: any) {
        if (idempotencyKey) {
            await releaseArcaIdempotencyLock(idempotencyKey);
        }
        return NextResponse.json(
            { error: err?.message || 'Error inesperado emitiendo el comprobante en ARCA.' },
            { status: 500 }
        );
    }
}
