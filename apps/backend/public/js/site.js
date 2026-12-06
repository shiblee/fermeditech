// Behaviour for the Blade website (replaces the small React client components of the Next.js version).
// Everything works without JavaScript too: links, forms and details keep working; this only adds comfort.
(function () {
  "use strict";
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // ── Main navigation (disclosure pattern: buttons with aria-expanded, Esc closes, click outside closes) ──
  var nav = $("#main-nav");
  var toggle = $(".menu-toggle");
  if (nav && toggle) {
    var setOpen = function (open) {
      nav.setAttribute("data-open", String(open));
      toggle.setAttribute("aria-expanded", String(open));
      var icon = toggle.querySelector("svg");
      toggle.textContent = "";
      if (icon) {
        var path = icon.querySelector("path");
        path.setAttribute("d", open ? "M18 6 6 18M6 6l12 12" : "M3 6h18M3 12h18M3 18h18");
        toggle.appendChild(icon);
      }
      toggle.appendChild(document.createTextNode(open ? toggle.dataset.labelClose : toggle.dataset.labelOpen));
    };
    toggle.addEventListener("click", function () { setOpen(nav.getAttribute("data-open") !== "true"); });
    var closeSubs = function (except) {
      $$(".nav-trigger", nav).forEach(function (b) {
        if (b === except) return;
        b.setAttribute("aria-expanded", "false");
        var sub = document.getElementById(b.getAttribute("aria-controls"));
        if (sub) sub.hidden = true;
      });
    };
    $$(".nav-trigger", nav).forEach(function (b) {
      b.addEventListener("click", function () {
        var open = b.getAttribute("aria-expanded") !== "true";
        closeSubs(b);
        b.setAttribute("aria-expanded", String(open));
        document.getElementById(b.getAttribute("aria-controls")).hidden = !open;
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var open = $(".nav-trigger[aria-expanded='true']", nav);
      if (open) { closeSubs(); open.focus(); } else if (nav.getAttribute("data-open") === "true") setOpen(false);
    });
    document.addEventListener("click", function (e) { if (!nav.contains(e.target)) closeSubs(); });
  }

  // ── Hero slides: change only on a click (no autoplay, WCAG 2.2.2) ──
  $$("[data-hero-go]").forEach(function (b) {
    b.addEventListener("click", function () {
      var n = b.getAttribute("data-hero-go");
      $$("[data-hero-slide]").forEach(function (s) { s.hidden = s.getAttribute("data-hero-slide") !== n; });
      var shown = $("[data-hero-slide='" + n + "'] [data-hero-go='" + n + "']");
      if (shown) shown.focus();
    });
  });

  // ── Hero scene: pause while out of view; gentle tilt towards the pointer (not with reduced motion or touch) ──
  $$(".hero-scene").forEach(function (el) {
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) { el.classList.toggle("is-paused", !entries[0].isIntersecting); }, { threshold: 0 }).observe(el);
    }
    var still = matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(hover: hover)").matches;
    var host = el.closest(".hero");
    if (still || !host) return;
    var frame = 0;
    host.addEventListener("pointermove", function (ev) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(function () {
        var r = el.getBoundingClientRect();
        var dx = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / (r.width * 1.2)));
        var dy = Math.max(-1, Math.min(1, (ev.clientY - (r.top + r.height / 2)) / (r.height * 1.2)));
        el.style.setProperty("--ry", dx * 12 + "deg");
        el.style.setProperty("--rx", -dy * 10 + "deg");
      });
    });
    host.addEventListener("pointerleave", function () { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); });
  });

  // ── Partner marquee pause/play (WCAG 2.2.2) ──
  $$(".marquee-toggle").forEach(function (b) {
    b.addEventListener("click", function () {
      var paused = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(paused));
      b.children[0].textContent = paused ? "▶" : "❚❚";
      b.children[1].textContent = paused ? b.dataset.labelPlay : b.dataset.labelPause;
      var target = document.getElementById(b.getAttribute("aria-controls"));
      if (target) target.setAttribute("data-paused", String(paused));
    });
  });

  // ── Map: nothing is loaded from OpenStreetMap until the visitor asks for it ──
  $$("[data-map-src]").forEach(function (frame) {
    var btn = $(".map-placeholder button", frame);
    if (!btn) return;
    btn.addEventListener("click", function () {
      var iframe = document.createElement("iframe");
      iframe.src = frame.dataset.mapSrc;
      iframe.title = frame.dataset.mapTitle;
      iframe.loading = "lazy";
      iframe.referrerPolicy = "no-referrer";
      frame.replaceChild(iframe, $(".map-placeholder", frame));
    });
  });

  // ── Catalogue filters: apply as soon as something changes; keep the scroll position across the reload ──
  var SCROLL_KEY = "ft_filter_scroll";
  try {
    var saved = sessionStorage.getItem(SCROLL_KEY);
    if (saved) { sessionStorage.removeItem(SCROLL_KEY); var s = JSON.parse(saved); if (s.path === location.pathname) window.scrollTo(0, s.y); }
  } catch (e) { /* storage unavailable */ }
  $$("form[data-auto-filter]").forEach(function (form) {
    var timer;
    var go = function () {
      var qs = new URLSearchParams();
      new FormData(form).forEach(function (v, k) { if (typeof v === "string" && v !== "") qs.append(k, v); });
      var path = new URL(form.action, location.href).pathname;
      try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ path: path, y: window.scrollY })); } catch (e) { /* ignore */ }
      var q = qs.toString();
      location.replace(q ? path + "?" + q : path);
    };
    var onChange = function (e) { clearTimeout(timer); timer = setTimeout(go, e.target.type === "number" ? 600 : 0); };
    form.addEventListener("change", onChange);
    form.addEventListener("input", function (e) { if (e.target.type === "number") onChange(e); });
    form.addEventListener("submit", function (e) { e.preventDefault(); clearTimeout(timer); go(); });
  });

  // ── Filter drawer on small screens ──
  $$(".filter-toggle").forEach(function (b) {
    b.addEventListener("click", function () {
      var open = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(open));
      var panel = document.getElementById(b.getAttribute("aria-controls"));
      if (panel) panel.setAttribute("data-open", String(open));
      var icon = b.querySelector("svg path");
      if (icon) icon.setAttribute("d", open ? "M18 6 6 18M6 6l12 12" : "M3 6h18M3 12h18M3 18h18");
      b.lastChild.textContent = open ? b.dataset.labelClose : b.dataset.labelOpen;
    });
  });

  // ── Product comparison: up to 4 products, kept in localStorage ──
  var KEY = "ft_compare";
  var read = function () { try { return JSON.parse(localStorage.getItem(KEY) || "[]").slice(0, 4); } catch (e) { return []; } };
  var write = function (ids) { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) { /* ignore */ } render(); };
  var bar = $("[data-compare-bar]");
  function render() {
    var ids = read();
    $$("[data-compare-id]").forEach(function (label) {
      var id = label.dataset.compareId;
      var input = label.querySelector("input");
      var checked = ids.indexOf(id) >= 0;
      var full = !checked && ids.length >= 4;
      input.checked = checked;
      input.disabled = full;
      label.title = full ? label.dataset.compareMax : "";
    });
    if (!bar) return;
    bar.hidden = ids.length === 0;
    bar.children[0].textContent = bar.dataset.labelSelected.replace("{n}", String(ids.length));
    var link = bar.children[1];
    if (ids.length >= 2) { link.href = bar.dataset.compareBase + "?ids=" + ids.join(","); link.classList.remove("is-disabled"); link.removeAttribute("aria-disabled"); }
    else { link.removeAttribute("href"); link.classList.add("is-disabled"); link.setAttribute("aria-disabled", "true"); }
  }
  $$("[data-compare-id] input").forEach(function (input) {
    input.addEventListener("change", function () {
      var id = input.parentNode.dataset.compareId;
      var ids = read();
      write(input.checked ? ids.concat([id]).slice(0, 4) : ids.filter(function (x) { return x !== id; }));
    });
  });
  var clear = $("[data-compare-clear]");
  if (clear) clear.addEventListener("click", function () { write([]); });
  $$("[data-compare-remove]").forEach(function (b) {
    b.addEventListener("click", function () {
      var id = b.dataset.compareRemove;
      var next = read().filter(function (x) { return x !== id; });
      write(next);
      var current = (new URLSearchParams(location.search).get("ids") || "").split(",").filter(function (x) { return x && x !== id; });
      location.href = b.dataset.compareBase + "?ids=" + (current.length ? current : next).join(",");
    });
  });
  window.addEventListener("storage", function (e) { if (e.key === KEY) render(); });
  render();

  // ── Product gallery: thumbnails switch the main image; the main image opens a zoom dialog ──
  $$("[data-gallery]").forEach(function (g) {
    var images = JSON.parse(g.dataset.gallery);
    var main = $(".gallery-main", g);
    var dialog = $("dialog", g);
    var show = function (i) {
      var img = images[i];
      var pic = $("picture", main);
      var el = $("img", main);
      el.src = img.large; el.alt = img.alt; el.width = img.width || 800; el.height = img.height || 600;
      if (img.srcSet) el.srcset = img.srcSet; else el.removeAttribute("srcset");
      var source = pic && $("source", pic);
      if (source) { if (img.avifSrcSet) source.srcset = img.avifSrcSet; else source.remove(); }
      main.setAttribute("aria-label", g.dataset.zoomLabel + ": " + img.alt);
      var zoom = $("img", dialog); zoom.src = img.url; zoom.alt = img.alt;
      dialog.setAttribute("aria-label", img.alt);
      $$("[data-gallery-index]", g).forEach(function (b) {
        if (b.dataset.galleryIndex === String(i)) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      });
    };
    $$("[data-gallery-index]", g).forEach(function (b) { b.addEventListener("click", function () { show(Number(b.dataset.galleryIndex)); }); });
    main.addEventListener("click", function () { dialog.showModal(); });
    $(".zoom-close", dialog).addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  });
})();
