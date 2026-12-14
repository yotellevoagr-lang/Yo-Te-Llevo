'use server';
/**
 * @fileOverview Server action using @google/genai (gemini-4-hydrogen) to extract reservation
 * and passenger details from WhatsApp / unstructured text messages.
 */

import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

export interface ReservationFromTextInput {
  text: string;
}

export interface AdditionalPassengerOutput {
  fullName: string;
  dni: string;
  dob?: string;
  phone?: string;
}

export interface ProcessedReservationOutput {
  passenger: {
    fullName: string;
    dni: string;
    phone?: string;
    dob?: string;
    email?: string;
    city?: string;
  };
  additionalPassengers?: AdditionalPassengerOutput[];
  reservation: {
    paxCount: number;
    finalPrice?: number;
    boardingPointName?: string;
    observations?: string;
  };
  confidence: 'high' | 'medium' | 'low';
  missingFields?: string[];
}

const RESERVATION_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    passenger: {
      type: Type.OBJECT,
      properties: {
        fullName: { type: Type.STRING, description: 'Nombre completo del pasajero principal.' },
        dni: { type: Type.STRING, description: 'DNI argentino solo números.' },
        phone: { type: Type.STRING, description: 'Teléfono de contacto si figura.' },
        dob: { type: Type.STRING, description: 'Fecha de nacimiento YYYY-MM-DD si figura.' },
        email: { type: Type.STRING, description: 'Email si figura.' },
        city: { type: Type.STRING, description: 'Localidad/ciudad si figura.' },
      },
      required: ['fullName', 'dni'],
    },
    additionalPassengers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          fullName: { type: Type.STRING },
          dni: { type: Type.STRING },
          dob: { type: Type.STRING },
          phone: { type: Type.STRING },
        },
        required: ['fullName', 'dni'],
      },
    },
    reservation: {
      type: Type.OBJECT,
      properties: {
        paxCount: { type: Type.INTEGER, description: 'Cantidad total de pasajeros incluyendo al titular.' },
        finalPrice: { type: Type.NUMBER, description: 'Precio total si se menciona.' },
        boardingPointName: { type: Type.STRING, description: 'Punto de embarque o subida mencionado.' },
        observations: { type: Type.STRING, description: 'Notas, pedidos especiales o restricciones.' },
      },
      required: ['paxCount'],
    },
    confidence: {
      type: Type.STRING,
      description: 'Nivel de confianza: high, medium o low.',
    },
    missingFields: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Campos importantes que faltan (ej: DNI, Teléfono, Fecha de nacimiento).',
    },
  },
  required: ['passenger', 'reservation', 'confidence'],
};

export async function processReservationText(
  input: ReservationFromTextInput
): Promise<ProcessedReservationOutput> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('Falta configurar GEMINI_API_KEY en el servidor (Settings > Secrets).');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analizá el siguiente texto de WhatsApp o mensaje de reserva para la agencia argentina "YO TE LLEVO" y extraé los datos estructurados.\n\n### TEXTO ###\n${input.text}\n#############`,
    config: {
      systemInstruction:
        'Sos un asistente experto en carga de reservas para una agencia de viajes argentina. Interpretá mensajes informales, abreviaturas y errores tipográficos. Limpiá todos los DNI dejando solo dígitos. Convertí fechas de nacimiento a formato YYYY-MM-DD. El paxCount incluye al pasajero principal y acompañantes (mínimo 1). Devolvé confidence como "high", "medium" o "low".',
      responseMimeType: 'application/json',
      responseSchema: RESERVATION_EXTRACTION_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new Error('El modelo no devolvió datos válidos. Revisá el texto ingresado.');
  }

  const parsed = JSON.parse(rawText) as ProcessedReservationOutput;
  const confidence: 'high' | 'medium' | 'low' =
    parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
      ? parsed.confidence
      : 'medium';

  return {
    passenger: {
      fullName: (parsed.passenger?.fullName || '').trim(),
      dni: (parsed.passenger?.dni || '').replace(/\D/g, ''),
      phone: parsed.passenger?.phone?.trim() || undefined,
      dob: parsed.passenger?.dob?.trim() || undefined,
      email: parsed.passenger?.email?.trim() || undefined,
      city: parsed.passenger?.city?.trim() || undefined,
    },
    additionalPassengers: Array.isArray(parsed.additionalPassengers)
      ? parsed.additionalPassengers.map((p) => ({
          fullName: (p.fullName || '').trim(),
          dni: (p.dni || '').replace(/\D/g, ''),
          dob: p.dob?.trim() || undefined,
          phone: p.phone?.trim() || undefined,
        }))
      : undefined,
    reservation: {
      paxCount: Math.max(1, Number(parsed.reservation?.paxCount) || 1),
      finalPrice:
        typeof parsed.reservation?.finalPrice === 'number'
          ? parsed.reservation.finalPrice
          : undefined,
      boardingPointName: parsed.reservation?.boardingPointName?.trim() || undefined,
      observations: parsed.reservation?.observations?.trim() || undefined,
    },
    confidence,
    missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields : [],
  };
}
