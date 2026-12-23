import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, FolderOpen, Image, Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { useAITelemetry } from '../context/AITelemetryContext';
import { supabase } from '../lib/supabase';
import { Toast, type ToastState } from '../components/Toast';
import type { CampusContentItem, ContentCategory } from '../types/domain';

const PAGE_SIZE = 25;

export const CampusContentPage: React.FC = () => {
  const { tenant } = useTenant();
  const { role, profile, user, logAuditEvent } = useAuth();
  const { judgeMode } = useAITelemetry();

  const [items, setItems] = useState<CampusContentItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ContentCategory>('all');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [showUpload, setShowUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ContentCategory>('handbook');
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    let q = supabase
      .from('campus_contents')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (categoryFilter !== 'all') q = q.eq('category', categoryFilter);

    const { data, count, error } = await q;
    if (error) {
      setErrMsg(error.message);
      return;
    }
    setErrMsg(null);
    setItems((data as CampusContentItem[]) ?? []);
    setTotalCount(count ?? 0);
  }, [page, categoryFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !user || !file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrMsg('File exceeds 10 MB limit.');
      return;
    }

    setErrMsg(null);
    setUploading(true);

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${tenant.id}/${Date.now()}-${safeName}`;

    const { error: upErr } = await supabase.storage.from('campus-content').upload(storagePath, file, {
      contentType: file.type || 'application/octet-stream',
    });

    if (upErr) {
      setUploading(false);
      setErrMsg(`Storage upload error: ${upErr.message}`);
      return;
    }

    const { error: dbErr } = await supabase.from('campus_contents').insert({
      college_id: tenant.id,
      title: title.trim(),
      description: description.trim() || null,
      category,
      file_path: storagePath,
      mime_type: file.type || 'application/octet-stream',
      file_size_bytes: file.size,
      uploaded_by: user.id,
      uploader_name: profile?.full_name ?? 'Campus Staff',
    });

    setUploading(false);
    if (dbErr) {
      await supabase.storage.from('campus-content').remove([storagePath]);
      setErrMsg(dbErr.message);
      return;
    }

    await logAuditEvent({
      action: 'CAMPUS_CONTENT_UPLOADED',
      targetType: 'campus_content',
      metadata: { title, category, size: file.size },
      tenantId: tenant.id,
    });

    setShowUpload(false);
    setTitle('');
    setDescription('');
    setFile(null);
    load();
  };

  const handleDownload = async (item: CampusContentItem) => {
    const { data, error } = await supabase.storage
      .from('campus-content')
      .createSignedUrl(item.file_path, 120);
    if (error || !data?.signedUrl) {
      setToast({ message: error?.message ?? 'Unable to generate signed download link', tone: 'error' });
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDelete = async (item: CampusContentItem) => {
    const { error: dbErr } = await supabase.from('campus_contents').delete().eq('id', item.id);
    if (dbErr) {
      setToast({ message: dbErr.message, tone: 'error' });
      return;
    }
    const { error: storageErr } = await supabase.storage.from('campus-content').remove([item.file_path]);
    if (storageErr) {
      setToast({ message: `Record deleted, but storage cleanup failed: ${storageErr.message}`, tone: 'error' });
    }
    load();
  };

  const canUpload = role === 'college_admin' || role === 'faculty';
  const filtered = categoryFilter === 'all' ? items : items.filter((i) => i.category === categoryFilter);

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <FolderOpen className="h-6 w-6 cos-primary-text" /> Campus Content Repository
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            {judgeMode
              ? 'Official handbooks, brochures, campus media & course guides stored in tenant-isolated Storage buckets'
              : 'Official handbooks, brochures, campus media, and course guides.'}
          </p>
        </div>

        {canUpload && (
          <button
            onClick={() => setShowUpload(!showUpload)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Upload Campus Content
          </button>
        )}
      </div>

      {showUpload && canUpload && (
        <form onSubmit={handleUpload} className="cos-card p-5 space-y-4">
          {errMsg && <div className="text-xs cos-danger-text">{errMsg}</div>}
          <div className="grid sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="content-title" className="block text-xs font-medium cos-text">
                Resource Title <span className="cos-danger-text">*</span>
              </label>
              <input
                id="content-title"
                required
                placeholder="e.g. Student Handbook 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="content-category" className="block text-xs font-medium cos-text">
                Category <span className="cos-danger-text">*</span>
              </label>
              <select
                id="content-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ContentCategory)}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              >
                <option value="handbook">Handbook</option>
                <option value="brochure">Campus Brochure</option>
                <option value="gallery">Campus Gallery Media</option>
                <option value="course_resource">Course Resource</option>
                <option value="policy">Academic Policy</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="content-description" className="block text-xs font-medium cos-text">
                Description
              </label>
              <input
                id="content-description"
                placeholder="e.g. Updated hostel rules, grading policy, and academic calendar"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="content-file" className="block text-xs font-medium cos-text">
                File (≤ 10 MB) <span className="cos-danger-text">*</span>
              </label>
              <label
                htmlFor="content-file"
                className="flex items-center justify-center gap-2 px-3 py-2 rounded border cos-border cos-surface-muted text-xs font-medium cursor-pointer"
              >
                <Upload className="h-4 w-4 cos-secondary-text" />
                <span className="truncate">{file ? file.name : 'Choose PDF / Image / Doc'}</span>
                <input
                  id="content-file"
                  type="file"
                  required
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowUpload(false)} className="px-4 py-2 rounded-xl border cos-border text-xs">
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || !file}
              className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {uploading ? 'Uploading…' : 'Upload to Tenant Bucket'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {(['all', 'handbook', 'brochure', 'gallery', 'course_resource', 'policy'] as const).map((cat) => (
          <button
            key={cat}
            onClick={() => {
              setPage(1);
              setCategoryFilter(cat);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border transition cursor-pointer ${
              categoryFilter === cat ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface'
            }`}
          >
            {cat.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const isImg = item.mime_type.startsWith('image/');
          return (
            <div key={item.id} className="cos-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full cos-surface-muted cos-primary-text">
                    {isImg ? <Image className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                    {item.category.replace('_', ' ')}
                  </span>
                  <span className="text-[11px] font-mono-code cos-text-muted">
                    {(item.file_size_bytes / 1024).toFixed(0)} KB
                  </span>
                </div>
                <h3 className="font-display font-bold text-base">{item.title}</h3>
                {item.description && <p className="text-xs cos-text-muted">{item.description}</p>}
              </div>

              <div className="pt-3 border-t cos-border flex items-center justify-between gap-2 text-xs">
                <span className="cos-text-muted truncate">By {item.uploader_name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleDownload(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg cos-primary-bg font-semibold cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Open
                  </button>
                  {(role === 'college_admin' || item.uploaded_by === user?.id) && (
                    <button
                      onClick={() => handleDelete(item)}
                      className="p-1.5 rounded-lg border cos-border cos-danger-text cursor-pointer"
                      aria-label={`Delete ${item.title}`}
                      title="Delete resource"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="sm:col-span-2 lg:col-span-3 cos-card p-10 text-center text-sm cos-text-muted">
            No campus content uploaded in this category yet.
          </div>
        )}
      </div>

      <div className="cos-card px-4 py-3 flex items-center justify-between text-xs">
        <span className="cos-text-muted">
          Page <strong>{page}</strong> of <strong>{Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}</strong> ({totalCount.toLocaleString()} resources)
        </span>
        <div className="flex items-center gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            disabled={page >= Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};
