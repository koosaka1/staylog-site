// Vent board: lists published stories and posts new ones to the vent API.
// Each [data-vent] block names the API and the Turnstile site key; it holds an optional
// [data-vent-list] (stories) and an optional [data-vent-form] (the post form).
(() => {
  const KIND = { damage: "Damage", mess: "Mess or extra cleaning", rules: "House rules broken", claim: "Claim denied or stuck", other: "Other" };
  const PLATFORM = { airbnb: "Airbnb", vrbo: "Vrbo", booking: "Booking.com", direct: "Direct booking", other: "Another site" };
  const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const ERRORS = {
    text_short: "Tell us a little more: at least 20 characters.",
    text_long: "That's over 1,500 characters. Trim it a little and post again.",
    check: "The spam check didn't go through. Try again.",
    rate: "That's a lot of posts at once. Wait a minute, then try again.",
  };

  let turnstileReady;
  function loadTurnstile() {
    turnstileReady ||= new Promise((resolve, reject) => {
      window.onVentTurnstile = () => resolve(window.turnstile);
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onVentTurnstile";
      script.async = true;
      script.onerror = () => { turnstileReady = null; reject(new Error("turnstile")); };
      document.head.append(script);
    });
    return turnstileReady;
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  }

  function monthText(month) {
    const [year, m] = String(month).split("-").map(Number);
    return m ? `${MONTHS[m - 1]} ${year}` : "";
  }

  function card(story) {
    const meta = [PLATFORM[story.platform], monthText(story.month)].filter(Boolean).join(" · ");
    return el("li", { class: "card vent-story" },
      el("p", { class: "vent-meta" }, el("span", { class: "pill", text: KIND[story.kind] || KIND.other }), el("span", { class: "muted small", text: meta })),
      el("p", { class: "vent-text", text: story.text }));
  }

  function setupList(root, api) {
    const list = root.querySelector("[data-vent-list]");
    if (!list) return;
    const limit = Number(list.dataset.limit || 10);
    const paged = list.hasAttribute("data-paged");
    const status = el("p", { class: "muted", role: "status" });
    const more = el("button", { type: "button", class: "button secondary", hidden: "" });
    list.after(status, more);
    let cursor = null;

    async function load() {
      status.replaceChildren("Loading stories…");
      more.hidden = true;
      try {
        const query = new URLSearchParams({ limit: String(limit) });
        if (cursor) query.set("before", cursor);
        const response = await fetch(`${api}/stories?${query}`);
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        list.append(...data.stories.map(card));
        if (data.stories.length) cursor = data.stories[data.stories.length - 1].cursor;
        status.replaceChildren();
        if (!list.children.length) status.replaceChildren(list.dataset.empty || "No stories yet. Be the first to post one.");
        if (paged && data.more) { more.textContent = "Show more stories"; more.hidden = false; }
      } catch {
        status.replaceChildren("Stories couldn't load. ",
          el("button", { type: "button", class: "link-button", text: "Try again", onclick: load }));
      }
    }
    more.addEventListener("click", load);
    load();
  }

  function setupForm(root, api, siteKey) {
    const form = root.querySelector("[data-vent-form]");
    if (!form) return;
    const text = form.querySelector("textarea");
    const count = form.querySelector("[data-vent-count]");
    const message = form.querySelector("[data-vent-message]");
    const button = form.querySelector("button[type=submit]");
    const check = form.querySelector("[data-vent-check]");
    let widget = null, token = "", failedCode = "", waiting = null;

    const updateCount = () => { count.textContent = `${text.value.trim().length} of 1,500 characters`; };
    text.addEventListener("input", updateCount);
    updateCount();

    function showCheckFailed() {
      const code = failedCode ? ` (code ${failedCode})` : "";
      showMessage(`The spam check didn't go through${code}. `, "Try again", () => {
        message.hidden = true;
        failedCode = "";
        if (window.turnstile && widget !== null) window.turnstile.reset(widget);
        form.requestSubmit();
      });
    }

    async function renderCheck() {
      try {
        const turnstile = await loadTurnstile();
        if (widget === null) {
          widget = turnstile.render(check, {
            sitekey: siteKey, appearance: "interaction-only", size: "flexible",
            callback: (t) => { token = t; failedCode = ""; if (waiting) waiting(); },
            "expired-callback": () => { token = ""; },
            "error-callback": (code) => {
              token = "";
              failedCode = String(code || "");
              if (waiting) waiting();
              else showCheckFailed();
              return true;
            },
          });
        }
        return true;
      } catch {
        showMessage("The spam check couldn't load. Check your connection. ", "Try again", () => form.requestSubmit());
        return false;
      }
    }
    // Load the check only when someone starts writing, so readers never load it.
    text.addEventListener("focus", renderCheck, { once: true });

    function showMessage(words, action, onAction, kind = "error") {
      message.className = kind === "error" ? "vent-message error" : "vent-message";
      message.replaceChildren(words);
      if (action) message.append(el("button", { type: "button", class: "link-button", text: action, onclick: onAction }));
      message.hidden = false;
    }

    // Wait for the check to pass or fail, up to 30 seconds; a phone can take a while.
    function waitForCheck() {
      if (token || failedCode) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(() => { waiting = null; resolve(); }, 30000);
        waiting = () => { clearTimeout(timer); waiting = null; resolve(); };
      });
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      message.hidden = true;
      const story = text.value.trim();
      if (story.length < 20) return showMessage(ERRORS.text_short);
      if (story.length > 1500) return showMessage(ERRORS.text_long);
      if (!(await renderCheck())) return;
      button.disabled = true;
      button.textContent = "Checking…";
      await waitForCheck();
      if (!token) {
        button.disabled = false;
        button.textContent = "Post your story";
        if (failedCode) return showCheckFailed();
        return showMessage("The spam check is taking too long. If a box appeared above, tick it. ", "Try again", () => form.requestSubmit());
      }
      button.textContent = "Posting…";
      try {
        const response = await fetch(`${api}/stories`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: story,
            kind: form.elements.kind.value,
            platform: form.elements.platform.value,
            website: form.elements.website.value,
            token,
          }),
        });
        if (response.ok) {
          form.reset();
          updateCount();
          form.hidden = true;
          const thanks = root.querySelector("[data-vent-thanks]");
          thanks.hidden = false;
          thanks.querySelector("button").focus();
        } else {
          const data = await response.json().catch(() => ({}));
          showMessage(ERRORS[data.error] || "Your story didn't post. ", ERRORS[data.error] ? null : "Try again", () => form.requestSubmit());
        }
      } catch {
        showMessage("Your story didn't post. Check your connection. ", "Try again", () => form.requestSubmit());
      } finally {
        button.disabled = false;
        button.textContent = "Post your story";
        token = "";
        if (window.turnstile && widget !== null) window.turnstile.reset(widget);
      }
    });

    const thanks = root.querySelector("[data-vent-thanks]");
    thanks.querySelector("button").addEventListener("click", () => {
      thanks.hidden = true;
      form.hidden = false;
      text.focus();
    });
  }

  document.querySelectorAll("[data-vent]").forEach((root) => {
    const api = root.dataset.api.replace(/\/+$/, "");
    root.classList.add("vent-ready");
    setupList(root, api);
    setupForm(root, api, root.dataset.sitekey);
  });
})();
