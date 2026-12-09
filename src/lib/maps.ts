/** Navigation deep links (open the rider's maps app; no API key needed). */
export type Place = { lat?: number | null; lng?: number | null; text: string };

export function directionsUrl(p: Place) {
  const dest = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : p.text;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=driving`;
}

export function wazeUrl(p: Place) {
  return p.lat != null && p.lng != null ? `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(p.text)}&navigate=yes`;
}
