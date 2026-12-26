"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, Share, PlusSquare, X } from "lucide-react";
import { usePWAInstall } from "@/hooks/use-pwa-install";

export function InstallPwaButton() {
  const { mounted, isInstallable, isStandalone, isIOS, promptInstall } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (!mounted || isStandalone) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await promptInstall();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <Button
        onClick={handleClick}
        className="h-12 w-12 rounded-full bg-primary text-primary-foreground shadow-lg transition-transform duration-300 hover:scale-110 active:scale-95 group"
        aria-label="Instalar aplicación Yo Te Llevo"
        title="Instalar aplicación"
      >
        <Download className="h-5 w-5 transition-transform duration-300 group-hover:scale-110" />
      </Button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cómo instalar Yo Te Llevo en iPhone"
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-card border border-border p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-lg text-foreground">
                Instalá Yo Te Llevo
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
                aria-label="Cerrar guía"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Agregá la app a tu pantalla de inicio en 2 pasos para entrar más rápido y ver tus viajes con Vali:
            </p>
            <ol className="space-y-3 text-sm text-foreground">
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <span>
                  Tocá el botón <strong>Compartir</strong> en la barra inferior de Safari.
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <span>
                  Elegí <strong>Agregar a pantalla de inicio</strong> y confirmá.
                </span>
              </li>
            </ol>
            <Button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full rounded-xl h-11"
            >
              Entendido
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
