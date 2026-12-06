// Stand-in for next/navigation (website forms, admin panel, manufacturer area): plain page navigation, as the
// screens' own links already did.
export function useRouter() {
  return {
    push: (url: string) => { location.href = url; },
    replace: (url: string) => { location.replace(url); },
    refresh: () => { location.reload(); },
    back: () => { history.back(); },
  };
}
export function useSearchParams() {
  return new URLSearchParams(typeof location === "undefined" ? "" : location.search);
}
export function usePathname() {
  return typeof location === "undefined" ? "/" : location.pathname;
}
export function useParams<T extends Record<string, string>>(): T {
  return {} as T;
}
export function redirect(url: string): never {
  location.replace(url);
  throw new Error("redirect");
}
export function notFound(): never {
  throw new Error("not found");
}
