// Home page: each visual animates when it scrolls into view, and again after it has left the
// screen and comes back. With Reduce Motion (no "motion" class), visuals stay finished.
(() => {
  const motion = document.documentElement.classList.contains("motion");
  const targets = document.querySelectorAll(".viz, .stagger");
  if (!motion || !("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("is-in"));
    return;
  }
  const timers = new WeakMap();
  const later = (el, ms, fn) => { const t = setTimeout(fn, ms); timers.get(el).push(t); };

  function countUp(root, el) {
    const to = Number(el.dataset.countTo), delay = Number(el.dataset.delay || 0);
    el.textContent = "0";
    if (el.dataset.step) {
      for (let n = 1; n <= to; n++) later(root, delay + (n - 1) * Number(el.dataset.step), () => { el.textContent = String(n); });
      return;
    }
    const duration = Number(el.dataset.duration || 1000);
    later(root, delay, () => {
      const start = performance.now();
      const frame = (now) => {
        if (!root.classList.contains("is-in")) return;
        const t = Math.min(1, (now - start) / duration), eased = 1 - Math.pow(1 - t, 3);
        el.textContent = String(Math.round(to * eased));
        if (t < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }

  function scramble(root, el) {
    const final = el.dataset.hash, hex = "0123456789abcdef";
    const random = () => Array.from(final, () => hex[Math.floor(Math.random() * 16)]).join("");
    el.textContent = random() + "…";
    let ticks = 0;
    later(root, 1350, function tick() {
      ticks += 1;
      const settled = Math.floor((ticks / 18) * final.length);
      el.textContent = final.slice(0, settled) + random().slice(settled) + "…";
      if (settled < final.length) later(root, 70, tick); else el.textContent = final + "…";
    });
  }

  // A stack of cards: every few seconds the front card leaves and the next comes forward.
  function rotate(root, stack) {
    const cards = [...stack.children], every = Number(stack.dataset.rotate);
    const place = (front) => cards.forEach((c, i) => { c.dataset.pos = String(Math.min((i - front + cards.length) % cards.length, 3)); });
    let front = 0;
    place(front);
    later(root, every + 1200, function step() {
      const leaving = cards[front];
      front = (front + 1) % cards.length;
      place(front);
      leaving.dataset.pos = "out";
      later(root, 650, () => { if (leaving !== cards[front]) leaving.dataset.pos = "3"; });
      later(root, every, step);
    });
  }

  function enter(el) {
    timers.set(el, []);
    // Reset to the starting state, then start on the next frame so every transition plays.
    el.querySelectorAll("[data-count-to]").forEach((n) => countUp(el, n));
    el.querySelectorAll("[data-hash]").forEach((n) => scramble(el, n));
    el.querySelectorAll("[data-rotate]").forEach((n) => rotate(el, n));
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-in")));
  }
  function leave(el) {
    (timers.get(el) || []).forEach(clearTimeout);
    el.classList.remove("is-in");
    el.querySelectorAll("[data-count-to]").forEach((n) => { n.textContent = n.dataset.countTo; });
    el.querySelectorAll("[data-hash]").forEach((n) => { n.textContent = n.dataset.hash + "…"; });
    el.querySelectorAll("[data-rotate]").forEach((n) => { [...n.children].forEach((c, i) => { c.dataset.pos = String(Math.min(i, 3)); }); });
  }

  const seen = new WeakSet();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target;
      if (entry.intersectionRatio >= 0.35 && !seen.has(el)) { seen.add(el); enter(el); }
      else if (!entry.isIntersecting && seen.has(el)) { seen.delete(el); leave(el); }
    }
  }, { threshold: [0, 0.35] });
  targets.forEach((el) => observer.observe(el));
})();
