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
        initCopy(document);
        initFilterNotes(document);
        initTocAnchors(document);
        document.body.addEventListener("htmx:afterSwap", function (ev) {
            if (ev.target) {
                initTabs(ev.target);
                initCopy(ev.target);
                initFilterNotes(ev.target);
                initTocAnchors(ev.target);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
