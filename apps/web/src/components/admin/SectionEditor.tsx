"use client";
// Controlled page builder: predefined responsive sections with ordering (drag-and-drop and
// keyboard-accessible move buttons), visibility and scheduling. Validation happens on the API.
import { useState } from "react";
import { BLOCK_DEFAULTS, BLOCK_LABELS, BLOCK_TYPES, ICONS, type BlockType } from "@fermeditech/shared";
import { Icon } from "../Icon";
import { ImageField } from "./MediaPicker";
import { RichTextEditor } from "./RichTextEditor";
import { Checkbox, Dialog, SelectField, TextField, useConfirm } from "./ui";
import { ProductPicker } from "./ProductPicker";

export interface SectionDraft {
  key: string;
  type: string;
  isVisible: boolean;
  publishAt: string | null;
  unpublishAt: string | null;
  data: any;
}

type FieldDef =
  | { key: string; label: string; kind: "text" | "textarea"; max?: number; hint?: string }
  | { key: string; label: string; kind: "rich" | "image" | "bool" | "icon" | "products" }
  | { key: string; label: string; kind: "number"; min: number; max: number }
  | { key: string; label: string; kind: "cta"; optional?: boolean }
  | { key: string; label: string; kind: "select"; options: { value: string; label: string }[] }
  | { key: string; label: string; kind: "list"; itemLabel: string; fields: FieldDef[]; newItem: () => any; max: number };

const linkHint = "A site path such as /nl/contact, an https:// address, tel: or mailto:";

const FIELDS: Record<BlockType, FieldDef[]> = {
  hero: [{
    key: "slides", label: "Slides", kind: "list", itemLabel: "Slide", max: 6,
    newItem: () => ({ eyebrow: "", title: "", text: "", image: null, mobileImage: null, primaryCta: null, secondaryCta: null, isVisible: true }),
    fields: [
      { key: "eyebrow", label: "Small heading above the title", kind: "text", max: 80 },
      { key: "title", label: "Headline", kind: "text", max: 140 },
      { key: "text", label: "Supporting text", kind: "textarea", max: 400 },
      { key: "image", label: "Desktop image", kind: "image" },
      { key: "mobileImage", label: "Mobile image (optional)", kind: "image" },
      { key: "primaryCta", label: "Primary button", kind: "cta", optional: true },
      { key: "secondaryCta", label: "Secondary button", kind: "cta", optional: true },
      { key: "isVisible", label: "Show this slide", kind: "bool" },
    ],
  }],
  quickLinks: [
    { key: "title", label: "Heading (for screen readers when directly under the hero)", kind: "text", max: 120 },
    { key: "items", label: "Links", kind: "list", itemLabel: "Link", max: 8, newItem: () => ({ icon: "wrench", title: "", text: "", href: "" }), fields: [
      { key: "icon", label: "Icon", kind: "icon" },
      { key: "title", label: "Title", kind: "text", max: 60 },
      { key: "text", label: "Subtitle", kind: "text", max: 160 },
      { key: "href", label: "Link", kind: "text", hint: linkHint },
    ] },
  ],
  richText: [
    { key: "title", label: "Heading (optional)", kind: "text", max: 160 },
    { key: "html", label: "Content", kind: "rich" },
  ],
  serviceCards: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 400 },
    { key: "items", label: "Cards", kind: "list", itemLabel: "Card", max: 12, newItem: () => ({ icon: "wrench", title: "", text: "", href: "", image: null }), fields: [
      { key: "icon", label: "Icon (used when there is no image)", kind: "icon" },
      { key: "title", label: "Title", kind: "text", max: 80 },
      { key: "text", label: "Description", kind: "textarea", max: 300 },
      { key: "href", label: "Link", kind: "text", hint: linkHint },
      { key: "image", label: "Image (optional)", kind: "image" },
    ] },
  ],
  trust: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "items", label: "Points", kind: "list", itemLabel: "Point", max: 8, newItem: () => ({ icon: "shield", title: "", text: "" }), fields: [
      { key: "icon", label: "Icon", kind: "icon" },
      { key: "title", label: "Title", kind: "text", max: 80 },
      { key: "text", label: "Text (no unverified statistics or certifications)", kind: "textarea", max: 240 },
    ] },
  ],
  cta: [
    { key: "title", label: "Heading", kind: "text", max: 140 },
    { key: "text", label: "Text", kind: "textarea", max: 400 },
    { key: "primary", label: "Primary button", kind: "cta" },
    { key: "secondary", label: "Secondary button", kind: "cta", optional: true },
    { key: "tone", label: "Background", kind: "select", options: [{ value: "primary", label: "Blue" }, { value: "navy", label: "Navy" }, { value: "light", label: "Light blue" }] },
  ],
  faq: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "items", label: "Questions", kind: "list", itemLabel: "Question", max: 30, newItem: () => ({ question: "", answer: "" }), fields: [
      { key: "question", label: "Question", kind: "text", max: 240 },
      { key: "answer", label: "Answer", kind: "textarea", max: 2000 },
    ] },
  ],
  contactInfo: [
    { key: "title", label: "Heading (optional)", kind: "text", max: 120 },
    { key: "showEmergency", label: "Show 24/7 breakdown number", kind: "bool" },
    { key: "showHours", label: "Show opening hours", kind: "bool" },
  ],
  featuredProducts: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 400 },
    { key: "productIds", label: "Products (leave empty: products marked \"featured\", otherwise the first catalogue products)", kind: "products" },
    { key: "limit", label: "Maximum number of products", kind: "number", min: 1, max: 12 },
    { key: "showAllLink", label: "Show \"All products\" button", kind: "bool" },
  ],
  supportedEquipment: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 600 },
  ],
  contactForm: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 600 },
    { key: "inquiryType", label: "Inquiry type (for the CRM)", kind: "select", options: [
      { value: "CONTACT", label: "General contact" }, { value: "PRODUCT_INFO", label: "Product information" }, { value: "SALES_QUOTE", label: "Quotation" },
      { value: "RENTAL", label: "Rental" }, { value: "MAINTENANCE", label: "Maintenance" }, { value: "TRAINING", label: "Training" }, { value: "CONSULTATION", label: "Consultation / advice" },
    ] },
  ],
  holidayRequestForm: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 600 },
  ],
  serviceRequestForm: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 600 },
    { key: "defaultType", label: "Pre-selected request type", kind: "select", options: [
      { value: "MAINTENANCE", label: "Maintenance" }, { value: "REPAIR", label: "Repair" }, { value: "BREAKDOWN", label: "Breakdown (24/7)" },
      { value: "INSPECTION", label: "Inspection" }, { value: "INSTALLATION", label: "Installation" },
    ] },
    { key: "showTypeChoice", label: "Let the visitor choose the request type", kind: "bool" },
  ],
  map: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 400 },
    { key: "showAddress", label: "Show address, opening hours and directions next to the map", kind: "bool" },
  ],
  certificates: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 600 },
  ],
  partners: [
    { key: "title", label: "Heading", kind: "text", max: 120 },
    { key: "intro", label: "Introduction", kind: "textarea", max: 400 },
    { key: "style", label: "Display", kind: "select", options: [{ value: "marquee", label: "Slowly scrolling strip (pausable)" }, { value: "grid", label: "Static logo wall" }] },
  ],
  emergency: [
    { key: "title", label: "Heading", kind: "text", max: 140 },
    { key: "text", label: "Text", kind: "textarea", max: 600 },
    { key: "medicalNotice", label: "Medical emergency notice (required)", kind: "textarea", max: 600 },
  ],
};

function summary(s: SectionDraft): string {
  const d = s.data ?? {};
  return d.title || d.slides?.[0]?.title || d.items?.[0]?.title || d.items?.[0]?.question || "";
}

function Fields({ defs, value, onChange, locale }: { defs: FieldDef[]; value: any; onChange: (v: any) => void; locale: string }) {
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  return (
    <>
      {defs.map((f) => {
        const v = value?.[f.key];
        switch (f.kind) {
          case "text":
          case "textarea":
            return <TextField key={f.key} label={f.label} value={v ?? ""} onChange={(x) => set(f.key, x)} max={f.max} multiline={f.kind === "textarea"} hint={f.hint} />;
          case "rich":
            return <RichTextEditor key={f.key} label={f.label} value={v ?? ""} onChange={(x) => set(f.key, x)} />;
          case "image":
            return <ImageField key={f.key} label={f.label} value={v ?? null} onChange={(x) => set(f.key, x)} locale={locale} />;
          case "bool":
            return <Checkbox key={f.key} label={f.label} checked={Boolean(v)} onChange={(x) => set(f.key, x)} />;
          case "icon":
            return <SelectField key={f.key} label={f.label} value={v ?? "wrench"} onChange={(x) => set(f.key, x)} options={ICONS.map((i) => ({ value: i, label: i }))} />;
          case "number":
            return (
              <div key={f.key} className="field">
                <label htmlFor={`n-${f.key}`}>{f.label}</label>
                <input id={`n-${f.key}`} type="number" min={f.min} max={f.max} value={v ?? f.min} onChange={(e) => set(f.key, Math.min(f.max, Math.max(f.min, Number(e.target.value) || f.min)))} style={{ maxWidth: 140 }} />
              </div>
            );
          case "products":
            return <ProductPicker key={f.key} label={f.label} value={Array.isArray(v) ? v : []} onChange={(x) => set(f.key, x)} />;
          case "select":
            return <SelectField key={f.key} label={f.label} value={v ?? f.options[0]!.value} onChange={(x) => set(f.key, x)} options={f.options} />;
          case "cta":
            return (
              <fieldset key={f.key} className="repeater-item" style={{ margin: "0 0 16px" }}>
                <legend className="small" style={{ fontWeight: 700 }}>{f.label}</legend>
                {f.optional ? <Checkbox label="Show this button" checked={v !== null && v !== undefined} onChange={(on) => set(f.key, on ? { label: "", href: "" } : null)} /> : null}
                {v ? (
                  <div className="grid grid-2">
                    <TextField label="Button text" value={v.label ?? ""} onChange={(x) => set(f.key, { ...v, label: x })} max={60} />
                    <TextField label="Link" value={v.href ?? ""} onChange={(x) => set(f.key, { ...v, href: x })} hint={linkHint} />
                  </div>
                ) : null}
              </fieldset>
            );
          case "list": {
            const items: any[] = Array.isArray(v) ? v : [];
            const move = (i: number, d: number) => {
              const next = [...items];
              const [it] = next.splice(i, 1);
              next.splice(i + d, 0, it);
              set(f.key, next);
            };
            return (
              <fieldset key={f.key} style={{ border: 0, padding: 0, margin: "0 0 16px" }}>
                <legend className="label" style={{ fontWeight: 700, marginBottom: 8 }}>{f.label}</legend>
                {items.map((item, i) => (
                  <div key={i} className="repeater-item">
                    <div className="repeater-head">
                      <strong>{f.itemLabel} {i + 1}</strong>
                      <div className="btn-row">
                        <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${f.itemLabel} ${i + 1} up`}>↑</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${f.itemLabel} ${i + 1} down`}>↓</button>
                        <button type="button" className="btn btn-danger btn-sm" disabled={items.length <= 1} onClick={() => set(f.key, items.filter((_, j) => j !== i))}>Remove</button>
                      </div>
                    </div>
                    <Fields defs={f.fields} value={item} onChange={(nv) => set(f.key, items.map((x, j) => (j === i ? nv : x)))} locale={locale} />
                  </div>
                ))}
                <button type="button" className="btn btn-secondary btn-sm" disabled={items.length >= f.max} onClick={() => set(f.key, [...items, f.newItem()])}>
                  <Icon name="plus" /> Add {f.itemLabel.toLowerCase()}
                </button>
              </fieldset>
            );
          }
        }
      })}
    </>
  );
}

const toLocalInput = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function SectionEditor({ sections, onChange, locale, readOnly }: { sections: SectionDraft[]; onChange: (s: SectionDraft[]) => void; locale: string; readOnly?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const askConfirm = useConfirm();
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const update = (key: string, patch: Partial<SectionDraft>) => onChange(sections.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= sections.length) return;
    const next = [...sections];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it!);
    onChange(next);
  };
  const add = (type: BlockType) => {
    const key = `new-${Date.now()}`;
    onChange([...sections, { key, type, isVisible: true, publishAt: null, unpublishAt: null, data: structuredClone(BLOCK_DEFAULTS[type]) }]);
    setOpen(key);
    setAdding(false);
  };

  return (
    <div>
      {sections.length === 0 ? <p className="muted">This language version has no sections yet.</p> : null}
      {sections.map((s, i) => (
        <div
          key={s.key}
          className={`section-item${overKey === s.key ? " drag-over" : ""}`}
          data-hidden={!s.isVisible}
          data-open={open === s.key}
          draggable={!readOnly}
          onDragStart={() => setDragKey(s.key)}
          onDragOver={(e) => { e.preventDefault(); setOverKey(s.key); }}
          onDragLeave={() => setOverKey(null)}
          onDrop={() => {
            const from = sections.findIndex((x) => x.key === dragKey);
            if (from >= 0) move(from, i);
            setDragKey(null);
            setOverKey(null);
          }}
        >
          <div className="section-bar">
            <span className="grip" aria-hidden="true" title="Drag to reorder">⋮⋮</span>
            <button type="button" className="title" aria-expanded={open === s.key} onClick={() => setOpen(open === s.key ? null : s.key)}>
              {BLOCK_LABELS[s.type as BlockType] ?? s.type}
              <small>{summary(s)}</small>
              {!s.isVisible ? <span className="badge badge-neutral">Hidden</span> : null}
              {s.publishAt || s.unpublishAt ? <span className="badge badge-info">Scheduled</span> : null}
            </button>
            {!readOnly ? (
              <div className="btn-row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move section ${i + 1} up`}>↑</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => move(i, i + 1)} disabled={i === sections.length - 1} aria-label={`Move section ${i + 1} down`}>↓</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => update(s.key, { isVisible: !s.isVisible })}>{s.isVisible ? "Hide" : "Show"}</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={async () => { if (await askConfirm({ title: "Remove section?", message: <p>The section is removed from this page when you save.</p>, confirmLabel: "Remove", tone: "danger" })) onChange(sections.filter((x) => x.key !== s.key)); }}>Remove</button>
              </div>
            ) : null}
          </div>
          {open === s.key ? (
            <fieldset className="section-body" disabled={readOnly} style={{ border: 0, margin: 0 }}>
              <Fields defs={FIELDS[s.type as BlockType] ?? []} value={s.data} onChange={(data) => update(s.key, { data })} locale={locale} />
              <details>
                <summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>Scheduling</summary>
                <div className="grid grid-2" style={{ marginTop: 12 }}>
                  <div className="field">
                    <label htmlFor={`${s.key}-from`}>Show from</label>
                    <input id={`${s.key}-from`} type="datetime-local" value={toLocalInput(s.publishAt)} onChange={(e) => update(s.key, { publishAt: fromLocalInput(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label htmlFor={`${s.key}-to`}>Show until</label>
                    <input id={`${s.key}-to`} type="datetime-local" value={toLocalInput(s.unpublishAt)} onChange={(e) => update(s.key, { unpublishAt: fromLocalInput(e.target.value) })} />
                  </div>
                </div>
              </details>
            </fieldset>
          ) : null}
        </div>
      ))}
      {!readOnly ? <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}><Icon name="plus" /> Add section</button> : null}
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a section">
        <div className="grid grid-2">
          {BLOCK_TYPES.map((t) => (
            <button key={t} type="button" className="btn btn-secondary" style={{ justifyContent: "flex-start", minHeight: 52 }} onClick={() => add(t)}>
              {BLOCK_LABELS[t]}
            </button>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
