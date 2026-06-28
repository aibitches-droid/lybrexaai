import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import {
  MessageSquare,
  StickyNote,
  CheckSquare,
  Book,
  Briefcase,
  Target,
  BrainCircuit,
  LayoutDashboard,
  LogOut,
  Terminal,
  Settings,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/chat",      icon: MessageSquare,  label: "Comms" },
  { href: "/dashboard", icon: LayoutDashboard, label: "Command" },
  { href: "/tasks",     icon: CheckSquare,    label: "Tasks" },
  { href: "/notes",     icon: StickyNote,     label: "Notes" },
  { href: "/journal",   icon: Book,           label: "Logs" },
  { href: "/projects",  icon: Briefcase,      label: "Projects" },
  { href: "/goals",     icon: Target,         label: "Objectives" },
  { href: "/memory",    icon: BrainCircuit,   label: "Memory" },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { logout, user } = useAuth();

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden font-sans">
      <aside className="w-60 bg-sidebar border-r border-sidebar-border flex flex-col z-10 shrink-0">
        {/* Logo */}
        <div className="px-5 py-5 flex items-center gap-3 border-b border-sidebar-border">
          <div className="w-8 h-8 rounded-lg border border-accent/30 bg-accent/5 flex items-center justify-center shadow-[0_0_12px_rgba(0,255,200,0.15)]">
            <Terminal className="w-4 h-4 text-accent" />
          </div>
          <div>
            <div className="font-bold text-sm tracking-[0.15em] uppercase text-foreground font-mono">Lybrexa</div>
            <div className="text-[9px] text-accent/60 font-mono tracking-widest">// ONLINE</div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const isActive = location.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className="block">
                <div className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-150 ${
                  isActive
                    ? "bg-accent/8 text-accent border border-accent/20 shadow-[0_0_10px_rgba(0,255,200,0.05)]"
                    : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground border border-transparent"
                }`}>
                  <item.icon className={`w-4 h-4 shrink-0 ${isActive ? "text-accent" : ""}`} />
                  <span className={`text-xs font-mono tracking-wide ${isActive ? "font-medium" : ""}`}>{item.label}</span>
                  {isActive && <span className="ml-auto w-1 h-1 rounded-full bg-accent animate-pulse" />}
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Bottom */}
        <div className="p-3 border-t border-sidebar-border space-y-1">
          <Link href="/settings" className="block">
            <div className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all border ${
              location.startsWith("/settings")
                ? "bg-accent/8 text-accent border-accent/20"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground border-transparent"
            }`}>
              <Settings className="w-4 h-4" />
              <span className="text-xs font-mono tracking-wide">Settings</span>
            </div>
          </Link>
          <div className="flex items-center justify-between px-3 py-2 text-muted-foreground">
            <span className="text-[10px] font-mono truncate">{user?.displayName ?? "OPERATOR"}</span>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-mono text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors border border-transparent"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Terminate Session</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto relative">
        <motion.div
          key={location}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="h-full"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
