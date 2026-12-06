"use client";
// Applies the catalogue filters (or sort order) as soon as something changes, without an "Apply" button.
// Placed inside a GET form; it rebuilds the URL from the form and navigates without scrolling to the top.
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export function AutoFilter() {
  const ref = useRef<HTMLSpanElement>(null);
  const router = useRouter();
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      const qs = new URLSearchParams();
      for (const [k, v] of new FormData(form)) if (typeof v === "string" && v !== "") qs.append(k, v);
      const path = new URL(form.action, window.location.href).pathname;
      router.replace(qs.size ? `${path}?${qs}` : path, { scroll: false });
    };
    const onChange = (e: Event) => {
      clearTimeout(timer);
      // Number fields wait until the visitor stops typing; checkboxes, radios and selects apply at once.
      timer = setTimeout(go, (e.target as HTMLInputElement).type === "number" ? 600 : 0);
    };
    const onInput = (e: Event) => { if ((e.target as HTMLInputElement).type === "number") onChange(e); };
    const onSubmit = (e: Event) => { e.preventDefault(); clearTimeout(timer); go(); };
    form.addEventListener("change", onChange);
    form.addEventListener("input", onInput);
    form.addEventListener("submit", onSubmit);
    return () => { clearTimeout(timer); form.removeEventListener("change", onChange); form.removeEventListener("input", onInput); form.removeEventListener("submit", onSubmit); };
  }, [router]);
  return <span ref={ref} hidden />;
}
