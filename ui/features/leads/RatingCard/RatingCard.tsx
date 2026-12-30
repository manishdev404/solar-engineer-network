"use client";
import type { Rating } from "@testabc/shared";
import { useState } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import styles from "./RatingCard.module.css";

/** What customers say on Google Maps. It is asked only when a person wants it, because each question can cost money, and it is never stored, so it is also not kept for the next visit. */
export function RatingCard({ leadId }: { leadId: string }) {
  const [rating, setRating] = useState<Rating | null>(null);
  const { busy, error, run } = useAction();
  return (
    <section className="card">
      <h2>Customer reviews</h2>
      {!rating && <button disabled={busy} onClick={() => void run(async () => setRating(await api.rating(leadId)))}>{busy ? "Asking Google…" : "Show the Google rating"}</button>}
      {rating?.status === "found" && (
        <>
          <p className={styles.rating}>{rating.rating ?? "–"} <small>of 5, from {rating.reviews.toLocaleString("en-IN")} reviews</small></p>
          <a href={rating.url} target="_blank" rel="noopener noreferrer">Read them on Google Maps</a>
          <p className="muted">Source: Google Maps. Shown now and not stored.</p>
        </>
      )}
      {rating?.status === "not_found" && <p className="muted">Google Maps has no company with this name in this place.</p>}
      {rating?.status === "no_key" && <p className="muted">This needs a Google Places key: add GOOGLE_PLACES_API_KEY to ai/.env. The open map has no customer reviews.</p>}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
