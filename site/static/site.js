(function () {
    "use strict";

    function applyTheme(theme) {
        document.documentElement.dataset.theme = theme;
        try {
            localStorage.setItem("vein-theme", theme);
        } catch (_err) {
            // Ignore storage errors in restricted contexts.
        }
    }

    function initTheme() {
        var btn = document.querySelector("[data-theme-toggle]");
        if (!btn) return;
        btn.addEventListener("click", function () {
            var current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
            applyTheme(current === "dark" ? "light" : "dark");
        });
    }

    function initTabs(root) {
        var groups = root.querySelectorAll("[data-tab-group]");
        groups.forEach(function (group) {
            var tabs = group.querySelectorAll("[role='tab'][data-tab-target]");
            var panels = group.querySelectorAll("[role='tabpanel']");
            tabs.forEach(function (tab) {
                tab.addEventListener("click", function () {
                    var target = tab.getAttribute("data-tab-target");
                    tabs.forEach(function (t) {
                        t.setAttribute("aria-selected", t === tab ? "true" : "false");
                    });
                    panels.forEach(function (p) {
                        p.hidden = p.id !== target;
                    });
                });
            });
        });
    }

    function initCopy(root) {
        root.querySelectorAll("[data-copy]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                var targetId = btn.getAttribute("data-copy");
                var text = "";
                if (targetId) {
                    var el = document.getElementById(targetId);
                    text = el ? el.innerText : "";
                } else {
                    text = btn.getAttribute("data-copy-text") || "";
                }
                if (!text || !navigator.clipboard) return;
                var orig = btn.textContent;
                navigator.clipboard.writeText(text).then(function () {
                    btn.textContent = "copied";
                    setTimeout(function () {
                        btn.textContent = orig;
                    }, 1200);
                });
            });
        });
    }

    function initMobileNav() {
        var btn = document.querySelector("[data-mobile-nav-toggle]");
        var drawer = document.getElementById("mobile-nav-drawer");
        if (!btn || !drawer) return;
        btn.addEventListener("click", function () {
            var open = drawer.classList.toggle("open");
            btn.setAttribute("aria-expanded", open ? "true" : "false");
        });
    }

    function initFilterNotes(root) {
        var note = root.querySelector("[data-filter-note]");
        root.querySelectorAll("[data-filter-msg]").forEach(function (pill) {
            pill.addEventListener("click", function () {
                if (!note) return;
                note.textContent = pill.getAttribute("data-filter-msg") || "";
                note.hidden = false;
            });
        });
    }

    function initSearch() {
        var dialog = document.getElementById("vein-search-dialog");
        var openBtn = document.querySelector("[data-search-open]");
        var closeBtn = document.querySelector("[data-search-close]");
        var input = document.getElementById("vein-search-input");
        var results = document.getElementById("vein-search-results");
        var indexEl = document.getElementById("vein-search-index");
        if (!dialog || !input || !results || !indexEl) return;

        var items = [];
        try {
            items = JSON.parse(indexEl.textContent || "[]");
        } catch (_err) {
            items = [];
        }

        function render(query) {
            var q = (query || "").trim().toLowerCase();
            var matched = items.filter(function (item) {
                if (!q) return true;
                return (
                    item.title.toLowerCase().indexOf(q) !== -1 ||
                    item.summary.toLowerCase().indexOf(q) !== -1 ||
                    item.group.toLowerCase().indexOf(q) !== -1 ||
                    item.url.toLowerCase().indexOf(q) !== -1
                );
            });
            results.innerHTML = "";
            if (matched.length === 0) {
                var empty = document.createElement("div");
                empty.className = "search-result-item";
                empty.textContent = "No matching pages.";
                results.appendChild(empty);
                return;
            }
            matched.forEach(function (item) {
                var a = document.createElement("a");
                a.className = "search-result-item";
                a.href = item.url;
                var title = document.createElement("div");
                title.className = "search-result-title";
                title.textContent = item.title;
                var meta = document.createElement("div");
                meta.className = "search-result-meta";
                meta.textContent = item.group + " · " + item.url;
                a.appendChild(title);
                a.appendChild(meta);
                results.appendChild(a);
            });
        }

        function openDialog() {
            render("");
            if (typeof dialog.showModal === "function") {
                dialog.showModal();
            } else {
                dialog.setAttribute("open", "open");
            }
            input.value = "";
            input.focus();
        }

        if (openBtn) openBtn.addEventListener("click", openDialog);
        if (closeBtn) {
            closeBtn.addEventListener("click", function () {
                dialog.close();
            });
        }
        input.addEventListener("input", function () {
            render(input.value);
        });
        dialog.addEventListener("click", function (ev) {
            if (ev.target === dialog) dialog.close();
        });
        document.addEventListener("keydown", function (ev) {
            if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
                ev.preventDefault();
                openDialog();
            }
        });
    }

    function escapeHtml(s) {
        return s
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    var BLOOD_KW = {
        pub: 1, priv: 1, fn: 1, let: 1, mut: 1, move: 1, match: 1, if: 1, else: 1,
        for: 1, in: 1, while: 1, loop: 1, return: 1, defer: 1, errdefer: 1,
        provide: 1, service: 1, shareable: 1, layer: 1, struct: 1, enum: 1,
        const: 1, namespace: 1, needs: 1, fails: 1, try: 1, catch: 1, fail: 1,
        test: 1, assert: 1, true: 1, false: 1, linear: 1, impl: 1, view: 1
    };

    var BLOOD_TY = {
        Option: 1, Result: 1, Vec: 1, str: 1, bool: 1, u8: 1, u16: 1, u32: 1,
        u64: 1, i64: 1, f64: 1, Response: 1, Request: 1, Context: 1, Error: 1,
        Violations: 1, Registry: 1, RouteSpec: 1, QueryCache: 1, ServiceRuntime: 1,
        ServiceOptions: 1, ProxyAuth: 1, ProxyAuthConfig: 1, ServerLifecycle: 1,
        WsHub: 1, WsOptions: 1, WsSender: 1, SseHub: 1, SseOptions: 1, SseStart: 1,
        Harness: 1, HarnessConfig: 1, TypeDef: 1, FieldDef: 1, OpDef: 1,
        HttpBinding: 1, QueryParamDef: 1, Dispatcher: 1, NonEmptySecret: 1,
        ClientPropagator: 1, Task: 1, Note: 1, ChatMessage: 1
    };

    function highlightCode(text, lang) {
        if (!lang || lang === "text") {
            return escapeHtml(text);
        }
        var re;
        if (lang === "blood") {
            re = /(\/\/[^\n]*|"(?:\\.|[^"\\])*"|\b\d+(?:_\d+)*(?:u8|u16|u32|u64|i64|f64)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
        } else if (lang === "json") {
            re = /("(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false|null)\b|-?\b\d+(?:\.\d+)?\b)/g;
        } else if (lang === "sh" || lang === "bash" || lang === "shell" || lang === "caddyfile" || lang === "env") {
            re = /(#[^\n]*|"(?:\\.|[^"\\])*"|'[^'\n]*')/g;
        } else if (lang === "http") {
            re = /(^(?:GET|POST|PUT|PATCH|DELETE|QUERY|OPTIONS|HEAD|HTTP\/1\.[01])\b[^\n]*|^[A-Za-z-]+(?=:))/gm;
        } else {
            return escapeHtml(text);
        }
        var out = "";
        var last = 0;
        var m;
        while ((m = re.exec(text)) !== null) {
            out += escapeHtml(text.slice(last, m.index));
            var tok = m[0];
            var esc = escapeHtml(tok);
            if (lang === "blood") {
                if (tok.indexOf("//") === 0) out += '<span class="syn-cm">' + esc + "</span>";
                else if (tok.charAt(0) === '"') out += '<span class="syn-str">' + esc + "</span>";
                else if (/\d/.test(tok.charAt(0))) out += '<span class="syn-num">' + esc + "</span>";
                else if (BLOOD_KW[tok]) out += '<span class="syn-kw">' + esc + "</span>";
                else if (BLOOD_TY[tok]) out += '<span class="syn-ty">' + esc + "</span>";
                else out += esc;
            } else if (lang === "json") {
                if (tok.charAt(0) === '"') {
                    var after = text.slice(m.index + tok.length);
                    if (/^\s*:/.test(after)) out += '<span class="syn-ty">' + esc + "</span>";
                    else out += '<span class="syn-str">' + esc + "</span>";
                } else if (tok === "true" || tok === "false" || tok === "null") {
                    out += '<span class="syn-kw">' + esc + "</span>";
                } else {
                    out += '<span class="syn-num">' + esc + "</span>";
                }
            } else if (lang === "http") {
                if (/^(?:GET|POST|PUT|PATCH|DELETE|QUERY|OPTIONS|HEAD|HTTP\/)/.test(tok)) out += '<span class="syn-kw">' + esc + "</span>";
                else out += '<span class="syn-ty">' + esc + "</span>";
            } else {
                if (tok.charAt(0) === "#") out += '<span class="syn-cm">' + esc + "</span>";
                else out += '<span class="syn-str">' + esc + "</span>";
            }
            last = m.index + tok.length;
        }
        out += escapeHtml(text.slice(last));
        return out;
    }

    function enhanceProseCodeBlocks(root) {
        var pres = root.querySelectorAll(".prose > pre");
        pres.forEach(function (pre, idx) {
            if (pre.parentElement && pre.parentElement.classList.contains("prose-code-wrap")) return;
            var code = pre.querySelector("code");
            var lang = "text";
            if (code) {
                var m = (code.className || "").match(/language-([a-z0-9_+-]+)/i);
                if (m) lang = m[1].toLowerCase();
            }
            if (code && lang === "text") {
                var sample = code.textContent || "";
                if (/\b(pub fn|priv fn|let |provide \{|RouteSpec|ServiceRuntime)\b/.test(sample)) lang = "blood";
                else if (/^(QUERY|GET|POST|HTTP\/1\.1)\s/.test(sample.trim())) lang = "http";
                else if (/^\s*[\[{]/.test(sample)) lang = "json";
            }
            var wrap = document.createElement("div");
            wrap.className = "prose-code-wrap";
            var bar = document.createElement("div");
            bar.className = "prose-code-bar";
            var label = document.createElement("span");
            label.className = "prose-code-lang";
            label.textContent = lang;
            var copyId = "prose-code-" + idx + "-" + Math.floor(Math.random() * 100000);
            if (code) {
                code.id = copyId;
                var raw = code.textContent || "";
                code.innerHTML = highlightCode(raw, lang);
            } else {
                pre.id = copyId;
            }
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "copy-btn";
            btn.setAttribute("data-copy", copyId);
            btn.textContent = "copy";
            bar.appendChild(label);
            bar.appendChild(btn);
            pre.parentNode.insertBefore(wrap, pre);
            wrap.appendChild(bar);
            wrap.appendChild(pre);
        });
    }

    function initTocAnchors(root) {
        var headings = root.querySelectorAll(".prose h2");
        for (var i = 0; i < headings.length; i++) {
            headings[i].id = "sec-" + (i + 1);
        }
        var links = root.querySelectorAll("[data-toc-heading]");
        for (var j = 0; j < links.length; j++) {
            var label = links[j].getAttribute("data-toc-heading") || "";
            for (var k = 0; k < headings.length; k++) {
                if (headings[k].textContent.trim() === label.trim()) {
                    links[j].setAttribute("href", "#" + headings[k].id);
                    break;
                }
            }
        }
    }

    function boot() {
        initTheme();
        initMobileNav();
        initSearch();
        initTabs(document);
        initFilterNotes(document);
        initTocAnchors(document);
        enhanceProseCodeBlocks(document);
        initCopy(document);
        document.body.addEventListener("htmx:afterSwap", function (ev) {
            if (ev.target) {
                initTabs(ev.target);
                initFilterNotes(ev.target);
                initTocAnchors(ev.target);
                enhanceProseCodeBlocks(ev.target);
                initCopy(ev.target);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
