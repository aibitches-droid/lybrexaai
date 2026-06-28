import { Bot } from "grammy";
import { db, conversations, messages, memories, agentRuns } from "@workspace/db";
import { eq, and, asc, desc } from "drizzle-orm";
import { streamOrchestrator, extractMemories, AVAILABLE_MODELS, DEFAULT_MODEL } from "../agents/orchestrator";
import { logger } from "../lib/logger";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;

// Fetch recent memories for context injection (same pattern as chat route)
async function getMemoryContext(userId: number): Promise<string | undefined> {
  const mems = await db.select().from(memories)
    .where(eq(memories.userId, userId))
    .orderBy(desc(memories.importance), desc(memories.createdAt))
    .limit(12);
  if (!mems.length) return undefined;
  return mems.map(m => `[${m.category}] ${m.title}: ${m.content}`).join("\n");
}

// Find or create a conversation for a Telegram chat
async function getOrCreateConversation(chatId: number, userId: number) {
  const title = `Telegram: ${chatId}`;
  const [existing] = await db.select().from(conversations)
    .where(and(eq(conversations.userId, userId), eq(conversations.title, title)))
    .limit(1);
  if (existing) return existing;

  const [conv] = await db.insert(conversations).values({
    userId,
    title,
  }).returning();
  return conv;
}

export function startTelegramBot() {
  if (!TOKEN) {
    logger.info("TELEGRAM_BOT_TOKEN not set — Telegram bot disabled");
    return;
  }

  const bot = new Bot(TOKEN);

  bot.command("start", async (ctx) => {
    await ctx.reply(
      "Lybrexa online. All systems nominal.\n\n" +
      "Send any message and I'll respond using the best agent for the task.\n\n" +
      "Commands:\n" +
      "/model <name> — Switch AI model\n" +
      "/clear — Start a fresh conversation\n" +
      "/help — Show this message"
    );
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(
      "Lybrexa AI — Private Operating System\n\n" +
      "Just type naturally. I route your message to the best specialist agent:\n" +
      "• Coding, Research, Strategy, Planning, Memory, Devil's Advocate, or General\n\n" +
      "Commands:\n" +
      "/model deepseek-r1-distill-llama-70b — Switch model\n" +
      "/clear — New conversation\n" +
      "/help — This message"
    );
  });

  bot.command("model", async (ctx) => {
    const modelArg = ctx.match?.trim();
    if (!modelArg || !AVAILABLE_MODELS[modelArg]) {
      const modelList = Object.entries(AVAILABLE_MODELS)
        .map(([id, { label }]) => `• \`${id}\` — ${label}`)
        .join("\n");
      await ctx.reply(`Current: \`${DEFAULT_MODEL}\`\n\nAvailable models:\n${modelList}`);
      return;
    }
    await ctx.reply(`Model set to \`${modelArg}\` for this session.`);
    // Store in a simple in-memory map for this chat
    chatModels.set(ctx.chat.id, modelArg);
  });

  bot.command("clear", async (ctx) => {
    const title = `Telegram: ${ctx.chat.id}`;
    // Delete old conversation if exists
    const [old] = await db.select().from(conversations)
      .where(and(eq(conversations.userId, 1), eq(conversations.title, title)))
      .limit(1);
    if (old) {
      await db.delete(messages).where(eq(messages.conversationId, old.id));
      await db.delete(conversations).where(eq(conversations.id, old.id));
    }
    await ctx.reply("Conversation cleared. Fresh context.");
  });

  // In-memory model override per chat
  const chatModels = new Map<number, string>();

  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id;
    const text = ctx.message.text;
    const userId = 1; // Single operator

    const selectedModel = chatModels.get(chatId) ?? DEFAULT_MODEL;

    try {
      const conv = await getOrCreateConversation(chatId, userId);

      // Insert user message
      await db.insert(messages).values({
        conversationId: conv.id,
        role: "user",
        content: text,
      });

      // Load history
      const history = await db.select().from(messages)
        .where(eq(messages.conversationId, conv.id))
        .orderBy(asc(messages.createdAt))
        .limit(30);

      const historyForOrchestrator = history
        .filter(m => m.role === "user" || m.role === "assistant")
        .map(m => ({ role: m.role as "user" | "assistant", content: m.content }));

      // Get memory context
      const memoryContext = await getMemoryContext(userId);

      // Send initial reply
      const reply = await ctx.reply("...");

      // Stream with edit-in-place
      let fullText = "";
      let lastEditTime = 0;
      const EDIT_INTERVAL = 200; // ms between edits
      const startTime = Date.now();

      await streamOrchestrator(
        text,
        historyForOrchestrator,
        (token) => {
          fullText += token;
          const now = Date.now();
          if (now - lastEditTime >= EDIT_INTERVAL && fullText.length > 0) {
            lastEditTime = now;
            // Fire and forget — don't block the stream
            bot.api.editMessageText(chatId, reply.message_id, fullText).catch(() => {});
          }
        },
        async (finalText, agentUsed) => {
          const latencyMs = Date.now() - startTime;

          // Final edit with complete text
          const displayText = finalText || "No response generated.";
          await bot.api.editMessageText(chatId, reply.message_id, displayText).catch(() => {});

          // Insert assistant message
          await db.insert(messages).values({
            conversationId: conv.id,
            role: "assistant",
            content: finalText,
            agentUsed,
          });

          // Update conversation
          await db.update(conversations)
            .set({ agentUsed, updatedAt: new Date() })
            .where(eq(conversations.id, conv.id));

          // Log agent run
          await db.insert(agentRuns).values({
            userId,
            conversationId: conv.id,
            agentName: agentUsed,
            inputData: { message: text, model: selectedModel, source: "telegram", chatId },
            outputData: { response: finalText },
            latencyMs,
          }).catch(() => {});

          // Extract memories in background
          extractMemories(text, finalText, selectedModel).then(async (extracted) => {
            for (const mem of extracted) {
              await db.insert(memories).values({
                userId,
                category: mem.category ?? "CONVERSATION",
                title: mem.title,
                content: mem.content,
                importance: mem.importance ?? 0.5,
                tags: [],
                sourceRef: `telegram:${chatId}`,
              }).catch(() => {});
            }
          }).catch(() => {});
        },
        async (err) => {
          logger.error({ err }, "Telegram bot stream error");
          await bot.api.editMessageText(
            chatId,
            reply.message_id,
            `Error: ${err.message}`
          ).catch(() => {});
        },
        selectedModel,
        memoryContext
      );
    } catch (err) {
      logger.error({ err }, "Telegram bot error");
      await ctx.reply(`Error: ${err instanceof Error ? err.message : "Unknown error"}`).catch(() => {});
    }
  });

  // Start polling
  bot.start({
    onStart: () => logger.info("Telegram bot started (polling mode)"),
  });

  // Graceful shutdown
  process.once("SIGINT", () => bot.stop());
  process.once("SIGTERM", () => bot.stop());
}
