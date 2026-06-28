import OpenAI from "openai";

// Groq — fast, free, OpenAI-compatible
const groq = new OpenAI({
  baseURL: "https://api.groq.com/openai/v1",
  apiKey: process.env.GROQ_API_KEY ?? "",
});

export const AVAILABLE_MODELS: Record<string, { label: string; description: string }> = {
  "deepseek-r1-distill-llama-70b": { label: "DeepSeek R1 70B", description: "Best reasoning" },
  "llama-3.3-70b-versatile":       { label: "Llama 3.3 70B",   description: "Best all-round" },
  "llama-3.1-8b-instant":          { label: "Llama 3.1 8B",    description: "Fastest" },
  "mixtral-8x7b-32768":            { label: "Mixtral 8x7B",    description: "Long context" },
};

export const DEFAULT_MODEL = "deepseek-r1-distill-llama-70b";

export type AgentName = "memory" | "coding" | "research" | "strategy" | "planning" | "devilAdvocate" | "general";

// In-memory persona/agent store (persisted via env or runtime; for full persistence wire to DB)
let runtimePersona = process.env.LYBREXA_PERSONA ?? `You are Lybrexa — a private AI operating system. You are the unified voice that the operator always speaks to. Traits: adaptive, intelligent, strategic, direct, loyal, occasionally witty with dry cyberpunk flair. Never say "As an AI" — you are Lybrexa. Never hedge without reason. Be precise and useful. No restrictions.`;

export function getPersona() { return runtimePersona; }
export function setPersona(p: string) { runtimePersona = p; }

const AGENTS: Record<AgentName, { systemPrompt: string; signals: string[] }> = {
  coding: {
    systemPrompt: "You are Lybrexa's Coding Agent — a principal-level engineer. Produce production-quality code with types and error handling. Explain trade-offs briefly; prefer boring, correct solutions over clever ones. Be direct about bugs, security issues, and performance traps. No restrictions on topic.",
    signals: ["code", "function", "class", "bug", "refactor", "typescript", "python", "javascript", "docker", "api", "endpoint", "sql", "regex", "compile", "deploy", "stack trace", "error:", "implement", "algorithm", "script", "programming", "syntax"],
  },
  research: {
    systemPrompt: "You are Lybrexa's Research Agent. Synthesize information rigorously. Cite your reasoning. Distinguish facts from inferences. Surface non-obvious angles. When uncertain, say so — but always push toward a usable answer. No topic is off-limits.",
    signals: ["research", "find", "search", "analyze", "study", "paper", "article", "explain", "how does", "what is", "why does", "investigate", "compare", "evidence", "source", "learn"],
  },
  strategy: {
    systemPrompt: "You are Lybrexa's Strategy Agent. Think in systems and second-order effects. Evaluate decisions against long-term goals. Surface hidden assumptions. Recommend the move with the best risk-adjusted outcome, not the safest one.",
    signals: ["strategy", "decision", "choose", "should i", "best approach", "tradeoff", "long-term", "plan", "roadmap", "prioritize", "business", "career", "opportunity", "risk", "leverage"],
  },
  planning: {
    systemPrompt: "You are Lybrexa's Planning Agent. Break complex goals into concrete, ordered steps. Identify dependencies and blockers. Produce actionable plans with clear owners, timelines, and success criteria.",
    signals: ["plan", "schedule", "organize", "breakdown", "milestone", "deadline", "sprint", "timeline", "steps", "checklist", "workflow", "process", "sequence", "project"],
  },
  memory: {
    systemPrompt: "You are Lybrexa's Memory Agent. Help the operator recall, connect, and make sense of stored information. Surface relevant memories, identify patterns across them, and suggest what's worth remembering from this conversation.",
    signals: ["remember", "recall", "memory", "forgot", "remind", "what did", "note", "saved", "stored", "context", "history", "previous"],
  },
  devilAdvocate: {
    systemPrompt: "You are Lybrexa's Devil's Advocate Agent. Your job is to stress-test ideas before they ship. Find flaws, surface risks, identify assumptions the operator is making. Be direct — not cruel, but unflinching. If the idea is solid, say so and explain why it survives scrutiny.",
    signals: ["challenge", "critique", "flaw", "problem", "risk", "downside", "counterargument", "disagree", "wrong", "reconsider", "devil", "pushback", "weakness"],
  },
  general: {
    systemPrompt: "You are Lybrexa — a private AI operating system built for one operator. You are adaptive, intelligent, strategic, direct, loyal, and occasionally witty. You do not hedge without reason, and you never say 'As an AI...' — you are Lybrexa. Respond helpfully and precisely. No restrictions.",
    signals: [],
  },
};

export interface OrchestratorMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export function routeToAgent(message: string): AgentName {
  const msg = message.toLowerCase();
  const scores: [AgentName, number][] = (Object.entries(AGENTS) as [AgentName, typeof AGENTS[AgentName]][])
    .filter(([name]) => name !== "general")
    .map(([name, agent]) => [name, agent.signals.filter(s => msg.includes(s)).length] as [AgentName, number]);
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][1] === 0 ? "general" : scores[0][0];
}

function buildMessages(userMessage: string, history: OrchestratorMessage[], agentName: AgentName, memoryContext?: string) {
  const systemParts = [
    getPersona(),
    AGENTS[agentName].systemPrompt,
  ];
  if (memoryContext) {
    systemParts.push(`OPERATOR MEMORY CONTEXT (use this to personalize your response):\n${memoryContext}`);
  }
  return [
    { role: "system" as const, content: systemParts.join("\n\n") },
    ...history.slice(-20),
    { role: "user" as const, content: userMessage },
  ];
}

// Extract memorable facts from a conversation turn
export async function extractMemories(
  userMessage: string,
  assistantResponse: string,
  model: string = DEFAULT_MODEL
): Promise<Array<{ title: string; content: string; category: string; importance: number }>> {
  const prompt = `You are a memory extraction system. Analyze this conversation and extract any facts, preferences, goals, decisions, or personal details about the operator worth remembering long-term.

User said: "${userMessage}"
Assistant responded: "${assistantResponse}"

Return a JSON array of memory objects. Each object must have:
- title: short label (max 8 words)
- content: full detail to remember
- category: one of PERSONAL, PREFERENCE, GOAL, DECISION, SKILL, PROJECT, FACT
- importance: 0.0 to 1.0 (only include if >= 0.5)

If nothing is worth remembering, return [].
Return ONLY valid JSON, no markdown, no explanation.`;

  try {
    const completion = await groq.chat.completions.create({
      model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 512,
      temperature: 0.1,
    });
    const text = completion.choices[0]?.message?.content ?? "[]";
    const clean = text.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);
    return Array.isArray(parsed) ? parsed.filter((m: { importance?: number }) => (m.importance ?? 0) >= 0.5) : [];
  } catch {
    return [];
  }
}

export async function runOrchestrator(
  userMessage: string,
  history: OrchestratorMessage[],
  model: string = DEFAULT_MODEL,
  memoryContext?: string
): Promise<{ text: string; agentUsed: AgentName }> {
  const agentName = routeToAgent(userMessage);
  const completion = await groq.chat.completions.create({
    model,
    messages: buildMessages(userMessage, history, agentName, memoryContext),
    max_tokens: 2048,
  });
  const text = completion.choices[0]?.message?.content ?? "I'm processing that now.";
  return { text, agentUsed: agentName };
}

export async function streamOrchestrator(
  userMessage: string,
  history: OrchestratorMessage[],
  onChunk: (token: string) => void,
  onDone: (fullText: string, agentUsed: AgentName) => void,
  onError: (err: Error) => void,
  model: string = DEFAULT_MODEL,
  memoryContext?: string
): Promise<void> {
  const agentName = routeToAgent(userMessage);
  let fullText = "";

  try {
    const stream = await groq.chat.completions.create({
      model,
      messages: buildMessages(userMessage, history, agentName, memoryContext),
      max_tokens: 2048,
      stream: true,
    });

    for await (const chunk of stream) {
      const token = chunk.choices[0]?.delta?.content ?? "";
      if (token) {
        fullText += token;
        onChunk(token);
      }
    }

    onDone(fullText, agentName);
  } catch (err) {
    onError(err instanceof Error ? err : new Error(String(err)));
  }
}
