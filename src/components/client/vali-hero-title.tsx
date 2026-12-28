"use client";

import React, { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export const VALI_LETTER_HEIST_EVENT = "ytl-vali-letter-heist";
export const VALI_LETTER_CAUGHT_EVENT = "ytl-vali-letter-caught";

export interface ValiLetterHeistDetail {
  active: boolean;
  stolenCount: number;
  returning: boolean;
}

interface ValiHeroTitleProps {
  text: string;
  className?: string;
}

/**
 * Interactive Home Hero heading that lets Vali sneakily tuck away letters
 * from "Tu Próxima Aventura Comienza Aquí" one by one if a visitor lingers on `/`.
 * Tapping/clicking the title (or Vali) pops all letters back with a playful bounce.
 */
export function ValiHeroTitle({ text, className }: ValiHeroTitleProps) {
  const [heist, setHeist] = useState<ValiLetterHeistDetail>({
    active: false,
    stolenCount: 0,
    returning: false,
  });

  useEffect(() => {
    const onHeist = (ev: Event) => {
      const detail = (ev as CustomEvent<ValiLetterHeistDetail>).detail;
      if (!detail) return;
      setHeist({
        active: Boolean(detail.active),
        stolenCount: Math.max(0, Number(detail.stolenCount || 0)),
        returning: Boolean(detail.returning),
      });
    };
    window.addEventListener(VALI_LETTER_HEIST_EVENT, onHeist);
    return () => window.removeEventListener(VALI_LETTER_HEIST_EVENT, onHeist);
  }, []);

  const nonSpaceIndices = useMemo(() => {
    const list: number[] = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i].trim() !== "") list.push(i);
    }
    return list;
  }, [text]);

  const stolenSet = useMemo(() => {
    if (!heist.active || heist.stolenCount <= 0) return new Set<number>();
    const slice = nonSpaceIndices.slice(-Math.min(heist.stolenCount, nonSpaceIndices.length));
    return new Set(slice);
  }, [heist.active, heist.stolenCount, nonSpaceIndices]);

  const handleCatchClick = () => {
    if (!heist.active && !heist.returning) return;
    window.dispatchEvent(new CustomEvent(VALI_LETTER_CAUGHT_EVENT));
  };

  if (!heist.active && !heist.returning) {
    return <h1 className={className}>{text}</h1>;
  }

  return (
    <h1
      aria-label={text}
      onClick={handleCatchClick}
      className={cn(className, "cursor-pointer select-none")}
      title="¡Tocá para recuperar las letras de Vali!"
    >
      <span aria-hidden="true">
        {Array.from(text).map((ch, idx) => {
          if (ch === " ") {
            return <React.Fragment key={idx}> </React.Fragment>;
          }
          const isStolen = stolenSet.has(idx);
          const isReturning = heist.returning && idx >= (nonSpaceIndices[nonSpaceIndices.length - 8] ?? 0);
          return (
            <span
              key={idx}
              className={cn(
                isStolen && !heist.returning && "ytl-vali-letter-stolen",
                isReturning && "ytl-vali-letter-return"
              )}
              style={
                isReturning
                  ? { animationDelay: `${(idx % 7) * 45}ms` }
                  : undefined
              }
            >
              {ch}
            </span>
          );
        })}
      </span>
    </h1>
  );
}
