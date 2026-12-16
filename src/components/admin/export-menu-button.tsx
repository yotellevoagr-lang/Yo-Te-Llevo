"use client";

import React from "react";
import { ChevronDown, FileSpreadsheet, FileText, Sparkles } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface ExportMenuButtonProps {
  onExportExcel: () => void;
  onExportCsv: () => void;
  label?: string;
  disabled?: boolean;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  className?: string;
  align?: "start" | "center" | "end";
  lang?: "es" | "en";
}

export function ExportMenuButton({
  onExportExcel,
  onExportCsv,
  label,
  disabled = false,
  size = "sm",
  variant = "outline",
  className,
  align = "end",
  lang = "es",
}: ExportMenuButtonProps) {
  const isEn = lang === "en";
  const buttonLabel = label ?? (isEn ? "Export" : "Exportar");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          disabled={disabled}
          className={cn("gap-1.5", className)}
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{buttonLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-72 p-1.5">
        <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground px-2 py-1">
          {isEn ? "Choose export format" : "Elegí el formato de descarga"}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onExportExcel}
          className="flex items-start gap-2.5 p-2.5 cursor-pointer rounded-md"
        >
          <div className="mt-0.5 rounded-md bg-emerald-500/10 p-1.5 text-emerald-600 dark:text-emerald-400 shrink-0">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm leading-tight">
                {isEn ? "Styled Excel (.xlsx)" : "Excel con diseño (.xlsx)"}
              </span>
              <span className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                <Sparkles className="h-2.5 w-2.5" />
                {isEn ? "Best" : "Recomendado"}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
              {isEn
                ? "Branded header, colors, borders, auto widths & totals."
                : "Encabezado de marca, colores, bordes, anchos y totales."}
            </p>
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={onExportCsv}
          className="flex items-start gap-2.5 p-2.5 cursor-pointer rounded-md mt-0.5"
        >
          <div className="mt-0.5 rounded-md bg-slate-500/10 p-1.5 text-slate-600 dark:text-slate-300 shrink-0">
            <FileText className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-medium text-sm leading-tight block">
              {isEn ? "Clean CSV (.csv)" : "CSV prolijo para Excel (.csv)"}
            </span>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
              {isEn
                ? "UTF-8 with properly separated columns for Excel & Sheets."
                : "UTF-8 sin acentos rotos y columnas separadas correctamente."}
            </p>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
