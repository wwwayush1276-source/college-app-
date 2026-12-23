import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Info, Megaphone, Phone, Pin, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { NoticeEventFormSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import type { ImportantContact, NoticeEvent, NoticeKind } from '../types/domain';

const PAGE_SIZE = 25;

export const NoticesEventsPage: React.FC = () => {
  const { tenant } = useTenant();
  const { role, profile, user, logAuditEvent } = useAuth();

  const [items, setItems] = useState<NoticeEvent[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [contacts, setContacts] = useState<ImportantContact[]>([]);
  const [filterKind, setFilterKind] = useState<'all' | NoticeKind>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    kind: 'notice' as NoticeKind,
    title: '',
    body: '',
    category: 'General',
    event_date: '',
    location: '',
    is_pinned: false,
  });

  const load = useCallback(async () => {
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    let q = supabase
      .from('notices')
      .select('*', { count: 'exact' })
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (filterKind !== 'all') q = q.eq('kind', filterKind);

    const [{ data: nData, count, error: nErr }, { data: cData, error: cErr }] = await Promise.all([
      q,
      supabase
        .from('important_contacts')
        .select('*')
        .order('is_emergency', { ascending: false })
        .order('sort_order', { ascending: true })
        .range(0, 49),
    ]);
    if (nErr || cErr) {
      setErrMsg(nErr?.message ?? cErr?.message ?? 'Failed to load notices and contacts');
      return;
    }
    setErrMsg(null);
    setItems((nData as NoticeEvent[]) ?? []);
    setTotalCount(count ?? 0);
    setContacts((cData as ImportantContact[]) ?? []);
  }, [page, filterKind]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !user) return;
    setErrMsg(null);
    const parsed = NoticeEventFormSchema.safeParse(form);
    if (!parsed.success) {
      setErrMsg(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    const { error } = await supabase.from('notices').insert({
      college_id: tenant.id,
      kind: parsed.data.kind,
      title: parsed.data.title,
      body: parsed.data.body,
      category: parsed.data.category,
      event_date: parsed.data.event_date ? new Date(parsed.data.event_date).toISOString() : null,
      location: parsed.data.location || null,
      is_pinned: parsed.data.is_pinned,
      created_by: user.id,
      author_name: profile?.full_name ?? 'Campus Staff',
    });

    if (error) {
      setErrMsg(error.message);
      return;
    }

    await logAuditEvent({
      action: 'NOTICE_EVENT_PUBLISHED',
      targetType: parsed.data.kind,
      metadata: { title: parsed.data.title },
      tenantId: tenant.id,
    });

    setShowCreate(false);
    setForm({ kind: 'notice', title: '', body: '', category: 'General', event_date: '', location: '', is_pinned: false });
    load();
  };

  const handleDelete = async (id: string) => {
    setErrMsg(null);
    const { error } = await supabase.from('notices').delete().eq('id', id);
    if (error) {
      setErrMsg(error.message);
      return;
    }
    load();
  };

  const filtered = filterKind === 'all' ? items : items.filter((i) => i.kind === filterKind);

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Megaphone className="h-6 w-6 cos-primary-text" /> Notices, Events & Important Info
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            Official institutional bulletins, upcoming campus events, academic notices, and emergency contacts
          </p>
        </div>

        {(role === 'college_admin' || role === 'faculty') && (
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Post Notice / Event
          </button>
        )}
      </div>

      {errMsg && !showCreate && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs">{errMsg}</div>
      )}

      {showCreate && (
        <form onSubmit={handlePublish} className="cos-card p-5 space-y-4">
          {errMsg && <div role="alert" className="text-xs cos-danger-text">{errMsg}</div>}
          <div className="grid sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label htmlFor="notice-kind" className="block text-xs font-medium cos-text">
                Type <span className="cos-danger-text">*</span>
              </label>
              <select
                id="notice-kind"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as NoticeKind })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              >
                <option value="notice">Official Notice</option>
                <option value="event">Campus Event</option>
                <option value="announcement">Announcement</option>
                <option value="important_info">Important Info</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="notice-title" className="block text-xs font-medium cos-text">
                Title <span className="cos-danger-text">*</span>
              </label>
              <input
                id="notice-title"
                required
                placeholder="e.g. End-Semester Exam Timetable Released"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="notice-category" className="block text-xs font-medium cos-text">
                Category <span className="cos-danger-text">*</span>
              </label>
              <input
                id="notice-category"
                required
                placeholder="e.g. Examinations"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="sm:col-span-4 space-y-1">
              <label htmlFor="notice-body" className="block text-xs font-medium cos-text">
                Details <span className="cos-danger-text">*</span>
              </label>
              <textarea
                id="notice-body"
                required
                rows={3}
                placeholder="e.g. Exam halls and seating allocations are posted on the student portal."
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="notice-event-date" className="block text-xs font-medium cos-text">
                Event Date &amp; Time
              </label>
              <input
                id="notice-event-date"
                type="datetime-local"
                value={form.event_date}
                onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="notice-location" className="block text-xs font-medium cos-text">
                Location / Venue
              </label>
              <input
                id="notice-location"
                placeholder="e.g. Main Auditorium"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs px-2 self-end pb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_pinned}
                onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })}
              />
              Pin to top
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded border cos-border text-xs">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded cos-primary-bg text-xs font-semibold cursor-pointer">
              Publish
            </button>
          </div>
        </form>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Notices & Events Feed */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['all', 'notice', 'event', 'announcement', 'important_info'] as const).map((k) => (
              <button
                key={k}
                onClick={() => {
                  setPage(1);
                  setFilterKind(k);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border transition cursor-pointer ${
                  filterKind === k ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface'
                }`}
              >
                {k.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filtered.map((item) => (
              <div key={item.id} className="cos-card p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full font-semibold capitalize cos-surface-muted cos-primary-text">
                      {item.kind.replace('_', ' ')}
                    </span>
                    <span className="cos-text-muted">{item.category}</span>
                    {item.is_pinned && (
                      <span className="inline-flex items-center gap-1 text-[11px] cos-secondary-text font-semibold">
                        <Pin className="h-3 w-3" /> Pinned
                      </span>
                    )}
                  </div>

                  {(role === 'college_admin' || item.created_by === user?.id) && (
                    <button
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="cos-danger-text hover:opacity-80 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <h3 className="font-display font-bold text-lg">{item.title}</h3>
                <p className="text-sm cos-text-muted whitespace-pre-line">{item.body}</p>

                <div className="pt-2 flex flex-wrap gap-4 text-xs cos-text-muted">
                  {item.event_date && (
                    <span className="inline-flex items-center gap-1 cos-accent-text font-medium">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(item.event_date).toLocaleString()}
                    </span>
                  )}
                  {item.location && <span>Venue: {item.location}</span>}
                  <span>Posted by {item.author_name}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="cos-card px-4 py-3 flex items-center justify-between text-xs">
            <span className="cos-text-muted">
              Page <strong>{page}</strong> of <strong>{Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}</strong> ({totalCount.toLocaleString()} items)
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
        </div>

        {/* Right: Important Contacts & Emergency Info */}
        <div className="lg:col-span-4 space-y-4">
          <div className="cos-card p-5 space-y-4">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Info className="h-4 w-4 cos-secondary-text" /> Important Campus Directory
            </h2>
            <div className="space-y-3">
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className={`p-3.5 rounded-xl border space-y-1 ${
                    c.is_emergency ? 'cos-alert-danger' : 'cos-border cos-surface-muted'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-xs">{c.label}</div>
                    {c.is_emergency && <ShieldAlert className="h-4 w-4 cos-danger-text shrink-0" />}
                  </div>
                  <div className="text-[11px] cos-text-muted">{c.department_or_role}</div>
                  <div className="text-xs font-mono-code font-semibold flex items-center gap-1.5 pt-1">
                    <Phone className="h-3 w-3 cos-primary-text" /> {c.phone}
                  </div>
                  {c.office_location && (
                    <div className="text-[11px] cos-text-muted">
                      {c.office_location} {c.hours ? `• ${c.hours}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
