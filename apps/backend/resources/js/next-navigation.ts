// Stand-in for next/navigation in the Blade website's islands: plain page navigation.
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
