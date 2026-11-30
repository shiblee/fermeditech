"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, Empty, fmtDate, SelectField, SkeletonRows, Tabs, TextField, useToast } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";

const BOOKING_LABEL: Record<string, string> = { REQUESTED: "Requested", WAITLISTED: "Waiting list", CONFIRMED: "Confirmed", COMPLETED: "Completed", CANCELLED: "Cancelled" };
const BOOKING_TONE: Record<string, string> = { REQUESTED: "info", WAITLISTED: "warning", CONFIRMED: "success", COMPLETED: "neutral", CANCELLED: "neutral" };
interface Sess { id: string; course: string; courseId: string; startsAt: string; endsAt: string; location: string | null; capacity: number | null; status: string; isPrivate: boolean; trainer: string | null; confirmed: number; waitlisted: number }
interface Booking { id: string; reference: string; status: string; kind: string; customer: { name: string; email: string }; organizationName: string | null; participants: number; course: string; sessionId: string | null; startsAt: string | null; preferredDates: string | null; createdAt: string }
interface Course { id: string; category: string; format: string; isPublished: boolean; priceCents: number | null; translations: { locale: string; title: string }[]; _count: { sessions: number } }

function Inner() {
  const can = useCan();
  const toast = useToast();
  const [tab, setTab] = useState(useSearchParams().get("tab") ?? "sessions");
  const [sessions, setSessions] = useState<Sess[] | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [trainers, setTrainers] = useState<{ id: string; name: string; isActive: boolean }[] | null>(null);
  const [view, setView] = useState("upcoming");
  const [error, setError] = useState("");
  const [newSession, setNewSession] = useState<{ courseId: string; start: string; hours: string; location: string; capacity: string; language: string; isPrivate: boolean; trainerId: string } | null>(null);
  const [trainerEdit, setTrainerEdit] = useState<{ id?: string; name: string; isActive: boolean } | null>(null);
  const load = useCallback(async () => {
    try {
      const [s, b, c, t] = await Promise.all([api(`/admin/training/sessions?view=${view}`), api("/admin/training/bookings?pageSize=100"), api("/admin/training/courses"), api("/admin/training/trainers")]);
      setSessions(s.items); setBookings(b.items); setCourses(c.items); setTrainers(t.items);
    } catch (e) { setError(errorText(e)); }
  }, [view]);
  useEffect(() => { void load(); }, [load]);
  const title = (c: Course) => (c.translations.find((t) => t.locale === "nl") ?? c.translations[0])?.title ?? "Untitled";
  const open = bookings?.filter((b) => b.status === "REQUESTED" || b.status === "WAITLISTED").length ?? 0;

  return (
    <>
      <div className="page-header">
        <div><h1>Training</h1><p>Courses, dates, bookings, attendance and certificates.</p></div>
        <div className="btn-row">
          {can("training.create") ? <a className="btn btn-secondary" href="/admin/training/courses/new"><Icon name="plus" />New course</a> : null}
          {can("training.create") && courses?.length ? <button className="btn btn-primary" onClick={() => { const d = new Date(Date.now() + 14 * 86_400_000); d.setHours(9, 0, 0, 0); setNewSession({ courseId: courses[0]!.id, start: new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16), hours: "3", location: "Almere", capacity: "8", language: "nl", isPrivate: false, trainerId: "" }); }}><Icon name="calendar" />Plan session</button> : null}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Tabs label="Training" active={tab} onChange={setTab} tabs={[{ id: "sessions", label: "Sessions" }, { id: "bookings", label: <>Bookings{open ? ` (${open})` : ""}</> }, { id: "courses", label: "Courses" }, { id: "trainers", label: "Trainers" }]} />
      {tab === "sessions" ? (
        <>
          <div className="btn-row" style={{ margin: "12px 0" }}>{[["upcoming", "Upcoming"], ["past", "Past"], ["all", "All"]].map(([v, l]) => <button key={v} className={`btn btn-sm ${view === v ? "btn-primary" : "btn-secondary"}`} onClick={() => setView(v!)}>{l}</button>)}</div>
          {!sessions ? <SkeletonRows /> : sessions.length === 0 ? <div className="card"><Empty icon="calendar" title="No sessions">Plan a session for a course.</Empty></div> : (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Date</th><th>Course</th><th>Location</th><th>Seats</th><th>Trainer</th><th>Status</th></tr></thead>
              <tbody>{sessions.map((s) => (
                <tr key={s.id}>
                  <td><a href={`/admin/training/sessions/${s.id}`} style={{ fontWeight: 600 }}>{fmtDate(s.startsAt)}</a></td>
                  <td>{s.course}{s.isPrivate ? <> <span className="badge badge-neutral">private / on site</span></> : null}</td>
                  <td className="small">{s.location ?? "—"}</td>
                  <td className="small">{s.confirmed}{s.capacity !== null ? ` / ${s.capacity}` : ""}{s.waitlisted ? <div><span className="badge badge-warning">{s.waitlisted} waiting</span></div> : null}</td>
                  <td className="small">{s.trainer ?? <span className="muted">—</span>}</td>
                  <td><span className={`badge badge-${s.status === "SCHEDULED" ? "info" : s.status === "COMPLETED" ? "success" : "neutral"}`}>{s.status.toLowerCase()}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      ) : null}
      {tab === "bookings" ? (!bookings ? <SkeletonRows /> : bookings.length === 0 ? <div className="card"><Empty icon="users" title="No bookings yet" /></div> : (
        <div className="table-wrap" style={{ marginTop: 12 }}><table className="data">
          <thead><tr><th>Reference</th><th>Customer</th><th>Course</th><th>Date</th><th>Participants</th><th>Status</th></tr></thead>
          <tbody>{bookings.map((b) => (
            <tr key={b.id}>
              <td className="mono">{b.sessionId ? <a href={`/admin/training/sessions/${b.sessionId}`}>{b.reference}</a> : b.reference}</td>
              <td className="small">{b.organizationName ? <><strong>{b.organizationName}</strong><br /></> : null}{b.customer.name}<div className="muted">{b.customer.email}</div></td>
              <td className="small">{b.course}{b.kind === "ON_SITE" ? <div><span className="badge badge-info">on-site request</span></div> : null}</td>
              <td className="small">{b.startsAt ? fmtDate(b.startsAt) : b.preferredDates ? <>Preferred: {b.preferredDates}</> : "—"}</td>
              <td>{b.participants}</td>
              <td><span className={`badge badge-${BOOKING_TONE[b.status]}`}>{BOOKING_LABEL[b.status]}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      )) : null}
      {tab === "courses" ? (!courses ? <SkeletonRows /> : courses.length === 0 ? <div className="card"><Empty icon="graduation" title="No courses yet"><a className="btn btn-primary" href="/admin/training/courses/new">New course</a></Empty></div> : (
        <div className="table-wrap" style={{ marginTop: 12 }}><table className="data">
          <thead><tr><th>Course</th><th>Category</th><th>Format</th><th>Price</th><th>Sessions</th><th>Website</th></tr></thead>
          <tbody>{courses.map((c) => (
            <tr key={c.id}>
              <td><a href={`/admin/training/courses/${c.id}`} style={{ fontWeight: 600 }}>{title(c)}</a></td>
              <td className="small">{c.category}</td><td className="small">{c.format.toLowerCase().replace("_", " ")}</td>
              <td className="small">{c.priceCents !== null ? new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(c.priceCents / 100) : "on request"}</td>
              <td>{c._count.sessions}</td>
              <td><span className={`badge badge-${c.isPublished ? "success" : "neutral"}`}>{c.isPublished ? "published" : "hidden"}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      )) : null}
      {tab === "trainers" ? (
        <section className="card" style={{ marginTop: 12 }}>
          <div className="card-head"><h2>Trainers</h2>{can("training.create") ? <button className="btn btn-secondary btn-sm" onClick={() => setTrainerEdit({ name: "", isActive: true })}><Icon name="plus" />Add trainer</button> : null}</div>
          {trainers?.length ? <ul className="list-plain" style={{ listStyle: "none", padding: 0 }}>{trainers.map((t) => <li key={t.id} className="btn-row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--color-border)" }}><span>{t.name} {!t.isActive ? <span className="badge badge-neutral">inactive</span> : null}</span>{can("training.edit") ? <button className="btn btn-ghost btn-sm" onClick={() => setTrainerEdit(t)}>Edit</button> : null}</li>)}</ul> : <p className="muted">No trainers yet.</p>}
        </section>
      ) : null}

      <Dialog open={Boolean(newSession)} onClose={() => setNewSession(null)} title="Plan a session"
        footer={<><button className="btn btn-secondary" onClick={() => setNewSession(null)}>Cancel</button><button className="btn btn-primary" onClick={async () => {
          const s = newSession!; const start = new Date(s.start);
          try {
            const r = await api<{ id: string }>("/admin/training/sessions", { body: { courseId: s.courseId, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + Number(s.hours) * 3600_000).toISOString(), location: s.location, capacity: s.capacity ? Number(s.capacity) : null, language: s.language, isPrivate: s.isPrivate, trainerId: s.trainerId || null } });
            location.href = `/admin/training/sessions/${r.id}`;
          } catch (e) { toast(errorText(e), true); }
        }}>Create</button></>}>
        {newSession && courses ? (
          <>
            <SelectField label="Course" value={newSession.courseId} onChange={(courseId) => setNewSession({ ...newSession, courseId })} options={courses.map((c) => ({ value: c.id, label: title(c) }))} />
            <div className="grid grid-2" style={{ gap: "0 16px" }}>
              <div className="field"><label htmlFor="ns">Start</label><input id="ns" type="datetime-local" value={newSession.start} onChange={(e) => setNewSession({ ...newSession, start: e.target.value })} /></div>
              <TextField label="Duration (hours)" type="number" value={newSession.hours} onChange={(hours) => setNewSession({ ...newSession, hours })} />
              <TextField label="Location" value={newSession.location} onChange={(location) => setNewSession({ ...newSession, location })} />
              <TextField label="Capacity (empty = unlimited)" type="number" value={newSession.capacity} onChange={(capacity) => setNewSession({ ...newSession, capacity })} />
              <SelectField label="Language" value={newSession.language} onChange={(language) => setNewSession({ ...newSession, language })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
              <SelectField label="Trainer" value={newSession.trainerId} onChange={(trainerId) => setNewSession({ ...newSession, trainerId })} options={[{ value: "", label: "—" }, ...(trainers ?? []).filter((t) => t.isActive).map((t) => ({ value: t.id, label: t.name }))]} />
            </div>
            <Checkbox label="Private (on site for one customer; not listed on the website)" checked={newSession.isPrivate} onChange={(isPrivate) => setNewSession({ ...newSession, isPrivate })} />
          </>
        ) : null}
      </Dialog>
      <Dialog open={Boolean(trainerEdit)} onClose={() => setTrainerEdit(null)} title={trainerEdit?.id ? "Edit trainer" : "Add trainer"}
        footer={<><button className="btn btn-secondary" onClick={() => setTrainerEdit(null)}>Cancel</button><button className="btn btn-primary" disabled={!trainerEdit?.name.trim()} onClick={async () => {
          try { if (trainerEdit!.id) await api(`/admin/training/trainers/${trainerEdit!.id}`, { method: "PUT", body: { name: trainerEdit!.name, isActive: trainerEdit!.isActive } }); else await api("/admin/training/trainers", { body: { name: trainerEdit!.name } }); setTrainerEdit(null); void load(); } catch (e) { toast(errorText(e), true); }
        }}>Save</button></>}>
        {trainerEdit ? <><TextField label="Name" value={trainerEdit.name} onChange={(name) => setTrainerEdit({ ...trainerEdit, name })} /><Checkbox label="Active" checked={trainerEdit.isActive} onChange={(isActive) => setTrainerEdit({ ...trainerEdit, isActive })} /></> : null}
      </Dialog>
    </>
  );
}
export default function TrainingAdmin() {
  return <Suspense><Inner /></Suspense>;
}
