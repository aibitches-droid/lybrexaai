import { useState } from "react";
import { useLogin } from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { Terminal, Lock, Mail, Loader2 } from "lucide-react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { login } = useAuth();
  const loginMutation = useLogin();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loginMutation.mutate({ data: { email, password } }, {
      onSuccess: (res) => { login(res.token); }
    });
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background p-4 font-sans relative overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(0,255,200,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,255,200,0.02)_1px,transparent_1px)] bg-[size:40px_40px]" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full bg-primary/5 blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-card border border-border rounded-xl p-8 shadow-[0_0_60px_rgba(0,255,200,0.08)] relative z-10">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-xl border border-accent/40 bg-accent/5 flex items-center justify-center mb-4 shadow-[0_0_20px_rgba(0,255,200,0.2)]">
            <Terminal className="w-8 h-8 text-accent" />
          </div>
          <h1 className="text-2xl font-bold tracking-[0.2em] text-foreground uppercase font-mono">LYBREXA</h1>
          <p className="text-muted-foreground text-xs font-mono mt-2 tracking-widest">// OPERATOR AUTHENTICATION</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">Operator ID</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-background border border-border rounded-lg px-10 py-2.5 text-sm focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-all text-foreground font-mono placeholder:text-muted-foreground/30"
                placeholder="operator@lybrexa.sys"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">Passphrase</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full bg-background border border-border rounded-lg px-10 py-2.5 text-sm focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-all text-foreground font-mono placeholder:text-muted-foreground/30"
                placeholder="••••••••••••"
              />
            </div>
          </div>

          {loginMutation.isError && (
            <div className="text-destructive text-xs font-mono text-center p-2 bg-destructive/10 rounded border border-destructive/20">
              // ACCESS DENIED — INVALID CREDENTIALS
            </div>
          )}

          <button
            type="submit"
            disabled={loginMutation.isPending}
            className="w-full bg-accent/10 hover:bg-accent/20 border border-accent/40 text-accent font-bold py-2.5 rounded-lg mt-2 transition-all uppercase tracking-widest text-sm flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_0_20px_rgba(0,255,200,0.1)]"
          >
            {loginMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Initialize Connection"}
          </button>
        </form>

        <p className="mt-6 text-center text-[10px] text-muted-foreground/30 font-mono">
          // SINGLE-OPERATOR SYSTEM — NO PUBLIC REGISTRATION
        </p>
      </div>
    </div>
  );
}
