import {
  pgTable,
  serial,
  text,
  doublePrecision,
  timestamp,
  boolean,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const videosTable = pgTable("videos", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  videoUrl: text("video_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  durationSec: doublePrecision("duration_sec").notNull().default(0),
  captionsUrl: text("captions_url"),
  // "live" quando o vídeo nasceu de uma gravação da Live; "upload" no resto.
  // Separa as duas listas na home sem precisar de outra tabela.
  source: text("source").notNull().default("upload"),
  showInteractionMarkers: boolean("show_interaction_markers")
    .notNull()
    .default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertVideoSchema = createInsertSchema(videosTable).omit({
  id: true,
  createdAt: true,
});
export type InsertVideo = z.infer<typeof insertVideoSchema>;
export type Video = typeof videosTable.$inferSelect;
