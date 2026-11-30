"use client";
// Privacy-friendly map (spec §23 "location map, subject to consent"): nothing is loaded from a
// third party until the visitor chooses to; the address and a directions link work without it.
import { useState } from "react";
import { Icon } from "../Icon";

export function MapEmbed({ lat, lng, zoom, title, labels }: { lat: number; lng: number; zoom: number; title: string; labels: { load: string; consent: string; openOsm: string } }) {
  const [loaded, setLoaded] = useState(false);
  const d = 0.012 / Math.max(1, zoom - 13);
  const bbox = [lng - d * 1.6, lat - d, lng + d * 1.6, lat + d].map((n) => n.toFixed(5)).join(",");
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
  const osm = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=${zoom}/${lat}/${lng}`;
  return (
    <div className="map-frame">
      {loaded ? (
        <iframe src={src} title={title} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <div className="map-placeholder">
          <span className="map-pin" aria-hidden="true"><Icon name="mapPin" /></span>
          <button type="button" className="btn btn-primary" onClick={() => setLoaded(true)}>{labels.load}</button>
          <p>{labels.consent}</p>
        </div>
      )}
      <a className="map-osm-link" href={osm} target="_blank" rel="noopener noreferrer">{labels.openOsm} ↗</a>
    </div>
  );
}
