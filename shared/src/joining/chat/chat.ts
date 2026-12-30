import { z } from "zod";

export const chatPostSchema = z.object({ body: z.string().trim().min(1).max(1000) });

/** One message as a reader sees it. Never a full name, a phone number or an address. */
export interface ChatMessage {
  id: number; author: string; district: string | null;
  /** Written by our own team. */
  team: boolean;
  mine: boolean; body: string; at: string;
}
