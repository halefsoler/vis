import { Router, type IRouter } from "express";
import { eq, desc, asc, sql, and } from "drizzle-orm";
import {
  db,
  playlistsTable,
  playlistVideosTable,
  videosTable,
} from "@workspace/db";
import {
  ListPlaylistsResponse,
  CreatePlaylistBody,
  CreatePlaylistResponse,
  GetPlaylistParams,
  GetPlaylistResponse,
  UpdatePlaylistParams,
  UpdatePlaylistBody,
  UpdatePlaylistResponse,
  DeletePlaylistParams,
  AddPlaylistVideoParams,
  AddPlaylistVideoBody,
  AddPlaylistVideoResponse,
  RemovePlaylistVideoParams,
  ReorderPlaylistVideosParams,
  ReorderPlaylistVideosBody,
  ReorderPlaylistVideosResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const ser = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

async function loadPlaylistDetail(id: number) {
  const [playlist] = await db
    .select()
    .from(playlistsTable)
    .where(eq(playlistsTable.id, id));
  if (!playlist) return null;
  const items = await db
    .select({
      videoId: playlistVideosTable.videoId,
      position: playlistVideosTable.position,
      title: videosTable.title,
      description: videosTable.description,
      thumbnailUrl: videosTable.thumbnailUrl,
      durationSec: videosTable.durationSec,
    })
    .from(playlistVideosTable)
    .innerJoin(videosTable, eq(playlistVideosTable.videoId, videosTable.id))
    .where(eq(playlistVideosTable.playlistId, id))
    .orderBy(asc(playlistVideosTable.position));
  return { ...ser(playlist), items };
}

router.get("/playlists", async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      id: playlistsTable.id,
      name: playlistsTable.name,
      createdAt: playlistsTable.createdAt,
      videoCount: sql<number>`(select count(*)::int from ${playlistVideosTable} pv where pv.playlist_id = ${playlistsTable.id})`,
    })
    .from(playlistsTable)
    .orderBy(desc(playlistsTable.createdAt));
  res.json(ListPlaylistsResponse.parse(rows.map(ser)));
});

router.post("/playlists", async (req, res): Promise<void> => {
  const parsed = CreatePlaylistBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [playlist] = await db
    .insert(playlistsTable)
    .values(parsed.data)
    .returning();
  if (!playlist) {
    res.status(500).json({ error: "Failed to create playlist" });
    return;
  }
  res.status(201).json(CreatePlaylistResponse.parse({ ...ser(playlist), videoCount: 0 }));
});

router.get("/playlists/:id", async (req, res): Promise<void> => {
  const params = GetPlaylistParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const detail = await loadPlaylistDetail(params.data.id);
  if (!detail) {
    res.status(404).json({ error: "Playlist not found" });
    return;
  }
  res.json(GetPlaylistResponse.parse(detail));
});

router.patch("/playlists/:id", async (req, res): Promise<void> => {
  const params = UpdatePlaylistParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdatePlaylistBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [playlist] = await db
    .update(playlistsTable)
    .set(parsed.data)
    .where(eq(playlistsTable.id, params.data.id))
    .returning();
  if (!playlist) {
    res.status(404).json({ error: "Playlist not found" });
    return;
  }
  const [count] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(playlistVideosTable)
    .where(eq(playlistVideosTable.playlistId, playlist.id));
  res.json(
    UpdatePlaylistResponse.parse({ ...ser(playlist), videoCount: count?.count ?? 0 }),
  );
});

router.delete("/playlists/:id", async (req, res): Promise<void> => {
  const params = DeletePlaylistParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db.delete(playlistsTable).where(eq(playlistsTable.id, params.data.id));
  res.sendStatus(204);
});

router.post("/playlists/:id/videos", async (req, res): Promise<void> => {
  const params = AddPlaylistVideoParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = AddPlaylistVideoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [playlist] = await db
    .select({ id: playlistsTable.id })
    .from(playlistsTable)
    .where(eq(playlistsTable.id, params.data.id));
  if (!playlist) {
    res.status(404).json({ error: "Playlist not found" });
    return;
  }
  const [video] = await db
    .select({ id: videosTable.id })
    .from(videosTable)
    .where(eq(videosTable.id, parsed.data.videoId));
  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  const [max] = await db
    .select({ max: sql<number>`coalesce(max(position), -1)::int` })
    .from(playlistVideosTable)
    .where(eq(playlistVideosTable.playlistId, params.data.id));
  await db
    .insert(playlistVideosTable)
    .values({
      playlistId: params.data.id,
      videoId: parsed.data.videoId,
      position: (max?.max ?? -1) + 1,
    })
    .onConflictDoNothing();
  const detail = await loadPlaylistDetail(params.data.id);
  res.status(201).json(AddPlaylistVideoResponse.parse(detail));
});

router.delete("/playlists/:id/videos/:videoId", async (req, res): Promise<void> => {
  const params = RemovePlaylistVideoParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db
    .delete(playlistVideosTable)
    .where(
      and(
        eq(playlistVideosTable.playlistId, params.data.id),
        eq(playlistVideosTable.videoId, params.data.videoId),
      ),
    );
  // Compacta as posições restantes
  await db.execute(sql`
    UPDATE playlist_videos pv
    SET position = ranked.new_pos
    FROM (
      SELECT id, row_number() OVER (ORDER BY position) - 1 AS new_pos
      FROM playlist_videos
      WHERE playlist_id = ${params.data.id}
    ) ranked
    WHERE pv.id = ranked.id AND pv.position <> ranked.new_pos
  `);
  res.sendStatus(204);
});

router.put("/playlists/:id/order", async (req, res): Promise<void> => {
  const params = ReorderPlaylistVideosParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = ReorderPlaylistVideosBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const existing = await db
    .select({ videoId: playlistVideosTable.videoId })
    .from(playlistVideosTable)
    .where(eq(playlistVideosTable.playlistId, params.data.id));
  if (existing.length === 0) {
    const [playlist] = await db
      .select({ id: playlistsTable.id })
      .from(playlistsTable)
      .where(eq(playlistsTable.id, params.data.id));
    if (!playlist) {
      res.status(404).json({ error: "Playlist not found" });
      return;
    }
  }
  const existingIds = new Set(existing.map((r) => r.videoId));
  const requested = parsed.data.videoIds;
  if (
    requested.length !== existingIds.size ||
    requested.some((v) => !existingIds.has(v)) ||
    new Set(requested).size !== requested.length
  ) {
    res
      .status(400)
      .json({ error: "videoIds deve conter exatamente os vídeos da playlist, sem repetições" });
    return;
  }
  // Duas fases para não violar a unique(playlist_id, video_id)? Posição não é única, então direto:
  for (let i = 0; i < requested.length; i++) {
    await db
      .update(playlistVideosTable)
      .set({ position: i })
      .where(
        and(
          eq(playlistVideosTable.playlistId, params.data.id),
          eq(playlistVideosTable.videoId, requested[i]!),
        ),
      );
  }
  const detail = await loadPlaylistDetail(params.data.id);
  res.json(ReorderPlaylistVideosResponse.parse(detail));
});

export default router;
