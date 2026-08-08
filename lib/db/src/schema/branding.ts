import {
  pgTable,
  integer,
  text,
  doublePrecision,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { videosTable } from "./videos";

export const brandingTable = pgTable("branding", {
  videoId: integer("video_id")
    .primaryKey()
    .references(() => videosTable.id, { onDelete: "cascade" }),
  primaryColor: text("primary_color").notNull().default("#6EE7B7"),
  backgroundColor: text("background_color").notNull().default("#111113"),
  textColor: text("text_color").notNull().default("#FAFAFA"),
  fontFamily: text("font_family").notNull().default("Inter"),
  borderRadius: doublePrecision("border_radius").notNull().default(12),
  logoUrl: text("logo_url"),
});

export const insertBrandingSchema = createInsertSchema(brandingTable);
export type InsertBranding = z.infer<typeof insertBrandingSchema>;
export type Branding = typeof brandingTable.$inferSelect;
