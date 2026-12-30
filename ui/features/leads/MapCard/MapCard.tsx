import { isMapUrl, MAP_CREDIT, mapPosition } from "@testabc/shared";
import type { LeadDetail } from "@/lib/types/types";
import styles from "./MapCard.module.css";

const AROUND = { lon: 0.006, lat: 0.003 };

/** Where the open map shows the company. The picture comes from OpenStreetMap, which gets only the position. */
export function MapCard({ sources }: { sources: LeadDetail["sources"] }) {
  const source = sources.find((one) => isMapUrl(one.source_url));
  const position = source && mapPosition(source.source_url);
  if (!source || !position) {
    return <section className="card"><h2>On the map</h2><p className="muted">Not found on the open map. A new run looks again.</p></section>;
  }
  const { lat, lon } = position;
  const box = [lon - AROUND.lon, lat - AROUND.lat, lon + AROUND.lon, lat + AROUND.lat].map((edge) => edge.toFixed(5)).join(",");
  return (
    <section className="card">
      <h2>On the map</h2>
      <iframe className={styles.map} title="Map of the company's place" loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups"
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(box)}&layer=mapnik&marker=${lat}%2C${lon}`} />
      <a href={source.source_url} target="_blank" rel="noopener noreferrer">See this place in the open data</a>
      <p className={styles.credit}>Place data: {MAP_CREDIT}. Map picture: © OpenStreetMap contributors.</p>
    </section>
  );
}
