import { useEffect, useRef, useState } from 'react';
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
import { StudioImage, predecodeImageUrls } from './StudioImage';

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

  useEffect(() => {
    void predecodeImageUrls(projects.map((p) => p.thumbnailUrl));
  }, [projects]);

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
            className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 text-xs font-semibold text-[#e4e4e7] hover:border-[#3f4048]"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
            Import .json
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveNow()}
            className="studio-btn flex h-9 items-center gap-1.5 rounded-lg border border-[#26272c] bg-[#141519] px-3.5 text-xs font-semibold text-[#e4e4e7] hover:border-[#3f4048]"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} /> : <Save className="h-3.5 w-3.5" strokeWidth={1.5} />}
            Save Current
          </button>
          <button
            type="button"
            onClick={onCreateNewProject}
            className="studio-btn flex h-9 items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-4 text-xs font-semibold text-[#0d0e11] hover:bg-white"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            New Project
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      {projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#26272c] bg-[#141519] px-6 py-16 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-[#52525b]" strokeWidth={1.5} />
          <h2 className="mt-3 text-sm font-semibold text-[#f4f4f5]">No saved projects yet</h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#a1a1aa]">
            Save your current timeline or start a fresh cartoon story. Both Offline and API Key projects stay safely stored in IndexedDB.
          </p>
          <button
            type="button"
            onClick={() => void handleSaveNow()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-4 py-2 text-xs font-semibold text-[#0d0e11] hover:bg-white"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                className={`studio-card studio-card-rise flex flex-col overflow-hidden rounded-xl border bg-[#141519] ${
                  isActive
                    ? 'border-white/50'
                    : 'border-[#26272c] hover:border-[#3f4048]'
                }`}
                style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
              >
                {/* 16:9 Thumbnail */}
                <button
                  type="button"
                  onClick={() => onOpenProject(rec)}
                  className="relative aspect-video w-full overflow-hidden bg-[#0d0e11] text-left"
                >
                  {rec.thumbnailUrl ? (
                    <StudioImage
                      src={rec.thumbnailUrl}
                      alt={rec.title}
                      className="h-full w-full"
                      imgClassName="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-[#71717a]">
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
                          className="h-8 flex-1 rounded border border-[#2e2f36] bg-[#0d0e11] px-2 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (renameText.trim()) {
                              await onRenameProject(rec.id, renameText.trim());
                            }
                            setEditingId(null);
                          }}
                          className="h-8 rounded bg-[#f4f4f5] px-2.5 text-[11px] font-semibold text-[#0d0e11]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <h3 className="line-clamp-1 font-display text-sm font-bold text-[#f4f4f5]">
                        {rec.title}
                      </h3>
                    )}
                    <p className="mt-1 text-[11px] text-[#a1a1aa] tabular-nums">
                      Edited {formatEditedTime(rec.updatedAt)}
                      {isActive && ' · Open now'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(rec)}
                      className="flex-1 rounded-md bg-[#f4f4f5] py-1.5 text-xs font-semibold text-[#0d0e11] hover:bg-white"
                    >
                      Open
                    </button>

                    <button
                      type="button"
                      title="Rename project"
                      aria-label={`Rename ${rec.title}`}
                      onClick={() => {
                        setEditingId(rec.id);
                        setRenameText(rec.title);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048]"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>

                    <button
                      type="button"
                      title="Duplicate project"
                      aria-label={`Duplicate ${rec.title}`}
                      onClick={() => void onDuplicateProject(rec)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048]"
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>

                    <button
                      type="button"
                      title="Export backup .json"
                      aria-label={`Export ${rec.title} JSON backup`}
                      onClick={() => handleExportJson(rec)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>

                    <button
                      type="button"
                      title="Export project .zip"
                      aria-label={`Export ${rec.title} ZIP archive`}
                      disabled={zippingId === rec.id}
                      onClick={() => void handleExportZip(rec)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#d4d4d8] hover:border-[#3f4048]"
                    >
                      {zippingId === rec.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <Archive className="h-3.5 w-3.5" strokeWidth={1.5} />
                      )}
                    </button>

                    {isDeleting ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteProject(rec.id);
                          setConfirmDeleteId(null);
                        }}
                        className="h-7 rounded-md bg-rose-600 px-2 text-[10px] font-bold text-white"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Delete project"
                        aria-label={`Delete ${rec.title}`}
                        onClick={() => setConfirmDeleteId(rec.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:border-rose-500/40 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
