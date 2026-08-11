import { Router, type IRouter } from "express";
import { validateInteractionConfig } from "../lib/safe-url";
import { eq, desc, asc, sql, inArray } from "drizzle-orm";
import {
  db,
  videosTable,
  interactionsTable,
  interactionLinksTable,
  leadsTable,
  brandingTable,
} from "@workspace/db";
import {
  ListVideosResponse,
  CreateVideoBody,
  CreateVideoResponse,
  GetVideoParams,
  GetVideoResponse,
  UpdateVideoParams,
  UpdateVideoBody,
  UpdateVideoResponse,
  DeleteVideoParams,
  ListInteractionsParams,
  ListInteractionsResponse,
  ListInteractionLinksParams,
  ListInteractionLinksResponse,
  CreateInteractionLinkParams,
  CreateInteractionLinkBody,
  CreateInteractionLinkResponse,
  DeleteInteractionLinkParams,
  CreateInteractionParams,
  CreateInteractionBody,
  CreateInteractionResponse,
  UpdateInteractionParams,
  UpdateInteractionBody,
  UpdateInteractionResponse,
  DeleteInteractionParams,
  SubmitLeadParams,
  SubmitLeadBody,
  SubmitLeadResponse,
  ListVideoLeadsParams,
  ListVideoLeadsResponse,
  GetBrandingParams,
  GetBrandingResponse,
  UpdateBrandingParams,
  UpdateBrandingBody,
  UpdateBrandingResponse,
  GetSummaryResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const ser = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});


// ---- Videos ----

router.get("/videos", async (_req, res): Promise<void> => {
  const videos = await db
    .select()
    .from(videosTable)
    .orderBy(desc(videosTable.createdAt));
  res.json(ListVideosResponse.parse(videos.map(ser)));
});

router.post("/videos", async (req, res): Promise<void> => {
  const parsed = CreateVideoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [video] = await db
    .insert(videosTable)
    .values({ durationSec: 0, ...parsed.data })
    .returning();
  if (!video) {
    res.status(500).json({ error: "Failed to create video" });
    return;
  }
  await db.insert(brandingTable).values({ videoId: video.id });
  res.status(201).json(CreateVideoResponse.parse(ser(video)));
});

router.get("/videos/:id", async (req, res): Promise<void> => {
  const params = GetVideoParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [video] = await db
    .select()
    .from(videosTable)
    .where(eq(videosTable.id, params.data.id));
  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  res.json(GetVideoResponse.parse(ser(video)));
});

router.patch("/videos/:id", async (req, res): Promise<void> => {
  const params = UpdateVideoParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateVideoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [video] = await db
    .update(videosTable)
    .set(parsed.data)
    .where(eq(videosTable.id, params.data.id))
    .returning();
  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  res.json(UpdateVideoResponse.parse(ser(video)));
});

router.delete("/videos/:id", async (req, res): Promise<void> => {
  const params = DeleteVideoParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db.delete(videosTable).where(eq(videosTable.id, params.data.id));
  res.sendStatus(204);
});

// ---- Interactions ----

router.get("/videos/:id/interactions", async (req, res): Promise<void> => {
  const params = ListInteractionsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const items = await db
    .select()
    .from(interactionsTable)
    .where(eq(interactionsTable.videoId, params.data.id))
    .orderBy(asc(interactionsTable.timeSec));
  res.json(ListInteractionsResponse.parse(items.map(ser)));
});


// Regras de negócio do campo "action"
function isMandatoryInteraction(kind: string, config: unknown): boolean {
  if (kind === "quiz") return true;
  const fields = (config as { fields?: { required?: boolean }[] } | null)?.fields;
  return Array.isArray(fields) && fields.some((f) => f?.required === true);
}

function validateActionRules(data: {
  action?: string;
  blurDurationSec?: number | null;
  kind: string;
  config: unknown;
}): string | null {
  if (data.action === "skip" && isMandatoryInteraction(data.kind, data.config)) {
    return "A ação 'skip' não é permitida em interações com perguntas obrigatórias";
  }
  if (
    data.blurDurationSec !== undefined &&
    data.blurDurationSec !== null &&
    (!Number.isFinite(data.blurDurationSec) || data.blurDurationSec < 1)
  ) {
    return "blurDurationSec deve ser um número maior ou igual a 1";
  }
  return null;
}

router.post("/videos/:id/interactions", async (req, res): Promise<void> => {
  const params = CreateInteractionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = CreateInteractionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const configError = validateInteractionConfig(parsed.data.config);
  if (configError) {
    res.status(400).json({ error: configError });
    return;
  }
  const actionError = validateActionRules({
    action: parsed.data.action,
    blurDurationSec: parsed.data.blurDurationSec,
    kind: parsed.data.kind,
    config: parsed.data.config ?? {},
  });
  if (actionError) {
    res.status(400).json({ error: actionError });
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
  const [item] = await db
    .insert(interactionsTable)
    .values({
      videoId: params.data.id,
      ...parsed.data,
      config: parsed.data.config ?? {},
    })
    .returning();
  res.status(201).json(CreateInteractionResponse.parse(ser(item!)));
});

router.patch("/interactions/:id", async (req, res): Promise<void> => {
  const params = UpdateInteractionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateInteractionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const configError = validateInteractionConfig(parsed.data.config);
  if (configError) {
    res.status(400).json({ error: configError });
    return;
  }
  const [existing] = await db
    .select()
    .from(interactionsTable)
    .where(eq(interactionsTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Interaction not found" });
    return;
  }
  const merged = {
    action: parsed.data.action ?? existing.action,
    blurDurationSec:
      parsed.data.blurDurationSec !== undefined
        ? parsed.data.blurDurationSec
        : existing.blurDurationSec,
    kind: existing.kind,
    config: parsed.data.config ?? existing.config,
  };
  const actionError = validateActionRules(merged);
  if (actionError) {
    res.status(400).json({ error: actionError });
    return;
  }
  const [item] = await db
    .update(interactionsTable)
    .set(parsed.data)
    .where(eq(interactionsTable.id, params.data.id))
    .returning();
  if (!item) {
    res.status(404).json({ error: "Interaction not found" });
    return;
  }
  res.json(UpdateInteractionResponse.parse(ser(item)));
});

/**
 * Ligações entre cards. São dado próprio, e não um retrato da ordem do tempo:
 * quem edita cria, remove e religa como quiser.
 */
router.get("/videos/:id/links", async (req, res): Promise<void> => {
  const params = ListInteractionLinksParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const items = await db
    .select()
    .from(interactionLinksTable)
    .where(eq(interactionLinksTable.videoId, params.data.id));
  res.json(ListInteractionLinksResponse.parse(items.map(ser)));
});

router.post("/videos/:id/links", async (req, res): Promise<void> => {
  const params = CreateInteractionLinkParams.safeParse(req.params);
  const body = CreateInteractionLinkBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: (params.error ?? body.error)?.message });
    return;
  }
  if (body.data.fromId === body.data.toId) {
    res.status(400).json({ error: "Um card não se liga a si mesmo." });
    return;
  }

  // Os dois cards precisam ser deste vídeo: ligar cards de projetos
  // diferentes desenharia uma linha que nunca aparece em lugar nenhum.
  const ends = await db
    .select()
    .from(interactionsTable)
    .where(inArray(interactionsTable.id, [body.data.fromId, body.data.toId]));
  const belong = ends.length === 2 && ends.every((i) => i.videoId === params.data.id);
  if (!belong) {
    res.status(400).json({ error: "Cards inválidos para este vídeo." });
    return;
  }

  // Religar a mesma dupla substitui em vez de acumular.
  const [created] = await db
    .insert(interactionLinksTable)
    .values({
      videoId: params.data.id,
      fromId: body.data.fromId,
      toId: body.data.toId,
      fromSide: body.data.fromSide ?? "right",
      toSide: body.data.toSide ?? "left",
    })
    .onConflictDoUpdate({
      target: [interactionLinksTable.fromId, interactionLinksTable.toId],
      set: {
        fromSide: body.data.fromSide ?? "right",
        toSide: body.data.toSide ?? "left",
      },
    })
    .returning();

  res.status(201).json(CreateInteractionLinkResponse.parse(ser(created)));
});

router.delete("/links/:id", async (req, res): Promise<void> => {
  const params = DeleteInteractionLinkParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db.delete(interactionLinksTable).where(eq(interactionLinksTable.id, params.data.id));
  res.status(204).end();
});

router.delete("/interactions/:id", async (req, res): Promise<void> => {
  const params = DeleteInteractionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db
    .delete(interactionsTable)
    .where(eq(interactionsTable.id, params.data.id));
  // Remove o vínculo deste card em comentários (evita links órfãos)
  await db.execute(sql`
    UPDATE comments
    SET interaction_ids = (
      SELECT COALESCE(jsonb_agg(el), '[]'::jsonb)
      FROM jsonb_array_elements(interaction_ids) el
      WHERE el <> to_jsonb(${params.data.id}::int)
    )
    WHERE interaction_ids @> to_jsonb(${params.data.id}::int)
  `);
  res.sendStatus(204);
});

// ---- Leads ----

router.post("/interactions/:id/leads", async (req, res): Promise<void> => {
  const params = SubmitLeadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = SubmitLeadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [interaction] = await db
    .select()
    .from(interactionsTable)
    .where(eq(interactionsTable.id, params.data.id));
  if (!interaction) {
    res.status(404).json({ error: "Interaction not found" });
    return;
  }
  const [lead] = await db
    .insert(leadsTable)
    .values({
      interactionId: interaction.id,
      videoId: interaction.videoId,
      data: parsed.data.data,
    })
    .returning();
  res.status(201).json(SubmitLeadResponse.parse(ser(lead!)));
});

router.get("/videos/:id/leads", async (req, res): Promise<void> => {
  const params = ListVideoLeadsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const leads = await db
    .select()
    .from(leadsTable)
    .where(eq(leadsTable.videoId, params.data.id))
    .orderBy(desc(leadsTable.createdAt));
  res.json(ListVideoLeadsResponse.parse(leads.map(ser)));
});

// ---- Branding ----

router.get("/videos/:id/branding", async (req, res): Promise<void> => {
  const params = GetBrandingParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  let [branding] = await db
    .select()
    .from(brandingTable)
    .where(eq(brandingTable.videoId, params.data.id));
  if (!branding) {
    [branding] = await db
      .insert(brandingTable)
      .values({ videoId: params.data.id })
      .returning();
  }
  res.json(GetBrandingResponse.parse(branding));
});

router.patch("/videos/:id/branding", async (req, res): Promise<void> => {
  const params = UpdateBrandingParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateBrandingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [existing] = await db
    .select({ videoId: brandingTable.videoId })
    .from(brandingTable)
    .where(eq(brandingTable.videoId, params.data.id));
  let branding;
  if (existing) {
    [branding] = await db
      .update(brandingTable)
      .set(parsed.data)
      .where(eq(brandingTable.videoId, params.data.id))
      .returning();
  } else {
    [branding] = await db
      .insert(brandingTable)
      .values({ videoId: params.data.id, ...parsed.data })
      .returning();
  }
  res.json(UpdateBrandingResponse.parse(branding));
});

// ---- Summary ----

router.get("/summary", async (_req, res): Promise<void> => {
  const [videoCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videosTable);
  const [interactionCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(interactionsTable);
  const [leadCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(leadsTable);
  const byKind = await db
    .select({
      kind: interactionsTable.kind,
      count: sql<number>`count(*)::int`,
    })
    .from(interactionsTable)
    .groupBy(interactionsTable.kind);
  const recentLeads = await db
    .select()
    .from(leadsTable)
    .orderBy(desc(leadsTable.createdAt))
    .limit(10);

  res.json(
    GetSummaryResponse.parse({
      totalVideos: videoCount?.count ?? 0,
      totalInteractions: interactionCount?.count ?? 0,
      totalLeads: leadCount?.count ?? 0,
      interactionsByKind: byKind,
      recentLeads: recentLeads.map(ser),
    }),
  );
});

export default router;
