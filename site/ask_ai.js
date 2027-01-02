// "Ask AI" button of index.html: turns what is on the screen into a prompt that can be copied or
// opened in an AI chat. Nothing is sent until the reader presses one of the service links.
// Uses tr() from i18n.js; translations live there.
(() => {
  // Services fill the chat box from ?q=. The ?q= links are not officially documented and may change.
  // limit: the longest address the service is given. chatgpt.com answered 200 at 32000 characters and
  // 431 at 64000 (checked 2027-01-01, no cookies, hence the margin). The others could not be measured.
  const SERVICES = [
    { name: "ChatGPT", url: "https://chatgpt.com/", q: "https://chatgpt.com/?q=", limit: 24000 },
    { name: "Claude", url: "https://claude.ai/new", q: "https://claude.ai/new?q=", limit: 8000 },
    { name: "Gemini", url: "https://gemini.google.com/app" }, // has no prompt link: copy and paste
    { name: "Google AI", url: "https://www.google.com/search?udm=50", q: "https://www.google.com/search?udm=50&q=", limit: 8000 },
    { name: "Mistral", url: "https://chat.mistral.ai/chat", q: "https://chat.mistral.ai/chat?q=", limit: 8000 }
  ];
  const PART = 3000;         // characters: a longer stretch of the page gets several checkboxes
  const HEADS = "h1, h2, h3, h4, h5, summary"; // a new part starts here
  const MARK = "\u0001";
  const SKIP = "script, style, select, input, textarea, svg, .leaflet-container, .doc-thumb-strip";
  // what a page shows in place of a value or a section it has nothing for
  const NO_VALUE = /^(not recorded|не указано|unknown|неизвестно|[—–-])$/i;
  const NO_DATA = /^(Оцифрованные архивные документы к этой персоне пока|No digitized archival documents|Межрегиональные перемещения с разными|No moves between places)/i;
  // captions of pictures, and a label whose value turned out to be blank
  const BLANK = /^((Original|Оригинал|Colour, enhanced version|Restored . enhanced version|Цветная и улучшенная версия|Отреставрированная . улучшенная версия)|(Lifespan|Годы жизни):[ —–-]*)$/i;

  // Text as the reader sees it, without form fields (buttons stay: cards and names are buttons); folded <details> are included.
  // Buttons and in-page links that only open something; cards that happen to be buttons are long.
  function isControl(node) {
    const text = node.textContent.trim();
    if (node.tagName === "BUTTON") return text.length < 60;
    return node.tagName === "A" && /[↗→🔍]$/u.test(text) && !/^https?:/i.test(node.getAttribute("href") || "");
  }

  function pageText(root, withLinks = false) {
    let out = "";
    const walk = node => {
      if (node.nodeType === Node.TEXT_NODE) { out += node.data.replace(/\s+/g, " "); return; }
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(SKIP) || isControl(node)) return;
      const display = getComputedStyle(node).display;
      if (display === "none") return;
      const cell = display === "table-cell";
      const block = !cell && !display.startsWith("inline") && display !== "contents";
      if (block) out += "\n";
      if (node.matches(HEADS)) out += MARK;
      node.childNodes.forEach(walk);
      const href = node.tagName === "A" ? node.getAttribute("href") || "" : "";
      if (withLinks && /^https?:/i.test(href) && !node.textContent.includes(href)) out += ` <${href}>`;
      if (cell) out += " | ";
      if (block) out += "\n";
    };
    walk(root);
    return dropEmpty(out.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n")).replace(/\n{3,}/g, "\n\n").trim();
  }

  // "Birthplace / not recorded" goes with its label; a table cell with a dash stays.
  function dropEmpty(text) {
    const kept = [];
    text.split("\n").forEach(line => {
      const bare = line.split(MARK).join("").trim();
      if (NO_DATA.test(bare) || BLANK.test(bare)) return;
      if (!NO_VALUE.test(bare)) { kept.push(line); return; }
      let i = kept.length - 1;
      while (i >= 0 && !kept[i].trim()) i--;
      const label = i >= 0 ? kept[i].split(MARK).join("").trim() : "";
      if (label && label.length < 40 && !/[.:|]/.test(label)) kept.splice(i, 1);
    });
    return kept.join("\n");
  }

  // The parts the reader can tick: from one heading to the next, long stretches cut at line ends.
  function splitParts(text) {
    const parts = [];
    let small = "";
    text.split(MARK).forEach(section => {
      // a heading with nothing under it (the first one is the title of the page) is left out
      if (parts.length && !section.trim().includes("\n") && section.trim().length < 80) return;
      const clean = (small + "\n" + section).trim();
      small = "";
      if (clean.length < 80) { small = clean; return; } // a lone heading goes with what follows it
      let part = "", number = 1;
      const first = clean.split("\n")[0];
      const push = () => parts.push({ name: number > 1 ? `${first} (${number})` : first, text: part });
      clean.split("\n").forEach(line => {
        if (part && part.length + line.length > PART) { push(); part = ""; number++; }
        part += (part ? "\n" : "") + line;
      });
      push();
    });
    if (small) parts.push({ name: small.split("\n")[0], text: small });
    return parts.filter(p => p.text.trim());
  }

  // The front-most thing on the screen: an open window, else the chosen item of the tab, else the tab.
  function currentPage() {
    const byId = id => document.getElementById(id);
    const tab = document.querySelector(".tab-btn.active");
    const name = tab.dataset.tab;
    const pick = ["md-modal", "photo-modal"].find(id => byId(id).classList.contains("open"));
    let root = pick && byId(pick + "-body");
    let item = !!pick;
    if (!root) {
      const inner = { tree: "insp-body", stories: "story-content", history: "hist-content", surnames: "surname-content", migrations: "mig-detail" }[name];
      root = inner && byId(inner);
      // the history tab with no article chosen is a list of all of them
      item = !!root && !!pageText(root).split(MARK).join("") && !(name === "history" && !byId("hist-select").value) && !(name === "surnames" && !byId("surname-select").value);
      if (!item) root = byId("tab-" + name);
    }
    const head = item && root.querySelector("#insp-name, h2, h3"); // a list is named by its tab
    const title = (head && head.textContent.trim()) || tab.textContent.trim();
    return { title, plain: splitParts(pageText(root)), linked: splitParts(pageText(root, true)) };
  }

  function buildPrompt(page, question, parts) {
    const ask = question.trim() || tr("Tell me more about this: the historical background, what else could be found out, which archives and records to check, and what to ask relatives.");
    const online = /^https?:$/.test(location.protocol) && !/^(localhost|127\.|\[::1\])/.test(location.hostname);
    return [
      tr("I am researching my family history. Below is the text of a page from my research: “{title}”.", { title: page.title }),
      ask,
      tr("Keep documented facts apart from family memory and assumptions. Do not invent sources, archive references or links. Answer in English."),
      online ? location.href : "",
      "---",
      parts.join("\n\n")
    ].filter(Boolean).join("\n\n");
  }

  function copy(text) {
    const legacy = () => {
      const box = document.createElement("textarea");
      box.value = text;
      dialog.appendChild(box); // inside the dialog: outside of it nothing can take the focus
      box.select();
      const ok = document.execCommand("copy");
      box.remove();
      return ok;
    };
    if (!navigator.clipboard) return Promise.resolve(legacy());
    return navigator.clipboard.writeText(text).then(() => true, legacy);
  }

  const style = document.createElement("style");
  style.textContent = `
    .ask-ai-open { position: fixed; right: 18px; bottom: 18px; z-index: 10060; padding: 10px 16px; border-radius: 999px;
      border: 1px solid var(--accent); background: var(--surface); color: var(--text); font: inherit; font-weight: 700;
      cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,0.5); }
    .ask-ai { width: min(720px, 94vw); max-height: 92vh; padding: 18px 20px; border-radius: 14px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); }
    .ask-ai::backdrop { background: rgba(2, 6, 23, 0.8); }
    .ask-ai h2 { margin: 0 0 4px; font-size: 1.1rem; }
    .ask-ai p { margin: 0 0 10px; color: var(--muted); font-size: 0.82rem; }
    .ask-ai textarea { width: 100%; margin-bottom: 10px; padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--bg); color: var(--text); font: inherit; font-size: 0.85rem; resize: vertical; }
    .ask-ai-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .ask-ai-actions a, .ask-ai-actions button { padding: 7px 13px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface-2); color: var(--text); font: inherit; font-size: 0.85rem; text-decoration: none; cursor: pointer; }
    .ask-ai-actions a:hover, .ask-ai-actions button:hover { border-color: var(--accent); }
    .ask-ai-parts { max-height: 190px; overflow-y: auto; margin-bottom: 10px; padding: 6px 10px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--bg); font-size: 0.8rem; }
    .ask-ai label { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; cursor: pointer; }
    .ask-ai label span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .ask-ai label small { color: var(--muted); }
    .ask-ai-pick { margin-bottom: 8px; align-items: center; }
    .ask-ai-status { min-height: 1.4em; margin: 10px 0 0 !important; color: var(--green) !important; }
  `;

  const dialog = document.createElement("dialog");
  dialog.className = "ask-ai";

  function open() {
    const page = currentPage();
    dialog.innerHTML = `
      <h2></h2>
      <p class="ask-ai-note"></p>
      <textarea class="ask-ai-question" rows="2"></textarea>
      <div class="ask-ai-actions ask-ai-pick">
        <button type="button" class="ask-ai-fit"></button>
        <button type="button" class="ask-ai-all"></button>
        <button type="button" class="ask-ai-none"></button>
        <label><input type="checkbox" class="ask-ai-links"> <b></b></label>
      </div>
      <div class="ask-ai-parts"></div>
      <p class="ask-ai-size"></p>
      <textarea class="ask-ai-prompt" rows="8"></textarea>
      <div class="ask-ai-actions"><button type="button" class="ask-ai-copy"></button></div>
      <p class="ask-ai-status" role="status"></p>
      <div class="ask-ai-actions"><button type="button" class="ask-ai-close"></button></div>`;
    const $ = sel => dialog.querySelector(sel);
    const question = $(".ask-ai-question"), prompt = $(".ask-ai-prompt"), status = $(".ask-ai-status");
    const copyButton = $(".ask-ai-copy");
    $("h2").textContent = `${tr("Ask AI")}: ${page.title}`;
    $(".ask-ai-note").textContent = tr("Tick what to include. Check the text before sending: it goes to the service you choose. A service marked ⧉ cannot take this much in a link: the prompt is copied, paste it into the chat.");
    question.placeholder = tr("Your question (optional)");
    question.setAttribute("aria-label", question.placeholder);
    prompt.setAttribute("aria-label", tr("Prompt"));
    copyButton.textContent = tr("Copy prompt");
    $(".ask-ai-close").textContent = tr("Close");

    const report = (ok, done) => { status.textContent = ok ? done : tr("Could not copy: select the text and copy it by hand."); };
    const links = SERVICES.map(service => {
      const a = document.createElement("a");
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      copyButton.parentElement.appendChild(a);
      return { a, service };
    });
    const list = $(".ask-ai-parts"), linksBox = $(".ask-ai-links");
    const source = () => (linksBox.checked ? page.linked : page.plain);
    const boxes = () => [...list.querySelectorAll("input")];
    const chosen = () => source().filter((part, i) => boxes()[i].checked).map(part => part.text);
    const lengthOf = text => SERVICES[0].q.length + encodeURIComponent(text).length;

    const rebuild = () => { prompt.value = buildPrompt(page, question.value, chosen()); update(); };
    // tick the parts in page order, passing over those that no longer fit into a ChatGPT link
    const fit = () => {
      let used = lengthOf(buildPrompt(page, question.value, []));
      boxes().forEach((box, i) => {
        const add = encodeURIComponent("\n\n" + source()[i].text).length;
        box.checked = used + add <= SERVICES[0].limit;
        if (box.checked) used += add;
      });
      rebuild();
    };
    const tickAll = on => { boxes().forEach(box => { box.checked = on; }); rebuild(); };
    const fill = () => {
      const ticked = boxes().map(box => box.checked);
      list.textContent = "";
      source().forEach((part, i) => {
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !!ticked[i];
        box.addEventListener("change", rebuild);
        const name = document.createElement("span");
        name.textContent = part.name.replace(/[ |]+$/, "");
        name.title = part.text.slice(0, 600);
        const size = document.createElement("small");
        size.textContent = tr("{n} chars", { n: part.text.length });
        label.append(box, name, size);
        list.appendChild(label);
      });
    };

    const update = () => links.forEach(({ a, service }) => {
      const url = service.q && service.q + encodeURIComponent(prompt.value);
      const fits = !!url && url.length <= service.limit;
      a.textContent = `${service.name} ${fits ? "↗" : "⧉"}`;
      $(".ask-ai-size").textContent = tr("Included {n} of {total} parts; link length {len}, ChatGPT takes up to {max}.",
        { n: boxes().filter(b => b.checked).length, total: boxes().length, len: lengthOf(prompt.value), max: SERVICES[0].limit });
      a.href = fits ? url : service.url;
      a.onclick = fits ? null : () => { copy(prompt.value).then(ok => report(ok, tr("Prompt copied. Paste it into the chat."))); };
    });

    $(".ask-ai-fit").textContent = tr("Fit into a link");
    $(".ask-ai-all").textContent = tr("Select all");
    $(".ask-ai-none").textContent = tr("Clear");
    $(".ask-ai-pick b").textContent = tr("source addresses");
    fill();
    $(".ask-ai-fit").addEventListener("click", fit);
    $(".ask-ai-all").addEventListener("click", () => tickAll(true));
    $(".ask-ai-none").addEventListener("click", () => tickAll(false));
    linksBox.addEventListener("change", () => { fill(); rebuild(); });
    // with their addresses only if the whole page still fits
    linksBox.checked = lengthOf(buildPrompt(page, "", page.linked)) <= SERVICES[0].limit;
    if (linksBox.checked) fill();
    fit();
    question.addEventListener("input", rebuild);
    prompt.addEventListener("input", update);
    copyButton.addEventListener("click", () => copy(prompt.value).then(ok => report(ok, tr("Prompt copied."))));
    $(".ask-ai-close").addEventListener("click", () => dialog.close());
    dialog.showModal();
  }

  window.addEventListener("DOMContentLoaded", () => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ask-ai-open";
    button.textContent = "✨ Ask AI";
    button.addEventListener("click", open);
    document.head.appendChild(style);
    document.body.append(button, dialog);
  });
})();
