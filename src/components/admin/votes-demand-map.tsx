"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoSettings } from "@/lib/types";
import { ZONE_STATUS_META, type ZoneCityCluster } from "@/lib/zone-votes-utils";

interface VotesDemandMapProps {
  cities: ZoneCityCluster[];
  geoSettings: GeoSettings | null;
  onSelectCity: (cluster: ZoneCityCluster) => void;
}

export function VotesDemandMap({
  cities,
  geoSettings,
  onSelectCity,
}: VotesDemandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectCity);
  onSelectRef.current = onSelectCity;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const centerLat = geoSettings?.latitude ?? -32.7495;
    const centerLng = geoSettings?.longitude ?? -60.7336;

    const map = L.map(el, {
      center: [centerLat, centerLng],
      zoom: 7,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [geoSettings?.latitude, geoSettings?.longitude]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (
      geoSettings &&
      typeof geoSettings.latitude === "number" &&
      typeof geoSettings.longitude === "number"
    ) {
      const hubPos: L.LatLngExpression = [geoSettings.latitude, geoSettings.longitude];
      boundsPoints.push(hubPos);

      if (geoSettings.radiusKm && geoSettings.radiusKm > 0) {
        L.circle(hubPos, {
          radius: geoSettings.radiusKm * 1000,
          color: "#be185d",
          weight: 2,
          dashArray: "6 6",
          fillColor: "#be185d",
          fillOpacity: 0.08,
        })
          .bindTooltip(
            `Área de cobertura actual (${geoSettings.zoneName || "Base"} · ${geoSettings.radiusKm} km)`,
            { sticky: true }
          )
          .addTo(group);
      }

      L.circleMarker(hubPos, {
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#be185d",
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;min-width:160px;">
            <div style="font-weight:700;font-size:13px;color:#0f172a;">Base de cobertura actual</div>
            <div style="font-size:12px;color:#475569;margin-top:2px;">${geoSettings.zoneName || "Zona principal"} · Radio ${geoSettings.radiusKm || 0} km</div>
          </div>`
        )
        .addTo(group);
    }

    const maxVotes = Math.max(1, ...cities.map((c) => c.votesCount));

    for (const cluster of cities) {
      const pos: L.LatLngExpression = [cluster.coordinates.lat, cluster.coordinates.lng];
      boundsPoints.push(pos);

      const statusMeta = ZONE_STATUS_META[cluster.status];
      const radius = Math.round(9 + (cluster.votesCount / maxVotes) * 17);

      const marker = L.circleMarker(pos, {
        radius,
        color: "#ffffff",
        weight: 2,
        fillColor: statusMeta.colorHex,
        fillOpacity: 0.85,
      });

      const popupEl = document.createElement("div");
      popupEl.style.fontFamily = "system-ui, sans-serif";
      popupEl.style.minWidth = "190px";
      popupEl.innerHTML = `
        <div style="font-weight:700;font-size:14px;color:#0f172a;">${cluster.city}</div>
        <div style="font-size:12px;color:#475569;">${cluster.province}${cluster.distanceFromHubKm !== null ? ` · a ${cluster.distanceFromHubKm} km` : ""}</div>
        <div style="margin-top:6px;font-size:12px;color:#1e293b;display:flex;gap:10px;">
          <span><strong>${cluster.votesCount}</strong> ${cluster.votesCount === 1 ? "voto" : "votos"}</span>
          <span><strong>${cluster.estimatedPassengers}</strong> pax est.</span>
        </div>
        <div style="margin-top:4px;font-size:11px;color:${statusMeta.colorHex};font-weight:600;">
          ${statusMeta.label} · ${cluster.goalProgressPct}% de meta
        </div>
        ${cluster.coordinates.isApproximate ? `<div style="margin-top:3px;font-size:10px;color:#64748b;">Ubicación aproximada dentro de la provincia</div>` : ""}
      `;

      const detailBtn = document.createElement("button");
      detailBtn.type = "button";
      detailBtn.textContent = "Ver detalle y contactos";
      detailBtn.style.marginTop = "8px";
      detailBtn.style.width = "100%";
      detailBtn.style.padding = "6px 10px";
      detailBtn.style.borderRadius = "8px";
      detailBtn.style.border = "1px solid #cbd5e1";
      detailBtn.style.background = "#f8fafc";
      detailBtn.style.color = "#0f172a";
      detailBtn.style.fontSize = "12px";
      detailBtn.style.fontWeight = "600";
      detailBtn.style.cursor = "pointer";
      detailBtn.onclick = () => onSelectRef.current(cluster);
      popupEl.appendChild(detailBtn);

      marker.bindPopup(popupEl);
      marker.addTo(group);
    }

    if (boundsPoints.length > 1) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 10 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 9);
    }
  }, [cities, geoSettings]);

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="w-full h-[460px] rounded-2xl border border-border overflow-hidden z-0"
      />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#be185d]" />
          Cobertura actual
        </span>
        {(Object.keys(ZONE_STATUS_META) as Array<keyof typeof ZONE_STATUS_META>).map((st) => (
          <span key={st} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: ZONE_STATUS_META[st].colorHex }}
            />
            {ZONE_STATUS_META[st].shortLabel}
          </span>
        ))}
        <span className="ml-auto text-[11px]">
          El tamaño del círculo refleja el volumen de votos por localidad.
        </span>
      </div>
    </div>
  );
}
