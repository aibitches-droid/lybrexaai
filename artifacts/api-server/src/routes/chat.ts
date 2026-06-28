import { Router } from "express";
import { db, conversations, messages, memories, agentRuns } from "@workspace/db";
import { eq, and, asc, desc } from "drizzle-orm";
import { requireAuth, AuthRequest } from "../lib/auth";
import { runOrchestrator, streamOrchestrator, extractMemories, AVAILABLE_MODELS, DEFAULT_MODEL, getPersona, setPersona } from "../agents/orchestrator";

const router = Router();
router.use(requireAuth);

// List conversations
router.get("/conversations", async (req: AuthRequest, res) => {
  const rows = await db.select().from(conversations)
    .where(eq(conversations.userId, req.userId!))
    .orderBy(desc(conversations.updatedAt))
    .limit(50);
  const result = await Promise.all(rows.map(async (c) => {
    const msgs = await db.select().from(messages).where(eq(messages.conversationId, c.id));
    return { ...c, title: c.title ?? null, agentUsed: c.agentUsed ?? null, messageCount: msgs.length };
  }));
  res.json(result);
});

// Create conversation
router.post("/conversations", async (req: AuthRequest, res) => {
  const { title } = req.body;
  const [conv] = await db.insert(conversations).values({
    userId: req.userId!, title: title ?? null,
  }).returning();
  res.status(201).json({ ...conv, title: conv.title ?? null, agentUsed: conv.agentUsed ?? null, messageCount: 0 });
});

// Get conversation with messages
router.get("/conversations/:id", async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const [conv] = await db.select().from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, req.userId!))).limit(1);
  if (!conv) { res.status(404).json({ error: "Not found" }); return; }
  const msgs = await db.select().from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  res.json({
    ...conv, title: conv.title ?? null,
    messages: msgs.map(m => ({ ...m, agentUsed: m.agentUsed ?? null })),
  });
});

// Delete conversation
router.delete("/conversations/:id", async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db.delete(conversations).where(and(eq(conversations.id, id), eq(conversations.userId, req.userId!)));
  res.status(204).end();
});

// Helper: fetch recent memories for context injection
async function getMemoryContext(userId: number): Promise<string | undefined> {
  const mems = await db.select().from(memories)
    .where(eq(memories.userId, userId))
    .orderBy(desc(memories.importance), desc(memories.createdAt))
    .limit(12);
  if (!mems.length) return undefined;
  return mems.map(m => `[${m.category}] ${m.title}: ${m.content}`).join("\n");
}

// Stream message (SSE) — with auto memory injection + extraction
router.post("/conversations/:id/messages/stream", async (req: AuthRequest, res) => {
  const convId = Number(req.params.id);
  const { content, model } = req.body;
  if (!content) { res.status(400).json({ error: "content required" }); return; }

  const selectedModel = (model && AVAILABLE_MODELS[model]) ? model : DEFAULT_MODEL;

  const [conv] = await db.select().from(conversations)
    .where(and(eq(conversations.id, convId), eq(conversations.userId, req.userId!))).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }

  await db.insert(messages).values({
    conversationId: convId, role: "user", content,
  });

  const history = await db.select().from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(asc(messages.createdAt))
    .limit(30);

  const historyForOrchestrator = history
    .filter(m => m.role === "user" || m.role === "assistant")
    .map(m => ({ role: m.role as "user" | "assistant", content: m.content }));

  // Inject memory context
  const memoryContext = await getMemoryContext(req.userId!);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const startTime = Date.now();

  await streamOrchestrator(
    content,
    historyForOrchestrator,
    (token) => {
      res.write(`data: ${JSON.stringify({ type: "token", token })}\n\n`);
    },
    async (text, agentUsed) => {
      const latencyMs = Date.now() - startTime;
      const [assistantMsg] = await db.insert(messages).values({
        conversationId: convId, role: "assistant", content: text, agentUsed,
      }).returning();

      await db.update(conversations)
        .set({ agentUsed, updatedAt: new Date(), title: conv.title ?? content.slice(0, 50) })
        .where(eq(conversations.id, convId));

      // Log agent run
      await db.insert(agentRuns).values({
        userId: req.userId!,
        conversationId: convId,
        agentName: agentUsed,
        inputData: { message: content, model: selectedModel },
        outputData: { response: text },
        latencyMs,
      }).catch(() => {});

      res.write(`data: ${JSON.stringify({ type: "done", agentUsed, assistantMessageId: assistantMsg.id })}\n\n`);
      res.end();

      // Auto-extract and save memories in background
      extractMemories(content, text, selectedModel).then(async (extracted) => {
        for (const mem of extracted) {
          await db.insert(memories).values({
            userId: req.userId!,
            category: mem.category ?? "CONVERSATION",
            title: mem.title,
            content: mem.content,
            importance: mem.importance ?? 0.5,
            tags: [],
            sourceRef: `conversation:${convId}`,
          }).catch(() => {}); // ignore duplicates
        }
      }).catch(() => {});
    },
    (err) => {
      res.write(`data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`);
      res.end();
    },
    selectedModel,
    memoryContext
  );
});

// Non-streaming message
router.post("/conversations/:id/messages", async (req: AuthRequest, res) => {
  const convId = Number(req.params.id);
  const { content, model } = req.body;
  if (!content) { res.status(400).json({ error: "content required" }); return; }

  const selectedModel = (model && AVAILABLE_MODELS[model]) ? model : DEFAULT_MODEL;

  const [conv] = await db.select().from(conversations)
    .where(and(eq(conversations.id, convId), eq(conversations.userId, req.userId!))).limit(1);
  if (!conv) { res.status(404).json({ error: "Conversation not found" }); return; }

  await db.insert(messages).values({ conversationId: convId, role: "user", content });

  const history = await db.select().from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(asc(messages.createdAt)).limit(30);

  const historyForOrchestrator = history
    .filter(m => m.role === "user" || m.role === "assistant")
    .map(m => ({ role: m.role as "user" | "assistant", content: m.content }));

  const memoryContext = await getMemoryContext(req.userId!);
  const startTime = Date.now();
  const { text, agentUsed } = await runOrchestrator(content, historyForOrchestrator, selectedModel, memoryContext);
  const latencyMs = Date.now() - startTime;

  const [assistantMsg] = await db.insert(messages).values({
    conversationId: convId, role: "assistant", content: text, agentUsed,
  }).returning();

  await db.update(conversations)
    .set({ agentUsed, updatedAt: new Date(), title: conv.title ?? content.slice(0, 50) })
    .where(eq(conversations.id, convId));

  // Log agent run
  await db.insert(agentRuns).values({
    userId: req.userId!,
    conversationId: convId,
    agentName: agentUsed,
    inputData: { message: content, model: selectedModel },
    outputData: { response: text },
    latencyMs,
  }).catch(() => {});

  res.json({ ...assistantMsg, agentUsed });
});

// Settings: get available models + current persona
router.get("/settings", async (_req: AuthRequest, res) => {
  res.json({ models: AVAILABLE_MODELS, defaultModel: DEFAULT_MODEL, persona: getPersona() });
});

// Settings: update persona
router.post("/settings/persona", async (req: AuthRequest, res) => {
  const { persona } = req.body;
  if (!persona || typeof persona !== "string") { res.status(400).json({ error: "persona required" }); return; }
  setPersona(persona);
  res.json({ ok: true, persona });
});

export default router;
