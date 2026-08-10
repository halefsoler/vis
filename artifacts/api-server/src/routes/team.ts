import { Router, type IRouter } from "express";
import { eq, desc, asc, inArray } from "drizzle-orm";
import {
  db,
  teamMembersTable,
  commentsTable,
  videosTable,
  interactionsTable,
} from "@workspace/db";
import {
  ListTeamMembersResponse,
  CreateTeamMemberBody,
  CreateTeamMemberResponse,
  UpdateTeamMemberParams,
  UpdateTeamMemberBody,
  UpdateTeamMemberResponse,
  DeleteTeamMemberParams,
  ListCommentsParams,
  ListCommentsResponse,
  CreateCommentParams,
  CreateCommentBody,
  CreateCommentResponse,
  UpdateCommentParams,
  UpdateCommentBody,
  UpdateCommentResponse,
  DeleteCommentParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

const ser = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && (err as any).code === "23505";

/** Valida que todos os interactionIds existem e pertencem ao vídeo. */
async function validateInteractionIds(
  videoId: number,
  ids: number[],
): Promise<string | null> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return null;
  const rowsFull = await db
    .select({ id: interactionsTable.id, videoId: interactionsTable.videoId })
    .from(interactionsTable)
    .where(inArray(interactionsTable.id, unique));
  for (const id of unique) {
    const row = rowsFull.find((r) => r.id === id);
    if (!row) return `Interação ${id} não existe`;
    if (row.videoId !== videoId)
      return `Interação ${id} não pertence a este vídeo`;
  }
  return null;
}

// --- Team members ---

router.get("/team-members", async (_req, res): Promise<void> => {
  const members = await db
    .select()
    .from(teamMembersTable)
    .orderBy(desc(teamMembersTable.createdAt));
  res.json(ListTeamMembersResponse.parse(members.map(ser)));
});

router.post("/team-members", async (req, res): Promise<void> => {
  const parsed = CreateTeamMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  try {
    const [member] = await db
      .insert(teamMembersTable)
      .values({ email, role: parsed.data.role })
      .returning();
    res.status(201).json(CreateTeamMemberResponse.parse(ser(member!)));
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: "Este e-mail já foi convidado" });
      return;
    }
    throw err;
  }
});

router.patch("/team-members/:id", async (req, res): Promise<void> => {
  const params = UpdateTeamMemberParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateTeamMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [member] = await db
    .update(teamMembersTable)
    .set(parsed.data)
    .where(eq(teamMembersTable.id, params.data.id))
    .returning();
  if (!member) {
    res.status(404).json({ error: "Membro não encontrado" });
    return;
  }
  res.json(UpdateTeamMemberResponse.parse(ser(member)));
});

router.delete("/team-members/:id", async (req, res): Promise<void> => {
  const params = DeleteTeamMemberParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db
    .delete(teamMembersTable)
    .where(eq(teamMembersTable.id, params.data.id));
  res.status(204).send();
});

// --- Comments ---

router.get("/videos/:id/comments", async (req, res): Promise<void> => {
  const params = ListCommentsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const comments = await db
    .select()
    .from(commentsTable)
    .where(eq(commentsTable.videoId, params.data.id))
    .orderBy(asc(commentsTable.createdAt));
  res.json(ListCommentsResponse.parse(comments.map(ser)));
});

router.post("/videos/:id/comments", async (req, res): Promise<void> => {
  const params = CreateCommentParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = CreateCommentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [video] = await db
    .select({ id: videosTable.id })
    .from(videosTable)
    .where(eq(videosTable.id, params.data.id));
  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  const linkError = await validateInteractionIds(
    params.data.id,
    parsed.data.interactionIds ?? [],
  );
  if (linkError) {
    res.status(400).json({ error: linkError });
    return;
  }
  const [comment] = await db
    .insert(commentsTable)
    .values({
      videoId: params.data.id,
      author: parsed.data.author,
      body: parsed.data.body,
      interactionIds: parsed.data.interactionIds ?? [],
      // Posição no canvas e momento do vídeo (nulos em comentários da lista).
      canvasX: parsed.data.canvasX ?? null,
      canvasY: parsed.data.canvasY ?? null,
      timeSec: parsed.data.timeSec ?? null,
    })
    .returning();
  res.status(201).json(CreateCommentResponse.parse(ser(comment!)));
});

router.patch("/comments/:id", async (req, res): Promise<void> => {
  const params = UpdateCommentParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateCommentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.interactionIds) {
    const [existing] = await db
      .select({ videoId: commentsTable.videoId })
      .from(commentsTable)
      .where(eq(commentsTable.id, params.data.id));
    if (!existing) {
      res.status(404).json({ error: "Comentário não encontrado" });
      return;
    }
    const linkError = await validateInteractionIds(
      existing.videoId,
      parsed.data.interactionIds,
    );
    if (linkError) {
      res.status(400).json({ error: linkError });
      return;
    }
  }
  const [comment] = await db
    .update(commentsTable)
    .set(parsed.data)
    .where(eq(commentsTable.id, params.data.id))
    .returning();
  if (!comment) {
    res.status(404).json({ error: "Comentário não encontrado" });
    return;
  }
  res.json(UpdateCommentResponse.parse(ser(comment)));
});

router.delete("/comments/:id", async (req, res): Promise<void> => {
  const params = DeleteCommentParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db.delete(commentsTable).where(eq(commentsTable.id, params.data.id));
  res.status(204).send();
});

export default router;
