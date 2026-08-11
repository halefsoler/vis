import { pgTable, serial, integer, text, timestamp, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { interactionsTable } from "./interactions";
import { videosTable } from "./videos";

/**
 * Ligação entre dois cards, criada por quem edita.
 *
 * Antes as linhas do canvas eram apenas um retrato da ordem do tempo: o card
 * das 00:13 aparecia ligado ao das 00:19 porque um vem antes do outro, e não
 * havia o que desconectar. Guardando a ligação, ela passa a ser uma decisão —
 * dá para tirar, religar em outro card e, mais adiante, ramificar o vídeo.
 *
 * O `videoId` é redundante em relação aos cards, mas evita ter que cruzar duas
 * tabelas para listar as ligações de um projeto.
 */
export const interactionLinksTable = pgTable(
  "interaction_links",
  {
    id: serial("id").primaryKey(),
    videoId: integer("video_id")
      .notNull()
      .references(() => videosTable.id, { onDelete: "cascade" }),
    fromId: integer("from_id")
      .notNull()
      .references(() => interactionsTable.id, { onDelete: "cascade" }),
    toId: integer("to_id")
      .notNull()
      .references(() => interactionsTable.id, { onDelete: "cascade" }),
    // Borda de saída e de chegada, para a curva nascer e terminar onde o
    // usuário puxou em vez de sempre no mesmo lado.
    fromSide: text("from_side").notNull().default("right"),
    toSide: text("to_side").notNull().default("left"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  // A mesma dupla não se liga duas vezes: religar substitui, não acumula.
  (table) => ({
    uniquePair: unique("interaction_links_pair").on(table.fromId, table.toId),
  }),
);

export const insertInteractionLinkSchema = createInsertSchema(interactionLinksTable).omit({
  id: true,
  createdAt: true,
});

export type InteractionLink = typeof interactionLinksTable.$inferSelect;
export type InsertInteractionLink = z.infer<typeof insertInteractionLinkSchema>;
