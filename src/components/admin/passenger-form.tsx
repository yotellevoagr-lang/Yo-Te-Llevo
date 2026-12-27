"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { useToast } from "@/hooks/use-toast";
import type { Passenger, BoardingPoint } from "@/lib/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { SearchableSelect } from "../searchable-select";
import { isDniUnique as checkDniUniqueServer } from "@/lib/firestore-services";
import { normalizeDigits, toSafeDob } from "@/lib/people-utils";
import { validatePassengerRequiredFields } from "@/lib/employee-permissions";
import { Switch } from "@/components/ui/switch";
import { Loader2, Award } from "lucide-react";

interface PassengerFormProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (passenger: Passenger) => Promise<void> | void;
  passenger: Passenger | null;
  prefilledFamily?: string;
  prefilledData?: { name: string; dni: string } | null;
  allPassengers?: Passenger[];
  boardingPoints?: BoardingPoint[];
  hideBoardingPoint?: boolean;
  hideFamilyInput?: boolean;
}

interface PassengerFormState {
  firstName: string;
  lastName: string;
  dni: string;
  dob: Date | undefined;
  phone: string;
  email: string;
  nationality: string;
  family: string;
  boardingPointId: string | undefined;
  city: string;
  province: string;
  isRetired: boolean;
  emergencyContactName: string;
  emergencyContactPhone: string;
  dietaryOrMedicalNotes: string;
}

const defaultPassengerState: PassengerFormState = {
  firstName: "",
  lastName: "",
  dni: "",
  dob: undefined,
  phone: "",
  email: "",
  nationality: "Argentina",
  family: "",
  boardingPointId: undefined,
  city: "",
  province: "",
  isRetired: false,
  emergencyContactName: "",
  emergencyContactPhone: "",
  dietaryOrMedicalNotes: "",
};

export function PassengerForm({
  isOpen,
  onOpenChange,
  onSave,
  passenger,
  prefilledFamily,
  prefilledData,
  allPassengers = [],
  boardingPoints = [],
  hideBoardingPoint = false,
  hideFamilyInput = false,
}: PassengerFormProps) {
  const [formData, setFormData] = useState<PassengerFormState>(defaultPassengerState);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();

  const isDniUnique = async (
    dni: string,
    currentPassengerId?: string
  ): Promise<boolean> => {
    const cleanDni = normalizeDigits(dni);
    if (!cleanDni) return true;
    if (allPassengers.length > 0) {
      const matching = allPassengers.filter(
        (p) => normalizeDigits(p.dni) === cleanDni
      );
      if (matching.length === 0) return true;
      return matching.every((p) => p.id === currentPassengerId);
    }
    try {
      return await checkDniUniqueServer(cleanDni, currentPassengerId);
    } catch {
      return true;
    }
  };

  // Compute unique family options only when dialog is open
  const existingFamiliesOptions = useMemo(() => {
    if (!isOpen) return [];
    const families = new Set<string>();
    for (const p of allPassengers) {
      const fam = String(p.family || "").trim();
      if (fam) families.add(fam);
    }
    return Array.from(families)
      .sort((a, b) => a.localeCompare(b, "es"))
      .map((fam) => ({ value: fam, label: fam }));
  }, [allPassengers, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setIsSaving(false);

    if (passenger) {
      const dobDate = toSafeDob(passenger.dob) || undefined;
      const parts = String(passenger.fullName || "").trim().split(/\s+/);
      const fallbackFirst = parts[0] || "";
      const fallbackLast = parts.slice(1).join(" ");

      setFormData({
        firstName: passenger.firstName || fallbackFirst,
        lastName: passenger.lastName || fallbackLast,
        dni: passenger.dni || "",
        dob: dobDate,
        phone: passenger.phone || "",
        email: passenger.email || "",
        nationality: passenger.nationality || "Argentina",
        family: passenger.family || "",
        boardingPointId: passenger.boardingPointId || undefined,
        city: passenger.city || "",
        province: passenger.province || "",
        isRetired: Boolean(passenger.isRetired),
        emergencyContactName: passenger.emergencyContactName || "",
        emergencyContactPhone: passenger.emergencyContactPhone || "",
        dietaryOrMedicalNotes: passenger.dietaryOrMedicalNotes || "",
      });
    } else {
      const [firstName, ...lastNameParts] = (prefilledData?.name || "")
        .trim()
        .split(/\s+/);
      setFormData({
        ...defaultPassengerState,
        family: prefilledFamily || "",
        firstName: firstName || "",
        lastName: lastNameParts.join(" ") || "",
        dni: prefilledData?.dni || "",
      });
    }
  }, [passenger, isOpen, prefilledFamily, prefilledData]);

  const handleFormChange = <K extends keyof PassengerFormState>(
    id: K,
    value: PassengerFormState[K]
  ) => {
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async () => {
    const firstName = formData.firstName.trim();
    const lastName = formData.lastName.trim();
    const dni = formData.dni.trim();
    const nationality = formData.nationality.trim();
    const province = formData.province.trim();

    const validation = validatePassengerRequiredFields({
      firstName,
      lastName,
      dni,
      nationality,
      province,
    });

    if (!validation.valid) {
      toast({
        title: "Faltan datos obligatorios",
        description: `Completá: ${validation.missingFields.join(", ")}. El resto se puede editar en cualquier momento.`,
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const dniIsUniqueValue = await isDniUnique(dni, passenger?.id);
      if (!dniIsUniqueValue) {
        toast({
          title: "DNI duplicado",
          description: "Este DNI ya está registrado en otro pasajero.",
          variant: "destructive",
        });
        setIsSaving(false);
        return;
      }

      const dobValue = toSafeDob(formData.dob);
      const familyName =
        formData.family.trim() ||
        (prefilledFamily ? prefilledFamily : `Familia ${lastName}`.trim());

      const passengerToSave: Partial<Passenger> = {
        ...(passenger || {}),
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`.trim(),
        dni,
        dob: dobValue,
        phone: formData.phone.trim(),
        email: formData.email.trim() || passenger?.email || "",
        nationality,
        family: familyName,
        boardingPointId: formData.boardingPointId
          ? formData.boardingPointId
          : passenger?.boardingPointId
          ? (null as unknown as string)
          : undefined,
        city: formData.city.trim(),
        province,
        isRetired: Boolean(formData.isRetired),
        emergencyContactName: formData.emergencyContactName.trim(),
        emergencyContactPhone: formData.emergencyContactPhone.trim(),
        dietaryOrMedicalNotes: formData.dietaryOrMedicalNotes.trim(),
        tierId: passenger?.tierId || "adulto",
      };

      if (passenger) {
        passengerToSave.id = passenger.id;
      }

      await onSave(passengerToSave as Passenger);
    } finally {
      setIsSaving(false);
    }
  };

  const showFamilyInput = !prefilledFamily && !hideFamilyInput;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!isSaving) onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-xl flex flex-col max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>
            {passenger ? "Editar Pasajero" : "Nuevo Pasajero"}
          </DialogTitle>
          <DialogDescription>
            {passenger
              ? "Actualizá los datos del pasajero. Nombre, apellido, DNI, nacionalidad y provincia son obligatorios; el resto se puede editar en cualquier momento."
              : "Solo Nombre, Apellido, DNI, Nacionalidad y Provincia son obligatorios. Embarque y demás datos se pueden completar luego."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-grow overflow-y-auto pr-2">
          <div className="py-4 space-y-4">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Datos obligatorios
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pax-firstName">Nombre *</Label>
                  <Input
                    id="pax-firstName"
                    value={formData.firstName}
                    onChange={(e) => handleFormChange("firstName", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pax-lastName">Apellido *</Label>
                  <Input
                    id="pax-lastName"
                    value={formData.lastName}
                    onChange={(e) => handleFormChange("lastName", e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pax-dni">DNI *</Label>
                  <Input
                    id="pax-dni"
                    value={formData.dni}
                    onChange={(e) => handleFormChange("dni", e.target.value)}
                    placeholder="Sin puntos ni espacios"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pax-nationality">Nacionalidad *</Label>
                  <Input
                    id="pax-nationality"
                    value={formData.nationality}
                    onChange={(e) =>
                      handleFormChange("nationality", e.target.value)
                    }
                    placeholder="Ej: Argentina"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pax-province">Provincia *</Label>
                  <Input
                    id="pax-province"
                    value={formData.province}
                    onChange={(e) => handleFormChange("province", e.target.value)}
                    placeholder="Ej: Buenos Aires"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/25 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Award className="w-4 h-4 text-primary shrink-0" />
                <div>
                  <Label
                    htmlFor="pax-isRetired"
                    className="text-sm font-medium cursor-pointer"
                  >
                    Pasajero jubilado/a
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Identifica al pasajero como jubilado/a en reservas, fichas y listados.
                  </p>
                </div>
              </div>
              <Switch
                id="pax-isRetired"
                checked={formData.isRetired}
                onCheckedChange={(checked) =>
                  handleFormChange("isRetired", checked)
                }
              />
            </div>

            <div className="pt-2 border-t space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Datos opcionales (se pueden completar después)
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pax-dob">Fecha de Nacimiento</Label>
                  <DatePicker
                    id="pax-dob"
                    date={formData.dob}
                    setDate={(d) => handleFormChange("dob", d)}
                    className="h-10 w-full"
                    placeholder="Seleccionar fecha..."
                    captionLayout="dropdown-buttons"
                    fromYear={new Date().getFullYear() - 100}
                    toYear={new Date().getFullYear()}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pax-city">Ciudad</Label>
                  <Input
                    id="pax-city"
                    value={formData.city}
                    onChange={(e) => handleFormChange("city", e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pax-phone">Teléfono</Label>
                  <Input
                    id="pax-phone"
                    value={formData.phone}
                    onChange={(e) => handleFormChange("phone", e.target.value)}
                    placeholder="Ej: 11 5555-1234"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pax-email">Email</Label>
                  <Input
                    id="pax-email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleFormChange("email", e.target.value)}
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {showFamilyInput && (
                  <div className="space-y-1.5">
                    <Label htmlFor="pax-family">Grupo Familiar</Label>
                    <SearchableSelect
                      options={existingFamiliesOptions}
                      value={formData.family}
                      onChange={(value) => handleFormChange("family", value)}
                      placeholder="Elegir o escribir familia..."
                      allowCustomValue
                    />
                  </div>
                )}

                {!hideBoardingPoint && (
                  <div className="space-y-1.5">
                    <Label htmlFor="pax-boardingPoint">
                      Punto de Embarque{" "}
                      <span className="text-muted-foreground font-normal">
                        (opcional)
                      </span>
                    </Label>
                    <Select
                      value={formData.boardingPointId || "none"}
                      onValueChange={(val) =>
                        handleFormChange(
                          "boardingPointId",
                          val === "none" ? undefined : val
                        )
                      }
                    >
                      <SelectTrigger id="pax-boardingPoint">
                        <SelectValue placeholder="Sin asignar (opcional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">
                          Sin asignar (se puede completar luego)
                        </SelectItem>
                        {boardingPoints.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Emergencias y asistencia en viaje
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pax-emerg-name">Contacto de emergencia</Label>
                  <Input
                    id="pax-emerg-name"
                    placeholder="Nombre y parentesco"
                    value={formData.emergencyContactName}
                    onChange={(e) =>
                      handleFormChange("emergencyContactName", e.target.value)
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pax-emerg-phone">Teléfono de emergencia</Label>
                  <Input
                    id="pax-emerg-phone"
                    placeholder="Número de contacto"
                    value={formData.emergencyContactPhone}
                    onChange={(e) =>
                      handleFormChange("emergencyContactPhone", e.target.value)
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pax-notes">
                  Notas médicas / alimentación especial
                </Label>
                <Textarea
                  id="pax-notes"
                  rows={2}
                  placeholder="Ej: Celíaco, hipertensión, silla de ruedas, alergias..."
                  value={formData.dietaryOrMedicalNotes}
                  onChange={(e) =>
                    handleFormChange("dietaryOrMedicalNotes", e.target.value)
                  }
                />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-auto pt-4 border-t shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar cambios
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
