import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { supabase } from '../lib/supabase';
import type { FeeInvoice, StudentRecord } from '../types/domain';

const PAGE_SIZE = 25;

export const FeesPage: React.FC = () => {
  const { tenant } = useTenant();
  const { role, logAuditEvent } = useAuth();

  const [invoices, setInvoices] = useState<FeeInvoice[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [studentHits, setStudentHits] = useState<StudentRecord[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [title, setTitle] = useState('Tuition & Campus Fee');
  const [term, setTerm] = useState('Spring 2027');
  const [amountDollars, setAmountDollars] = useState(1200);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));

  const loadInvoices = useCallback(async () => {
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, count, error } = await supabase
      .from('fee_invoices')
      .select('*, students(full_name, roll_number)', { count: 'exact' })
      .order('due_date', { ascending: false })
      .range(from, to);
    if (error) {
      setErrMsg(error.message);
      return;
    }
    setErrMsg(null);
    setInvoices((data as unknown as FeeInvoice[]) ?? []);
    setTotalCount(count ?? 0);
  }, [page]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    if (role !== 'college_admin' || studentQuery.trim().length < 2) {
      setStudentHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_students_paginated', {
        p_search: studentQuery.trim(),
        p_page: 1,
        p_page_size: 6,
        p_max_attendance_pct: null,
      });
      if (error) {
        setErrMsg(error.message);
        return;
      }
      const items = (data?.items as StudentRecord[]) ?? [];
      setStudentHits(items);
      setSelectedStudentId((prev) => (items.some((s) => s.id === prev) ? prev : items[0]?.id ?? ''));
    }, 200);
    return () => clearTimeout(t);
  }, [role, studentQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !selectedStudentId) return;
    setErrMsg(null);
    const { error } = await supabase.from('fee_invoices').insert({
      college_id: tenant.id,
      student_id: selectedStudentId,
      title,
      term,
      amount_cents: Math.round(amountDollars * 100),
      paid_cents: 0,
      due_date: dueDate,
      status: 'pending',
    });
    if (error) {
      setErrMsg(error.message);
      return;
    }
    await logAuditEvent({
      action: 'FEE_INVOICE_CREATED',
      targetType: 'fee_invoice',
      targetId: selectedStudentId,
      metadata: { amount_dollars: amountDollars, term },
      tenantId: tenant.id,
    });
    setShowCreate(false);
    loadInvoices();
  };

  const markPaid = async (inv: FeeInvoice) => {
    if (!tenant) return;
    setErrMsg(null);
    const { error } = await supabase
      .from('fee_invoices')
      .update({
        paid_cents: inv.amount_cents,
        status: 'paid',
        paid_at: new Date().toISOString(),
      })
      .eq('id', inv.id);

    if (error) {
      setErrMsg(error.message);
      return;
    }
    await logAuditEvent({
      action: 'FEE_MARKED_PAID',
      targetType: 'fee_invoice',
      targetId: inv.id,
      tenantId: tenant.id,
    });
    loadInvoices();
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <CreditCard className="h-6 w-6 cos-primary-text" /> Fees & Billing Ledger
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            {role === 'student'
              ? 'Your personal tuition & fee statements'
              : `Institutional billing (${totalCount.toLocaleString()} invoices • 25/page)`}
          </p>
        </div>

        {role === 'college_admin' && (
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Issue Invoice
          </button>
        )}
      </div>

      {errMsg && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs">{errMsg}</div>
      )}

      {showCreate && role === 'college_admin' && (
        <form onSubmit={handleCreate} className="cos-card p-5 space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              aria-label="Search student name or code"
              placeholder="Search student name or code…"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
            />
            <select
              required
              aria-label="Select matched student"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
            >
              <option value="">Select matched student…</option>
              {studentHits.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.roll_number})
                </option>
              ))}
            </select>
            <input
              required
              aria-label="Invoice title"
              placeholder="Invoice Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
            />
            <input
              required
              aria-label="Academic term"
              placeholder="Term"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                aria-label="Invoice amount in dollars"
                value={amountDollars}
                onChange={(e) => setAmountDollars(Number(e.target.value))}
                className="w-28 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
              />
              <input
                type="date"
                aria-label="Invoice due date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer">
              Create Invoice
            </button>
          </div>
        </form>
      )}

      <div className="cos-card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="cos-surface-muted border-b cos-border text-xs uppercase cos-text-muted">
            <tr>
              <th className="px-4 py-3">Invoice</th>
              {role === 'college_admin' && <th className="px-4 py-3">Student</th>}
              <th className="px-4 py-3">Term</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Paid</th>
              <th className="px-4 py-3">Due Date</th>
              <th className="px-4 py-3">Status</th>
              {role === 'college_admin' && <th className="px-4 py-3 text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y cos-border">
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="px-4 py-3 font-medium">{inv.title}</td>
                {role === 'college_admin' && (
                  <td className="px-4 py-3 text-xs">
                    {inv.students?.full_name} <span className="font-mono-code cos-text-muted">({inv.students?.roll_number})</span>
                  </td>
                )}
                <td className="px-4 py-3 text-xs">{inv.term}</td>
                <td className="px-4 py-3 font-mono-code">${(inv.amount_cents / 100).toLocaleString()}</td>
                <td className="px-4 py-3 font-mono-code">${(inv.paid_cents / 100).toLocaleString()}</td>
                <td className="px-4 py-3 font-mono-code text-xs">{inv.due_date}</td>
                <td className="px-4 py-3">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      inv.status === 'paid'
                        ? 'cos-badge-success'
                        : inv.status === 'partial'
                        ? 'cos-badge-warning'
                        : inv.status === 'overdue'
                        ? 'cos-badge-danger'
                        : 'cos-badge-info'
                    }`}
                  >
                    {inv.status}
                  </span>
                </td>
                {role === 'college_admin' && (
                  <td className="px-4 py-3 text-right">
                    {inv.status !== 'paid' && (
                      <button
                        onClick={() => markPaid(inv)}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg cos-secondary-bg font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {invoices.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center cos-text-muted text-xs">
                  No fee invoices recorded.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>

        <div className="px-4 py-3 border-t cos-border flex items-center justify-between text-xs">
          <span className="cos-text-muted">
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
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
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
