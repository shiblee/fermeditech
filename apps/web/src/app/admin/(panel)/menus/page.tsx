"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Icon } from "@/components/Icon";
import { Alert, Checkbox, Select, SkeletonRows, Tabs, useConfirm, useToast } from "@/components/admin/ui";

interface Item {
  linkType: "PAGE" | "ROUTE" | "CATEGORY" | "EXTERNAL" | "NONE";
  categoryId: string | null;
  pageId: string | null;
  routeKey: string | null;
  isVisible: boolean;
  translations: Record<string, { label: string; url: string; isVisible: boolean }>;
  children: Item[];
}
interface Data {
  locales: string[];
  routeKeys: string[];
  categories: { id: string; translations: { locale: string; name: string }[] }[];
  pages: { id: string; systemKey: string | null; translations: { locale: string; title: string; slug: string; status: string }[] }[];
  menus: { key: string; name: string; items: (Omit<Item, "children"> & { id: string; parentId: string | null })[] }[];
}

const toTree = (flat: Data["menus"][number]["items"]): Item[] => {
  const build = (parent: string | null): Item[] =>
    flat.filter((i) => i.parentId === parent).map((i) => ({
      linkType: i.linkType, pageId: i.pageId, routeKey: i.routeKey, categoryId: i.categoryId ?? null, isVisible: i.isVisible,
      translations: i.translations, children: build(i.id),
    }));
  return build(null);
};

export default function MenusPage() {
  const can = useCan();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [data, setData] = useState<Data | null>(null);
  const [active, setActive] = useState("header");
  const [items, setItems] = useState<Item[]>([]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const editable = can("menus.edit");

  const load = async (key = active) => {
    const d = await api<Data>("/admin/menus");
    setData(d);
    setItems(toTree(d.menus.find((m) => m.key === key)?.items ?? []));
    setDirty(false);
  };
  useEffect(() => {
    load().catch((e) => setError(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!data) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows />;

  const pageLabel = (id: string | null) => {
    const p = data.pages.find((x) => x.id === id);
    if (!p) return "(missing page)";
    const t = p.translations.find((x) => x.locale === "nl") ?? p.translations[0];
    return `${p.systemKey === "home" ? "Homepage" : t?.title ?? "?"}`;
  };
  const pageStatus = (id: string | null, locale: string) => data.pages.find((x) => x.id === id)?.translations.find((t) => t.locale === locale)?.status;

  const select = async (key: string) => {
    if (dirty && !(await askConfirm({ title: "Discard unsaved changes?", message: <p>Your unsaved changes to this menu are lost.</p>, confirmLabel: "Discard", tone: "danger" }))) return;
    setActive(key);
    setItems(toTree(data.menus.find((m) => m.key === key)?.items ?? []));
    setDirty(false);
    setError("");
  };
  const set = (next: Item[]) => { setItems(next); setDirty(true); };
  const catName = (id: string | null) => data.categories.find((c) => c.id === id)?.translations.find((t) => t.locale === "nl")?.name ?? "(missing category)";
  const ROUTE_LABEL: Record<string, string> = { products: "Product catalogue", manuals: "Product manuals", search: "Search" };
  const blank = (): Item => ({ linkType: "PAGE", pageId: data.pages[0]?.id ?? null, routeKey: null, categoryId: null, isVisible: true, translations: Object.fromEntries(data.locales.map((l) => [l, { label: "", url: "", isVisible: true }])), children: [] });

  const save = async () => {
    setError("");
    try {
      await api(`/admin/menus/${active}`, { method: "PUT", body: { items } });
      toast("Menu saved");
      await load(active);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const renderItem = (item: Item, path: number[], depth: number, key: number): React.ReactNode => {
    const fid = (field: string) => `menu-item-${path.join("-")}-${field}`; // unique per position in the tree
    const update = (patch: Partial<Item>) => {
      const next = structuredClone(items);
      let list = next;
      for (const i of path.slice(0, -1)) list = list[i]!.children;
      list[path.at(-1)!] = { ...list[path.at(-1)!]!, ...patch };
      set(next);
    };
    const siblings = (() => {
      let list = items;
      for (const i of path.slice(0, -1)) list = list[i]!.children;
      return list;
    })();
    const mutateSiblings = (fn: (l: Item[]) => void) => {
      const next = structuredClone(items);
      let list = next;
      for (const i of path.slice(0, -1)) list = list[i]!.children;
      fn(list);
      set(next);
    };
    const idx = path.at(-1)!;
    return (
      <div key={key} className="repeater-item" style={{ marginLeft: depth * 28 }}>
        <div className="repeater-head">
          <strong>{item.linkType === "NONE" ? "Dropdown group" : item.linkType === "PAGE" ? pageLabel(item.pageId) : item.linkType === "ROUTE" ? ROUTE_LABEL[item.routeKey ?? ""] ?? item.routeKey : item.linkType === "CATEGORY" ? `Category: ${catName(item.categoryId)}` : "External link"}</strong>
          {editable ? (
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" disabled={idx === 0} aria-label="Move up" onClick={() => mutateSiblings((l) => l.splice(idx - 1, 0, l.splice(idx, 1)[0]!))}>↑</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={idx === siblings.length - 1} aria-label="Move down" onClick={() => mutateSiblings((l) => l.splice(idx + 1, 0, l.splice(idx, 1)[0]!))}>↓</button>
              {depth === 0 && item.linkType === "NONE" ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => update({ children: [...item.children, blank()] })}><Icon name="plus" /> Sub-item</button> : null}
              <button type="button" className="btn btn-danger btn-sm" onClick={() => mutateSiblings((l) => l.splice(idx, 1))}>Remove</button>
            </div>
          ) : null}
        </div>
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grid grid-3">
            <div className="field">
              <label htmlFor={fid("type")}>Link type</label>
              <Select id={fid("type")} value={item.linkType} onChange={(e) => { const linkType = e.target.value as Item["linkType"]; update({ linkType, routeKey: linkType === "ROUTE" ? item.routeKey ?? "products" : item.routeKey, categoryId: linkType === "CATEGORY" ? item.categoryId ?? data.categories[0]?.id ?? null : item.categoryId }); }}>
                <option value="PAGE">Page</option>
                <option value="ROUTE">Catalogue / manuals</option>
                <option value="CATEGORY">Product category</option>
                {depth === 0 ? <option value="NONE">Dropdown group (no link)</option> : null}
                <option value="EXTERNAL">External / phone / e-mail</option>
              </Select>
            </div>
            {item.linkType === "PAGE" ? (
              <div className="field" style={{ gridColumn: "span 2" }}>
                <label htmlFor={fid("page")}>Page</label>
                <Select id={fid("page")} value={item.pageId ?? ""} onChange={(e) => update({ pageId: e.target.value })}>
                  {data.pages.map((p) => <option key={p.id} value={p.id}>{pageLabel(p.id)}</option>)}
                </Select>
                <span className="hint">Shown only in languages where the page is published{data.locales.map((l) => ` · ${l.toUpperCase()}: ${pageStatus(item.pageId, l)?.toLowerCase() ?? "missing"}`).join("")}</span>
              </div>
            ) : null}
            {item.linkType === "ROUTE" ? (
              <div className="field" style={{ gridColumn: "span 2" }}>
                <label htmlFor={fid("route")}>Section</label>
                <Select id={fid("route")} value={item.routeKey ?? ""} onChange={(e) => update({ routeKey: e.target.value })}>
                  {data.routeKeys.filter((k) => k === "products" || k === "manuals").map((k) => <option key={k} value={k}>{ROUTE_LABEL[k] ?? k}</option>)}
                </Select>
                <span className="hint">Shown only when there is published content.</span>
              </div>
            ) : null}
            {item.linkType === "CATEGORY" ? (
              <div className="field" style={{ gridColumn: "span 2" }}>
                <label htmlFor={fid("category")}>Category</label>
                <Select id={fid("category")} value={item.categoryId ?? ""} onChange={(e) => update({ categoryId: e.target.value })}>
                  {data.categories.map((c) => <option key={c.id} value={c.id}>{c.translations.find((t) => t.locale === "nl")?.name ?? "?"}</option>)}
                </Select>
                <span className="hint">Shown only while the category has published products.</span>
              </div>
            ) : null}
          </div>
          <div className="grid grid-2">
            {data.locales.map((l) => (
              <div key={l}>
                <div className="field">
                  <label htmlFor={fid(`label-${l}`)}>Label ({l.toUpperCase()})</label>
                  <input id={fid(`label-${l}`)} type="text" maxLength={60} value={item.translations[l]?.label ?? ""} onChange={(e) => update({ translations: { ...item.translations, [l]: { ...(item.translations[l] ?? { url: "", isVisible: true }), label: e.target.value } } })} />
                </div>
                {item.linkType === "EXTERNAL" ? (
                  <div className="field">
                    <label htmlFor={fid(`url-${l}`)}>Address ({l.toUpperCase()})</label>
                    <input id={fid(`url-${l}`)} type="text" placeholder="https://… / tel:… / mailto:…" value={item.translations[l]?.url ?? ""} onChange={(e) => update({ translations: { ...item.translations, [l]: { ...(item.translations[l] ?? { label: "", isVisible: true }), url: e.target.value } } })} />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <Checkbox label="Visible" checked={item.isVisible} onChange={(isVisible) => update({ isVisible })} />
        </fieldset>
        {item.children.map((c, i) => renderItem(c, [...path, i], depth + 1, i))}
      </div>
    );
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Navigation menus</h1>
        </div>
        {editable ? <button className="btn btn-primary" disabled={!dirty} onClick={save}>{dirty ? "Save menu" : "Saved"}</button> : null}
      </div>
      <Tabs label="Menus" active={active} onChange={select} tabs={data.menus.map((m) => ({ id: m.key, label: m.name }))} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card">
        {items.length === 0 ? <p className="muted">This menu is empty.</p> : items.map((it, i) => renderItem(it, [i], 0, i))}
        {editable ? <button type="button" className="btn btn-secondary" onClick={() => set([...items, blank()])}><Icon name="plus" /> Add item</button> : null}
      </div>
    </>
  );
}
