import {
  pgTable,
  serial,
  integer,
  text,
  jsonb,
  timestamp,
  doublePrecision,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { videosTable } from "./videos";

export const teamMembersTable = pgTable("team_members", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  // editor | viewer | commenter
  role: text("role").notNull().default("viewer"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const commentsTable = pgTable("comments", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id")
    .notNull()
    .references(() => videosTable.id, { onDelete: "cascade" }),
  author: text("author").notNull(),
  body: text("body").notNull(),
  // IDs de interações (cards) vinculadas a este comentário
  interactionIds: jsonb("interaction_ids").notNull().default([]),
  // Onde a nota fica fixada no canvas do editor. Nulo = comentário antigo,
  // que vive só na lista lateral.
  canvasX: doublePrecision("canvas_x"),
  canvasY: doublePrecision("canvas_y"),
  // Momento do vídeo em que o comentário foi escrito.
  timeSec: doublePrecision("time_sec"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertTeamMemberSchema = createInsertSchema(
  teamMembersTable,
).omit({ id: true, createdAt: true });
export type InsertTeamMember = z.infer<typeof insertTeamMemberSchema>;
export type TeamMember = typeof teamMembersTable.$inferSelect;

export const insertCommentSchema = createInsertSchema(commentsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertComment = z.infer<typeof insertCommentSchema>;
export type Comment = typeof commentsTable.$inferSelect;
