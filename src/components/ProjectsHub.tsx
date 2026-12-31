import { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Copy,
  Download,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { SavedProjectRecord } from '../types/vault';

interface ProjectsHubProps {
  projects: SavedProjectRecord[];
  activeProjectId: string | null;
  onOpenProject: (record: SavedProjectRecord) => void;
  onCreateNewProject: () => void;
  onSaveCurrentProject: () => Promise<void>;
  onImportProjectJson: (record: SavedProjectRecord) => Promise<void>;
  onRenameProject: (projectId: string, newTitle: string) => Promise<void>;
  onDuplicateProject: (record: SavedProjectRecord) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onToast?: (message: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

function formatEditedTime(ts: number): string {
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function ProjectsHub({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateNewProject,
  onSaveCurrentProject,
  onImportProjectJson,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onToast,
}: ProjectsHubProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [zippingId, setZippingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportJson = (record: SavedProjectRecord) => {
    const payload = {
      format: 'inkframe-project-v1',
      exportedAt: Date.now(),
      record,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${record.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 42) || 'inkframe-project'}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast?.('Project backup (.json) exported', 'success');
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { record?: SavedProjectRecord } & Partial<SavedProjectRecord>;
      const rawRecord = parsed.record ?? (parsed.project ? (parsed as SavedProjectRecord) : null);
      if (!rawRecord || !rawRecord.project || !Array.isArray(rawRecord.project.scenes)) {
        onToast?.('Invalid InkFrame project .json file', 'error');
        return;
      }
      const now = Date.now();
      const imported: SavedProjectRecord = {
        ...rawRecord,
        id: `proj-${now}`,
        title: rawRecord.title || rawRecord.project.title || 'Imported Project',
        sceneCount: rawRecord.project.scenes.length,
        createdAt: now,
        updatedAt: now,
        assets: Array.isArray(rawRecord.assets) ? rawRecord.assets : [],
      };
      await onImportProjectJson(imported);
      onToast?.(`Imported "${imported.title}"`, 'success');
    } catch {
      onToast?.('Could not read project backup .json file', 'error');
    }
  };

  const handleSaveNow = async () => {
    setSaving(true);
    try {
      await onSaveCurrentProject();
    } finally {
      setSaving(false);
    }
  };

  const handleExportZip = async (record: SavedProjectRecord) => {
    setZippingId(record.id);
    try {
      const zip = new JSZip();
      const sprites = zip.folder('sprites');
      const bgs = zip.folder('backgrounds');
      const scripts = zip.folder('script');

      for (let i = 0; i < record.assets.length; i++) {
        const asset = record.assets[i];
        try {
          const resp = await fetch(asset.url);
          const blob = await resp.blob();
          const safe = asset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const ext = blob.type.includes('jpeg') ? 'jpg' : 'png';
          if (asset.type === 'sprite') {
            sprites?.file(`${String(i + 1).padStart(2, '0')}-${safe}.${ext}`, blob);
          } else {
            bgs?.file(`${String(i + 1).padStart(2, '0')}-${safe}.${ext}`, blob);
          }
        } catch {
          // Skip unreachable image
        }
      }

      const txt = record.project.scenes
        .map(
          (s) =>
            `## Scene ${s.chapterNumber}: ${s.chapterTitle}\n[${s.expression} | ${s.backgroundPreset}]\n${s.narration}\n`
        )
        .join('\n');
      scripts?.file('script.txt', txt);
      scripts?.file('project.json', JSON.stringify(record.project, null, 2));

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${record.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 42)}-bundle.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setZippingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#f1f3f5]">
            My Projects
          </h1>
          <p className="mt-1 text-sm text-[#9098a9]">
            Save, load, duplicate, or export unlimited Offline &amp; API Key animation projects in local browser storage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#2c313f] bg-[#161922] px-3.5 text-xs font-semibold text-[#e2e6ed] hover:border-indigo-400"
          >
            <Upload className="h-3.5 w-3.5" />
            Import .json
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveNow()}
            className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#2c313f] bg-[#161922] px-3.5 text-xs font-semibold text-[#e2e6ed] hover:border-indigo-400"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Current
          </button>
          <button
            type="button"
            onClick={onCreateNewProject}
            className="studio-btn flex h-9 items-center gap-1.5 rounded-lg bg-[#6366f1] px-4 text-xs font-bold text-white hover:bg-[#818cf8]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            New Project
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      {projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#2b3140] bg-[#12141b] px-6 py-16 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-[#525a6b]" />
          <h2 className="mt-3 text-sm font-semibold text-[#f1f3f5]">No saved projects yet</h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#8d95a6]">
            Save your current timeline or start a fresh cartoon story. Both Offline and API Key projects stay safely stored in IndexedDB.
          </p>
          <button
            type="button"
            onClick={() => void handleSaveNow()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#6366f1] px-4 py-2 text-xs font-bold text-white hover:bg-[#818cf8]"
          >
            <Save className="h-3.5 w-3.5" />
            Save Current Project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((rec, idx) => {
            const isActive = rec.id === activeProjectId;
            const isEditing = editingId === rec.id;
            const isDeleting = confirmDeleteId === rec.id;
            return (
              <div
                key={rec.id}
                className={`studio-card studio-card-rise flex flex-col overflow-hidden rounded-xl border bg-[#12141b] ${
                  isActive
                    ? 'border-indigo-400/70'
                    : 'border-[#252a36] hover:border-[#3e4556]'
                }`}
                style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
              >
                {/* 16:9 Thumbnail */}
                <button
                  type="button"
                  onClick={() => onOpenProject(rec)}
                  className="relative aspect-video w-full overflow-hidden bg-[#0c0e13] text-left"
                >
                  {rec.thumbnailUrl ? (
                    <img
                      src={rec.thumbnailUrl}
                      alt={rec.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-[#6d7688]">
                      No preview
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pb-2 pt-8 text-[11px] font-medium text-white">
                    <span>{rec.mode === 'offline' ? 'Offline Mode' : 'API Key Mode'}</span>
                    <span className="font-mono tabular-nums">{rec.sceneCount} scenes</span>
                  </div>
                </button>

                {/* Meta & Actions */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <div>
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="h-8 flex-1 rounded border border-[#2f3545] bg-[#0b0d11] px-2 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (renameText.trim()) {
                              await onRenameProject(rec.id, renameText.trim());
                            }
                            setEditingId(null);
                          }}
                          className="h-8 rounded bg-[#6366f1] px-2.5 text-[11px] font-bold text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <h3 className="line-clamp-1 font-display text-sm font-bold text-[#f1f3f5]">
                        {rec.title}
                      </h3>
                    )}
                    <p className="mt-1 text-[11px] text-[#8891a2] tabular-nums">
                      Edited {formatEditedTime(rec.updatedAt)}
                      {isActive && ' · Open now'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(rec)}
                      className="flex-1 rounded-md bg-[#6366f1] py-1.5 text-xs font-bold text-white hover:bg-[#818cf8]"
                    >
                      Open
                    </button>

                    <button
                      type="button"
                      title="Rename project"
                      onClick={() => {
                        setEditingId(rec.id);
                        setRenameText(rec.title);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2c313f] bg-[#181c25] text-[#c5cbd6] hover:border-indigo-400"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Duplicate project"
                      onClick={() => void onDuplicateProject(rec)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2c313f] bg-[#181c25] text-[#c5cbd6] hover:border-indigo-400"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Export backup .json"
                      onClick={() => handleExportJson(rec)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2c313f] bg-[#181c25] text-[#c5cbd6] hover:border-indigo-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Export project .zip"
                      disabled={zippingId === rec.id}
                      onClick={() => void handleExportZip(rec)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2c313f] bg-[#181c25] text-[#c5cbd6] hover:border-indigo-400"
                    >
                      {zippingId === rec.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {isDeleting ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteProject(rec.id);
                          setConfirmDeleteId(null);
                        }}
                        className="h-7 rounded-md bg-red-600 px-2 text-[10px] font-bold text-white"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Delete project"
                        onClick={() => setConfirmDeleteId(rec.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2c313f] bg-[#181c25] text-[#9098a9] hover:border-red-500/40 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
