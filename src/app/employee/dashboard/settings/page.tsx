"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Settings as SettingsIcon, Save, Eye, EyeOff, Loader2, Shield } from "lucide-react";
import type { Employee, AccountTwoFactorConfig } from "@/lib/types";
import { useAuth } from "@/components/auth/auth-provider";
import { saveDocument } from "@/lib/firestore-services";
import { evaluatePasswordStrength } from "@/lib/security-utils";
import { recordSecurityEvent } from "@/lib/security-audit";
import { TwoFactorManager } from "@/components/security/two-factor-manager";
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { useNotificationHighlight } from "@/hooks/use-notification-highlight";

export default function EmployeeSettingsPage() {
  const { toast } = useToast();
  const { user, firebaseUser, securityPolicies } = useAuth();
  const [formData, setFormData] = useState({ name: "", dni: "", phone: "" });
  const [twoFactorConfig, setTwoFactorConfig] = useState<AccountTwoFactorConfig | undefined>(
    undefined
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (user) {
      const employee = user as Employee;
      setFormData({
        name: employee.name || "",
        dni: employee.dni || "",
        phone: employee.phone || "",
      });
      setTwoFactorConfig(employee.twoFactor);
    }
  }, [user]);

  useNotificationHighlight({ ready: Boolean(user) });

  const handleFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.id]: e.target.value }));
  };

  const handleSaveChanges = async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      await saveDocument("employees", { ...formData }, user.id);
      await saveDocument("passengers", { fullName: formData.name, ...formData }, user.id);
      toast({
        title: "¡Datos guardados!",
        description: "Tu información personal ha sido actualizada en ambos perfiles.",
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangePassword = async () => {
    if (!firebaseUser || !firebaseUser.email || !currentPassword || !newPassword) {
      toast({
        title: "Faltan datos",
        description: "Completa todos los campos de contraseña.",
        variant: "destructive",
      });
      return;
    }

    const passEval = evaluatePasswordStrength(newPassword, {
      minLength: securityPolicies.employees.minPasswordLength,
      requireStrong: securityPolicies.employees.requireStrongPasswords,
    });
    if (!passEval.valid) {
      toast({
        title: "Contraseña insegura",
        description: passEval.errors[0],
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, credential);
      await updatePassword(firebaseUser, newPassword);
      if (user) {
        await saveDocument(
          "employees",
          { passwordUpdatedAt: new Date().toISOString() },
          user.id
        ).catch(() => {});
        await recordSecurityEvent({
          role: "employee",
          actorId: user.id,
          actorName: formData.name,
          actorEmail: firebaseUser.email,
          action: "password_changed",
          detail: "Empleado actualizó su contraseña correctamente.",
          severity: "info",
        });
      }

      toast({
        title: "Contraseña actualizada",
        description: "Tu contraseña ha sido cambiada exitosamente.",
      });
      setCurrentPassword("");
      setNewPassword("");
    } catch (error) {
      console.error(error);
      toast({
        title: "Error",
        description: "No se pudo cambiar la contraseña. Verifica tu contraseña actual.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const showTwoFactor = securityPolicies.employees.twoFactorMode !== "disabled";
  const twoFactorRequired = securityPolicies.employees.twoFactorMode === "required";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SettingsIcon className="w-6 h-6" /> Mi Perfil y Seguridad
          </CardTitle>
          <CardDescription>
            Actualizá tu información personal, contraseña y medidas de protección de tu cuenta de empleado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div data-notif-target="emp-profile" className="space-y-4 p-4 border rounded-lg">
              <h3 className="font-semibold text-lg">Información Personal</h3>
              <div className="space-y-2">
                <Label htmlFor="name">Nombre Completo</Label>
                <Input id="name" value={formData.name} onChange={handleFormChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dni">DNI (obligatorio)</Label>
                <Input
                  id="dni"
                  value={formData.dni}
                  onChange={handleFormChange}
                  placeholder="Tu número de DNI sin puntos"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Teléfono (obligatorio)</Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={handleFormChange}
                  placeholder="Tu número de teléfono"
                />
              </div>
              <Button onClick={handleSaveChanges} disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                {isLoading ? "Guardando..." : "Guardar Cambios"}
              </Button>
            </div>

            <div data-notif-target="emp-password" className="space-y-4 p-4 border rounded-lg">
              <div className="flex justify-between items-center">
                <h3 className="font-semibold text-lg">Cambiar Contraseña</h3>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  <span className="sr-only">Mostrar/Ocultar contraseñas</span>
                </Button>
              </div>
              <div className="space-y-2">
                <Label htmlFor="current-password">Contraseña Actual</Label>
                <Input
                  id="current-password"
                  type={showPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-password">Nueva Contraseña</Label>
                <Input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  placeholder={`Mínimo ${securityPolicies.employees.minPasswordLength} caracteres`}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Política activa: mínimo {securityPolicies.employees.minPasswordLength} caracteres
                  {securityPolicies.employees.requireStrongPasswords
                    ? ", mayúscula, minúscula, número y símbolo."
                    : "."}
                </p>
              </div>
              <Button onClick={handleChangePassword} variant="outline" disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                {isLoading ? "Cambiando..." : "Cambiar Contraseña"}
              </Button>
            </div>
          </div>

          {showTwoFactor && user && (
            <div data-notif-target="emp-2fa" className="rounded-xl">
              <TwoFactorManager
                collectionName="employees"
                userId={user.id}
                userRole="employee"
                accountLabel={firebaseUser?.email || (user as Employee).email || formData.name}
                actorName={formData.name}
                currentConfig={twoFactorConfig}
                requiredByPolicy={twoFactorRequired}
                onUpdated={(next) => setTwoFactorConfig(next)}
              />
            </div>
          )}

          <div className="p-4 border rounded-lg bg-muted/20 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-primary" />
              Seguridad aplicada por el administrador:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {securityPolicies.employees.sessionTimeoutMinutes > 0 && (
                <Badge variant="outline">
                  Cierre automático: {securityPolicies.employees.sessionTimeoutMinutes} min
                </Badge>
              )}
              {securityPolicies.employees.restrictWorkSchedule && (
                <Badge variant="outline">
                  Horario: {securityPolicies.employees.workHoursStart} -{" "}
                  {securityPolicies.employees.workHoursEnd}
                </Badge>
              )}
              <Badge variant="outline">
                Exportar datos: {securityPolicies.employees.allowEmployeeExports ? "Sí" : "Restringido"}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
