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

  const charToOrder = useMemo(() => {
    const map = new Map<number, number>();
    nonSpaceIndices.forEach((charIdx, order) => map.set(charIdx, order));
    return map;
  }, [nonSpaceIndices]);

  const stolenSet = useMemo(() => {
    if (!heist.active || heist.stolenCount <= 0) return new Set<number>();
    const slice = nonSpaceIndices.slice(-Math.min(heist.stolenCount, nonSpaceIndices.length));
    return new Set(slice);
  }, [heist.active, heist.stolenCount, nonSpaceIndices]);

  return (
    <h1
      data-vali-hero-title="true"
      data-vali-hero-total={nonSpaceIndices.length}
      aria-label={text}
      className={cn(className, heist.active && "select-none")}
      title={heist.active ? "¡Tocá a Vali para recuperar las letras!" : undefined}
    >
      {heist.active || heist.returning ? (
        <span aria-hidden="true">
          {Array.from(text).map((ch, idx) => {
            if (ch === " ") {
              return <React.Fragment key={idx}> </React.Fragment>;
            }
            const order = charToOrder.get(idx) ?? 0;
            const isStolen = stolenSet.has(idx);
            const isReturning = heist.returning;
            return (
              <span
                key={idx}
                data-vali-hero-letter-idx={order}
                className={cn(
                  isStolen && !heist.returning && "ytl-vali-letter-stolen",
                  isReturning && "ytl-vali-letter-return"
                )}
                style={
                  isReturning
                    ? { animationDelay: `${(order % 12) * 35}ms` }
                    : undefined
                }
              >
                {ch}
              </span>
            );
          })}
        </span>
      ) : (
        text
      )}
    </h1>
  );
}
