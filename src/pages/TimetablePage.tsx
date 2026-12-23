import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { supabase } from '../lib/supabase';
import type { CourseRecord, SlotKind, TimetableSlot } from '../types/domain';

const DAYS = [
  { num: 1, name: 'Monday' },
  { num: 2, name: 'Tuesday' },
  { num: 3, name: 'Wednesday' },
  { num: 4, name: 'Thursday' },
  { num: 5, name: 'Friday' },
  { num: 6, name: 'Saturday' },
];

export const TimetablePage: React.FC = () => {
  const { tenant } = useTenant();
  const { role } = useAuth();

  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    course_id: '',
    day_of_week: 1,
    start_time: '09:00',
    end_time: '10:30',
    room: '',
    slot_type: 'lecture' as SlotKind,
  });

  const load = useCallback(async () => {
    if (!tenant) return;
    const [{ data: sData, error: sErr }, { data: cData, error: cErr }] = await Promise.all([
      supabase
        .from('timetable_slots')
        .select('*, courses(code, title, branch)')
        .order('day_of_week')
        .order('start_time')
        .range(0, 199),
      supabase.from('courses').select('*').order('code').range(0, 99),
    ]);
    if (sErr || cErr) {
      setErrMsg(sErr?.message ?? cErr?.message ?? 'Failed to load timetable');
      return;
    }
    setErrMsg(null);
    setSlots((sData as unknown as TimetableSlot[]) ?? []);
    const cList = (cData as CourseRecord[]) ?? [];
    setCourses(cList);
    if (cList.length > 0) {
      setForm((prev) => (prev.course_id ? prev : { ...prev, course_id: cList[0].id }));
    }
  }, [tenant]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !form.course_id) return;
    setErrMsg(null);
    const { error } = await supabase.from('timetable_slots').insert({
      college_id: tenant.id,
      ...form,
    });
    if (error) {
      setErrMsg(error.message);
      return;
    }
    setShowAdd(false);
    load();
  };

  const handleDelete = async (id: string) => {
    setErrMsg(null);
    const { error } = await supabase.from('timetable_slots').delete().eq('id', id);
    if (error) {
      setErrMsg(error.message);
      return;
    }
    load();
  };

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <CalendarClock className="h-6 w-6 cos-primary-text" /> Weekly Class Timetable
          </h1>
          <p className="text-xs cos-text-muted mt-1">Synchronized campus schedule & room allocations</p>
        </div>

        {role === 'college_admin' && (
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add Class Slot
          </button>
        )}
      </div>

      {errMsg && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs">{errMsg}</div>
      )}

      {showAdd && role === 'college_admin' && (
        <form onSubmit={handleAdd} className="cos-card p-5 grid sm:grid-cols-6 gap-3 items-end">
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="tt-course" className="block text-xs font-medium cos-text">
              Course <span className="cos-danger-text">*</span>
            </label>
            <select
              id="tt-course"
              value={form.course_id}
              onChange={(e) => setForm({ ...form, course_id: e.target.value })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="tt-day" className="block text-xs font-medium cos-text">
              Day <span className="cos-danger-text">*</span>
            </label>
            <select
              id="tt-day"
              value={form.day_of_week}
              onChange={(e) => setForm({ ...form, day_of_week: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            >
              {DAYS.map((d) => (
                <option key={d.num} value={d.num}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="tt-start" className="block text-xs font-medium cos-text">
              Start Time <span className="cos-danger-text">*</span>
            </label>
            <input
              id="tt-start"
              type="time"
              required
              value={form.start_time}
              onChange={(e) => setForm({ ...form, start_time: e.target.value })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="tt-end" className="block text-xs font-medium cos-text">
              End Time <span className="cos-danger-text">*</span>
            </label>
            <input
              id="tt-end"
              type="time"
              required
              value={form.end_time}
              onChange={(e) => setForm({ ...form, end_time: e.target.value })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="tt-room" className="block text-xs font-medium cos-text">
              Room <span className="cos-danger-text">*</span>
            </label>
            <input
              id="tt-room"
              required
              placeholder="e.g. LH-204"
              value={form.room}
              onChange={(e) => setForm({ ...form, room: e.target.value })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            />
          </div>
          <button type="submit" className="sm:col-span-6 justify-self-end px-4 py-2 rounded cos-primary-bg text-xs font-semibold cursor-pointer">
            Save Timetable Slot
          </button>
        </form>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {DAYS.map((day) => {
          const daySlots = slots.filter((s) => s.day_of_week === day.num);
          return (
            <div key={day.num} className="cos-card p-5 space-y-3">
              <div className="font-display font-bold text-sm border-b cos-border pb-2 flex items-center justify-between">
                <span>{day.name}</span>
                <span className="text-xs cos-text-muted">{daySlots.length} sessions</span>
              </div>

              {daySlots.length === 0 ? (
                <div className="text-xs cos-text-muted py-4">No scheduled classes.</div>
              ) : (
                <div className="space-y-2.5">
                  {daySlots.map((slot) => (
                    <div key={slot.id} className="p-3 rounded-xl cos-surface-muted border cos-border space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-code text-xs font-bold cos-primary-text">
                          {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded-full border cos-border">
                            {slot.slot_type}
                          </span>
                          {role === 'college_admin' && (
                            <button
                              onClick={() => handleDelete(slot.id)}
                              aria-label={`Delete ${slot.courses?.code ?? 'timetable'} slot`}
                              className="cos-danger-text hover:opacity-80 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="font-semibold text-sm">
                        {slot.courses?.code} — {slot.courses?.title}
                      </div>
                      <div className="text-xs cos-text-muted">Room: {slot.room}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
