"use client";

import React from "react";
import {
  Sun,
  Moon,
  CloudSun,
  CloudMoon,
  Cloud,
  CloudFog,
  CloudDrizzle,
  CloudRain,
  CloudSnow,
  CloudLightning,
  CloudHail,
} from "lucide-react";
import type { WeatherIconKind } from "@/lib/weather-service";
import { cn } from "@/lib/utils";

interface WeatherIconProps {
  kind: WeatherIconKind;
  isDay?: boolean;
  className?: string;
}

export function WeatherIcon({ kind, isDay = true, className }: WeatherIconProps) {
  const base = cn("shrink-0", className);

  switch (kind) {
    case "sun":
      return isDay ? (
        <Sun className={cn(base, "text-amber-500 dark:text-amber-400")} />
      ) : (
        <Moon className={cn(base, "text-indigo-400 dark:text-indigo-300")} />
      );
    case "partly-cloudy":
      return isDay ? (
        <CloudSun className={cn(base, "text-amber-500 dark:text-amber-300")} />
      ) : (
        <CloudMoon className={cn(base, "text-indigo-400 dark:text-indigo-300")} />
      );
    case "cloudy":
      return <Cloud className={cn(base, "text-slate-500 dark:text-slate-300")} />;
    case "fog":
      return <CloudFog className={cn(base, "text-slate-400 dark:text-slate-300")} />;
    case "drizzle":
      return <CloudDrizzle className={cn(base, "text-sky-500 dark:text-sky-300")} />;
    case "rain":
      return <CloudRain className={cn(base, "text-blue-600 dark:text-blue-400")} />;
    case "showers":
      return <CloudRain className={cn(base, "text-sky-600 dark:text-sky-400")} />;
    case "freezing-rain":
      return <CloudHail className={cn(base, "text-cyan-600 dark:text-cyan-300")} />;
    case "snow":
      return <CloudSnow className={cn(base, "text-cyan-500 dark:text-cyan-200")} />;
    case "thunderstorm":
      return <CloudLightning className={cn(base, "text-fuchsia-600 dark:text-fuchsia-400")} />;
    default:
      return <Cloud className={cn(base, "text-muted-foreground")} />;
  }
}
