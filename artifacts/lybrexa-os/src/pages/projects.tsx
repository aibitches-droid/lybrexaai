import { useState } from "react";
import { useListProjects, getListProjectsQueryKey, useCreateProject, useUpdateProject, useDeleteProject, Project } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Briefcase, Plus, Github, Folder, Loader2, Pencil, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export default function Projects() {
  const queryClient = useQueryClient();
  const { data: projects, isLoading } = useListProjects();
  const createMutation = useCreateProject();
  const updateMutation = useUpdateProject();
  const deleteMutation = useDeleteProject();

  const [editProject, setEditProject] = useState<Project | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [editRepoUrl, setEditRepoUrl] = useState("");

  const handleCreate = () => {
    createMutation.mutate({ data: { name: "New Initiative", status: "ACTIVE" } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() })
    });
  };

  const openEdit = (project: Project) => {
    setEditProject(project);
    setEditName(project.name);
    setEditDescription(project.description ?? "");
    setEditStatus(project.status);
    setEditRepoUrl(project.repoUrl ?? "");
  };

  const handleUpdate = () => {
    if (!editProject) return;
    updateMutation.mutate(
      { id: editProject.id, data: { name: editName, description: editDescription || undefined, status: editStatus, repoUrl: editRepoUrl || undefined } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }); setEditProject(null); } }
    );
  };

  const handleDelete = (id: number) => {
    deleteMutation.mutate({ id }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() })
    });
  };

  if (isLoading) return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-primary animate-spin" /></div>;

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <header className="mb-8 flex justify-between items-end border-b border-border pb-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground uppercase">Projects</h1>
          <p className="text-muted-foreground font-mono mt-1 text-sm">INITIATIVE TRACKING</p>
        </div>
        <button 
          onClick={handleCreate}
          className="flex items-center gap-2 bg-primary/20 text-primary hover:bg-primary hover:text-primary-foreground border border-primary px-4 py-2 rounded font-mono text-sm uppercase tracking-wider transition-colors"
        >
          <Plus className="w-4 h-4" /> New Initiative
        </button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {projects?.map(project => (
          <div key={project.id} className="bg-card border border-border p-6 rounded-lg shadow-md hover:border-primary/50 transition-all group">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded bg-primary/10 border border-primary/30 flex items-center justify-center text-primary group-hover:shadow-[0_0_15px_rgba(157,75,255,0.3)] transition-all">
                  <Folder className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-foreground">{project.name}</h3>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1 mt-1">
                    <span className={`w-2 h-2 rounded-full ${project.status === 'ACTIVE' ? 'bg-accent animate-pulse shadow-[0_0_5px_rgba(0,229,255,0.8)]' : 'bg-muted'}`}></span>
                    {project.status}
                  </div>
                </div>
              </div>
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => openEdit(project)} className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded transition-colors">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => handleDelete(project.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            
            <p className="text-sm text-muted-foreground mb-6 h-10 line-clamp-2">
              {project.description || "No parameters specified."}
            </p>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <div className="text-xs font-mono text-muted-foreground">
                <span className="text-foreground font-bold">{project.taskCount || 0}</span> Tasks
              </div>
              {project.repoUrl && (
                <a href={project.repoUrl} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground">
                  <Github className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!editProject} onOpenChange={(open) => !open && setEditProject(null)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground uppercase font-mono">Edit Initiative</DialogTitle>
            <DialogDescription className="text-muted-foreground">Update project parameters.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Name</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="bg-input border-border text-foreground font-mono" />
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Description</label>
              <textarea value={editDescription} onChange={(e) => setEditDescription(e.target.value)} rows={3} className="w-full bg-input border border-border rounded-md px-3 py-2 text-sm text-foreground font-mono resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Status</label>
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="w-full bg-input border border-border rounded-md px-3 py-2 text-sm text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-ring">
                <option value="ACTIVE">ACTIVE</option>
                <option value="PAUSED">PAUSED</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1 block">Repo URL</label>
              <Input value={editRepoUrl} onChange={(e) => setEditRepoUrl(e.target.value)} className="bg-input border-border text-foreground font-mono" placeholder="https://github.com/..." />
            </div>
          </div>
          <DialogFooter>
            <button onClick={() => setEditProject(null)} className="px-4 py-2 text-sm font-mono text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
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
