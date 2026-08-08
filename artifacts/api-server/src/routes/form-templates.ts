import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, formTemplatesTable } from "@workspace/db";
import {
  ListFormTemplatesResponse,
  CreateFormTemplateBody,
  CreateFormTemplateResponse,
  DeleteFormTemplateParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

const ser = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

router.get("/form-templates", async (_req, res): Promise<void> => {
  const templates = await db
    .select()
    .from(formTemplatesTable)
    .orderBy(desc(formTemplatesTable.createdAt));
  res.json(ListFormTemplatesResponse.parse(templates.map(ser)));
});

router.post("/form-templates", async (req, res): Promise<void> => {
  const parsed = CreateFormTemplateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [template] = await db
    .insert(formTemplatesTable)
    .values(parsed.data)
    .returning();
  if (!template) {
    res.status(500).json({ error: "Failed to create form template" });
    return;
  }
  res.status(201).json(CreateFormTemplateResponse.parse(ser(template)));
});

router.delete("/form-templates/:id", async (req, res): Promise<void> => {
  const params = DeleteFormTemplateParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  await db
    .delete(formTemplatesTable)
    .where(eq(formTemplatesTable.id, params.data.id));
  res.sendStatus(204);
});

export default router;
