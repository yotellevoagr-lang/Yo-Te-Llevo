"use client";

import type { CustomLayoutConfig, LayoutCategory, Pension, RoomType } from "@/lib/types";
import type { Cell, Floor, Layout } from "@/lib/layouts";

export const BRAND_COLOR_PRESETS = [
    { name: "Coral Turismo", primaryHex: "#e05580", darkPrimaryHex: "#f4729b" },
    { name: "Océano Atlántico", primaryHex: "#0284c7", darkPrimaryHex: "#38bdf8" },
    { name: "Patagonia Esmeralda", primaryHex: "#059669", darkPrimaryHex: "#34d399" },
    { name: "Atardecer Norteño", primaryHex: "#ea580c", darkPrimaryHex: "#fb923c" },
    { name: "Índigo Ejecutivo", primaryHex: "#4f46e5", darkPrimaryHex: "#818cf8" },
    { name: "Dorado Premium", primaryHex: "#b45309", darkPrimaryHex: "#f59e0b" },
];

export const SUGGESTED_TRAVEL_TAGS = [
    "Playa",
    "Nieve",
    "Escapada",
    "All Inclusive",
    "Aventura",
    "Familiar",
    "Fin de Semana Largo",
    "Egresados",
    "Tercera Edad",
    "Crucero",
    "Internacional",
    "Promo Último Minuto",
];

export const ARGENTINA_PROVINCES = [
    "CABA",
    "Buenos Aires",
    "Córdoba",
    "Santa Fe",
    "Mendoza",
    "Tucumán",
    "Salta",
    "Entre Ríos",
    "Misiones",
    "Neuquén",
    "Río Negro",
    "Chubut",
    "San Juan",
    "San Luis",
    "Corrientes",
    "Chaco",
    "Jujuy",
    "La Pampa",
    "Santa Cruz",
    "Tierra del Fuego",
];

export const PENSION_PRESETS: Array<Omit<Pension, "id">> = [
    {
        name: "Solo Alojamiento",
        code: "SA",
        description: "Estadía sin comidas incluidas.",
        includedMeals: { breakfast: false, lunch: false, dinner: false, snacks: false, drinks: false },
        surchargePerDay: 0,
    },
    {
        name: "Desayuno Continental",
        code: "BB",
        description: "Desayuno diario incluido en el hotel.",
        includedMeals: { breakfast: true, lunch: false, dinner: false, snacks: false, drinks: false },
        surchargePerDay: 0,
    },
    {
        name: "Media Pensión",
        code: "HB",
        description: "Desayuno y cena (sin bebidas).",
        includedMeals: { breakfast: true, lunch: false, dinner: true, snacks: false, drinks: false },
        surchargePerDay: 18000,
    },
    {
        name: "Pensión Completa",
        code: "FB",
        description: "Desayuno, almuerzo y cena incluidos.",
        includedMeals: { breakfast: true, lunch: true, dinner: true, snacks: false, drinks: false },
        surchargePerDay: 32000,
    },
    {
        name: "All Inclusive",
        code: "AI",
        description: "Todas las comidas, meriendas y bebidas libres.",
        includedMeals: { breakfast: true, lunch: true, dinner: true, snacks: true, drinks: true },
        surchargePerDay: 55000,
    },
];

export const ROOM_TYPE_PRESETS: Array<Omit<RoomType, "id">> = [
    { name: "Single Individual", capacity: 1, bedsDescription: "1 cama individual", surchargePercent: 30, category: "standard" },
    { name: "Doble Matrimonial", capacity: 2, bedsDescription: "1 cama matrimonial Queen/King", surchargePercent: 0, category: "standard" },
    { name: "Doble Twin", capacity: 2, bedsDescription: "2 camas individuales", surchargePercent: 0, category: "standard" },
    { name: "Triple", capacity: 3, bedsDescription: "1 matrimonial + 1 individual (o 3 individuales)", surchargePercent: 0, category: "family" },
    { name: "Cuádruple Familiar", capacity: 4, bedsDescription: "1 matrimonial + 2 individuales", surchargePercent: 0, category: "family" },
    { name: "Suite Superior", capacity: 2, bedsDescription: "Cama King + vista panorámica", surchargePercent: 25, category: "suite" },
];

export function buildQuickTransportTemplate(
    category: LayoutCategory,
    presetId: string
): { key: string; config: CustomLayoutConfig } {
    const buildSeatFloor = (
        floorName: string,
        rows: number,
        leftCols: number,
        rightCols: number,
        startNum: number,
        section: "cama" | "semicama" | "vip" = "semicama"
    ): { floor: Floor; nextNum: number; count: number } => {
        const cols = leftCols + 1 + rightCols;
        const gridData: Cell[] = [];
        let seatNo = startNum;
        let count = 0;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < leftCols; c++) {
                gridData.push({ type: "seat", number: seatNo++, section });
                count++;
            }
            gridData.push({ type: "pasillo" });
            for (let c = 0; c < rightCols; c++) {
                gridData.push({ type: "seat", number: seatNo++, section });
                count++;
            }
        }
        return { floor: { name: floorName, grid: { gridData, cols } }, nextNum: seatNo, count };
    };

    if (category === "vehicles") {
        if (presetId === "bus_cama_44") {
            const upper = buildSeatFloor("Piso Superior (Cama)", 10, 2, 1, 1, "cama");
            const lower = buildSeatFloor("Piso Inferior (VIP)", 5, 2, 1, upper.nextNum, "vip");
            const layout: Layout = { floors: { p1: upper.floor, p2: lower.floor } };
            return {
                key: "bus_cama_ejecutivo_45",
                config: { name: "Bus Cama Ejecutivo (45 plazas)", capacity: upper.count + lower.count, layout },
            };
        }
        if (presetId === "minibus_19") {
            const f1 = buildSeatFloor("Salón Único", 6, 2, 1, 1, "semicama");
            return {
                key: "minibus_turistico_18",
                config: { name: "Minibús Turístico (18 plazas)", capacity: f1.count, layout: { floors: { p1: f1.floor } } },
            };
        }
        const upper = buildSeatFloor("Piso Superior (Semicama)", 12, 2, 2, 1, "semicama");
        const lower = buildSeatFloor("Piso Inferior (Cama)", 4, 2, 1, upper.nextNum, "cama");
        return {
            key: "bus_mix_doble_piso_60",
            config: {
                name: "Bus Mix Doble Piso (60 plazas)",
                capacity: upper.count + lower.count,
                layout: { floors: { p1: upper.floor, p2: lower.floor } },
            },
        };
    }

    if (category === "airplanes") {
        if (presetId === "embraer_190") {
            const f1 = buildSeatFloor("Cabina Única (2-2)", 24, 2, 2, 1, "semicama");
            return {
                key: "embraer_190_96",
                config: { name: "Embraer 190 (96 plazas)", capacity: f1.count, layout: { floors: { p1: f1.floor } } },
            };
        }
        const f1 = buildSeatFloor("Cabina Comercial (3-3)", 30, 3, 3, 1, "semicama");
        return {
            key: "boeing_737_180",
            config: { name: "Boeing 737 / A320 (180 plazas)", capacity: f1.count, layout: { floors: { p1: f1.floor } } },
        };
    }

    // Cruises
    const buildDeck = (
        name: string,
        prefix: string,
        rows: number,
        cabinType: "Interior" | "Exterior" | "Balcón" | "Suite",
        cap: number
    ): { floor: Floor; totalCap: number } => {
        const gridData: Cell[] = [];
        let num = 1;
        let totalCap = 0;
        for (let r = 0; r < rows; r++) {
            gridData.push({ type: "cabin", number: `${prefix}${String(num++).padStart(2, "0")}`, cabinType, capacity: cap });
            totalCap += cap;
            gridData.push({ type: "pasillo" });
            gridData.push({ type: "cabin", number: `${prefix}${String(num++).padStart(2, "0")}`, cabinType, capacity: cap });
            totalCap += cap;
        }
        return { floor: { name, grid: { gridData, cols: 3 } }, totalCap };
    };

    if (presetId === "boutique_fluvial") {
        const d1 = buildDeck("Cubierta Principal (Exterior)", "E", 8, "Exterior", 2);
        return {
            key: "crucero_fluvial_boutique",
            config: { name: "Crucero Fluvial Boutique (32 plazas)", capacity: d1.totalCap, layout: { floors: { d1: d1.floor } } },
        };
    }

    const d1 = buildDeck("Cubierta 5 (Interior)", "I", 10, "Interior", 2);
    const d2 = buildDeck("Cubierta 8 (Balcón)", "B", 10, "Balcón", 2);
    return {
        key: "crucero_clasico_2_cubiertas",
        config: {
            name: "Crucero Clásico 2 Cubiertas (80 plazas)",
            capacity: d1.totalCap + d2.totalCap,
            layout: { floors: { d1: d1.floor, d2: d2.floor } },
        },
    };
}

export function countLayoutCapacity(config: CustomLayoutConfig): { floors: number; seats: number; cabins: number } {
    const floorList = Object.values(config.layout?.floors || {});
    let seats = 0;
    let cabins = 0;
    for (const fl of floorList) {
        for (const cell of fl.grid?.gridData || []) {
            if (cell.type === "seat") seats++;
            else if (cell.type === "cabin") cabins++;
        }
    }
    return { floors: floorList.length, seats, cabins };
}
