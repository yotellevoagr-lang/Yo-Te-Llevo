import forge from 'node-forge';
import type { ArcaAssociatedVoucher, ArcaTributo } from './types';
export {
    VOUCHER_TYPES,
    VOUCHER_META,
    DOC_TYPES,
    IVA_CONDITIONS,
    formatCuit,
    arcaDateToDisplay,
    validateCuit,
} from './arca-utils';

export const WSAA_URLS = {
    homo: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    prod: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
};

export const WSFE_URLS = {
    homo: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
    prod: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
};

export const IVA_RATES: Record<number, string> = {
    3: '0%',
    4: '10.5%',
    5: '21%',
    6: '27%',
    8: '5%',
    9: '2.5%',
};

const tokenCache: Record<'homo' | 'prod', { token: string; sign: string; expiration: Date } | null> = {
    homo: null,
    prod: null,
};

function escapeXml(str: string): string {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function formatArgentinaIso(d: Date): string {
    // Argentina is permanently UTC-03:00 (no DST)
    const arMs = d.getTime() - 3 * 60 * 60 * 1000;
    const ar = new Date(arMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${ar.getUTCFullYear()}-${pad(ar.getUTCMonth() + 1)}-${pad(ar.getUTCDate())}T${pad(ar.getUTCHours())}:${pad(ar.getUTCMinutes())}:${pad(ar.getUTCSeconds())}-03:00`;
}

export function buildTRA(service = 'wsfe'): string {
    const now = new Date();
    const gen = new Date(now.getTime() - 600_000);
    const exp = new Date(now.getTime() + 7_200_000);
    const uid = Math.floor(Date.now() / 1000);
    return `<?xml version="1.0" encoding="UTF-8"?>
<loginTicketRequest version="1.0">
  <header>
    <uniqueId>${uid}</uniqueId>
    <generationTime>${formatArgentinaIso(gen)}</generationTime>
    <expirationTime>${formatArgentinaIso(exp)}</expirationTime>
  </header>
  <service>${escapeXml(service)}</service>
</loginTicketRequest>`;
}

export function signTRA(tra: string, certPem: string, keyPem: string): string {
    const cert = forge.pki.certificateFromPem(certPem);
    const key = forge.pki.privateKeyFromPem(keyPem);
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(tra, 'utf8');
    p7.addCertificate(cert);
    p7.addSigner({
        key,
        certificate: cert,
        digestAlgorithm: forge.pki.oids.sha256,
        authenticatedAttributes: [
            { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
            { type: forge.pki.oids.messageDigest },
            { type: forge.pki.oids.signingTime, value: new Date() },
        ],
    });
    p7.sign();
    const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
    return forge.util.encode64(der);
}

export function getCertMetadata(certPem: string): {
    subject: string;
    issuer: string;
    validFrom: string;
    validTo: string;
    daysRemaining: number;
    isExpired: boolean;
} | null {
    try {
        const cert = forge.pki.certificateFromPem(certPem);
        const subject = cert.subject.attributes
            .map((a: { shortName?: string; name?: string; value?: unknown }) => `${a.shortName || a.name}=${a.value}`)
            .join(', ');
        const issuer = cert.issuer.attributes
            .map((a: { shortName?: string; name?: string; value?: unknown }) => `${a.shortName || a.name}=${a.value}`)
            .join(', ');
        const now = Date.now();
        const expMs = cert.validity.notAfter.getTime();
        const daysRemaining = Math.floor((expMs - now) / (1000 * 60 * 60 * 24));
        return {
            subject,
            issuer,
            validFrom: cert.validity.notBefore.toISOString(),
            validTo: cert.validity.notAfter.toISOString(),
            daysRemaining,
            isExpired: expMs < now,
        };
    } catch {
        return null;
    }
}

function unescapeXmlEntities(str: string): string {
    return str
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
}

function extractXml(xml: string, tag: string): string {
    const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
    return m ? m[1].trim() : '';
}

function extractErrorsAndObs(xml: string): { errors: string[]; observations: string[] } {
    const errorsMatch = [...xml.matchAll(/<Err>([\s\S]*?)<\/Err>/g)];
    const obsMatch = [...xml.matchAll(/<Obs>([\s\S]*?)<\/Obs>/g)];
    const errors = errorsMatch.map((m) => {
        const code = extractXml(m[1], 'Code');
        const msg = unescapeXmlEntities(extractXml(m[1], 'Msg'));
        return `[${code}] ${msg}`;
    });
    const observations = obsMatch.map((m) => {
        const code = extractXml(m[1], 'Code');
        const msg = unescapeXmlEntities(extractXml(m[1], 'Msg'));
        return `[${code}] ${msg}`;
    });
    return { errors, observations };
}

export async function getTA(
    mode: 'homo' | 'prod',
    certPem: string,
    keyPem: string,
    forceRefresh = false
): Promise<{ token: string; sign: string; expiration: string }> {
    const cached = tokenCache[mode];
    if (!forceRefresh && cached && cached.expiration.getTime() > Date.now() + 60_000) {
        return {
            token: cached.token,
            sign: cached.sign,
            expiration: cached.expiration.toISOString(),
        };
    }

    const tra = buildTRA('wsfe');
    const cms = signTRA(tra, certPem, keyPem);

    const soapEnv = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov">
  <soapenv:Header/>
  <soapenv:Body>
    <wsaa:loginCms>
      <wsaa:in0>${cms}</wsaa:in0>
    </wsaa:loginCms>
  </soapenv:Body>
</soapenv:Envelope>`;

    const res = await fetch(WSAA_URLS[mode], {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml;charset=UTF-8', SOAPAction: '' },
        body: soapEnv,
        signal: AbortSignal.timeout(15_000),
    });

    const xml = await res.text();
    if (!res.ok) {
        const fault = unescapeXmlEntities(extractXml(xml, 'faultstring'));
        throw new Error(fault ? `WSAA: ${fault}` : `WSAA HTTP ${res.status}`);
    }

    const loginReturnRaw = extractXml(xml, 'loginCmsReturn');
    const loginReturn = unescapeXmlEntities(loginReturnRaw);
    const token = extractXml(loginReturn, 'token');
    const sign = extractXml(loginReturn, 'sign');
    const expirationRaw = extractXml(loginReturn, 'expirationTime');

    if (!token || !sign) {
        const errMsg = unescapeXmlEntities(extractXml(xml, 'faultstring')) || 'Respuesta inválida de WSAA';
        throw new Error(`WSAA: ${errMsg}`);
    }

    const expiration = expirationRaw ? new Date(expirationRaw) : new Date(Date.now() + 6_000_000);
    tokenCache[mode] = { token, sign, expiration };
    return { token, sign, expiration: expiration.toISOString() };
}

export async function checkFEDummy(mode: 'homo' | 'prod'): Promise<{
    appServer: string;
    dbServer: string;
    authServer: string;
    healthy: boolean;
}> {
    const soap = `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <FEDummy xmlns="http://ar.gov.afip.dif.FEV1/" />
  </soap12:Body>
</soap12:Envelope>`;
    const xml = await callWSFE(mode, soap, 'FEDummy');
    const appServer = extractXml(xml, 'AppServer') || 'ERR';
    const dbServer = extractXml(xml, 'DbServer') || 'ERR';
    const authServer = extractXml(xml, 'AuthServer') || 'ERR';
    return {
        appServer,
        dbServer,
        authServer,
        healthy: appServer === 'OK' && dbServer === 'OK' && authServer === 'OK',
    };
}

export function buildFECAESolicitar(
    auth: { token: string; sign: string; cuit: string },
    req: {
        puntoVenta: number;
        tipoComprobante: number;
        desde: number;
        hasta: number;
        concepto: number;
        docTipo: number;
        docNro: string;
        condicionIvaReceptorId?: number;
        fecha: string;
        impTotal: number;
        impTotConc?: number;
        impNeto: number;
        impIVA: number;
        impTrib: number;
        impOpEx: number;
        monId?: 'PES' | 'DOL';
        monCotiz?: number;
        fchServDesde?: string;
        fchServHasta?: string;
        fchVtoPago?: string;
        ivaItems?: Array<{ id: number; baseImp: number; importe: number }>;
        tributos?: ArcaTributo[];
        associatedVoucher?: ArcaAssociatedVoucher;
    }
): string {
    const fmt2 = (n: number) => (Number(n) || 0).toFixed(2);
    const cleanCuit = auth.cuit.replace(/\D/g, '');
    const docTipoNormalized = req.docTipo === 0 ? 99 : req.docTipo;
    const docNroNormalized = docTipoNormalized === 99 ? '0' : String(req.docNro || '0').replace(/\D/g, '') || '0';

    const safeInt = (v: unknown, fallback = 0) => {
        const n = Math.trunc(Number(v));
        return Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const safeDate8 = (v: unknown, fallback: string) => {
        const clean = String(v ?? '').replace(/\D/g, '');
        return /^\d{8}$/.test(clean) ? clean : fallback;
    };
    const safeFecha = safeDate8(req.fecha, todayARCA());

    const ivaXml =
        req.ivaItems && req.ivaItems.length > 0
            ? `<Iva>${req.ivaItems
                  .map(
                      (i) => `
            <AlicIva>
              <Id>${safeInt(i.id)}</Id>
              <BaseImp>${fmt2(i.baseImp)}</BaseImp>
              <Importe>${fmt2(i.importe)}</Importe>
            </AlicIva>`
                  )
                  .join('')}
        </Iva>`
            : '';

    const tributosXml =
        req.tributos && req.tributos.length > 0
            ? `<Tributos>${req.tributos
                  .map(
                      (t) => `
            <Tributo>
              <Id>${safeInt(t.id)}</Id>
              <Desc>${escapeXml(t.desc)}</Desc>
              <BaseImp>${fmt2(t.baseImp)}</BaseImp>
              <Alic>${fmt2(t.alic)}</Alic>
              <Importe>${fmt2(t.importe)}</Importe>
            </Tributo>`
                  )
                  .join('')}
        </Tributos>`
            : '';

    const cbtesAsocXml = req.associatedVoucher
        ? `<CbtesAsoc>
            <CbteAsoc>
              <Tipo>${safeInt(req.associatedVoucher.tipo)}</Tipo>
              <PtoVta>${safeInt(req.associatedVoucher.ptoVta)}</PtoVta>
              <Nro>${safeInt(req.associatedVoucher.nro)}</Nro>
              ${req.associatedVoucher.cuit ? `<Cuit>${req.associatedVoucher.cuit.replace(/\D/g, '')}</Cuit>` : `<Cuit>${cleanCuit}</Cuit>`}
              ${req.associatedVoucher.cbteFch ? `<CbteFch>${req.associatedVoucher.cbteFch.replace(/\D/g, '')}</CbteFch>` : ''}
            </CbteAsoc>
          </CbtesAsoc>`
        : '';

    const serviceDates =
        safeInt(req.concepto, 2) !== 1
            ? `<FchServDesde>${safeDate8(req.fchServDesde, safeFecha)}</FchServDesde>
              <FchServHasta>${safeDate8(req.fchServHasta, safeFecha)}</FchServHasta>
              <FchVtoPago>${safeDate8(req.fchVtoPago, safeFecha)}</FchVtoPago>`
            : '';

    const condicionIvaXml = req.condicionIvaReceptorId
        ? `<CondicionIVAReceptorId>${safeInt(req.condicionIvaReceptorId)}</CondicionIVAReceptorId>`
        : '';

    const monId = req.monId === 'DOL' ? 'DOL' : 'PES';
    const rawCotiz = Number(req.monCotiz || 1);
    const monCotiz = monId === 'DOL' && Number.isFinite(rawCotiz) && rawCotiz > 0 ? rawCotiz : 1;

    return `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <FECAESolicitar xmlns="http://ar.gov.afip.dif.FEV1/">
      <Auth>
        <Token>${escapeXml(auth.token)}</Token>
        <Sign>${escapeXml(auth.sign)}</Sign>
        <Cuit>${cleanCuit}</Cuit>
      </Auth>
      <FeCAEReq>
        <FeCabReq>
          <CantReg>1</CantReg>
          <PtoVta>${safeInt(req.puntoVenta)}</PtoVta>
          <CbteTipo>${safeInt(req.tipoComprobante)}</CbteTipo>
        </FeCabReq>
        <FeDetReq>
          <FECAEDetRequest>
            <Concepto>${safeInt(req.concepto, 2)}</Concepto>
            <DocTipo>${safeInt(docTipoNormalized, 99)}</DocTipo>
            <DocNro>${docNroNormalized}</DocNro>
            <CbteDesde>${safeInt(req.desde)}</CbteDesde>
            <CbteHasta>${safeInt(req.hasta)}</CbteHasta>
            <CbteFch>${safeFecha}</CbteFch>
            <ImpTotal>${fmt2(req.impTotal)}</ImpTotal>
            <ImpTotConc>${fmt2(req.impTotConc || 0)}</ImpTotConc>
            <ImpNeto>${fmt2(req.impNeto)}</ImpNeto>
            <ImpOpEx>${fmt2(req.impOpEx)}</ImpOpEx>
            <ImpIVA>${fmt2(req.impIVA)}</ImpIVA>
            <ImpTrib>${fmt2(req.impTrib)}</ImpTrib>
            ${serviceDates}
            <MonId>${monId}</MonId>
            <MonCotiz>${monCotiz}</MonCotiz>
            ${condicionIvaXml}
            ${cbtesAsocXml}
            ${tributosXml}
            ${ivaXml}
          </FECAEDetRequest>
        </FeDetReq>
      </FeCAEReq>
    </FECAESolicitar>
  </soap12:Body>
</soap12:Envelope>`;
}

export function buildLastVoucherQuery(
    auth: { token: string; sign: string; cuit: string },
    puntoVenta: number,
    tipoComprobante: number
): string {
    return `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <FECompUltimoAutorizado xmlns="http://ar.gov.afip.dif.FEV1/">
      <Auth>
        <Token>${escapeXml(auth.token)}</Token>
        <Sign>${escapeXml(auth.sign)}</Sign>
        <Cuit>${auth.cuit.replace(/\D/g, '')}</Cuit>
      </Auth>
      <PtoVta>${puntoVenta}</PtoVta>
      <CbteTipo>${tipoComprobante}</CbteTipo>
    </FECompUltimoAutorizado>
  </soap12:Body>
</soap12:Envelope>`;
}

export function buildPointsOfSaleQuery(auth: { token: string; sign: string; cuit: string }): string {
    return `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <FEParamGetPtosVenta xmlns="http://ar.gov.afip.dif.FEV1/">
      <Auth>
        <Token>${escapeXml(auth.token)}</Token>
        <Sign>${escapeXml(auth.sign)}</Sign>
        <Cuit>${auth.cuit.replace(/\D/g, '')}</Cuit>
      </Auth>
    </FEParamGetPtosVenta>
  </soap12:Body>
</soap12:Envelope>`;
}

export function buildConsultVoucherQuery(
    auth: { token: string; sign: string; cuit: string },
    puntoVenta: number,
    tipoComprobante: number,
    numeroComprobante: number
): string {
    return `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <FECompConsultar xmlns="http://ar.gov.afip.dif.FEV1/">
      <Auth>
        <Token>${escapeXml(auth.token)}</Token>
        <Sign>${escapeXml(auth.sign)}</Sign>
        <Cuit>${auth.cuit.replace(/\D/g, '')}</Cuit>
      </Auth>
      <FeCompConsReq>
        <CbteTipo>${tipoComprobante}</CbteTipo>
        <CbteNro>${numeroComprobante}</CbteNro>
        <PtoVta>${puntoVenta}</PtoVta>
      </FeCompConsReq>
    </FECompConsultar>
  </soap12:Body>
</soap12:Envelope>`;
}

export async function callWSFE(mode: 'homo' | 'prod', soap: string, action: string): Promise<string> {
    const url = WSFE_URLS[mode];
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': `application/soap+xml;charset=UTF-8;action="http://ar.gov.afip.dif.FEV1/${action}"`,
        },
        body: soap,
        signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (!res.ok) {
        const fault = unescapeXmlEntities(extractXml(text, 'soap:Text') || extractXml(text, 'faultstring'));
        throw new Error(fault ? `WSFE: ${fault}` : `WSFE HTTP ${res.status}`);
    }
    return text;
}

export function parseFECAEResponse(xml: string): {
    result: string;
    cae: string;
    caeExpiration: string;
    invoiceNumber: number;
    errors: string[];
    observations: string[];
} {
    const result = extractXml(xml, 'Resultado') || 'R';
    const cae = extractXml(xml, 'CAE');
    const caeExp = extractXml(xml, 'CAEFchVto');
    const numFrom = extractXml(xml, 'CbteDesde');
    const { errors, observations } = extractErrorsAndObs(xml);

    const caeFormatted =
        caeExp && caeExp.length === 8
            ? `${caeExp.slice(0, 4)}-${caeExp.slice(4, 6)}-${caeExp.slice(6, 8)}`
            : caeExp;

    return {
        result,
        cae,
        caeExpiration: caeFormatted,
        invoiceNumber: parseInt(numFrom || '0', 10),
        errors,
        observations,
    };
}

export function parseLastVoucherResponse(xml: string): { lastNumber: number; errors: string[] } {
    const { errors } = extractErrorsAndObs(xml);
    const numBlock = extractXml(xml, 'FECompUltimoAutorizadoResult');
    const cbteNro = extractXml(numBlock || xml, 'CbteNro');
    return { lastNumber: parseInt(cbteNro || '0', 10), errors };
}

export function parsePointsOfSaleResponse(xml: string): {
    pointsOfSale: Array<{ nro: number; emissionType: string; blocked: boolean; dropDate?: string }>;
    errors: string[];
} {
    const { errors } = extractErrorsAndObs(xml);
    const matches = [...xml.matchAll(/<PtoVenta>([\s\S]*?)<\/PtoVenta>/g)];
    const pointsOfSale = matches.map((m) => ({
        nro: parseInt(extractXml(m[1], 'Nro') || '0', 10),
        emissionType: extractXml(m[1], 'EmisionTipo') || 'CAE',
        blocked: extractXml(m[1], 'Bloqueado') === 'S',
        dropDate: extractXml(m[1], 'FchBaja') || undefined,
    }));
    return { pointsOfSale, errors };
}

export function parseConsultVoucherResponse(xml: string): {
    found: boolean;
    voucher?: {
        concepto: number;
        docTipo: number;
        docNro: string;
        cbteDesde: number;
        cbteHasta: number;
        cbteFch: string;
        impTotal: number;
        impTotConc: number;
        impNeto: number;
        impOpEx: number;
        impIVA: number;
        impTrib: number;
        fchServDesde?: string;
        fchServHasta?: string;
        fchVtoPago?: string;
        monId: string;
        monCotiz: number;
        resultado: string;
        codAutorizacion: string;
        fchVto: string;
        ptoVta: number;
        cbteTipo: number;
    };
    errors: string[];
} {
    const { errors } = extractErrorsAndObs(xml);
    const resultGet = extractXml(xml, 'ResultGet');
    if (!resultGet) {
        return { found: false, errors };
    }
    const fchVtoRaw = extractXml(resultGet, 'FchVto');
    const fchVto =
        fchVtoRaw.length === 8
            ? `${fchVtoRaw.slice(0, 4)}-${fchVtoRaw.slice(4, 6)}-${fchVtoRaw.slice(6, 8)}`
            : fchVtoRaw;
    return {
        found: true,
        voucher: {
            concepto: parseInt(extractXml(resultGet, 'Concepto') || '2', 10),
            docTipo: parseInt(extractXml(resultGet, 'DocTipo') || '99', 10),
            docNro: extractXml(resultGet, 'DocNro') || '0',
            cbteDesde: parseInt(extractXml(resultGet, 'CbteDesde') || '0', 10),
            cbteHasta: parseInt(extractXml(resultGet, 'CbteHasta') || '0', 10),
            cbteFch: extractXml(resultGet, 'CbteFch'),
            impTotal: parseFloat(extractXml(resultGet, 'ImpTotal') || '0'),
            impTotConc: parseFloat(extractXml(resultGet, 'ImpTotConc') || '0'),
            impNeto: parseFloat(extractXml(resultGet, 'ImpNeto') || '0'),
            impOpEx: parseFloat(extractXml(resultGet, 'ImpOpEx') || '0'),
            impIVA: parseFloat(extractXml(resultGet, 'ImpIVA') || '0'),
            impTrib: parseFloat(extractXml(resultGet, 'ImpTrib') || '0'),
            fchServDesde: extractXml(resultGet, 'FchServDesde') || undefined,
            fchServHasta: extractXml(resultGet, 'FchServHasta') || undefined,
            fchVtoPago: extractXml(resultGet, 'FchVtoPago') || undefined,
            monId: extractXml(resultGet, 'MonId') || 'PES',
            monCotiz: parseFloat(extractXml(resultGet, 'MonCotiz') || '1'),
            resultado: extractXml(resultGet, 'Resultado') || 'A',
            codAutorizacion: extractXml(resultGet, 'CodAutorizacion'),
            fchVto,
            ptoVta: parseInt(extractXml(resultGet, 'PtoVta') || '1', 10),
            cbteTipo: parseInt(extractXml(resultGet, 'CbteTipo') || '11', 10),
        },
        errors,
    };
}

export function todayARCA(): string {
    const arMs = Date.now() - 3 * 60 * 60 * 1000;
    const now = new Date(arMs);
    const yyyy = now.getUTCFullYear();
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
}

export function getCertAndKey(): { certPem: string; keyPem: string } | null {
    const certB64 = process.env.ARCA_CERT;
    const keyB64 = process.env.ARCA_PRIVATE_KEY;
    if (!certB64 || !keyB64) return null;
    try {
        const certPem = certB64.includes('BEGIN CERTIFICATE')
            ? certB64
            : Buffer.from(certB64, 'base64').toString('utf8');
        const keyPem = keyB64.includes('BEGIN')
            ? keyB64
            : Buffer.from(keyB64, 'base64').toString('utf8');
        if (!certPem.includes('BEGIN CERTIFICATE') || !keyPem.includes('PRIVATE KEY')) {
            return null;
        }
        return { certPem, keyPem };
    } catch {
        return null;
    }
}
