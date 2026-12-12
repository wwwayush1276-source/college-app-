import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CircleMarker,
  MapContainer,
  Marker as LeafletMarker,
  Polygon as LeafletPolygon,
  Polyline as LeafletPolyline,
  Popup as LeafletPopup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { ExternalLink, Navigation } from 'lucide-react';
import type {
  CampusCenter,
  CampusMapMarker,
  CampusMapZone,
  CampusMarkerCategory,
  TenantBranding,
} from '../../types/domain';

export type MapMode = 'view' | 'pin' | 'zone';
export type MapLayerType = 'roadmap' | 'satellite';

interface CampusMapCanvasProps {
  tenant: TenantBranding;
  center: CampusCenter;
  markers: CampusMapMarker[];
  zones: CampusMapZone[];
  selectedMarker: CampusMapMarker | null;
  onSelectMarker: (marker: CampusMapMarker | null) => void;
  mapType: MapLayerType;
  mode: MapMode;
  isAdmin: boolean;
  drawingPaths: Array<{ lat: number; lng: number }>;
  drawingColor: string;
  onMapClick: (lat: number, lng: number) => void;
  onMarkerDragEnd?: (id: string, lat: number, lng: number) => void;
  onCameraChange?: (view: CampusCenter) => void;
  centerTrigger: number;
}

function categoryBadgeColor(cat: CampusMarkerCategory, tenant: TenantBranding): string {
  switch (cat) {
    case 'Academic':
      return tenant.palette.primary;
    case 'Hostel':
      return tenant.palette.secondary;
    case 'Dining':
      return tenant.palette.accent;
    case 'Admin':
      return tenant.palette.textMuted;
    case 'Emergency':
      return typeof document !== 'undefined'
        ? getComputedStyle(document.documentElement).getPropertyValue('--cos-danger').trim() || tenant.palette.primary
        : tenant.palette.primary;
  }
}

function buildDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
}

function createMarkerIcon(label: string, color: string, isSelected: boolean): L.DivIcon {
  const safeLabel = label.replace(/[<>&"']/g, '');
  const ring = isSelected
    ? 'box-shadow:0 0 0 3px var(--cos-on-primary), 0 6px 14px var(--cos-backdrop);transform:scale(1.08);'
    : 'box-shadow:0 2px 8px var(--cos-backdrop);';
  return L.divIcon({
    className: 'cos-leaflet-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:${color};color:var(--cos-on-primary);font-size:11px;font-weight:700;padding:3px 9px;border-radius:9999px;white-space:nowrap;border:2px solid var(--cos-on-primary);${ring}">${safeLabel}</div>
      <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${color};"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const LeafletController: React.FC<{
  center: CampusCenter;
  centerTrigger: number;
  onMapClick: (lat: number, lng: number) => void;
  onCameraChange?: (view: CampusCenter) => void;
}> = ({ center, centerTrigger, onMapClick, onCameraChange }) => {
  const map = useMap();

  useEffect(() => {
    map.setView([center.lat, center.lng], center.zoom);
  }, [map, centerTrigger]);

  useMapEvents({
    click(e) {
      onMapClick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
    moveend() {
      if (!onCameraChange) return;
      const c = map.getCenter();
      onCameraChange({
        lat: Number(c.lat.toFixed(6)),
        lng: Number(c.lng.toFixed(6)),
        zoom: map.getZoom(),
      });
    },
    zoomend() {
      if (!onCameraChange) return;
      const c = map.getCenter();
      onCameraChange({
        lat: Number(c.lat.toFixed(6)),
        lng: Number(c.lng.toFixed(6)),
        zoom: map.getZoom(),
      });
    },
  });

  return null;
};

export const CampusMapCanvas: React.FC<CampusMapCanvasProps> = ({
  tenant,
  center,
  markers,
  zones,
  selectedMarker,
  onSelectMarker,
  mapType,
  mode,
  isAdmin,
  drawingPaths,
  drawingColor,
  onMapClick,
  onMarkerDragEnd,
  onCameraChange,
  centerTrigger,
}) => {
  const tileUrl =
    mapType === 'satellite'
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const markerRefs = useRef<Record<string, L.Marker | null>>({});

  useEffect(() => {
    if (selectedMarker && markerRefs.current[selectedMarker.id]) {
      markerRefs.current[selectedMarker.id]?.openPopup();
    }
  }, [selectedMarker]);

  const markerIcons = useMemo(() => {
    const mapIcons: Record<string, L.DivIcon> = {};
    markers.forEach((m) => {
      mapIcons[m.id] = createMarkerIcon(
        m.name,
        categoryBadgeColor(m.category, tenant),
        selectedMarker?.id === m.id
      );
    });
    return mapIcons;
  }, [markers, tenant, selectedMarker]);

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={center.zoom}
      style={{ width: '100%', height: '100%', cursor: mode === 'view' ? 'grab' : 'crosshair' }}
    >
      <TileLayer
        key={mapType}
        url={tileUrl}
        attribution={mapType === 'satellite' ? 'Tiles &copy; Esri' : '&copy; OpenStreetMap contributors'}
      />
      <LeafletController
        center={center}
        centerTrigger={centerTrigger}
        onMapClick={onMapClick}
        onCameraChange={onCameraChange}
      />

      {zones.map((z) =>
        z.paths.length >= 3 ? (
          <LeafletPolygon
            key={z.id}
            positions={z.paths.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: z.color, fillColor: z.color, fillOpacity: 0.25, weight: 2 }}
          >
            <LeafletPopup>
              <div className="text-xs space-y-0.5">
                <div className="font-bold">{z.name}</div>
                <div className="opacity-75">{z.category}</div>
              </div>
            </LeafletPopup>
          </LeafletPolygon>
        ) : null
      )}

      {drawingPaths.length >= 2 && (
        <LeafletPolyline
          positions={drawingPaths.map((p) => [p.lat, p.lng])}
          pathOptions={{ color: drawingColor, weight: 3, dashArray: '6 4' }}
        />
      )}
      {drawingPaths.length >= 3 && (
        <LeafletPolygon
          positions={drawingPaths.map((p) => [p.lat, p.lng])}
          pathOptions={{ color: drawingColor, fillColor: drawingColor, fillOpacity: 0.2, weight: 2 }}
        />
      )}
      {drawingPaths.map((pt, idx) => (
        <CircleMarker
          key={`draft-pt-${idx}`}
          center={[pt.lat, pt.lng]}
          radius={5}
          pathOptions={{ color: 'var(--cos-on-primary)', fillColor: drawingColor, fillOpacity: 1, weight: 2 }}
        />
      ))}

      {markers.map((m) => (
        <LeafletMarker
          key={m.id}
          position={[m.lat, m.lng]}
          icon={markerIcons[m.id]}
          draggable={isAdmin && mode === 'pin'}
          ref={(el) => {
            markerRefs.current[m.id] = el;
          }}
          eventHandlers={{
            click: () => onSelectMarker(m),
            dragend: (ev) => {
              const ll = (ev.target as L.Marker).getLatLng();
              if (onMarkerDragEnd) {
                onMarkerDragEnd(m.id, Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
              }
            },
          }}
        >
          <LeafletPopup>
            <div className="space-y-1.5 min-w-44">
              <div
                className="text-[10px] font-bold uppercase tracking-wider"
                style={{ color: categoryBadgeColor(m.category, tenant) }}
              >
                {m.category}
              </div>
              <div className="font-bold text-sm">{m.name}</div>
              {m.description && <p className="text-xs opacity-80 m-0">{m.description}</p>}
              <div className="text-[11px] font-mono opacity-65">
                {m.lat.toFixed(5)}, {m.lng.toFixed(5)}
              </div>
              <a
                href={buildDirectionsUrl(m.lat, m.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold no-underline"
                style={{ backgroundColor: tenant.palette.primary, color: 'var(--cos-on-primary)' }}
              >
                <Navigation className="h-3 w-3" /> Get Walking Directions <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </LeafletPopup>
        </LeafletMarker>
      ))}
    </MapContainer>
  );
};
