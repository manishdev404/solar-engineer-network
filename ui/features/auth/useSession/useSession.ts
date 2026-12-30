"use client";
import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/errorMessage/errorMessage";
import { clearStores } from "@/lib/stores/stores";
import { supabase } from "@/lib/supabase/supabase";

export function useSession() {
  const [status, setStatus] = useState<"loading" | "in" | "out">("loading");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      // Fires at once with the current session, and again on sign-out.
      const { data } = supabase().auth.onAuthStateChange((_event, session) => {
        if (!session) clearStores();
        setStatus(session ? "in" : "out");
      });
      return () => data.subscription.unsubscribe();
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }, []);
  return { status, error };
}
