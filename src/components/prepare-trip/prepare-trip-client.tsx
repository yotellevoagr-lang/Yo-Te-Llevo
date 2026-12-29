"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Luggage,
  Sun,
  Snowflake,
  Waves,
  Building2,
  Globe,
  FileText,
  Bus,
  Plus,
  RotateCcw,
  Trash2,
  Sparkles,
  ArrowRight,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { unlockValiPassportStamp } from "@/lib/vali-passport-utils";

type ClimateKey = "playa" | "nieve" | "termas" | "ciudad" | "internacional";

interface ChecklistItem {
  id: string;
  label: string;
  category: string;
  custom?: boolean;
}

interface StoredChecklistState {
  checked: Record<string, boolean>;
  customItems: ChecklistItem[];
}

const STORAGE_KEY = "ytl_prepare_trip_checklist_v1";

const CLIMATE_OPTIONS: Array<{
  key: ClimateKey;
  label: string;
  subtitle: string;
  icon: typeof Sun;
}> = [
  { key: "playa", label: "Playa / Calor", subtitle: "Costa, Brasil, verano", icon: Sun },
  { key: "nieve", label: "Nieve / Montaña", subtitle: "Bariloche, Calafate, frío", icon: Snowflake },
  { key: "termas", label: "Termas / Relax", subtitle: "Federación, Río Hondo", icon: Waves },
  { key: "ciudad", label: "Ciudad / Escapada", subtitle: "Finde largo, sierras", icon: Building2 },
  { key: "internacional", label: "Internacional", subtitle: "Brasil, Uruguay, Chile, Perú", icon: Globe },
];

const BASE_ITEMS: ChecklistItem[] = [
  { id: "doc-dni", label: "DNI físico vigente (sin vencer ni roto)", category: "Documentación" },
  { id: "doc-voucher", label: "Comprobante / voucher de reserva en el celu", category: "Documentación" },
  { id: "doc-obra", label: "Carnet de obra social o seguro médico", category: "Documentación" },
  { id: "bus-almohada", label: "Almohadilla cervical y mantita liviana", category: "Comodidad en el Bus" },
  { id: "bus-auriculares", label: "Auriculares y pelis/música descargada", category: "Comodidad en el Bus" },
  { id: "bus-agua", label: "Botella de agua reutilizable y snacks", category: "Comodidad en el Bus" },
  { id: "bus-abrigo", label: "Buzo o campera liviana (por el aire del micro)", category: "Comodidad en el Bus" },
  { id: "tech-cargador", label: "Cargador de celular + batería portátil", category: "Tecnología" },
  { id: "tech-adaptador", label: "Zapatilla / adaptador múltiple", category: "Tecnología" },
  { id: "mate-kit", label: "Mate, termo, yerba y bombilla (si viajás con mate)", category: "Mate y Botiquín" },
  { id: "bot-medicacion", label: "Medicación personal + receta si corresponde", category: "Mate y Botiquín" },
  { id: "bot-basico", label: "Analgésico, curitas y repelente/protector", category: "Mate y Botiquín" },
  { id: "ropa-interior", label: "Ropa interior y medias para todos los días + 1 extra", category: "Ropa y Calzado" },
  { id: "ropa-higiene", label: "Kit de higiene (cepillo, pasta, desodorante, jabón)", category: "Ropa y Calzado" },
];

const CLIMATE_EXTRA_ITEMS: Record<ClimateKey, ChecklistItem[]> = {
  playa: [
    { id: "playa-traje", label: "Malla / traje de baño (mejor llevar 2)", category: "Ropa y Calzado" },
    { id: "playa-ojotas", label: "Ojotas, gorra y anteojos de sol", category: "Ropa y Calzado" },
    { id: "playa-solar", label: "Protector solar FPS 50+ y post-solar", category: "Mate y Botiquín" },
    { id: "playa-toallon", label: "Toallón de playa y bolsa impermeable", category: "Ropa y Calzado" },
  ],
  nieve: [
    { id: "nieve-termica", label: "Primera piel térmica (remera y calza)", category: "Ropa y Calzado" },
    { id: "nieve-campera", label: "Campera impermeable / rompe-viento", category: "Ropa y Calzado" },
    { id: "nieve-guantes", label: "Guantes, gorro de lana y bufanda/cuellito", category: "Ropa y Calzado" },
    { id: "nieve-calzado", label: "Borcegos o zapatillas impermeables con buen agarre", category: "Ropa y Calzado" },
    { id: "nieve-labios", label: "Manteca de cacao y protector solar facial", category: "Mate y Botiquín" },
  ],
  termas: [
    { id: "termas-bata", label: "Bata y ojotas antideslizantes para piletas", category: "Ropa y Calzado" },
    { id: "termas-malla", label: "Malla oscura (las aguas termales pueden teñir telas claras)", category: "Ropa y Calzado" },
    { id: "termas-toallon", label: "Toallón grande y bolsa para ropa húmeda", category: "Ropa y Calzado" },
  ],
  ciudad: [
    { id: "ciu-zapas", label: "Zapatillas muy cómodas para caminar", category: "Ropa y Calzado" },
    { id: "ciu-mochila", label: "Mochila chica de día para excursiones", category: "Comodidad en el Bus" },
    { id: "ciu-piloto", label: "Paraguas plegable o piloto liviano", category: "Ropa y Calzado" },
  ],
  internacional: [
    { id: "int-doc", label: "DNI vigente (Mercosur) o Pasaporte vigente", category: "Documentación" },
    { id: "int-menores", label: "Autorización de viaje certificada (si viajan menores)", category: "Documentación" },
    { id: "int-asistencia", label: "Asistencia al viajero / seguro internacional", category: "Documentación" },
    { id: "int-adaptador", label: "Adaptador de enchufe internacional", category: "Tecnología" },
    { id: "int-dinero", label: "Tarjeta habilitada para exterior + efectivo local", category: "Documentación" },
  ],
};

const FAQ_SECTIONS = [
  {
    id: "docs",
    icon: FileText,
    title: "Documentación obligatoria y menores de edad",
    points: [
      "Mayores de 18 años: DNI físico tarjeta vigente (no se acepta DNI en el celular para cruces fronterizos).",
      "Viajes nacionales con menores: DNI del menor + Partida de nacimiento o Libreta de familia para acreditar vínculo.",
      "Viajes internacionales con menores (Brasil, Uruguay, Chile): si viaja con uno solo de los padres o con terceros, se requiere autorización ante escribano público legalizada (o juzgado de paz / Migraciones).",
      "Recordá que el DNI debe estar en buen estado y ser el último ejemplar emitido.",
    ],
  },
  {
    id: "luggage",
    icon: Luggage,
    title: "Equipaje permitido en el micro",
    points: [
      "Equipaje de bodega: 1 valija mediana/grande (aprox. 20 kg) por pasajero, correctamente identificada con nombre y teléfono.",
      "Equipaje de mano: 1 mochila o bolso chico para llevar arriba en el portaequipajes con tus objetos de valor, DNI, medicación y cargadores.",
      "Llevá siempre dinero, electrónica y documentación en tu bolso de mano (nunca en la bodega).",
      "Tip práctico: armá una mudita de ropa extra arriba por si hacés escala o llegás antes del check-in del hotel.",
    ],
  },
  {
    id: "bus",
    icon: Bus,
    title: "Consejos para disfrutar el viaje en bus",
    points: [
      "Llegá a la terminal / parada entre 20 y 30 minutos antes del horario de salida.",
      "El aire acondicionado del micro suele estar fresco de noche: llevá buzo, medias abrigadas o una manta liviana.",
      "Aprovechá las paradas para estirar las piernas, hidratarte y recargar agua caliente para el mate.",
      "Si sos sensible al mareo, avisá al coordinador y evitá comidas muy pesadas justo antes de salir.",
    ],
  },
];

function inferClimateFromDest(dest: string | null, explicit: string | null): ClimateKey {
  if (explicit && ["playa", "nieve", "termas", "ciudad", "internacional"].includes(explicit)) {
    return explicit as ClimateKey;
  }
  const norm = String(dest || "").toLowerCase();
  if (/brasil|camboriu|florianopolis|floripa|rio|buzios|uruguay|chile|peru|cusco/.test(norm)) {
    return "internacional";
  }
  if (/bariloche|ushuaia|calafate|nieve|patagonia|san martin|esquel/.test(norm)) {
    return "nieve";
  }
  if (/terma|federacion|rio hondo|colon/.test(norm)) {
    return "termas";
  }
  if (/mar del plata|gesell|pinamar|grutas|playa|costa/.test(norm)) {
    return "playa";
  }
  return "ciudad";
}

export function PrepareTripClient() {
  const searchParams = useSearchParams();
  const destParam = searchParams.get("dest");
  const climateParam = searchParams.get("climate");

  const [climate, setClimate] = useState<ClimateKey>(() =>
    inferClimateFromDest(destParam, climateParam)
  );
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [customItems, setCustomItems] = useState<ChecklistItem[]>([]);
  const [newItemLabel, setNewItemLabel] = useState("");
  const [openFaq, setOpenFaq] = useState<string>("docs");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setClimate(inferClimateFromDest(destParam, climateParam));
  }, [destParam, climateParam]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredChecklistState>;
        if (parsed.checked && typeof parsed.checked === "object") setChecked(parsed.checked);
        if (Array.isArray(parsed.customItems)) setCustomItems(parsed.customItems);
      }
    } catch {
      // ignore corrupt storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ checked, customItems }));
    } catch {
      // ignore quota errors
    }
  }, [checked, customItems, hydrated]);

  const allItems = useMemo(() => {
    return [...BASE_ITEMS, ...(CLIMATE_EXTRA_ITEMS[climate] || []), ...customItems];
  }, [climate, customItems]);

  const groupedItems = useMemo(() => {
    const groups = new Map<string, ChecklistItem[]>();
    for (const item of allItems) {
      const list = groups.get(item.category) || [];
      list.push(item);
      groups.set(item.category, list);
    }
    return Array.from(groups.entries());
  }, [allItems]);

  const completedCount = useMemo(
    () => allItems.filter((item) => checked[item.id]).length,
    [allItems, checked]
  );
  const progressPct = allItems.length > 0 ? Math.round((completedCount / allItems.length) * 100) : 0;

  const toggleItem = (id: string) => {
    setChecked((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!prev[id]) {
        unlockValiPassportStamp("packing-pro");
      }
      return next;
    });
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newItemLabel.trim();
    if (!label) return;
    const item: ChecklistItem = {
      id: `custom-${Date.now()}`,
      label,
      category: "Mis Agregados",
      custom: true,
    };
    setCustomItems((prev) => [...prev, item]);
    setNewItemLabel("");
  };

  const removeCustomItem = (id: string) => {
    setCustomItems((prev) => prev.filter((i) => i.id !== id));
    setChecked((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const resetChecklist = () => {
    setChecked({});
  };

  return (
    <div className="container max-w-5xl px-4 md:px-6 py-10 md:py-14 space-y-8">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
          <Sparkles className="w-3.5 h-3.5" />
          Centro interactivo del viajero
        </span>
        <h1 className="text-3xl sm:text-4xl font-headline font-bold tracking-tight text-foreground">
          Prepará tu Viaje
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
          {destParam
            ? `Checklist personalizada para tu salida a ${destParam}. Todo se guarda automáticamente en tu navegador.`
            : "Elegí el tipo de destino, tildá tu valija y revisá la documentación y consejos clave antes de subir al micro."}
        </p>
      </div>

      {/* Climate Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {CLIMATE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = climate === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setClimate(opt.key)}
              className={cn(
                "flex flex-col items-start gap-1.5 p-3.5 rounded-2xl border text-left transition-all",
                active
                  ? "border-primary bg-primary/10 text-foreground shadow-sm"
                  : "border-border/70 bg-card hover:border-primary/40 hover:bg-muted/40 text-muted-foreground"
              )}
            >
              <Icon className={cn("w-5 h-5", active ? "text-primary" : "text-muted-foreground")} />
              <span className="text-xs sm:text-sm font-semibold text-foreground leading-tight">
                {opt.label}
              </span>
              <span className="text-[11px] text-muted-foreground leading-tight">
                {opt.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {/* Progress Bar + Add Custom Item */}
      <Card className="border-border/75 rounded-2xl overflow-hidden">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Luggage className="w-5 h-5 text-primary" />
              Tu valija: {completedCount} de {allItems.length} listos
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {progressPct === 100
                ? "¡Todo listo! Solo falta disfrutar el viaje."
                : "Se guarda automáticamente en este dispositivo."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold tabular-nums text-primary">{progressPct}%</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetChecklist}
              className="text-xs gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Destildar todo
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                progressPct === 100 ? "bg-emerald-500" : "bg-primary"
              )}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <form onSubmit={handleAddCustomItem} className="flex gap-2">
            <Input
              value={newItemLabel}
              onChange={(e) => setNewItemLabel(e.target.value)}
              placeholder="Agregar ítem propio (ej. cámara de fotos, almohada extra...)"
              className="rounded-xl"
              maxLength={80}
            />
            <Button type="submit" size="sm" className="rounded-xl px-4 gap-1.5 shrink-0">
              <Plus className="w-4 h-4" />
              Agregar
            </Button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
            {groupedItems.map(([category, items]) => (
              <div key={category} className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1">
                  {category}
                </h3>
                <div className="space-y-1.5">
                  {items.map((item) => {
                    const isDone = Boolean(checked[item.id]);
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors",
                          isDone
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-border/60 bg-background hover:bg-muted/40"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleItem(item.id)}
                          className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                        >
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-muted-foreground shrink-0" />
                          )}
                          <span
                            className={cn(
                              "text-xs sm:text-sm leading-snug",
                              isDone ? "line-through text-muted-foreground" : "text-foreground"
                            )}
                          >
                            {item.label}
                          </span>
                        </button>
                        {item.custom && (
                          <button
                            type="button"
                            onClick={() => removeCustomItem(item.id)}
                            aria-label="Eliminar ítem"
                            className="p-1 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Essential Info Accordions */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground px-1">
          <ShieldCheck className="w-4 h-4 text-primary" />
          Información útil antes de salir
        </div>
        {FAQ_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          const isOpen = openFaq === sec.id;
          return (
            <Card key={sec.id} className="border-border/75 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(isOpen ? "" : sec.id)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/30 transition-colors"
              >
                <span className="flex items-center gap-3 font-semibold text-sm sm:text-base text-foreground">
                  <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  {sec.title}
                </span>
                <ChevronDown
                  className={cn(
                    "w-4 h-4 text-muted-foreground transition-transform shrink-0",
                    isOpen && "rotate-180"
                  )}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-5 pt-1 border-t border-border/50">
                  <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5 leading-relaxed">
                    {sec.points.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* CTA */}
      <div className="rounded-2xl border border-border/75 bg-card p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-headline font-bold text-foreground">
            ¿Todavía no reservaste tu lugar?
          </h2>
          <p className="text-sm text-muted-foreground">
            Mirá todas las salidas grupales disponibles con plan de ahorro semanal y cuotas.
          </p>
        </div>
        <Button asChild className="rounded-xl gap-2 shrink-0">
          <Link href="/tours">
            Ver viajes disponibles
            <ArrowRight className="w-4 h-4" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
