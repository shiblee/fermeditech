"use client";
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, SelectField, SkeletonRows, Tabs, TextField, useToast } from "@/components/admin/ui";

interface Tr { locale: "nl" | "en"; title: string; slug: string; description: string; audience: string; objectives: string; certificateText: string }
const emptyTr = (locale: "nl" | "en"): Tr => ({ locale, title: "", slug: "", description: "", audience: "", objectives: "", certificateText: "" });

export default function CourseEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const isNew = id === "new";
  const can = useCan();
  const toast = useToast();
  const [f, setF] = useState<{ category: string; format: string; hours: string; price: string; validity: string; onSiteAvailable: boolean; isPublished: boolean; sortOrder: number } | null>(isNew ? { category: "Zuurstof", format: "CLASSROOM", hours: "3", price: "", validity: "24", onSiteAvailable: true, isPublished: false, sortOrder: 0 } : null);
  const [tr, setTr] = useState<Record<"nl" | "en", Tr>>({ nl: emptyTr("nl"), en: emptyTr("en") });
  const [lang, setLang] = useState<"nl" | "en">("nl");
  const [error, setError] = useState("");
  useEffect(() => {
    if (isNew) return;
    api(`/admin/training/courses/${id}`).then((c) => {
      setF({ category: c.category, format: c.format, hours: c.durationMins ? String(c.durationMins / 60) : "", price: c.priceCents !== null ? String(c.priceCents / 100) : "", validity: c.certificateValidityMonths ? String(c.certificateValidityMonths) : "", onSiteAvailable: c.onSiteAvailable, isPublished: c.isPublished, sortOrder: c.sortOrder });
      const next = { nl: emptyTr("nl"), en: emptyTr("en") };
      for (const t of c.translations) next[t.locale as "nl" | "en"] = { locale: t.locale, title: t.title, slug: t.slug, description: t.description ?? "", audience: t.audience ?? "", objectives: ((t.objectives as string[]) ?? []).join("\n"), certificateText: t.certificateText ?? "" };
      setTr(next);
    }).catch((e) => setError(errorText(e)));
  }, [id, isNew]);
  if (!f) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const t = tr[lang];
  const setT = (p: Partial<Tr>) => setTr({ ...tr, [lang]: { ...t, ...p } });
  const save = async () => {
    setError("");
    const body = {
      category: f.category, format: f.format, durationMins: f.hours ? Math.round(Number(f.hours) * 60) : null, priceCents: f.price ? Math.round(Number(f.price) * 100) : null,
      certificateValidityMonths: f.validity ? Number(f.validity) : null, onSiteAvailable: f.onSiteAvailable, isPublished: f.isPublished, sortOrder: f.sortOrder,
      translations: Object.values(tr).filter((x) => x.title.trim()).map((x) => ({ ...x, objectives: x.objectives.split("\n").map((o) => o.trim()).filter(Boolean) })),
    };
    try {
      if (isNew) { const r = await api<{ id: string }>("/admin/training/courses", { body }); location.href = `/admin/training/courses/${r.id}`; }
      else { await api(`/admin/training/courses/${id}`, { method: "PUT", body }); toast("Saved"); }
    } catch (e) { setError(errorText(e)); }
  };
  return (
    <>
      <div className="page-header"><div><p className="small"><a href="/admin/training?tab=courses">← Training</a></p><h1>{isNew ? "New course" : tr.nl.title || tr.en.title}</h1></div>{can(isNew ? "training.create" : "training.edit") ? <button className="btn btn-primary" onClick={() => void save()}>Save</button> : null}</div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Alert tone="info">Confirm the course list, durations, group sizes, prices and certificate wording with Fermeditech (open question Q9).</Alert>
      <div className="split">
        <section className="card">
          <Tabs label="Language" active={lang} onChange={(l) => setLang(l as "nl" | "en")} tabs={[{ id: "nl", label: "Nederlands" }, { id: "en", label: "English" }]} />
          <TextField label="Title" value={t.title} onChange={(title) => setT({ title })} max={160} />
          <TextField label="Web address (slug)" value={t.slug} onChange={(slug) => setT({ slug })} hint="Leave empty to generate from the title" />
          <TextField label="Description" value={t.description} onChange={(description) => setT({ description })} multiline rows={5} max={5000} />
          <TextField label="Learning objectives (one per line)" value={t.objectives} onChange={(objectives) => setT({ objectives })} multiline rows={4} />
          <TextField label="Who it is for" value={t.audience} onChange={(audience) => setT({ audience })} max={500} />
          <TextField label="Text on the certificate" value={t.certificateText} onChange={(certificateText) => setT({ certificateText })} multiline rows={2} max={500} />
        </section>
        <aside className="card">
          <TextField label="Category" value={f.category} onChange={(category) => setF({ ...f, category })} />
          <SelectField label="Format" value={f.format} onChange={(format) => setF({ ...f, format })} options={[{ value: "CLASSROOM", label: "Classroom" }, { value: "ON_SITE", label: "On site" }, { value: "ONLINE", label: "Online" }]} />
          <TextField label="Duration (hours)" type="number" value={f.hours} onChange={(hours) => setF({ ...f, hours })} />
          <TextField label="Price per participant (€, excl. VAT)" type="number" value={f.price} onChange={(price) => setF({ ...f, price })} hint="Empty: price on request" />
          <TextField label="Certificate valid for (months)" type="number" value={f.validity} onChange={(validity) => setF({ ...f, validity })} hint="Empty: no expiry" />
          <Checkbox label="Can be booked on site" checked={f.onSiteAvailable} onChange={(onSiteAvailable) => setF({ ...f, onSiteAvailable })} />
          <Checkbox label="Published on the website" checked={f.isPublished} onChange={(isPublished) => setF({ ...f, isPublished })} />
        </aside>
      </div>
    </>
  );
}
