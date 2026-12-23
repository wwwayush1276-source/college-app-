import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Compass,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  Navigation,
  Pentagon,
  Plus,
  Save,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  CampusMapCanvas,
  type MapLayerType,
  type MapMode,
} from '../components/map/CampusMapCanvas';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import { CampusMapSaveSchema, CampusMarkerSchema, CampusZoneSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { LAYOUT_PRESETS } from '../theme/presets';
import type {
  CampusCenter,
  CampusMapMarker,
  CampusMapZone,
  CampusMarkerCategory,
} from '../types/domain';

interface NominatimHit {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

const DEFAULT_CENTER: CampusCenter = { lat: 26.7314, lng: 83.4332, zoom: 17 };
const CATEGORIES: CampusMarkerCategory[] = ['Academic', 'Hostel', 'Dining', 'Admin', 'Emergency'];

export const CampusMapPage: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { role, logAuditEvent } = useAuth();
  const isAdmin = role === 'college_admin';

  const [center, setCenter] = useState<CampusCenter>(DEFAULT_CENTER);
  const [liveCamera, setLiveCamera] = useState<CampusCenter>(DEFAULT_CENTER);
  const [centerTrigger, setCenterTrigger] = useState(0);
  const [markers, setMarkers] = useState<CampusMapMarker[]>([]);
  const [zones, setZones] = useState<CampusMapZone[]>([]);
  const [schemaMissingCols, setSchemaMissingCols] = useState(false);

  const [mapType, setMapType] = useState<MapLayerType>('roadmap');
  const [mode, setMode] = useState<MapMode>('view');
  const [selectedMarker, setSelectedMarker] = useState<CampusMapMarker | null>(null);

  // Admin Nominatim College Location Search
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeHits, setPlaceHits] = useState<NominatimHit[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);

  // Student filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | CampusMarkerCategory>('All');

  // Admin Pin Form
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [pinForm, setPinForm] = useState<{
    name: string;
    category: CampusMarkerCategory;
    description: string;
    lat: number;
    lng: number;
  }>({
    name: '',
    category: 'Academic',
    description: '',
    lat: DEFAULT_CENTER.lat,
    lng: DEFAULT_CENTER.lng,
  });

  // Admin Zone Form
  const [drawingPaths, setDrawingPaths] = useState<Array<{ lat: number; lng: number }>>([]);
  const [zoneForm, setZoneForm] = useState({
    name: '',
    category: 'Hostel Zone',
    color: tenant?.palette.primary ?? LAYOUT_PRESETS.modern_dark.palette.primary,
  });

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMapData = useCallback(async () => {
    if (!tenant) return;
    const { data, error } = await supabase
      .from('colleges')
      .select('*')
      .eq('id', tenant.id)
      .single();

    if (error || !data) return;

    const row = data as Record<string, unknown>;
    const hasCols = 'campus_center' in row && 'map_markers' in row && 'map_zones' in row;
    setSchemaMissingCols(!hasCols);

    const loadedCenter = (row.campus_center as CampusCenter | undefined) ?? DEFAULT_CENTER;
    const loadedMarkers = Array.isArray(row.map_markers) ? (row.map_markers as CampusMapMarker[]) : [];
    const loadedZones = Array.isArray(row.map_zones) ? (row.map_zones as CampusMapZone[]) : [];

    setCenter(loadedCenter);
    setLiveCamera(loadedCenter);
    setMarkers(loadedMarkers);
    setZones(loadedZones);
    setPinForm((prev) => ({ ...prev, lat: loadedCenter.lat, lng: loadedCenter.lng }));
    setCenterTrigger((c) => c + 1);
  }, [tenant?.id]);

  useEffect(() => {
    loadMapData();
  }, [loadMapData]);

  if (!tenant) return null;

  const filteredMarkers = markers.filter((m) => {
    const matchesCat = catFilter === 'All' || m.category === catFilter;
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.category.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  const handleNominatimSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (q.length < 2) return;
    setSearchingPlace(true);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Geocoding lookup unavailable');
      const json = (await res.json()) as NominatimHit[];
      setPlaceHits(json);
      if (json.length === 0) {
        setStatusMsg({ type: 'err', text: `No locations matched "${q}".` });
      }
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to reach OpenStreetMap search',
      });
    } finally {
      setSearchingPlace(false);
    }
  };

  const selectNominatimHit = (hit: NominatimHit) => {
    const next: CampusCenter = {
      lat: Number(Number(hit.lat).toFixed(6)),
      lng: Number(Number(hit.lon).toFixed(6)),
      zoom: 17,
    };
    setCenter(next);
    setLiveCamera(next);
    setPinForm((prev) => ({ ...prev, lat: next.lat, lng: next.lng }));
    setCenterTrigger((c) => c + 1);
    setPlaceHits([]);
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (!isAdmin) return;
    if (mode === 'pin') {
      setPinForm((prev) => ({ ...prev, lat, lng }));
    } else if (mode === 'zone') {
      setDrawingPaths((prev) => [...prev, { lat, lng }]);
    }
  };

  const handleMarkerDragEnd = (id: string, lat: number, lng: number) => {
    setMarkers((prev) => prev.map((m) => (m.id === id ? { ...m, lat, lng } : m)));
    if (selectedMarker?.id === id) {
      setSelectedMarker({ ...selectedMarker, lat, lng });
    }
    if (editingPinId === id) {
      setPinForm((prev) => ({ ...prev, lat, lng }));
    }
  };

  const handleSelectMarker = (m: CampusMapMarker | null) => {
    setSelectedMarker(m);
    if (m && isAdmin && mode === 'pin') {
      setEditingPinId(m.id);
      setPinForm({
        name: m.name,
        category: m.category,
        description: m.description,
        lat: m.lat,
        lng: m.lng,
      });
    }
  };

  const handleAddOrUpdatePin = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const id = editingPinId ?? `pin-${Date.now()}`;
    const parsed = CampusMarkerSchema.safeParse({ id, ...pinForm });
    if (!parsed.success) {
      setStatusMsg({ type: 'err', text: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }

    if (editingPinId) {
      setMarkers((prev) => prev.map((m) => (m.id === editingPinId ? parsed.data : m)));
    } else {
      setMarkers((prev) => [...prev, parsed.data]);
    }
    setSelectedMarker(parsed.data);
    setEditingPinId(null);
    setPinForm({ name: '', category: 'Academic', description: '', lat: center.lat, lng: center.lng });
  };

  const handleDeletePin = (id: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== id));
    if (selectedMarker?.id === id) setSelectedMarker(null);
    if (editingPinId === id) setEditingPinId(null);
  };

  const handleAddZone = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const parsed = CampusZoneSchema.safeParse({
      id: `zone-${Date.now()}`,
      name: zoneForm.name,
      color: zoneForm.color,
      category: zoneForm.category,
      paths: drawingPaths,
    });
    if (!parsed.success) {
      setStatusMsg({ type: 'err', text: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }

    setZones((prev) => [...prev, parsed.data]);
    setDrawingPaths([]);
    setZoneForm({ name: '', category: 'Hostel Zone', color: tenant.palette.primary });
  };

  const handleDeleteZone = (id: string) => {
    setZones((prev) => prev.filter((z) => z.id !== id));
  };

  const handleSetCampusCenter = () => {
    setCenter(liveCamera);
    setStatusMsg({
      type: 'ok',
      text: `Campus center locked to (${liveCamera.lat}, ${liveCamera.lng}, zoom ${liveCamera.zoom}). Click "Save Campus Map" to persist.`,
    });
  };

  const handleSaveCampusMap = async () => {
    if (!isAdmin) return;
    setStatusMsg(null);

    const parsed = CampusMapSaveSchema.safeParse({
      campus_center: center,
      map_markers: markers,
      map_zones: zones,
    });
    if (!parsed.success) {
      setStatusMsg({ type: 'err', text: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }

    setSaving(true);
    const { error } = await supabase
      .from('colleges')
      .update({
        campus_center: parsed.data.campus_center,
        map_markers: parsed.data.map_markers,
        map_zones: parsed.data.map_zones,
      })
      .eq('id', tenant.id);
    setSaving(false);

    if (error) {
      setStatusMsg({ type: 'err', text: error.message });
      return;
    }

    await logAuditEvent({
      action: 'CAMPUS_MAP_UPDATED',
      targetType: 'college',
      targetId: tenant.id,
      metadata: { markers_count: markers.length, zones_count: zones.length, center },
      tenantId: tenant.id,
    });
    setStatusMsg({
      type: 'ok',
      text: `Campus Map saved to Supabase (${markers.length} pins, ${zones.length} zones).`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <MapPin className="h-6 w-6 cos-primary-text" />
            {isAdmin ? `${tenant.short_name} Campus Map Editor` : `${tenant.short_name} Campus Navigation`}
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            Powered by Leaflet &amp; OpenStreetMap • 100% free, zero API keys required
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Road / Satellite Layer Switcher */}
          <div className="inline-flex rounded-xl border cos-border cos-surface-muted p-1 text-xs">
            <button
              type="button"
              onClick={() => setMapType('roadmap')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                mapType === 'roadmap' ? 'cos-primary-bg' : 'cos-text-muted'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Road Map
            </button>
            <button
              type="button"
              onClick={() => setMapType('satellite')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                mapType === 'satellite' ? 'cos-primary-bg' : 'cos-text-muted'
              }`}
            >
              Satellite View
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={saving || schemaMissingCols}
              onClick={handleSaveCampusMap}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-secondary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving…' : 'Save Campus Map'}
            </button>
          )}
        </div>
      </div>

      {schemaMissingCols && (
        <div className="p-4 rounded-xl border cos-alert-warning text-xs">
          Database columns <code>campus_center</code>, <code>map_markers</code>, and <code>map_zones</code> are not yet added to <code>colleges</code>. Run the SQL snippet in Supabase SQL Editor to enable saving.
        </div>
      )}

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            statusMsg.type === 'ok' ? 'cos-alert-success' : 'cos-alert-danger'
          }`}
        >
          <Check className="h-4 w-4 shrink-0" /> {statusMsg.text}
        </div>
      )}

      {/* Admin Toolbar OR Student Search & Category Pills */}
      {isAdmin ? (
        <div className="cos-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('view')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                mode === 'view' ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface-muted'
              }`}
            >
              <Compass className="h-3.5 w-3.5" /> Pan / Inspect
            </button>
            <button
              type="button"
              onClick={() => setMode('pin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                mode === 'pin' ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface-muted'
              }`}
            >
              <Plus className="h-3.5 w-3.5" /> Add Building Pin
            </button>
            <button
              type="button"
              onClick={() => setMode('zone')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                mode === 'zone' ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface-muted'
              }`}
            >
              <Pentagon className="h-3.5 w-3.5" /> Draw Campus Area (Zone)
            </button>
          </div>

          <button
            type="button"
            onClick={handleSetCampusCenter}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border cos-border cos-surface-muted text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            <Crosshair className="h-3.5 w-3.5 cos-primary-text" /> Set Campus Center
          </button>
        </div>
      ) : (
        <div className="cos-card p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-56">
            <Search className="h-4 w-4 cos-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Search campus locations"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search campus buildings, hostels, dining, or emergency points…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['All', ...CATEGORIES] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                  catFilter === c ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface-muted'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Map + Side Panel */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 cos-card p-2 overflow-hidden">
          <div className="w-full h-[460px] sm:h-[540px] rounded-xl overflow-hidden border cos-border">
            <CampusMapCanvas
              tenant={tenant}
              center={center}
              markers={filteredMarkers}
              zones={zones}
              selectedMarker={selectedMarker}
              onSelectMarker={handleSelectMarker}
              mapType={mapType}
              mode={isAdmin ? mode : 'view'}
              isAdmin={isAdmin}
              drawingPaths={drawingPaths}
              drawingColor={zoneForm.color}
              onMapClick={handleMapClick}
              onMarkerDragEnd={handleMarkerDragEnd}
              onCameraChange={setLiveCamera}
              centerTrigger={centerTrigger}
            />
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          {/* Admin: Free Nominatim College Search & Center Coordinates */}
          {isAdmin && (
            <div className="cos-card p-4 space-y-3">
              <div className="font-display font-bold text-sm flex items-center gap-2">
                <Search className="h-4 w-4 cos-primary-text" /> Find College / Set Center
              </div>

              <form onSubmit={handleNominatimSearch} className="flex gap-2">
                <input
                  aria-label="Search college name on OpenStreetMap"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Search college name (OpenStreetMap)…"
                  className="flex-1 px-3 py-1.5 rounded-xl border cos-border cos-surface-muted text-xs"
                />
                <button
                  type="submit"
                  disabled={searchingPlace}
                  className="px-3 py-1.5 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {searchingPlace ? '…' : 'Find'}
                </button>
              </form>

              {placeHits.length > 0 && (
                <div className="space-y-1 max-h-36 overflow-y-auto border cos-border rounded-xl p-1.5 cos-surface-muted">
                  {placeHits.map((hit) => (
                    <button
                      key={hit.place_id}
                      type="button"
                      onClick={() => selectNominatimHit(hit)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] hover:cos-surface transition cursor-pointer"
                    >
                      {hit.display_name}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="cos-text-muted">Lat</span>
                  <input
                    type="number"
                    step="0.0001"
                    value={center.lat}
                    onChange={(e) => setCenter({ ...center, lat: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded-lg border cos-border cos-surface-muted font-mono-code"
                  />
                </label>
                <label className="space-y-1">
                  <span className="cos-text-muted">Lng</span>
                  <input
                    type="number"
                    step="0.0001"
                    value={center.lng}
                    onChange={(e) => setCenter({ ...center, lng: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded-lg border cos-border cos-surface-muted font-mono-code"
                  />
                </label>
                <label className="space-y-1">
                  <span className="cos-text-muted">Zoom</span>
                  <input
                    type="number"
                    min={1}
                    max={22}
                    value={center.zoom}
                    onChange={(e) => setCenter({ ...center, zoom: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded-lg border cos-border cos-surface-muted font-mono-code"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => setCenterTrigger((c) => c + 1)}
                className="w-full py-1.5 rounded-lg border cos-border cos-surface-muted text-xs font-semibold cursor-pointer"
              >
                Center Map to Coordinates
              </button>
            </div>
          )}

          {/* Admin: Add / Edit Building Pin Form */}
          {isAdmin && mode === 'pin' && (
            <form onSubmit={handleAddOrUpdatePin} className="cos-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-sm">
                  {editingPinId ? 'Edit Building Pin' : 'Drop Building Pin'}
                </h2>
                {editingPinId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPinId(null);
                      setPinForm({ name: '', category: 'Academic', description: '', lat: center.lat, lng: center.lng });
                    }}
                    className="text-[11px] cos-text-muted underline cursor-pointer"
                  >
                    New Pin
                  </button>
                )}
              </div>
              <p className="text-[11px] cos-text-muted">
                Click anywhere on the map to set coordinates or drag existing pins.
              </p>
              <div className="space-y-1">
                <label htmlFor="map-pin-name" className="block text-xs font-medium cos-text">
                  Building Name <span className="cos-danger-text">*</span>
                </label>
                <input
                  id="map-pin-name"
                  required
                  placeholder="e.g. Turing Hall"
                  value={pinForm.name}
                  onChange={(e) => setPinForm({ ...pinForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="map-pin-category" className="block text-xs font-medium cos-text">
                  Category <span className="cos-danger-text">*</span>
                </label>
                <select
                  id="map-pin-category"
                  value={pinForm.category}
                  onChange={(e) => setPinForm({ ...pinForm, category: e.target.value as CampusMarkerCategory })}
                  className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="map-pin-description" className="block text-xs font-medium cos-text">
                  Description
                </label>
                <textarea
                  id="map-pin-description"
                  rows={2}
                  placeholder="e.g. CSE labs and seminar rooms, open 8 AM–8 PM"
                  value={pinForm.description}
                  onChange={(e) => setPinForm({ ...pinForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
                />
              </div>
              <div className="text-[11px] font-mono-code cos-text-muted">
                Coords: {pinForm.lat.toFixed(5)}, {pinForm.lng.toFixed(5)}
              </div>
              <button type="submit" className="w-full py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer">
                {editingPinId ? 'Update Pin' : 'Add Building Pin'}
              </button>
            </form>
          )}

          {/* Admin: Draw Campus Area (Zone) Form */}
          {isAdmin && mode === 'zone' && (
            <form onSubmit={handleAddZone} className="cos-card p-4 space-y-3">
              <h2 className="font-display font-bold text-sm">Draw Campus Area (Zone)</h2>
              <p className="text-[11px] cos-text-muted">
                Click 3+ points on the map to outline an area ({drawingPaths.length} points placed).
              </p>
              <div className="space-y-1">
                <label htmlFor="map-zone-name" className="block text-xs font-medium cos-text">
                  Area Label <span className="cos-danger-text">*</span>
                </label>
                <input
                  id="map-zone-name"
                  required
                  placeholder="e.g. Hostel Zone"
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
                />
              </div>
              <div className="flex gap-2 items-end">
                <div className="flex-1 space-y-1">
                  <label htmlFor="map-zone-category" className="block text-xs font-medium cos-text">
                    Zone Category <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="map-zone-category"
                    required
                    placeholder="e.g. Residential"
                    value={zoneForm.category}
                    onChange={(e) => setZoneForm({ ...zoneForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="map-zone-color" className="block text-xs font-medium cos-text">
                    Shade
                  </label>
                  <input
                    id="map-zone-color"
                    type="color"
                    value={zoneForm.color}
                    onChange={(e) => setZoneForm({ ...zoneForm, color: e.target.value })}
                    className="h-9 w-12 rounded cursor-pointer border cos-border bg-transparent"
                    title="Zone shade color"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={drawingPaths.length === 0}
                  onClick={() => setDrawingPaths((p) => p.slice(0, -1))}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border cos-border text-xs disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo Point
                </button>
                <button
                  type="button"
                  disabled={drawingPaths.length === 0}
                  onClick={() => setDrawingPaths([])}
                  className="flex-1 py-1.5 rounded-lg border cos-border text-xs disabled:opacity-40 cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <button
                type="submit"
                disabled={drawingPaths.length < 3}
                className="w-full py-2 rounded-xl cos-primary-bg text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Finish Area Zone ({drawingPaths.length} pts)
              </button>
            </form>
          )}

          {/* Selected Building Details + Walking Directions */}
          {selectedMarker && (
            <div className="cos-card p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full cos-badge-info">
                    {selectedMarker.category}
                  </span>
                  <h3 className="font-display font-bold text-base mt-1">{selectedMarker.name}</h3>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDeletePin(selectedMarker.id)}
                    className="p-1.5 rounded-lg border cos-border cos-danger-text cursor-pointer"
                    aria-label={`Delete pin ${selectedMarker.name}`}
                    title="Delete building pin"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {selectedMarker.description && (
                <p className="text-xs cos-text-muted">{selectedMarker.description}</p>
              )}
              <div className="text-[11px] font-mono-code cos-text-muted">
                {selectedMarker.lat.toFixed(5)}, {selectedMarker.lng.toFixed(5)}
              </div>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${selectedMarker.lat},${selectedMarker.lng}&travelmode=walking`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl cos-primary-bg text-xs font-semibold"
              >
                <Navigation className="h-3.5 w-3.5" /> Get Walking Directions <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {/* Campus Locations & Zones Directory */}
          <div className="cos-card p-4 space-y-3 max-h-64 overflow-y-auto">
            <div className="text-xs font-bold uppercase tracking-wider cos-text-muted">
              Buildings ({filteredMarkers.length}) • Zones ({zones.length})
            </div>

            {filteredMarkers.length === 0 ? (
              <div className="text-xs cos-text-muted py-2">
                {isAdmin
                  ? 'No building pins yet. Switch to "Add Building Pin" and click the map to drop pins.'
                  : 'No matching buildings mapped for this filter.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredMarkers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedMarker(m);
                      setCenter({ lat: m.lat, lng: m.lng, zoom: Math.max(center.zoom, 17) });
                      setCenterTrigger((c) => c + 1);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between border transition cursor-pointer ${
                      selectedMarker?.id === m.id
                        ? 'cos-surface-muted cos-primary-text font-semibold cos-border'
                        : 'border-transparent hover:cos-surface-muted'
                    }`}
                  >
                    <span className="truncate">{m.name}</span>
                    <span className="text-[10px] cos-text-muted shrink-0">{m.category}</span>
                  </button>
                ))}
              </div>
            )}

            {zones.length > 0 && (
              <div className="pt-2 border-t cos-border space-y-1.5">
                {zones.map((z) => (
                  <div
                    key={z.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cos-surface-muted text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-3 w-3 rounded-sm shrink-0" style={{ backgroundColor: z.color }} />
                      <span className="truncate font-medium">{z.name}</span>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteZone(z.id)}
                        className="cos-danger-text cursor-pointer"
                        aria-label={`Delete zone ${z.name}`}
                        title="Delete zone"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
