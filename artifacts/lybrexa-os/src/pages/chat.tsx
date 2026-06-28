import { useState, useRef, useEffect, useCallback } from "react";
import {
  useListConversations, getListConversationsQueryKey,
  useGetConversation, getGetConversationQueryKey,
  useCreateConversation, useDeleteConversation,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Send, Bot, User, Loader2, Zap, Mic, MicOff, Volume2, VolumeX, ChevronDown } from "lucide-react";
import { format } from "date-fns";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { MarkdownMessage } from "@/components/markdown-message";

const MODELS: Record<string, string> = {
  "deepseek-r1-distill-llama-70b": "DeepSeek R1 70B",
  "llama-3.3-70b-versatile": "Llama 3.3 70B",
  "llama-3.1-8b-instant": "Llama 3.1 8B",
  "mixtral-8x7b-32768": "Mixtral 8x7B",
};

type LocalMessage = {
  id?: number;
  role: "user" | "assistant";
  content: string;
  agentUsed?: string | null;
  streaming?: boolean;
};

// TTS helper
function speak(text: string) {
  const enabled = localStorage.getItem("lybrexa_tts") === "true";
  if (!enabled || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text.replace(/[#*`]/g, "").slice(0, 800));
  const voiceName = localStorage.getItem("lybrexa_tts_voice");
  if (voiceName) {
    const v = window.speechSynthesis.getVoices().find(v => v.name === voiceName);
    if (v) utt.voice = v;
  }
  window.speechSynthesis.speak(utt);
}

function useStreamingChat(activeId: number | null, model: string) {
  const queryClient = useQueryClient();
  const [localMessages, setLocalMessages] = useState<LocalMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const syncFromServer = useCallback((msgs: LocalMessage[]) => {
    setLocalMessages(msgs);
  }, []);

  const send = useCallback(async (content: string) => {
    if (!activeId || !content.trim() || isStreaming) return;
    setStreamError(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const userMsg: LocalMessage = { role: "user", content };
    const placeholder: LocalMessage = { role: "assistant", content: "", streaming: true };
    setLocalMessages(prev => [...prev, userMsg, placeholder]);
    setIsStreaming(true);
    const token = localStorage.getItem("lybrexa_token");

    try {
      const resp = await fetch(`/api/chat/conversations/${activeId}/messages/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ content, model }),
        signal: controller.signal,
      });
      if (!resp.ok) { const err = await resp.json().catch(() => ({ error: "Unknown error" })); throw new Error(err.error ?? `HTTP ${resp.status}`); }
      if (!resp.body) throw new Error("No response body");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (!raw) continue;
          let event: Record<string, unknown>;
          try { event = JSON.parse(raw); } catch { continue; }

          if (event.type === "token") {
            const tok = event.token as string;
            fullText += tok;
            setLocalMessages(prev => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.streaming) next[next.length - 1] = { ...last, content: last.content + tok };
              return next;
            });
          } else if (event.type === "done") {
            const finalAgent = event.agentUsed as string;
            setLocalMessages(prev => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.streaming) next[next.length - 1] = { ...last, streaming: false, agentUsed: finalAgent, id: event.assistantMessageId as number };
              return next;
            });
            speak(fullText);
            queryClient.invalidateQueries({ queryKey: getGetConversationQueryKey(activeId) });
            queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
          } else if (event.type === "error") {
            throw new Error(event.error as string);
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      setStreamError(err instanceof Error ? err.message : "Unknown error");
      setLocalMessages(prev => prev.filter(m => !m.streaming));
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [activeId, isStreaming, queryClient, model]);

  return { localMessages, syncFromServer, send, isStreaming, streamError };
}

export default function Chat() {
  const [activeId, setActiveId] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [model, setModel] = useState(() => localStorage.getItem("lybrexa_model") ?? "deepseek-r1-distill-llama-70b");
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [ttsActive, setTtsActive] = useState(() => localStorage.getItem("lybrexa_tts") === "true");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const queryClient = useQueryClient();

  const { data: conversations, isLoading: isLoadingConvs } = useListConversations();
  const { data: activeConv, isLoading: isLoadingMessages } = useGetConversation(activeId!, {
    query: { enabled: !!activeId, queryKey: getGetConversationQueryKey(activeId!) },
  });

  const createMutation = useCreateConversation();
  const deleteMutation = useDeleteConversation();
  const { localMessages, syncFromServer, send, isStreaming, streamError } = useStreamingChat(activeId, model);

  const { interimText, errorMessage: voiceError, isListening, isUnsupported, start: startListening, stop: stopListening, abort: abortListening } = useSpeechRecognition({
    onTranscript: (text) => {
      setInput(prev => {
        const joined = prev.trim() ? `${prev.trim()} ${text}` : text;
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.style.height = "auto";
            textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + "px";
          }
        }, 0);
        return joined;
      });
      setTimeout(() => textareaRef.current?.focus(), 50);
    },
  });

  useEffect(() => {
    if (activeConv?.messages && !isStreaming) {
      syncFromServer(activeConv.messages.map(m => ({ id: m.id, role: m.role as "user" | "assistant", content: m.content, agentUsed: m.agentUsed ?? null })));
    }
  }, [activeConv?.messages, isStreaming, syncFromServer]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [localMessages]);
  useEffect(() => { if (conversations?.length && !activeId) setActiveId(conversations[0].id); }, [conversations, activeId]);
  useEffect(() => { if (isStreaming && isListening) abortListening(); }, [isStreaming, isListening, abortListening]);

  const handleCreate = () => {
    createMutation.mutate({ data: { title: undefined } }, {
      onSuccess: (newConv) => { queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() }); syncFromServer([]); setActiveId(newConv.id); },
    });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isListening) stopListening();
    const content = input.trim();
    if (!content || !activeId || isStreaming) return;
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    await send(content);
  };

  const handleDelete = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteMutation.mutate({ id }, {
      onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() }); if (activeId === id) { setActiveId(null); syncFromServer([]); } },
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(e as unknown as React.FormEvent); }
  };

  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
  };

  const toggleTTS = () => {
    const next = !ttsActive;
    setTtsActive(next);
    localStorage.setItem("lybrexa_tts", next ? "true" : "false");
    if (!next) window.speechSynthesis?.cancel();
  };

  const changeModel = (m: string) => { setModel(m); localStorage.setItem("lybrexa_model", m); setShowModelPicker(false); };

  return (
    <div className="flex h-full w-full">
      {/* Sidebar */}
      <div className="w-64 border-r border-border bg-sidebar/50 backdrop-blur flex flex-col shrink-0">
        <div className="p-4 border-b border-border flex justify-between items-center">
          <h2 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">// Comm Links</h2>
          <button onClick={handleCreate} disabled={createMutation.isPending} className="p-1.5 hover:bg-accent/10 hover:text-accent rounded text-muted-foreground transition-colors">
            {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {isLoadingConvs ? (
            <div className="p-4 text-center text-muted-foreground text-xs font-mono animate-pulse">Scanning...</div>
          ) : conversations?.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground text-xs font-mono opacity-40">No links</div>
          ) : conversations?.map(c => (
            <div key={c.id} onClick={() => { setActiveId(c.id); syncFromServer([]); }}
              className={`p-3 rounded-lg cursor-pointer group flex items-start justify-between border transition-all ${
                activeId === c.id ? "bg-card border-accent/20 shadow-[0_0_10px_rgba(0,255,200,0.05)]" : "bg-transparent border-transparent hover:bg-sidebar-accent"
              }`}
            >
              <div className="truncate pr-2 flex-1 min-w-0">
                <div className={`text-xs truncate font-mono ${activeId === c.id ? "text-foreground" : "text-muted-foreground"}`}>{c.title ?? "Untitled"}</div>
                <div className="flex items-center gap-1.5 mt-1">
                  {c.agentUsed && <span className="text-[9px] uppercase tracking-wider font-mono text-accent/60 bg-accent/5 px-1 py-0.5 rounded border border-accent/10">{c.agentUsed}</span>}
                  <span className="text-[9px] text-muted-foreground font-mono">{format(new Date(c.updatedAt), "HH:mm")}</span>
                </div>
              </div>
              <button onClick={(e) => handleDelete(c.id, e)} className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-destructive rounded transition-all shrink-0">
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {activeId ? (
          <>
            {/* Header */}
            <div className="px-5 py-3 border-b border-border bg-card/20 backdrop-blur flex items-center gap-3 shrink-0">
              <div className="flex-1 min-w-0">
                <h3 className="font-mono text-sm text-foreground truncate">{activeConv?.title ?? "..."}</h3>
                <p className="text-[9px] text-muted-foreground font-mono tracking-widest mt-0.5">SECURE CHANNEL</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* Model picker */}
                <div className="relative">
                  <button onClick={() => setShowModelPicker(p => !p)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-background/50 text-[10px] font-mono text-muted-foreground hover:text-foreground hover:border-accent/30 transition-all"
                  >
                    {MODELS[model]?.split(" ").slice(0, 2).join(" ")}
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {showModelPicker && (
                    <div className="absolute right-0 top-full mt-1 w-48 bg-card border border-border rounded-lg shadow-xl z-50 overflow-hidden">
                      {Object.entries(MODELS).map(([id, label]) => (
                        <button key={id} onClick={() => changeModel(id)}
                          className={`w-full px-3 py-2.5 text-left text-[11px] font-mono transition-colors ${model === id ? "bg-accent/10 text-accent" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {/* TTS toggle */}
                <button onClick={toggleTTS} title={ttsActive ? "Disable voice output" : "Enable voice output"}
                  className={`p-1.5 rounded-lg border transition-all ${ttsActive ? "border-accent/30 bg-accent/8 text-accent" : "border-border text-muted-foreground hover:border-accent/20 hover:text-accent"}`}
                >
                  {ttsActive ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                {isStreaming && (
                  <div className="flex items-center gap-1.5 text-accent text-[9px] font-mono tracking-widest">
                    <Zap className="w-3 h-3 animate-pulse" /> STREAMING
                  </div>
                )}
                {isListening && (
                  <div className="flex items-center gap-1.5 text-destructive text-[9px] font-mono tracking-widest">
                    <span className="w-1.5 h-1.5 rounded-full bg-destructive animate-ping" /> LISTENING
                  </div>
                )}
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
              {isLoadingMessages && localMessages.length === 0 ? (
                <div className="flex justify-center py-16"><Loader2 className="w-5 h-5 text-accent animate-spin" /></div>
              ) : localMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground font-mono py-16">
                  <Bot className="w-12 h-12 mb-4 opacity-10" />
                  <p className="text-xs uppercase tracking-widest opacity-40">Awaiting transmission</p>
                </div>
              ) : localMessages.map((m, i) => (
                <div key={m.id ?? `local-${i}`} className={`flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
                  <div className={`w-7 h-7 rounded-lg shrink-0 flex items-center justify-center border ${
                    m.role === "user" ? "bg-primary/10 border-primary/30 text-primary" : "bg-accent/5 border-accent/20 text-accent"
                  }`}>
                    {m.role === "user" ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
                  </div>
                  <div className={`flex flex-col gap-1 max-w-[75%] ${m.role === "user" ? "items-end" : "items-start"}`}>
                    <div className="flex items-center gap-2 px-0.5">
                      <span className="text-[9px] uppercase tracking-widest font-mono text-muted-foreground">{m.role === "user" ? "Operator" : "Lybrexa"}</span>
                      {m.agentUsed && <span className="text-[8px] uppercase tracking-wider font-mono bg-accent/8 text-accent px-1.5 py-0.5 rounded border border-accent/15">via {m.agentUsed}</span>}
                      {m.streaming && <span className="text-[8px] uppercase tracking-wider font-mono bg-primary/8 text-primary px-1.5 py-0.5 rounded border border-primary/15 animate-pulse">live</span>}
                    </div>
                    <div className={`px-4 py-3 rounded-xl ${
                      m.role === "user"
                        ? "bg-primary/8 border border-primary/20 text-foreground text-sm leading-relaxed whitespace-pre-wrap"
                        : "bg-card border border-border text-foreground"
                    }`}>
                      {m.role === "user" ? m.content : <MarkdownMessage content={m.content} streaming={m.streaming} />}
                    </div>
                  </div>
                </div>
              ))}
              {streamError && (
                <div className="p-3 bg-destructive/8 border border-destructive/20 rounded-lg text-xs text-destructive font-mono">
                  // ERROR: {streamError}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="px-5 py-4 border-t border-border bg-background/60 backdrop-blur shrink-0">
              {isListening && interimText && (
                <div className="mb-2 px-4 py-2 rounded-lg border border-destructive/15 bg-destructive/5 text-xs text-muted-foreground font-mono flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0 animate-ping" />
                  <span className="italic opacity-60">{interimText}</span>
                </div>
              )}
              {voiceError && !isListening && (
                <div className="mb-2 px-3 py-1.5 rounded border border-destructive/15 bg-destructive/5 text-[10px] text-destructive font-mono">{voiceError}</div>
              )}
              <div className="relative flex items-end gap-2">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={handleTextareaInput}
                  onKeyDown={handleKeyDown}
                  disabled={isStreaming}
                  placeholder={isStreaming ? "Lybrexa is transmitting..." : isListening ? "Listening..." : "Transmit command... (Enter to send)"}
                  className={`w-full bg-input border rounded-xl px-4 py-3 pr-24 text-sm focus:outline-none focus:ring-1 transition-all resize-none min-h-[50px] max-h-[200px] disabled:opacity-50 placeholder:text-muted-foreground/40 font-mono ${
                    isListening ? "border-destructive/40 focus:border-destructive focus:ring-destructive/20" : "border-border focus:border-accent focus:ring-accent/20"
                  }`}
                  rows={1}
                />
                {!isUnsupported && (
                  <button type="button" onClick={() => isListening ? stopListening() : startListening()} disabled={isStreaming}
                    className={`absolute right-10 bottom-2 p-2 rounded-lg transition-all disabled:opacity-30 ${
                      isListening ? "bg-destructive/15 text-destructive border border-destructive/30 animate-pulse" : "text-muted-foreground hover:bg-accent/8 hover:text-accent"
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}
                <button type="button" onClick={handleSend as () => void} disabled={!input.trim() || isStreaming}
                  className="absolute right-2 bottom-2 p-2 bg-accent/15 text-accent rounded-lg hover:bg-accent/25 disabled:opacity-30 disabled:cursor-not-allowed transition-all border border-accent/30"
                >
                  {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground font-mono">
            <Bot className="w-16 h-16 mb-4 opacity-8" />
            <p className="text-xs uppercase tracking-widest opacity-40">No active comm link</p>
            <button onClick={handleCreate} disabled={createMutation.isPending}
              className="mt-6 flex items-center gap-2 px-4 py-2 bg-accent/8 hover:bg-accent/15 border border-accent/25 rounded-lg text-accent text-xs font-mono uppercase tracking-widest transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Open Comm Link
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
