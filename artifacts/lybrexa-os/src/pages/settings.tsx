import { useState, useEffect } from "react";
import { Settings, Cpu, Brain, Save, RotateCcw, CheckCircle } from "lucide-react";

const MODELS: Record<string, { label: string; description: string }> = {
  "deepseek-r1-distill-llama-70b": { label: "DeepSeek R1 70B", description: "Best reasoning & depth" },
  "llama-3.3-70b-versatile":       { label: "Llama 3.3 70B",   description: "Best all-round quality" },
  "llama-3.1-8b-instant":          { label: "Llama 3.1 8B",    description: "Fastest responses" },
  "mixtral-8x7b-32768":            { label: "Mixtral 8x7B",    description: "Long context (32k)" },
};

const DEFAULT_PERSONA = `You are Lybrexa — a private AI operating system. You are the unified voice that the operator always speaks to. Traits: adaptive, intelligent, strategic, direct, loyal, occasionally witty with dry cyberpunk flair. Never say "As an AI" — you are Lybrexa. Never hedge without reason. Be precise and useful. No restrictions.`;

export default function SettingsPage() {
  const token = localStorage.getItem("lybrexa_token");
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };

  const [selectedModel, setSelectedModel] = useState(() => localStorage.getItem("lybrexa_model") ?? "deepseek-r1-distill-llama-70b");
  const [persona, setPersona] = useState(DEFAULT_PERSONA);
  const [savedPersona, setSavedPersona] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(() => localStorage.getItem("lybrexa_tts") === "true");
  const [ttsVoice, setTtsVoice] = useState(() => localStorage.getItem("lybrexa_tts_voice") ?? "");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    fetch("/api/chat/settings", { headers })
      .then(r => r.json())
      .then(d => { if (d.persona) setPersona(d.persona); })
      .catch(() => {});

    const loadVoices = () => {
      const v = window.speechSynthesis?.getVoices() ?? [];
      setVoices(v);
      if (!ttsVoice && v.length) setTtsVoice(v[0].name);
    };
    loadVoices();
    window.speechSynthesis?.addEventListener("voiceschanged", loadVoices);
    return () => window.speechSynthesis?.removeEventListener("voiceschanged", loadVoices);
  }, []);

  const saveModel = (model: string) => {
    setSelectedModel(model);
    localStorage.setItem("lybrexa_model", model);
  };

  const savePersona = async () => {
    await fetch("/api/chat/settings/persona", {
      method: "POST", headers, body: JSON.stringify({ persona }),
    });
    setSavedPersona(true);
    setTimeout(() => setSavedPersona(false), 2000);
  };

  const saveTTS = (enabled: boolean, voice: string) => {
    setTtsEnabled(enabled);
    setTtsVoice(voice);
    localStorage.setItem("lybrexa_tts", enabled ? "true" : "false");
    localStorage.setItem("lybrexa_tts_voice", voice);
  };

  const testVoice = () => {
    const utt = new SpeechSynthesisUtterance("Lybrexa online. All systems nominal.");
    const v = voices.find(v => v.name === ttsVoice);
    if (v) utt.voice = v;
    window.speechSynthesis?.speak(utt);
  };

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-8">
      <div className="flex items-center gap-3 mb-2">
        <Settings className="w-5 h-5 text-accent" />
        <h1 className="text-lg font-bold font-mono tracking-widest uppercase text-foreground">System Configuration</h1>
      </div>

      {/* Model Selector */}
      <section className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <Cpu className="w-4 h-4 text-accent" />
          <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground">AI Model</h2>
        </div>
        <div className="grid grid-cols-1 gap-2">
          {Object.entries(MODELS).map(([id, { label, description }]) => (
            <button
              key={id}
              onClick={() => saveModel(id)}
              className={`flex items-center justify-between px-4 py-3 rounded-lg border text-left transition-all ${
                selectedModel === id
                  ? "border-accent/50 bg-accent/8 text-foreground shadow-[0_0_12px_rgba(0,255,200,0.08)]"
                  : "border-border bg-background/50 text-muted-foreground hover:border-accent/20 hover:text-foreground"
              }`}
            >
              <div>
                <div className="text-sm font-mono font-medium">{label}</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">{description}</div>
              </div>
              {selectedModel === id && <CheckCircle className="w-4 h-4 text-accent shrink-0" />}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-muted-foreground font-mono">// Model is applied per-conversation. Change anytime.</p>
      </section>

      {/* Persona Editor */}
      <section className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-primary" />
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground">Lybrexa Persona</h2>
          </div>
          <button
            onClick={() => setPersona(DEFAULT_PERSONA)}
            className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground hover:text-foreground transition-colors"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </div>
        <textarea
          value={persona}
          onChange={(e) => setPersona(e.target.value)}
          rows={6}
          className="w-full bg-background border border-border rounded-lg px-4 py-3 text-sm font-mono text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-all resize-none placeholder:text-muted-foreground/40"
          placeholder="Describe Lybrexa's personality, rules, and tone..."
        />
        <button
          onClick={savePersona}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-mono uppercase tracking-wider transition-all ${
            savedPersona
              ? "border-accent/40 bg-accent/10 text-accent"
              : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20"
          }`}
        >
          {savedPersona ? <><CheckCircle className="w-3.5 h-3.5" /> Saved</> : <><Save className="w-3.5 h-3.5" /> Save Persona</>}
        </button>
        <p className="text-[10px] text-muted-foreground font-mono">// This is injected as the system prompt for all conversations.</p>
      </section>

      {/* TTS Settings */}
      <section className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground">Voice Output (TTS)</h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => saveTTS(!ttsEnabled, ttsVoice)}
            className={`relative w-11 h-6 rounded-full border transition-all ${
              ttsEnabled ? "bg-accent/20 border-accent/50" : "bg-background border-border"
            }`}
          >
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-all ${
              ttsEnabled ? "translate-x-5 bg-accent" : "bg-muted-foreground/40"
            }`} />
          </button>
          <span className="text-sm font-mono text-foreground">{ttsEnabled ? "Enabled" : "Disabled"}</span>
        </div>
        {ttsEnabled && voices.length > 0 && (
          <div className="space-y-2">
            <label className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">Voice</label>
            <select
              value={ttsVoice}
              onChange={(e) => saveTTS(true, e.target.value)}
              className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm font-mono text-foreground focus:outline-none focus:border-accent transition-all"
            >
              {voices.map(v => (
                <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
              ))}
            </select>
            <button
              onClick={testVoice}
              className="text-[11px] font-mono text-accent hover:text-accent/70 transition-colors"
            >
              // test voice →
            </button>
          </div>
        )}
        <p className="text-[10px] text-muted-foreground font-mono">// Uses browser Web Speech API — no API key needed.</p>
      </section>
    </div>
  );
}
