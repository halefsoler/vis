import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  doublePrecision,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { videosTable } from "./videos";

export const interactionsTable = pgTable("interactions", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id")
    .notNull()
    .references(() => videosTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  timeSec: doublePrecision("time_sec").notNull(),
  endTimeSec: doublePrecision("end_time_sec"),
  pauseOnShow: boolean("pause_on_show").notNull().default(true),
  // Ação ao exibir: pause | pause_blur | blur | skip
  action: text("action").notNull().default("pause"),
  // Duração do efeito para a ação "blur" (sem pausar), em segundos
  blurDurationSec: doublePrecision("blur_duration_sec"),
  x: doublePrecision("x").notNull().default(30),
  y: doublePrecision("y").notNull().default(20),
  width: doublePrecision("width").notNull().default(40),
  height: doublePrecision("height").notNull().default(50),
  config: jsonb("config").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertInteractionSchema = createInsertSchema(
  interactionsTable,
).omit({ id: true, createdAt: true });
export type InsertInteraction = z.infer<typeof insertInteractionSchema>;
export type Interaction = typeof interactionsTable.$inferSelect;
