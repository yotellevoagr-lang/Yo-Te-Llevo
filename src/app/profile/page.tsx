"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/components/auth/auth-provider";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { Passenger, Reservation, Tour } from "@/lib/types";
import {
  isUsernameUnique,
  savePassenger,
  deleteDocument,
  getAllFromCollection_client,
  getPassengersForUser,
  getReservationsForPassenger,
} from "@/lib/firestore-services";
import {
  Loader2,
  UserCircle,
  Save,
  Users,
  Trash2,
  Edit,
  MapPin,
  KeyRound,
  Eye,
  EyeOff,
  UserPlus,
  Lock,
  Plane,
  Gift,
  Compass,
  HeartPulse,
  CheckCircle2,
  QrCode,
  MessageCircle,
} from "lucide-react";
import { linkWithCredential, EmailAuthProvider } from "firebase/auth";
import { TwoFactorManager } from "@/components/security/two-factor-manager";
import { useNotificationHighlight } from "@/hooks/use-notification-highlight";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { PassengerForm } from "@/components/admin/passenger-form";

export default function ProfilePage() {
  const { user, loading, userRole, firebaseUser, securityPolicies } = useAuth();
  const { visibility } = useFeatureVisibility();
  const router = useRouter();
  const { toast } = useToast();
  const [passenger, setPassenger] = useState<Passenger | null>(null);
  const [formData, setFormData] = useState({
    username: "",
    fullName: "",
    dni: "",
    phone: "",
    email: "",
    dob: null as Date | null | undefined,
    province: "",
    city: "",
    street: "",
    addressNumber: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    seatPreference: "sin_preferencia" as NonNullable<Passenger["seatPreference"]>,
    dietaryOrMedicalNotes: "",
  });
  const [familyMembers, setFamilyMembers] = useState<Passenger[]>([]);
  const [tripStats, setTripStats] = useState<{
    upcomingCount: number;
    completedCount: number;
    nextDestination: string | null;
    nextDays: number | null;
  }>({
    upcomingCount: 0,
    completedCount: 0,
    nextDestination: null,
    nextDays: null,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [editingMember, setEditingMember] = useState<Passenger | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ password: "", confirm: "", show: false });
  const [isLinkingPassword, setIsLinkingPassword] = useState(false);
  const isGoogleOnlyUser =
    (firebaseUser?.providerData || []).every((p) => p.providerId === "google.com") &&
    (firebaseUser?.providerData || []).length > 0;

  const fetchAllData = async (currentUserId: string) => {
    setIsFetching(true);
    const [allPassengers, allReservations, allTours] = await Promise.all([
      getPassengersForUser(currentUserId).catch(() => [] as Passenger[]),
      getReservationsForPassenger(currentUserId).catch(() => [] as Reservation[]),
      getAllFromCollection_client<Tour>("tours").catch(() => [] as Tour[]),
    ]);

    const currentUserData = allPassengers.find((p) => p.id === currentUserId);

    if (currentUserData) {
      let dobDate: Date | null = null;
      const dobFromDb = currentUserData.dob as any;
      if (dobFromDb) {
        dobDate = dobFromDb.toDate ? dobFromDb.toDate() : new Date(dobFromDb);
      }

      setPassenger(currentUserData);
      setFormData({
        username: currentUserData.username || "",
        fullName: currentUserData.fullName || (currentUserData as any).name || "",
        dni: currentUserData.dni || "",
        phone: currentUserData.phone || "",
        email: currentUserData.email || "",
        dob: dobDate,
        province: currentUserData.province || "",
        city: currentUserData.city || "",
        street: currentUserData.street || "",
        addressNumber: currentUserData.addressNumber || "",
        emergencyContactName: currentUserData.emergencyContactName || "",
        emergencyContactPhone: currentUserData.emergencyContactPhone || "",
        seatPreference: currentUserData.seatPreference || "sin_preferencia",
        dietaryOrMedicalNotes: currentUserData.dietaryOrMedicalNotes || "",
      });

      const myMembers = allPassengers.filter(
        (p) => p.familyOwner === currentUserId && p.id !== currentUserId
      );
      setFamilyMembers(myMembers);

      // Compute quick traveler summary
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const tourMap = new Map<string, Tour>();
      for (const t of allTours) {
        const dt = t.date
          ? new Date((t.date as any).seconds ? (t.date as any).toDate() : t.date)
          : new Date(0);
        tourMap.set(t.id, { ...t, date: dt });
      }
      const myRes = allReservations.filter(
        (r) => Array.isArray(r.passengerIds) && r.passengerIds.includes(currentUserId)
      );
      const upcoming = myRes
        .map((r) => tourMap.get(r.tripId))
        .filter((t): t is Tour => Boolean(t && t.date >= todayStart))
        .sort((a, b) => a.date.getTime() - b.date.getTime());
      const completed = myRes
        .map((r) => tourMap.get(r.tripId))
        .filter((t): t is Tour => Boolean(t && t.date < todayStart));

      const nextTour = upcoming[0] || null;
      const nextDays = nextTour
        ? Math.round((nextTour.date.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000))
        : null;

      setTripStats({
        upcomingCount: upcoming.length,
        completedCount: completed.length,
        nextDestination: nextTour?.destination || null,
        nextDays,
      });
    } else {
      toast({
        title: "Error de perfil",
        description: "No pudimos encontrar tu perfil. Por favor, contacta a soporte.",
        variant: "destructive",
      });
      router.replace("/login");
    }
    setIsFetching(false);
  };

  useEffect(() => {
    if (!loading) {
      if (user) {
        fetchAllData(user.id);
      } else {
        router.replace("/login");
      }
    }
  }, [user, loading, router]);

  useNotificationHighlight({ ready: !loading && !isFetching && Boolean(passenger) });

  const profileCompletion = useMemo(() => {
    const checks = [
      { label: "Nombre completo", ok: Boolean((formData.fullName || "").trim()) },
      { label: "DNI", ok: Boolean((formData.dni || "").trim()) },
      { label: "Teléfono", ok: Boolean((formData.phone || "").trim()) },
      { label: "Fecha de nacimiento", ok: Boolean(formData.dob) },
      { label: "Contacto de emergencia", ok: Boolean((formData.emergencyContactPhone || "").trim()) },
    ];
    const done = checks.filter((c) => c.ok).length;
    const missing = checks.filter((c) => !c.ok).map((c) => c.label);
    return {
      pct: Math.round((done / checks.length) * 100),
      missing,
    };
  }, [formData]);

  const handleFormChange = (field: keyof typeof formData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveChanges = async () => {
    if (!passenger) return;
    setIsSaving(true);

    if (formData.username && formData.username !== passenger.username) {
      const unique = await isUsernameUnique(formData.username, passenger.id);
      if (!unique) {
        toast({
          title: "Nombre de usuario no disponible",
          description: "Por favor, elige otro.",
          variant: "destructive",
        });
        setIsSaving(false);
        return;
      }
    }

    try {
      const updatedPassengerData: Partial<Passenger> = {
        ...formData,
        dob: formData.dob || null,
      };
      await savePassenger(updatedPassengerData, passenger.id);

      if (userRole === "employee") {
        await savePassenger(
          { name: formData.fullName, dni: formData.dni, phone: formData.phone } as any,
          passenger.id,
          "employees"
        );
      }

      await fetchAllData(passenger.id);

      toast({ title: "¡Datos guardados!", description: "Tu perfil ha sido actualizado." });
    } catch {
      toast({
        title: "Error",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setIsSaving(true);
    try {
      await deleteDocument("passengers", memberId);
      await fetchAllData(user!.id);
      toast({
        title: "Integrante eliminado",
        description: "El pasajero fue eliminado de tu grupo.",
        variant: "destructive",
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo eliminar al integrante.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleLinkPassword = async () => {
    if (!firebaseUser) return;
    if (passwordForm.password.length < 8) {
      toast({
        title: "Contraseña muy corta",
        description: "Debe tener al menos 8 caracteres.",
        variant: "destructive",
      });
      return;
    }
    if (passwordForm.password !== passwordForm.confirm) {
      toast({ title: "Las contraseñas no coinciden", variant: "destructive" });
      return;
    }
    setIsLinkingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(
        firebaseUser.email!,
        passwordForm.password
      );
      await linkWithCredential(firebaseUser, credential);
      toast({
        title: "¡Contraseña establecida!",
        description: "Ahora podés iniciar sesión con email y contraseña también.",
      });
      setPasswordForm({ password: "", confirm: "", show: false });
    } catch (error: any) {
      if (error.code === "auth/provider-already-linked") {
        toast({
          title: "Ya tenés contraseña configurada",
          description: "Usá 'Olvidé mi contraseña' para cambiarla.",
        });
      } else {
        toast({
          title: "Error",
          description: "No se pudo establecer la contraseña.",
          variant: "destructive",
        });
      }
    } finally {
      setIsLinkingPassword(false);
    }
  };

  const handleEditMember = (member: Passenger) => {
    setEditingMember(member);
  };

  const handleSaveMember = async (updatedMember: Passenger) => {
    try {
      await savePassenger(updatedMember, updatedMember.id);
      await fetchAllData(user!.id);
      setEditingMember(null);
      toast({
        title: "Integrante actualizado",
        description: "Los datos se guardaron correctamente.",
      });
    } catch (error) {
      console.error("Error saving member:", error);
      toast({
        title: "Error",
        description: "No se pudieron guardar los datos del integrante.",
        variant: "destructive",
      });
    }
  };

  const handleAddMember = async (newMember: Passenger) => {
    if (!user || !passenger) return;
    try {
      await savePassenger({
        ...newMember,
        familyOwner: user.id,
        family:
          passenger.family ||
          `Familia ${passenger.fullName?.split(" ").pop() || ""}`.trim(),
      });
      await fetchAllData(user.id);
      setIsAddingMember(false);
      toast({
        title: "Familiar agregado",
        description: `${newMember.fullName} fue agregado a tu grupo.`,
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo agregar el familiar.",
        variant: "destructive",
      });
    }
  };

  if (loading || isFetching) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!passenger) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-lg font-semibold">No se pudo cargar tu perfil.</p>
          <Button onClick={() => router.push("/login")} className="mt-4">
            Volver al Login
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-muted/20">
      {editingMember && (
        <PassengerForm
          isOpen={!!editingMember}
          onOpenChange={() => setEditingMember(null)}
          onSave={handleSaveMember}
          passenger={editingMember}
          hideBoardingPoint={true}
        />
      )}
      <PassengerForm
        isOpen={isAddingMember}
        onOpenChange={setIsAddingMember}
        onSave={handleAddMember}
        passenger={null}
        prefilledFamily={passenger?.family}
        hideBoardingPoint={true}
        hideFamilyInput={true}
      />
      <SiteHeader />

      <main className="flex-1 py-10 md:py-14">
        <div className="container max-w-6xl space-y-8">
          {/* Traveler Hub Summary Header */}
          <Card className="border-border/80">
            <CardContent className="p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-primary">Centro del Viajero</p>
                  <h1 className="text-2xl sm:text-3xl font-bold font-headline">
                    Hola, {(passenger.fullName || (passenger as any).name || "Viajero").split(" ")[0]}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Mantené tus datos actualizados para agilizar reservas, embarques y recibir tus pases de abordo QR al instante.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button asChild size="sm">
                    <Link href="/profile/my-trips">
                      <QrCode className="w-4 h-4 mr-1.5" />
                      Mis Viajes y Pases QR
                    </Link>
                  </Button>
                  {visibility.benefitsClients && (
                    <Button asChild size="sm" variant="outline">
                      <Link href="/profile/benefits">
                        <Gift className="w-4 h-4 mr-1.5" />
                        Mis Beneficios
                      </Link>
                    </Button>
                  )}
                  {visibility.communityClients && (
                    <Button asChild size="sm" variant="outline">
                      <Link href="/community">
                        <MessageCircle className="w-4 h-4 mr-1.5" />
                        Comunidad
                      </Link>
                    </Button>
                  )}
                  <Button asChild size="sm" variant="outline">
                    <Link href="/tours">
                      <Compass className="w-4 h-4 mr-1.5" />
                      Explorar Viajes
                    </Link>
                  </Button>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-border/60">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Perfil listo para viajar</span>
                    <span className="font-semibold text-primary tabular-nums">
                      {profileCompletion.pct}%
                    </span>
                  </div>
                  <Progress value={profileCompletion.pct} className="h-2" />
                  <p className="text-[11px] text-muted-foreground">
                    {profileCompletion.missing.length === 0 ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3 h-3" /> Todos los datos completos
                      </span>
                    ) : (
                      `Falta completar: ${profileCompletion.missing.join(", ")}`
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3 sm:pl-4 sm:border-l border-border/60">
                  <Plane className="w-5 h-5 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Próximo viaje</p>
                    <p className="text-sm font-semibold truncate">
                      {tripStats.nextDestination
                        ? `${tripStats.nextDestination}${
                            tripStats.nextDays !== null
                              ? tripStats.nextDays === 0
                                ? " · Hoy"
                                : ` · En ${tripStats.nextDays} d`
                              : ""
                          }`
                        : "Sin salidas próximas"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 sm:pl-4 sm:border-l border-border/60">
                  <Users className="w-5 h-5 text-primary shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Resumen de cuenta</p>
                    <p className="text-sm font-semibold tabular-nums">
                      {tripStats.completedCount} viaje{tripStats.completedCount === 1 ? "" : "s"} ·{" "}
                      {familyMembers.length} familiar{familyMembers.length === 1 ? "" : "es"}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="space-y-8">
              <Card data-notif-target="profile-data" className="border-border/80">
                <CardHeader>
                  <div className="flex items-center gap-4">
                    <UserCircle className="w-9 h-9 text-primary" />
                    <div>
                      <CardTitle className="text-xl">Mis Datos</CardTitle>
                      <CardDescription>Actualizá tu información personal.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="username">Nombre de Usuario</Label>
                    <Input
                      id="username"
                      value={formData.username}
                      onChange={(e) => handleFormChange("username", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input id="email" value={formData.email} disabled />
                    <p className="text-xs text-muted-foreground">El email no se puede cambiar.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Nombre Completo</Label>
                    <Input
                      id="fullName"
                      value={formData.fullName}
                      onChange={(e) => handleFormChange("fullName", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="dni" className="flex items-center gap-1.5">
                      DNI
                      {!securityPolicies.clients.allowDniEditInProfile && formData.dni && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                          <Lock className="w-3 h-3" /> Protegido
                        </span>
                      )}
                    </Label>
                    <Input
                      id="dni"
                      value={formData.dni}
                      onChange={(e) => handleFormChange("dni", e.target.value)}
                      disabled={
                        !securityPolicies.clients.allowDniEditInProfile && Boolean(passenger.dni)
                      }
                    />
                    {!securityPolicies.clients.allowDniEditInProfile && Boolean(passenger.dni) && (
                      <p className="text-xs text-muted-foreground">
                        Por seguridad, el DNI no puede modificarse directamente. Si necesitás corregirlo, contactá a la agencia.
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Teléfono</Label>
                    <Input
                      id="phone"
                      value={formData.phone}
                      onChange={(e) => handleFormChange("phone", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="dob">Fecha de Nacimiento</Label>
                    <DatePicker
                      id="dob"
                      date={formData.dob}
                      setDate={(d) => handleFormChange("dob", d)}
                      placeholder="Seleccionar fecha"
                      captionLayout="dropdown-buttons"
                      fromYear={new Date().getFullYear() - 100}
                      toYear={new Date().getFullYear()}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Emergency Contact & Travel Preferences */}
              <Card className="border-border/80">
                <CardHeader>
                  <div className="flex items-center gap-4">
                    <HeartPulse className="w-9 h-9 text-primary" />
                    <div>
                      <CardTitle className="text-xl">Emergencia y Preferencias de Viaje</CardTitle>
                      <CardDescription>
                        Información útil para cuidarte mejor durante cada viaje.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="emergencyContactName">Contacto de Emergencia (Nombre)</Label>
                      <Input
                        id="emergencyContactName"
                        placeholder="Ej: María Pérez (Madre)"
                        value={formData.emergencyContactName}
                        onChange={(e) =>
                          handleFormChange("emergencyContactName", e.target.value)
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="emergencyContactPhone">Teléfono de Emergencia</Label>
                      <Input
                        id="emergencyContactPhone"
                        placeholder="Ej: 11 5555-1234"
                        value={formData.emergencyContactPhone}
                        onChange={(e) =>
                          handleFormChange("emergencyContactPhone", e.target.value)
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="seatPreference">Preferencia de ubicación en el micro</Label>
                    <Select
                      value={formData.seatPreference}
                      onValueChange={(v) => handleFormChange("seatPreference", v)}
                    >
                      <SelectTrigger id="seatPreference">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sin_preferencia">Sin preferencia</SelectItem>
                        <SelectItem value="ventana">Ventana</SelectItem>
                        <SelectItem value="pasillo">Pasillo</SelectItem>
                        <SelectItem value="planta_baja">Planta Baja</SelectItem>
                        <SelectItem value="planta_alta">Planta Alta</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="dietaryOrMedicalNotes">
                      Restricciones alimentarias o notas médicas (opcional)
                    </Label>
                    <Textarea
                      id="dietaryOrMedicalNotes"
                      rows={2}
                      placeholder="Ej: Celíaco, vegetariano, alergias o movilidad reducida..."
                      value={formData.dietaryOrMedicalNotes}
                      onChange={(e) =>
                        handleFormChange("dietaryOrMedicalNotes", e.target.value)
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-8">
              <Card className="border-border/80">
                <CardHeader>
                  <div className="flex items-center gap-4">
                    <MapPin className="w-9 h-9 text-primary" />
                    <div>
                      <CardTitle className="text-xl">Mi Dirección</CardTitle>
                      <CardDescription>Ingresá tu dirección (opcional).</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="province">Provincia</Label>
                      <Input
                        id="province"
                        value={formData.province}
                        onChange={(e) => handleFormChange("province", e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="city">Localidad</Label>
                      <Input
                        id="city"
                        value={formData.city}
                        onChange={(e) => handleFormChange("city", e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2 col-span-2">
                      <Label htmlFor="street">Calle</Label>
                      <Input
                        id="street"
                        value={formData.street}
                        onChange={(e) => handleFormChange("street", e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="addressNumber">Número</Label>
                      <Input
                        id="addressNumber"
                        value={formData.addressNumber}
                        onChange={(e) => handleFormChange("addressNumber", e.target.value)}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              {isGoogleOnlyUser && (
                <Card className="border-primary/30">
                  <CardHeader>
                    <div className="flex items-center gap-4">
                      <KeyRound className="w-9 h-9 text-primary" />
                      <div>
                        <CardTitle className="text-xl">Establecer Contraseña</CardTitle>
                        <CardDescription>
                          Iniciaste sesión con Google. Agregá una contraseña para ingresar también con email.
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Nueva Contraseña</Label>
                      <div className="relative">
                        <Input
                          type={passwordForm.show ? "text" : "password"}
                          placeholder="Mínimo 8 caracteres"
                          value={passwordForm.password}
                          onChange={(e) =>
                            setPasswordForm((p) => ({ ...p, password: e.target.value }))
                          }
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setPasswordForm((p) => ({ ...p, show: !p.show }))}
                          className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground"
                        >
                          {passwordForm.show ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Confirmar Contraseña</Label>
                      <Input
                        type={passwordForm.show ? "text" : "password"}
                        placeholder="Repetí la contraseña"
                        value={passwordForm.confirm}
                        onChange={(e) =>
                          setPasswordForm((p) => ({ ...p, confirm: e.target.value }))
                        }
                      />
                    </div>
                    <Button
                      onClick={handleLinkPassword}
                      disabled={isLinkingPassword || !passwordForm.password}
                      className="w-full"
                    >
                      {isLinkingPassword ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <KeyRound className="mr-2 h-4 w-4" />
                      )}
                      Establecer Contraseña
                    </Button>
                  </CardContent>
                </Card>
              )}

              {securityPolicies.clients.twoFactorOptional && passenger && (
                <div data-notif-target="profile-2fa" className="rounded-xl">
                  <TwoFactorManager
                    collectionName="passengers"
                    userId={passenger.id}
                    userRole="client"
                    accountLabel={
                      passenger.email || firebaseUser?.email || passenger.fullName
                    }
                    actorName={passenger.fullName}
                    currentConfig={passenger.twoFactor}
                    onUpdated={(next) =>
                      setPassenger((prev) => (prev ? { ...prev, twoFactor: next } : prev))
                    }
                  />
                </div>
              )}

              <Card className="border-border/80">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-4">
                      <Users className="w-9 h-9 text-primary" />
                      <div>
                        <CardTitle className="text-xl">Mi Grupo Familiar</CardTitle>
                        <CardDescription>
                          Guardá a quienes viajan con vos para reservar en segundos.
                        </CardDescription>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsAddingMember(true)}
                      disabled={isSaving}
                    >
                      <UserPlus className="w-4 h-4 mr-1.5" />
                      Agregar
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {familyMembers.length > 0 ? (
                    familyMembers.map((member) => (
                      <div
                        key={member.id}
                        className="flex items-center justify-between p-3 border rounded-lg bg-muted/40"
                      >
                        <div>
                          <p className="font-medium text-sm">{member.fullName}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            DNI: {member.dni}
                            {member.phone ? ` · ${member.phone}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEditMember(member)}
                            disabled={isSaving}
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" disabled={isSaving}>
                                <Trash2 className="w-4 h-4 text-destructive" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Esta acción eliminará a {member.fullName} permanentemente. No se puede deshacer.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleRemoveMember(member.id)}
                                  className="bg-destructive hover:bg-destructive/90"
                                >
                                  Eliminar
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-6">
                      <Users className="w-10 h-10 mx-auto text-muted-foreground/40 mb-2" />
                      <p className="text-muted-foreground text-sm">
                        No hay otros integrantes en tu grupo.
                      </p>
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() => setIsAddingMember(true)}
                        className="mt-1"
                      >
                        + Agregar el primero
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="flex justify-center pt-2">
            <Button
              size="lg"
              onClick={handleSaveChanges}
              disabled={isSaving}
              className="w-full max-w-xs"
            >
              {isSaving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              {isSaving ? "Guardando..." : "Guardar Todos los Cambios"}
            </Button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
