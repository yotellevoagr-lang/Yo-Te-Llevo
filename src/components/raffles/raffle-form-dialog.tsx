"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import type {
  Benefit,
  Raffle,
  RaffleEntryMethod,
  RaffleLoyaltyTierRequirement,
  RafflePrizeCategory,
  RaffleSecretCodeRule,
  RaffleStatus,
  Tour,
} from "@/lib/types";
import {
  RAFFLE_ACCENT_PRESETS,
  RAFFLE_LOYALTY_TIER_META,
  RAFFLE_METHOD_DESCRIPTIONS,
  RAFFLE_METHOD_LABELS,
  RAFFLE_PRIZE_CATEGORY_LABELS,
} from "@/lib/raffle-utils";
import { createRaffle, updateRaffle } from "@/lib/raffle-services";
import { uploadFileToStorage } from "@/lib/storage-service";
import { RafflePrizeVisual } from "./raffle-prize-visual";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface RaffleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRaffle: Raffle | null;
  tours: Tour[];
  benefits: Benefit[];
  adminId: string;
  onSaved: () => Promise<void> | void;
}

const METHOD_GROUPS: Array<{
  title: string;
  methods: RaffleEntryMethod[];
}> = [
  {
    title: "Por viajes, pagos y fidelidad (validación automática)",
    methods: ["points", "trip_holder", "paid_reservation", "min_spend", "loyalty_tier"],
  },
  {
    title: "Interactivos instantáneos",
    methods: ["free", "trivia_question", "code", "birthday_month"],
  },
  {
    title: "Referidos, redes y reglas libres (validación del equipo)",
    methods: ["invite_friend", "referral_mission", "custom_method"],
  },
];

function toDateInputValue(d?: Date | string): string {
  if (!d) return "";
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function RaffleFormDialog({
  open,
  onOpenChange,
  editingRaffle,
  tours,
  benefits,
  adminId,
  onSaved,
}: RaffleFormDialogProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");
  const [prizeCategory, setPrizeCategory] = useState<RafflePrizeCategory>("trip");
  const [prizeName, setPrizeName] = useState("");
  const [prizeValueLabel, setPrizeValueLabel] = useState("");
  const [prizeImageUrl, setPrizeImageUrl] = useState("");
  const [linkedTripId, setLinkedTripId] = useState("");
  const [linkedBenefitId, setLinkedBenefitId] = useState("");
  const [accentColor, setAccentColor] = useState("#E95289");
  const [featured, setFeatured] = useState(true);
  const [status, setStatus] = useState<RaffleStatus>("active");

  const [allowedMethods, setAllowedMethods] = useState<RaffleEntryMethod[]>(["points", "free"]);
  const [pointsPerTicket, setPointsPerTicket] = useState(100);
  const [freeTicketsPerUser, setFreeTicketsPerUser] = useState(1);

  const [tripHolderMinTrips, setTripHolderMinTrips] = useState(1);
  const [tripHolderRequiredTripId, setTripHolderRequiredTripId] = useState("");
  const [tripHolderTicketsGranted, setTripHolderTicketsGranted] = useState(2);

  const [paidReservationMinCount, setPaidReservationMinCount] = useState(1);
  const [paidReservationTicketsGranted, setPaidReservationTicketsGranted] = useState(2);

  const [minSpendAmount, setMinSpendAmount] = useState(250000);
  const [minSpendTicketsGranted, setMinSpendTicketsGranted] = useState(3);

  const [requiredLoyaltyTier, setRequiredLoyaltyTier] =
    useState<RaffleLoyaltyTierRequirement>("viajero");
  const [loyaltyTierTicketsGranted, setLoyaltyTierTicketsGranted] = useState(3);

  const [triviaQuestion, setTriviaQuestion] = useState(
    "¿Cuál es el nombre de nuestra agencia de viajes?"
  );
  const [triviaAnswersCsv, setTriviaAnswersCsv] = useState("Yo Te Llevo, Yotellevo");
  const [triviaHint, setTriviaHint] = useState("Lo ves en el logo de arriba");
  const [triviaTicketsGranted, setTriviaTicketsGranted] = useState(1);

  const [birthdayTicketsGranted, setBirthdayTicketsGranted] = useState(2);

  const [inviteFriendTicketsGranted, setInviteFriendTicketsGranted] = useState(2);
  const [inviteFriendMaxPerUser, setInviteFriendMaxPerUser] = useState(3);

  const [secretCodes, setSecretCodes] = useState<RaffleSecretCodeRule[]>([
    { code: "YOTELLEVO", ticketsGranted: 2, description: "Código promocional" },
  ]);

  const [missionTitle, setMissionTitle] = useState("Compartí en historias");
  const [missionInstructions, setMissionInstructions] = useState(
    "Compartí nuestra publicación en Instagram o estado de WhatsApp y escribí tu usuario o comprobante."
  );
  const [missionTicketsGranted, setMissionTicketsGranted] = useState(2);

  const [customMethodTitle, setCustomMethodTitle] = useState("Dejá tu reseña en Google");
  const [customMethodInstructions, setCustomMethodInstructions] = useState(
    "Dejá una opinión sobre tu experiencia viajando con nosotros e indicá el nombre con el que comentaste."
  );
  const [customMethodInputPlaceholder, setCustomMethodInputPlaceholder] = useState(
    "Ej. Nombre en Google o comprobante..."
  );
  const [customMethodTicketsGranted, setCustomMethodTicketsGranted] = useState(2);

  const [maxTicketsPerUser, setMaxTicketsPerUser] = useState(15);
  const [maxTotalTickets, setMaxTotalTickets] = useState(0);
  const [winnersCount, setWinnersCount] = useState(1);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [drawScheduledAt, setDrawScheduledAt] = useState("");
  const [terms, setTerms] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editingRaffle) {
      setTitle(editingRaffle.title);
      setSubtitle(editingRaffle.subtitle || "");
      setDescription(editingRaffle.description);
      setPrizeCategory(editingRaffle.prizeCategory);
      setPrizeName(editingRaffle.prizeName);
      setPrizeValueLabel(editingRaffle.prizeValueLabel || "");
      setPrizeImageUrl(editingRaffle.prizeImageUrl || "");
      setLinkedTripId(editingRaffle.linkedTripId || "");
      setLinkedBenefitId(editingRaffle.linkedBenefitId || "");
      setAccentColor(editingRaffle.accentColor || "#E95289");
      setFeatured(Boolean(editingRaffle.featured));
      setStatus(editingRaffle.status);
      setAllowedMethods(
        editingRaffle.allowedMethods.length > 0 ? editingRaffle.allowedMethods : ["points"]
      );
      setPointsPerTicket(editingRaffle.pointsPerTicket || 100);
      setFreeTicketsPerUser(editingRaffle.freeTicketsPerUser || 1);
      setTripHolderMinTrips(editingRaffle.tripHolderMinTrips || 1);
      setTripHolderRequiredTripId(editingRaffle.tripHolderRequiredTripId || "");
      setTripHolderTicketsGranted(editingRaffle.tripHolderTicketsGranted || 2);
      setPaidReservationMinCount(editingRaffle.paidReservationMinCount || 1);
      setPaidReservationTicketsGranted(editingRaffle.paidReservationTicketsGranted || 2);
      setMinSpendAmount(editingRaffle.minSpendAmount || 250000);
      setMinSpendTicketsGranted(editingRaffle.minSpendTicketsGranted || 3);
      setRequiredLoyaltyTier(editingRaffle.requiredLoyaltyTier || "viajero");
      setLoyaltyTierTicketsGranted(editingRaffle.loyaltyTierTicketsGranted || 3);
      setTriviaQuestion(editingRaffle.triviaQuestion || "");
      setTriviaAnswersCsv((editingRaffle.triviaAcceptedAnswers || []).join(", "));
      setTriviaHint(editingRaffle.triviaHint || "");
      setTriviaTicketsGranted(editingRaffle.triviaTicketsGranted || 1);
      setBirthdayTicketsGranted(editingRaffle.birthdayTicketsGranted || 2);
      setInviteFriendTicketsGranted(editingRaffle.inviteFriendTicketsGranted || 2);
      setInviteFriendMaxPerUser(editingRaffle.inviteFriendMaxPerUser || 3);
      setSecretCodes(
        editingRaffle.secretCodes.length > 0
          ? editingRaffle.secretCodes
          : [{ code: "YOTELLEVO", ticketsGranted: 2, description: "" }]
      );
      setMissionTitle(editingRaffle.missionTitle || "Compartí en historias");
      setMissionInstructions(editingRaffle.missionInstructions || "");
      setMissionTicketsGranted(editingRaffle.missionTicketsGranted || 2);
      setCustomMethodTitle(editingRaffle.customMethodTitle || "Dejá tu reseña en Google");
      setCustomMethodInstructions(editingRaffle.customMethodInstructions || "");
      setCustomMethodInputPlaceholder(
        editingRaffle.customMethodInputPlaceholder || "Ej. Comprobante o referencia..."
      );
      setCustomMethodTicketsGranted(editingRaffle.customMethodTicketsGranted || 2);
      setMaxTicketsPerUser(editingRaffle.maxTicketsPerUser || 0);
      setMaxTotalTickets(editingRaffle.maxTotalTickets || 0);
      setWinnersCount(editingRaffle.winnersCount || 1);
      setStartsAt(toDateInputValue(editingRaffle.startsAt));
      setEndsAt(toDateInputValue(editingRaffle.endsAt));
      setDrawScheduledAt(toDateInputValue(editingRaffle.drawScheduledAt));
      setTerms(editingRaffle.terms || "");
    } else {
      const today = new Date();
      const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
      setTitle("");
      setSubtitle("");
      setDescription("");
      setPrizeCategory("trip");
      setPrizeName("");
      setPrizeValueLabel("");
      setPrizeImageUrl("");
      setLinkedTripId("");
      setLinkedBenefitId("");
      setAccentColor("#E95289");
      setFeatured(true);
      setStatus("active");
      setAllowedMethods(["points", "free"]);
      setPointsPerTicket(100);
      setFreeTicketsPerUser(1);
      setTripHolderMinTrips(1);
      setTripHolderRequiredTripId("");
      setTripHolderTicketsGranted(2);
      setPaidReservationMinCount(1);
      setPaidReservationTicketsGranted(2);
      setMinSpendAmount(250000);
      setMinSpendTicketsGranted(3);
      setRequiredLoyaltyTier("viajero");
      setLoyaltyTierTicketsGranted(3);
      setTriviaQuestion("¿Cuál es el nombre de nuestra agencia de viajes?");
      setTriviaAnswersCsv("Yo Te Llevo, Yotellevo");
      setTriviaHint("Lo ves en la parte superior del sitio");
      setTriviaTicketsGranted(1);
      setBirthdayTicketsGranted(2);
      setInviteFriendTicketsGranted(2);
      setInviteFriendMaxPerUser(3);
      setSecretCodes([{ code: "VIAJERO2026", ticketsGranted: 2, description: "Código VIP" }]);
      setMissionTitle("Compartí en historias");
      setMissionInstructions(
        "Compartí nuestro sorteo en tus redes o WhatsApp e indicá tu usuario para validar tus chances."
      );
      setMissionTicketsGranted(2);
      setCustomMethodTitle("Dejá tu reseña en Google");
      setCustomMethodInstructions(
        "Dejá una opinión sobre tu experiencia viajando con nosotros e indicá tu nombre de perfil."
      );
      setCustomMethodInputPlaceholder("Ej. Nombre de tu cuenta o comprobante...");
      setCustomMethodTicketsGranted(2);
      setMaxTicketsPerUser(15);
      setMaxTotalTickets(0);
      setWinnersCount(1);
      setStartsAt(toDateInputValue(today));
      setEndsAt(toDateInputValue(in30Days));
      setDrawScheduledAt(toDateInputValue(in30Days));
      setTerms(
        "Sorteo válido para pasajeros registrados. El ganador se anunciará públicamente con bolilla única y código de verificación."
      );
    }
  }, [open, editingRaffle]);

  const toggleMethod = (method: RaffleEntryMethod) => {
    setAllowedMethods((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  };

  const handleLinkTrip = (tripId: string) => {
    const cleanId = tripId === "__none__" ? "" : tripId;
    setLinkedTripId(cleanId);
    const found = tours.find((t) => t.id === cleanId);
    if (found) {
      if (!prizeName.trim()) setPrizeName(`Viaje a ${found.destination}`);
      if (!prizeImageUrl && found.backgroundImage) setPrizeImageUrl(found.backgroundImage);
    }
  };

  const handleLinkBenefit = (benefitId: string) => {
    const cleanId = benefitId === "__none__" ? "" : benefitId;
    setLinkedBenefitId(cleanId);
    const found = benefits.find((b) => b.id === cleanId);
    if (found && !prizeName.trim()) {
      setPrizeName(found.title);
    }
  };

  const handleUploadPrizeImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await uploadFileToStorage(file, "raffles");
      setPrizeImageUrl(url);
      toast({ title: "Imagen cargada", description: "La foto del premio ya está lista." });
    } catch (error) {
      console.error("Error uploading raffle prize image:", error);
      toast({
        title: "Error al subir imagen",
        description: "No se pudo subir la foto del premio.",
        variant: "destructive",
      });
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    if (!title.trim() || !prizeName.trim()) {
      toast({
        title: "Campos requeridos",
        description: "Completá al menos el título del sorteo y el nombre del premio.",
        variant: "destructive",
      });
      return;
    }
    if (allowedMethods.length === 0) {
      toast({
        title: "Elegí al menos una forma de participar",
        description: "Activá al menos un método para que tus clientes puedan sumar bolillas.",
        variant: "destructive",
      });
      return;
    }

    const parsedTriviaAnswers = triviaAnswersCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (allowedMethods.includes("trivia_question")) {
      if (!triviaQuestion.trim() || parsedTriviaAnswers.length === 0) {
        toast({
          title: "Completá la trivia",
          description: "Ingresá la pregunta y al menos una respuesta correcta aceptada.",
          variant: "destructive",
        });
        return;
      }
    }

    const startDate = startsAt ? new Date(`${startsAt}T00:00:00`) : new Date();
    const endDate = endsAt ? new Date(`${endsAt}T23:59:59`) : new Date(Date.now() + 86400000 * 30);
    if (endDate < startDate) {
      toast({
        title: "Fechas inválidas",
        description: "La fecha de cierre debe ser posterior a la fecha de inicio.",
        variant: "destructive",
      });
      return;
    }

    const linkedTrip = tours.find((t) => t.id === linkedTripId);
    const linkedBenefit = benefits.find((b) => b.id === linkedBenefitId);

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        subtitle: subtitle.trim(),
        description: description.trim(),
        prizeCategory,
        prizeName: prizeName.trim(),
        prizeValueLabel: prizeValueLabel.trim(),
        prizeImageUrl: prizeImageUrl.trim(),
        linkedTripId: linkedTripId || undefined,
        linkedTripDestination: linkedTrip?.destination || undefined,
        linkedBenefitId: linkedBenefitId || undefined,
        linkedBenefitCode: linkedBenefit?.code || undefined,
        accentColor,
        featured,
        allowedMethods,
        pointsPerTicket: Math.max(1, Number(pointsPerTicket) || 100),
        freeTicketsPerUser: Math.max(1, Number(freeTicketsPerUser) || 1),
        tripHolderMinTrips: Math.max(1, Number(tripHolderMinTrips) || 1),
        tripHolderRequiredTripId: tripHolderRequiredTripId || undefined,
        tripHolderTicketsGranted: Math.max(1, Number(tripHolderTicketsGranted) || 1),
        paidReservationMinCount: Math.max(1, Number(paidReservationMinCount) || 1),
        paidReservationTicketsGranted: Math.max(1, Number(paidReservationTicketsGranted) || 1),
        minSpendAmount: Math.max(1000, Number(minSpendAmount) || 200000),
        minSpendTicketsGranted: Math.max(1, Number(minSpendTicketsGranted) || 1),
        requiredLoyaltyTier,
        loyaltyTierTicketsGranted: Math.max(1, Number(loyaltyTierTicketsGranted) || 1),
        triviaQuestion: triviaQuestion.trim(),
        triviaAcceptedAnswers: parsedTriviaAnswers,
        triviaHint: triviaHint.trim(),
        triviaTicketsGranted: Math.max(1, Number(triviaTicketsGranted) || 1),
        birthdayTicketsGranted: Math.max(1, Number(birthdayTicketsGranted) || 1),
        inviteFriendTicketsGranted: Math.max(1, Number(inviteFriendTicketsGranted) || 1),
        inviteFriendMaxPerUser: Math.max(1, Number(inviteFriendMaxPerUser) || 3),
        secretCodes: allowedMethods.includes("code") ? secretCodes : [],
        missionTitle: missionTitle.trim(),
        missionInstructions: missionInstructions.trim(),
        missionTicketsGranted: Math.max(1, Number(missionTicketsGranted) || 1),
        customMethodTitle: customMethodTitle.trim(),
        customMethodInstructions: customMethodInstructions.trim(),
        customMethodInputPlaceholder: customMethodInputPlaceholder.trim(),
        customMethodTicketsGranted: Math.max(1, Number(customMethodTicketsGranted) || 1),
        maxTicketsPerUser: Math.max(0, Number(maxTicketsPerUser) || 0),
        maxTotalTickets: Math.max(0, Number(maxTotalTickets) || 0),
        winnersCount: Math.max(1, Number(winnersCount) || 1),
        startsAt: startDate,
        endsAt: endDate,
        drawScheduledAt: drawScheduledAt ? new Date(`${drawScheduledAt}T20:00:00`) : endDate,
        terms: terms.trim(),
        status,
        createdBy: adminId,
      };

      if (editingRaffle) {
        await updateRaffle(editingRaffle.id, payload);
        toast({ title: "Sorteo actualizado", description: "Los cambios se guardaron correctamente." });
      } else {
        await createRaffle(payload);
        toast({ title: "Sorteo creado", description: "Ya podés recibir participantes." });
      }
      await onSaved();
      onOpenChange(false);
    } catch (error) {
      console.error("Error saving raffle:", error);
      toast({
        title: "Error al guardar sorteo",
        description: "Intentá nuevamente en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingRaffle ? "Editar sorteo" : "Crear nuevo sorteo único"}
          </DialogTitle>
          <DialogDescription>
            Definí el premio y activá todas las maneras por las que tus clientes pueden sumar bolillas en la tómbola.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-2">
          <RafflePrizeVisual
            imageUrl={prizeImageUrl}
            prizeName={prizeName || title || "Vista previa del premio"}
            category={prizeCategory}
            accentColor={accentColor}
            valueLabel={prizeValueLabel}
            compact
          />

          {/* 1. Premio & Detalles */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground border-b border-border pb-1.5">
              1. Premio y presentación
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="raffle-title">Título del sorteo *</Label>
                <Input
                  id="raffle-title"
                  placeholder="Ej. Gran Sorteo Invierno 2026"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-category">Tipo de premio *</Label>
                <Select
                  value={prizeCategory}
                  onValueChange={(v) => setPrizeCategory(v as RafflePrizeCategory)}
                >
                  <SelectTrigger id="raffle-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(RAFFLE_PRIZE_CATEGORY_LABELS) as RafflePrizeCategory[]).map(
                      (cat) => (
                        <SelectItem key={cat} value={cat}>
                          {RAFFLE_PRIZE_CATEGORY_LABELS[cat]}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="raffle-prize-name">¿Qué se sortea? *</Label>
                <Input
                  id="raffle-prize-name"
                  placeholder="Ej. Viaje para 2 a Bariloche / Smart TV 55'' / Cafetera Espresso"
                  value={prizeName}
                  onChange={(e) => setPrizeName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-prize-value">Valor estimado (opcional)</Label>
                <Input
                  id="raffle-prize-value"
                  placeholder="Ej. $850.000 ARS"
                  value={prizeValueLabel}
                  onChange={(e) => setPrizeValueLabel(e.target.value)}
                />
              </div>
            </div>

            {prizeCategory === "trip" && tours.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="raffle-linked-trip">Vincular con un viaje cargado (opcional)</Label>
                <Select value={linkedTripId || "__none__"} onValueChange={handleLinkTrip}>
                  <SelectTrigger id="raffle-linked-trip">
                    <SelectValue placeholder="Elegir viaje..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin vincular a una salida puntual</SelectItem>
                    {tours.map((tour) => (
                      <SelectItem key={tour.id} value={tour.id}>
                        {tour.destination}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {prizeCategory === "benefit" && benefits.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="raffle-linked-benefit">Vincular con un beneficio existente (opcional)</Label>
                <Select value={linkedBenefitId || "__none__"} onValueChange={handleLinkBenefit}>
                  <SelectTrigger id="raffle-linked-benefit">
                    <SelectValue placeholder="Elegir beneficio..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sin vincular</SelectItem>
                    {benefits.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.title} ({b.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="raffle-image-url">Foto del premio (subir o URL)</Label>
                <div className="flex gap-2">
                  <Input
                    id="raffle-image-url"
                    placeholder="https://..."
                    value={prizeImageUrl}
                    onChange={(e) => setPrizeImageUrl(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0 relative"
                    disabled={uploadingImage}
                    aria-label="Subir foto del premio"
                  >
                    {uploadingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadPrizeImage}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      aria-label="Seleccionar foto del premio"
                    />
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Color de acento</Label>
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  {RAFFLE_ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      aria-label={`Color ${preset.label}`}
                      onClick={() => setAccentColor(preset.hex)}
                      className={cn(
                        "h-7 w-7 rounded-full border-2 transition-transform",
                        accentColor === preset.hex
                          ? "border-foreground scale-110"
                          : "border-transparent"
                      )}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="raffle-description">Descripción</Label>
              <Textarea
                id="raffle-description"
                rows={2}
                placeholder="Contá detalles del premio, qué incluye, fecha estimada de entrega..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          {/* 2. Formas de Participar (12 métodos) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-1.5">
              <h4 className="text-sm font-semibold text-foreground">
                2. Métodos de participación ({allowedMethods.length} activos)
              </h4>
              <span className="text-xs text-muted-foreground">
                Podés combinar todos los que quieras
              </span>
            </div>

            <div className="space-y-4">
              {METHOD_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">{group.title}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {group.methods.map((method) => {
                      const active = allowedMethods.includes(method);
                      return (
                        <button
                          key={method}
                          type="button"
                          onClick={() => toggleMethod(method)}
                          className={cn(
                            "text-left rounded-xl border p-3 transition-colors",
                            active
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/40"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {RAFFLE_METHOD_LABELS[method]}
                            </span>
                            <span
                              className={cn(
                                "text-xs font-medium shrink-0",
                                active ? "text-primary" : "text-muted-foreground"
                              )}
                            >
                              {active ? "Activo" : "Inactivo"}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {RAFFLE_METHOD_DESCRIPTIONS[method]}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Method-specific configurations */}
            <div className="space-y-3 pt-1">
              {allowedMethods.includes("points") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-points-cost">Puntos de viaje por cada bolilla</Label>
                    <Input
                      id="raffle-points-cost"
                      type="number"
                      min={1}
                      value={pointsPerTicket}
                      onChange={(e) => setPointsPerTicket(Number(e.target.value))}
                    />
                  </div>
                  <div className="flex items-end pb-2 text-xs text-muted-foreground">
                    Los clientes canjean sus puntos acumulados por viajes y reciben números únicos al instante.
                  </div>
                </div>
              )}

              {allowedMethods.includes("free") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-free-tickets">Bolillas gratuitas por usuario</Label>
                    <Input
                      id="raffle-free-tickets"
                      type="number"
                      min={1}
                      max={20}
                      value={freeTicketsPerUser}
                      onChange={(e) => setFreeTicketsPerUser(Number(e.target.value))}
                    />
                  </div>
                  <div className="flex items-end pb-2 text-xs text-muted-foreground">
                    Cualquier usuario registrado puede reclamar esta chance una única vez sin gastar puntos.
                  </div>
                </div>
              )}

              {allowedMethods.includes("trip_holder") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-min-trips">Mínimo viajes confirmados</Label>
                    <Input
                      id="raffle-min-trips"
                      type="number"
                      min={1}
                      value={tripHolderMinTrips}
                      onChange={(e) => setTripHolderMinTrips(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-trip-tickets">Bolillas otorgadas</Label>
                    <Input
                      id="raffle-trip-tickets"
                      type="number"
                      min={1}
                      value={tripHolderTicketsGranted}
                      onChange={(e) => setTripHolderTicketsGranted(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-req-trip">Salida específica (opcional)</Label>
                    <Select
                      value={tripHolderRequiredTripId || "__any__"}
                      onValueChange={(v) =>
                        setTripHolderRequiredTripId(v === "__any__" ? "" : v)
                      }
                    >
                      <SelectTrigger id="raffle-req-trip">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any__">Cualquier viaje confirmado</SelectItem>
                        {tours.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.destination}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {allowedMethods.includes("paid_reservation") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-paid-min">Mínimo reservas 100% pagadas</Label>
                    <Input
                      id="raffle-paid-min"
                      type="number"
                      min={1}
                      value={paidReservationMinCount}
                      onChange={(e) => setPaidReservationMinCount(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-paid-tickets">Bolillas otorgadas (Reserva Pagada)</Label>
                    <Input
                      id="raffle-paid-tickets"
                      type="number"
                      min={1}
                      value={paidReservationTicketsGranted}
                      onChange={(e) => setPaidReservationTicketsGranted(Number(e.target.value))}
                    />
                  </div>
                </div>
              )}

              {allowedMethods.includes("min_spend") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-spend-min">Monto mínimo acumulado en viajes ($ ARS)</Label>
                    <Input
                      id="raffle-spend-min"
                      type="number"
                      min={1000}
                      step={10000}
                      value={minSpendAmount}
                      onChange={(e) => setMinSpendAmount(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-spend-tickets">Bolillas otorgadas (Por monto)</Label>
                    <Input
                      id="raffle-spend-tickets"
                      type="number"
                      min={1}
                      value={minSpendTicketsGranted}
                      onChange={(e) => setMinSpendTicketsGranted(Number(e.target.value))}
                    />
                  </div>
                </div>
              )}

              {allowedMethods.includes("loyalty_tier") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-tier-req">Nivel mínimo del Club de Viajeros</Label>
                    <Select
                      value={requiredLoyaltyTier}
                      onValueChange={(v) => setRequiredLoyaltyTier(v as RaffleLoyaltyTierRequirement)}
                    >
                      <SelectTrigger id="raffle-tier-req">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(RAFFLE_LOYALTY_TIER_META) as RaffleLoyaltyTierRequirement[]).map(
                          (tier) => (
                            <SelectItem key={tier} value={tier}>
                              {RAFFLE_LOYALTY_TIER_META[tier].label}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-tier-tickets">Bolillas otorgadas (Club VIP)</Label>
                    <Input
                      id="raffle-tier-tickets"
                      type="number"
                      min={1}
                      value={loyaltyTierTicketsGranted}
                      onChange={(e) => setLoyaltyTierTicketsGranted(Number(e.target.value))}
                    />
                  </div>
                </div>
              )}

              {allowedMethods.includes("trivia_question") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label htmlFor="raffle-trivia-q">Pregunta de trivia</Label>
                      <Input
                        id="raffle-trivia-q"
                        placeholder="Ej. ¿En qué provincia está el Cerro Catedral?"
                        value={triviaQuestion}
                        onChange={(e) => setTriviaQuestion(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-trivia-tickets">Bolillas al acertar</Label>
                      <Input
                        id="raffle-trivia-tickets"
                        type="number"
                        min={1}
                        value={triviaTicketsGranted}
                        onChange={(e) => setTriviaTicketsGranted(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-trivia-ans">
                        Respuestas válidas (separadas por coma)
                      </Label>
                      <Input
                        id="raffle-trivia-ans"
                        placeholder="Ej. Río Negro, Rio Negro, Bariloche"
                        value={triviaAnswersCsv}
                        onChange={(e) => setTriviaAnswersCsv(e.target.value)}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Ignora mayúsculas y acentos automáticamente.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-trivia-hint">Pista opcional</Label>
                      <Input
                        id="raffle-trivia-hint"
                        placeholder="Ej. Empieza con R..."
                        value={triviaHint}
                        onChange={(e) => setTriviaHint(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}

              {allowedMethods.includes("birthday_month") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-bday-tickets">Bolillas regalo de cumpleaños</Label>
                    <Input
                      id="raffle-bday-tickets"
                      type="number"
                      min={1}
                      value={birthdayTicketsGranted}
                      onChange={(e) => setBirthdayTicketsGranted(Number(e.target.value))}
                    />
                  </div>
                  <div className="flex items-end pb-2 text-xs text-muted-foreground">
                    Se valida automáticamente contra la fecha de nacimiento guardada en el perfil del viajero.
                  </div>
                </div>
              )}

              {allowedMethods.includes("code") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold">Códigos secretos habilitados</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setSecretCodes((prev) => [
                          ...prev,
                          { code: "", ticketsGranted: 1, description: "" },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5 mr-1.5" />
                      Agregar código
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {secretCodes.map((rule, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <Input
                          className="col-span-5 font-mono uppercase"
                          placeholder="CODIGO2026"
                          value={rule.code}
                          onChange={(e) =>
                            setSecretCodes((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, code: e.target.value.toUpperCase() } : r
                              )
                            )
                          }
                        />
                        <Input
                          className="col-span-3 tabular-nums"
                          type="number"
                          min={1}
                          placeholder="Chances"
                          value={rule.ticketsGranted}
                          onChange={(e) =>
                            setSecretCodes((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, ticketsGranted: Math.max(1, Number(e.target.value) || 1) }
                                  : r
                              )
                            )
                          }
                        />
                        <Input
                          className="col-span-3"
                          placeholder="Etiqueta"
                          value={rule.description || ""}
                          onChange={(e) =>
                            setSecretCodes((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, description: e.target.value } : r
                              )
                            )
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="col-span-1 text-destructive"
                          aria-label={`Quitar código ${idx + 1}`}
                          onClick={() =>
                            setSecretCodes((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {allowedMethods.includes("invite_friend") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-invite-tickets">Bolillas por cada amigo referido</Label>
                    <Input
                      id="raffle-invite-tickets"
                      type="number"
                      min={1}
                      value={inviteFriendTicketsGranted}
                      onChange={(e) => setInviteFriendTicketsGranted(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-invite-max">Máx. referidos por cliente</Label>
                    <Input
                      id="raffle-invite-max"
                      type="number"
                      min={1}
                      max={20}
                      value={inviteFriendMaxPerUser}
                      onChange={(e) => setInviteFriendMaxPerUser(Number(e.target.value))}
                    />
                  </div>
                </div>
              )}

              {allowedMethods.includes("referral_mission") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label htmlFor="raffle-mission-title">Nombre de la misión en redes</Label>
                      <Input
                        id="raffle-mission-title"
                        value={missionTitle}
                        onChange={(e) => setMissionTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-mission-tickets">Bolillas al aprobar</Label>
                      <Input
                        id="raffle-mission-tickets"
                        type="number"
                        min={1}
                        value={missionTicketsGranted}
                        onChange={(e) => setMissionTicketsGranted(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="raffle-mission-inst">Instrucciones para el viajero</Label>
                    <Textarea
                      id="raffle-mission-inst"
                      rows={2}
                      value={missionInstructions}
                      onChange={(e) => setMissionInstructions(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {allowedMethods.includes("custom_method") && (
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label htmlFor="raffle-custom-title">Título del método personalizado</Label>
                      <Input
                        id="raffle-custom-title"
                        placeholder="Ej. Dejá tu reseña en Google / Visita en sucursal"
                        value={customMethodTitle}
                        onChange={(e) => setCustomMethodTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-custom-tickets">Bolillas al aprobar</Label>
                      <Input
                        id="raffle-custom-tickets"
                        type="number"
                        min={1}
                        value={customMethodTicketsGranted}
                        onChange={(e) => setCustomMethodTicketsGranted(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-custom-inst">Qué debe hacer el cliente</Label>
                      <Input
                        id="raffle-custom-inst"
                        value={customMethodInstructions}
                        onChange={(e) => setCustomMethodInstructions(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="raffle-custom-placeholder">Texto de ayuda del campo</Label>
                      <Input
                        id="raffle-custom-placeholder"
                        value={customMethodInputPlaceholder}
                        onChange={(e) => setCustomMethodInputPlaceholder(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Cupos, Fechas y Estado */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground border-b border-border pb-1.5">
              3. Cupos, fechas y publicación
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="raffle-starts">Inicio inscripciones</Label>
                <Input
                  id="raffle-starts"
                  type="date"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-ends">Cierre inscripciones</Label>
                <Input
                  id="raffle-ends"
                  type="date"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-draw-date">Fecha del sorteo</Label>
                <Input
                  id="raffle-draw-date"
                  type="date"
                  value={drawScheduledAt}
                  onChange={(e) => setDrawScheduledAt(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="raffle-max-user">Máx. bolillas / persona</Label>
                <Input
                  id="raffle-max-user"
                  type="number"
                  min={0}
                  value={maxTicketsPerUser}
                  onChange={(e) => setMaxTicketsPerUser(Number(e.target.value))}
                />
                <p className="text-[11px] text-muted-foreground">0 = sin límite</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-max-total">Cupo total bolillas</Label>
                <Input
                  id="raffle-max-total"
                  type="number"
                  min={0}
                  value={maxTotalTickets}
                  onChange={(e) => setMaxTotalTickets(Number(e.target.value))}
                />
                <p className="text-[11px] text-muted-foreground">0 = ilimitado</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-winners-count">Cantidad ganadores</Label>
                <Input
                  id="raffle-winners-count"
                  type="number"
                  min={1}
                  max={20}
                  value={winnersCount}
                  onChange={(e) => setWinnersCount(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="raffle-status">Estado</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as RaffleStatus)}>
                  <SelectTrigger id="raffle-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Activo (visible)</SelectItem>
                    <SelectItem value="draft">Borrador (oculto)</SelectItem>
                    <SelectItem value="closed">Inscripción cerrada</SelectItem>
                    {editingRaffle?.status === "drawn" && (
                      <SelectItem value="drawn">Sorteado</SelectItem>
                    )}
                    <SelectItem value="cancelled">Cancelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3.5">
              <div>
                <p className="text-sm font-medium text-foreground">Destacar como sorteo principal</p>
                <p className="text-xs text-muted-foreground">
                  Aparece primero en la portada de Sorteos para los clientes.
                </p>
              </div>
              <Switch checked={featured} onCheckedChange={setFeatured} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="raffle-terms">Bases y condiciones</Label>
              <Textarea
                id="raffle-terms"
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
              />
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {editingRaffle ? "Guardar cambios" : "Publicar sorteo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
