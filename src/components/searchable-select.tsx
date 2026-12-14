"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { X, ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SearchableSelectOption {
  value: string;
  label: string;
  keywords?: string[];
  price?: number;
  currency?: "ARS" | "USD";
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  listHeight?: string;
  disabled?: boolean;
  className?: string;
  readOnly?: boolean;
  allowCustomValue?: boolean;
  maxVisibleOptions?: number;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  listHeight = "h-60",
  disabled = false,
  className,
  readOnly = false,
  allowCustomValue = false,
  maxVisibleOptions = 60,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const wrapperRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  useEffect(() => {
    if (selectedOption) {
      setSearchTerm(selectedOption.label);
    } else if (allowCustomValue) {
      setSearchTerm(value || "");
    } else {
      setSearchTerm("");
    }
  }, [selectedOption, value, allowCustomValue]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        if (allowCustomValue) {
          const trimmed = searchTerm.trim();
          if (trimmed !== value) {
            onChange(trimmed);
          }
        } else if (!value) {
          setSearchTerm("");
        } else {
          setSearchTerm(selectedOption?.label || "");
        }
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [wrapperRef, value, selectedOption, allowCustomValue, searchTerm, onChange]);

  const filteredOptions = useMemo(() => {
    if (!isOpen) return [];
    if (!searchTerm || (selectedOption && searchTerm === selectedOption.label)) {
      return options;
    }

    const lowercasedTerm = searchTerm.toLowerCase().trim();

    return options.filter((opt) => {
      const labelMatch = opt.label?.toLowerCase().includes(lowercasedTerm) ?? false;
      const keywordsMatch =
        opt.keywords?.some((kw) => kw && kw.toLowerCase().includes(lowercasedTerm)) ??
        false;

      return labelMatch || keywordsMatch;
    });
  }, [options, searchTerm, selectedOption, isOpen]);

  const visibleOptions = useMemo(
    () => filteredOptions.slice(0, maxVisibleOptions),
    [filteredOptions, maxVisibleOptions]
  );

  const hasExactMatch = useMemo(() => {
    const trimmed = searchTerm.trim().toLowerCase();
    if (!trimmed) return true;
    return options.some(
      (opt) =>
        opt.value.toLowerCase() === trimmed || opt.label.toLowerCase() === trimmed
    );
  }, [options, searchTerm]);

  const handleSelect = (optionValue: string, optionLabel: string) => {
    onChange(optionValue);
    setSearchTerm(optionLabel);
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setSearchTerm("");
    setIsOpen(true);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const newValue = e.target.value;
    setSearchTerm(newValue);
    if (allowCustomValue) {
      onChange(newValue);
    }
    if (!isOpen) setIsOpen(true);
  };

  const getPriceColorClass = (price?: number, currency?: string) => {
    if (price === undefined || currency === undefined) {
      return "";
    }
    if ((currency === "ARS" && price < 500000) || (currency === "USD" && price < 400)) {
      return "bg-primary/10 hover:bg-primary/20";
    }
    return "bg-primary/30 hover:bg-primary/40";
  };

  return (
    <div className={cn("relative", className)} ref={wrapperRef}>
      <div className="relative">
        <Input
          placeholder={placeholder}
          value={searchTerm}
          onChange={handleInputChange}
          onFocus={() => {
            if (!readOnly) setIsOpen(true);
          }}
          onClick={() => {
            if (readOnly) setIsOpen((prev) => !prev);
            else setIsOpen(true);
          }}
          disabled={disabled}
          readOnly={readOnly}
          className={cn(
            "h-10 text-sm pr-9",
            readOnly && "cursor-pointer select-none"
          )}
        />
        {(value || searchTerm) && !disabled && !readOnly ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleClear}
            className="absolute inset-y-0 right-0 flex items-center h-full w-10 text-muted-foreground hover:text-foreground"
            aria-label="Limpiar selección"
          >
            <X className="w-4 h-4" />
          </Button>
        ) : !disabled ? (
          <ChevronDown
            className={cn(
              "absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none transition-transform duration-200",
              isOpen && "rotate-180"
            )}
          />
        ) : null}
      </div>

      {isOpen && !disabled && (
        <div className="absolute left-0 right-0 z-50 w-full max-w-full mt-1 bg-popover text-popover-foreground border border-border rounded-xl shadow-xl ring-1 ring-black/5 dark:ring-white/10 overflow-hidden">
          <div
            className={cn(
              "max-h-[min(15rem,45vh)] overflow-y-auto overscroll-contain",
              listHeight && listHeight !== "h-60" ? listHeight : ""
            )}
          >
            {allowCustomValue && searchTerm.trim() && !hasExactMatch && (
              <div
                className="px-3 py-2 cursor-pointer text-sm leading-snug text-primary font-medium border-b border-border/50 hover:bg-accent flex items-center gap-1.5"
                onMouseDown={(e) => {
                  e.preventDefault();
                  const trimmed = searchTerm.trim();
                  handleSelect(trimmed, trimmed);
                }}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Crear &ldquo;{searchTerm.trim()}&rdquo;</span>
              </div>
            )}

            {visibleOptions.length > 0 ? (
              <>
                {visibleOptions.map((option) => {
                  const isSelected = option.value === value;
                  return (
                    <div
                      key={option.value}
                      className={cn(
                        "px-3 py-2 cursor-pointer text-sm leading-snug text-foreground border-b border-border/50 last:border-b-0 break-words transition-colors",
                        isSelected
                          ? "bg-primary/10 font-semibold text-primary"
                          : "hover:bg-accent",
                        getPriceColorClass(option.price, option.currency)
                      )}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(option.value, option.label);
                      }}
                    >
                      <p className="break-words">{option.label}</p>
                      {option.keywords && option.keywords.filter(Boolean).length > 0 && (
                        <p className="text-xs text-muted-foreground break-words">
                          {option.keywords.filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                  );
                })}
                {filteredOptions.length > maxVisibleOptions && (
                  <div className="px-3 py-2 text-[11px] text-muted-foreground bg-muted/40 border-t text-center tabular-nums">
                    Mostrando {maxVisibleOptions} de {filteredOptions.length.toLocaleString("es-AR")} — escribí para filtrar
                  </div>
                )}
              </>
            ) : (
              <div className="px-3 py-2.5 text-xs text-muted-foreground">
                No se encontraron resultados.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
