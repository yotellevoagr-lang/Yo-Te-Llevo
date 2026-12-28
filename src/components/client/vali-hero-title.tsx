"use client";

import React, { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export const VALI_LETTER_HEIST_EVENT = "ytl-vali-letter-heist";
export const VALI_LETTER_CAUGHT_EVENT = "ytl-vali-letter-caught";

export interface ValiLetterHeistDetail {
  active: boolean;
  stolenCount: number;
  returning: boolean;
  targetIdx?: number | null;
}

interface ValiHeroTitleProps {
  text: string;
  className?: string;
}

/**
 * Interactive Home Hero heading that lets Vali sneakily tuck away letters
 * from "Tu Próxima Aventura Comienza Aquí" one by one if a visitor lingers on `/`.
 * Letters stay stolen until the user taps Vali to get them back.
 */
export function ValiHeroTitle({ text, className }: ValiHeroTitleProps) {
  const [heist, setHeist] = useState<ValiLetterHeistDetail>({
    active: false,
    stolenCount: 0,
    returning: false,
    targetIdx: null,
  });

  useEffect(() => {
    const onHeist = (ev: Event) => {
      const detail = (ev as CustomEvent<ValiLetterHeistDetail>).detail;
      if (!detail) return;
      setHeist({
        active: Boolean(detail.active),
        stolenCount: Math.max(0, Number(detail.stolenCount || 0)),
        returning: Boolean(detail.returning),
        targetIdx: typeof detail.targetIdx === "number" ? detail.targetIdx : null,
      });
    };
    window.addEventListener(VALI_LETTER_HEIST_EVENT, onHeist);
    return () => window.removeEventListener(VALI_LETTER_HEIST_EVENT, onHeist);
  }, []);

  const wordTokens = useMemo(() => {
    const tokens: Array<{
      isSpace: boolean;
      key: string;
      chars: Array<{ ch: string; order: number; charIdx: number }>;
    }> = [];
    let order = 0;
    let charIdx = 0;
    const parts = text.split(/(\s+)/);
    parts.forEach((part, pIdx) => {
      if (!part) return;
      if (/^\s+$/.test(part)) {
        tokens.push({ isSpace: true, key: `sp-${pIdx}`, chars: [] });
        charIdx += part.length;
      } else {
        const chars = Array.from(part).map((ch) => ({
          ch,
          order: order++,
          charIdx: charIdx++,
        }));
        tokens.push({ isSpace: false, key: `wd-${pIdx}`, chars });
      }
    });
    return { tokens, totalLetters: order };
  }, [text]);

  const stolenStartOrder = heist.active
    ? Math.max(0, wordTokens.totalLetters - Math.min(heist.stolenCount, wordTokens.totalLetters))
    : wordTokens.totalLetters;

  return (
    <h1
      data-vali-hero-title="true"
      data-vali-hero-total={wordTokens.totalLetters}
      aria-label={text}
      className={cn(className, heist.active && "select-none")}
      title={heist.active ? "¡Tocá a Vali para recuperar las letras!" : undefined}
    >
      {heist.active || heist.returning ? (
        <span aria-hidden="true">
          {wordTokens.tokens.map((tok) => {
            if (tok.isSpace) {
              return <React.Fragment key={tok.key}> </React.Fragment>;
            }
            return (
              <span key={tok.key} className="inline-block whitespace-nowrap">
                {tok.chars.map(({ ch, order, charIdx }) => {
                  const isStolen = heist.active && order >= stolenStartOrder;
                  const isTarget =
                    heist.active &&
                    !isStolen &&
                    heist.targetIdx !== null &&
                    heist.targetIdx !== undefined &&
                    order === heist.targetIdx;
                  const isReturning = heist.returning;
                  return (
                    <span
                      key={charIdx}
                      data-vali-hero-letter-idx={order}
                      className={cn(
                        "inline-block transition-transform duration-200",
                        isTarget && "text-amber-300 scale-125 -translate-y-1",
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
            );
          })}
        </span>
      ) : (
        text
      )}
    </h1>
  );
}
