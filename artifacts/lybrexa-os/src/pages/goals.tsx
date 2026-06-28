import { useState } from "react";
import { useListGoals, getListGoalsQueryKey, useCreateGoal, useUpdateGoal, useDeleteGoal, Goal } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Target, Plus, Loader2, Pencil, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const HORIZON_COLORS: Record<string, string> = {
  LIFE: "bg-primary shadow-[0_0_10px_rgba(157,75,255,0.5)]",
  LONG: "bg-accent shadow-[0_0_10px_rgba(0,229,255,0.5)]",
  MEDIUM: "bg-chart-4 shadow-[0_0_10px_rgba(0,255,100,0.5)]",
  SHORT: "bg-foreground shadow-[0_0_10px_rgba(201,201,214,0.5)]"
};

export default function Goals() {
  const queryClient = useQueryClient();
  const { data: goals, isLoading } = useListGoals();
  const createMutation = useCreateGoal();
  const updateMutation = useUpdateGoal();
  const deleteMutation = useDeleteGoal();

  const [editGoal, setEditGoal] = useState<Goal | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editHorizon, setEditHorizon] = useState("");
  const [editProgress, setEditProgress] = useState(0);

  const handleCreate = () => {
    createMutation.mutate({ data: { title: "New Objective", horizon: "SHORT", progress: 0 } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListGoalsQueryKey() })
    });
  };

  const openEdit = (goal: Goal) => {
    setEditGoal(goal);
    setEditTitle(goal.title);
    setEditHorizon(goal.horizon);
    setEditProgress(goal.progress);
  };

  const handleUpdate = () => {
    if (!editGoal) return;
    updateMutation.mutate(
      { id: editGoal.id, data: { title: editTitle, horizon: editHorizon, progress: editProgress } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListGoalsQueryKey() }); setEditGoal(null); } }
    );
  };

  const handleDelete = (id: number) => {
    deleteMutation.mutate({ id }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListGoalsQueryKey() })
    });
  };

  if (isLoading) return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <header className="mb-8 flex justify-between items-end border-b border-border pb-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground uppercase">Strategic Objectives</h1>
          <p className="text-muted-foreground font-mono mt-1 text-sm">MACRO TRAJECTORY</p>
        </div>
        <button 
          onClick={handleCreate}
          className="flex items-center gap-2 bg-primary/20 text-primary hover:bg-primary hover:text-primary-foreground border border-primary px-4 py-2 rounded font-mono text-sm uppercase tracking-wider transition-colors"
        >
          <Plus className="w-4 h-4" /> Add Target
        </button>
      </header>

      <div className="space-y-4">
        {goals?.map(goal => (
          <div key={goal.id} className="bg-card border border-border p-5 rounded-lg flex items-center gap-6 group">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <span className={`text-[9px] uppercase font-mono px-2 py-0.5 rounded border border-white/10 ${
                  goal.horizon === 'LIFE' ? 'bg-primary/20 text-primary border-primary/30' :
                  goal.horizon === 'LONG' ? 'bg-accent/20 text-accent border-accent/30' :
                  goal.horizon === 'MEDIUM' ? 'bg-chart-4/20 text-chart-4 border-chart-4/30' :
                  'bg-muted text-foreground border-border'
                }`}>
                  {goal.horizon}
                </span>
                <h3 className="font-medium text-foreground text-lg">{goal.title}</h3>
              </div>
              <div className="h-2 w-full bg-input rounded-full overflow-hidden mt-3">
                <div 
                  className={`h-full ${HORIZON_COLORS[goal.horizon] || HORIZON_COLORS.SHORT}`} 
                  style={{ width: `${goal.progress * 100}%` }}
                ></div>
              </div>
            </div>
            <div className="font-mono text-2xl font-bold text-muted-foreground w-16 text-right">
              {Math.round(goal.progress * 100)}%
            </div>
            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => openEdit(goal)} className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded transition-colors">
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => handleDelete(goal.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!editGoal} onOpenChange={(open) => !open && setEditGoal(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground uppercase font-mono">Edit Objective</DialogTitle>
            <DialogDescription className="text-muted-foreground">Update goal parameters.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Title</label>
              <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="bg-input border-border text-foreground font-mono" />
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Horizon</label>
              <select value={editHorizon} onChange={(e) => setEditHorizon(e.target.value)} className="w-full bg-input border border-border rounded-md px-3 py-2 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-ring">
                <option value="SHORT">SHORT</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LONG">LONG</option>
                <option value="LIFE">LIFE</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Progress ({Math.round(editProgress * 100)}%)</label>
              <input type="range" min="0" max="1" step="0.01" value={editProgress} onChange={(e) => setEditProgress(parseFloat(e.target.value))} className="w-full accent-primary" />
            </div>
          </div>
          <DialogFooter>
            <button onClick={() => setEditGoal(null)} className="px-4 py-2 text-sm font-mono text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
            <button onClick={handleUpdate} disabled={updateMutation.isPending} className="px-4 py-2 bg-primary/20 text-primary hover:bg-primary hover:text-primary-foreground rounded text-sm font-mono uppercase tracking-wide transition-all border border-primary/50 disabled:opacity-50 flex items-center gap-2">
              {updateMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Changes
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
