(function () {
    "use strict";

    var MAX_SEARCH_RESULTS = 12;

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

    function isWordBoundary(text, idx) {
        if (idx === 0) return true;
        var prev = text.charAt(idx - 1);
        return prev === " " || prev === "-" || prev === "_" || prev === "/" || prev === "." || prev === ":";
    }

    function subsequenceScore(text, compactQuery) {
        if (!compactQuery) return 0;
        var qi = 0;
        var score = 0;
        var streak = 0;
        for (var ti = 0; ti < text.length && qi < compactQuery.length; ti++) {
            if (text.charAt(ti) === compactQuery.charAt(qi)) {
                score += 1;
                if (isWordBoundary(text, ti)) score += 3;
                if (streak > 0) score += 2;
                streak += 1;
                qi += 1;
            } else {
                streak = 0;
            }
        }
        return qi === compactQuery.length ? score : 0;
    }

    function scoreItem(item, query, compactQuery) {
        var title = (item.title || "").toLowerCase();
        var group = (item.group || "").toLowerCase();
        var summary = (item.summary || "").toLowerCase();
        var url = (item.url || "").toLowerCase();
        if (title.indexOf(query) !== -1) {
            return 100 + (title.indexOf(query) === 0 ? 15 : 0);
        }
        if (group.indexOf(query) !== -1) return 60;
        if (summary.indexOf(query) !== -1) return 40;
        if (url.indexOf(query) !== -1) return 30;
        var titleSub = subsequenceScore(title, compactQuery);
        if (titleSub > 0) return 10 + titleSub;
        var groupSub = subsequenceScore(group, compactQuery);
        if (groupSub > 0) return 5 + groupSub;
        return 0;
    }

    function initSearch() {
        var dialog = document.getElementById("vein-search-dialog");
        var openBtn = document.querySelector("[data-search-open]");
        var closeBtn = document.querySelector("[data-search-close]");
        var input = document.getElementById("vein-search-input");
        var status = document.getElementById("vein-search-status");
        var results = document.getElementById("vein-search-results");
        var indexEl = document.getElementById("vein-search-index");
        if (!dialog || !input || !results || !indexEl) return;

        var items = [];
        try {
            items = JSON.parse(indexEl.textContent || "[]");
        } catch (_err) {
            items = [];
        }

        var renderedLinks = [];
        var activeIdx = 0;

        function setActive(nextIdx) {
            if (renderedLinks.length === 0) {
                activeIdx = 0;
                input.removeAttribute("aria-activedescendant");
                return;
            }
            activeIdx = ((nextIdx % renderedLinks.length) + renderedLinks.length) % renderedLinks.length;
            for (var i = 0; i < renderedLinks.length; i++) {
                var isAct = i === activeIdx;
                renderedLinks[i].classList.toggle("active", isAct);
                renderedLinks[i].setAttribute("aria-selected", isAct ? "true" : "false");
            }
            input.setAttribute("aria-activedescendant", renderedLinks[activeIdx].id);
            renderedLinks[activeIdx].scrollIntoView({ block: "nearest" });
        }

        function render(rawQuery) {
            var q = (rawQuery || "").trim().toLowerCase();
            var matched = [];
            if (!q) {
                for (var i = 0; i < items.length; i++) {
                    if (items[i].kind !== "section") {
                        matched.push(items[i]);
                    }
                    if (matched.length >= MAX_SEARCH_RESULTS) break;
                }
            } else {
                var compactQ = q.replace(/\s+/g, "");
                var scored = [];
                for (var j = 0; j < items.length; j++) {
                    var sc = scoreItem(items[j], q, compactQ);
                    if (sc > 0) {
                        scored.push({
                            item: items[j],
                            score: sc,
                            kindRank: items[j].kind === "section" ? 1 : 0,
                            idx: j,
                        });
                    }
                }
                scored.sort(function (a, b) {
                    if (b.score !== a.score) return b.score - a.score;
                    if (a.kindRank !== b.kindRank) return a.kindRank - b.kindRank;
                    return a.idx - b.idx;
                });
                for (var k = 0; k < scored.length && k < MAX_SEARCH_RESULTS; k++) {
                    matched.push(scored[k].item);
                }
            }

            results.innerHTML = "";
            renderedLinks = [];
            activeIdx = 0;
            if (matched.length === 0) {
                if (status) {
                    status.textContent = "No matching pages or sections.";
                    status.hidden = false;
                }
                input.removeAttribute("aria-activedescendant");
                return;
            }
            if (status) {
                status.textContent = "";
                status.hidden = true;
            }
            matched.forEach(function (item, idx) {
                var a = document.createElement("a");
                a.id = "vein-search-opt-" + idx;
                a.className = "search-result-item";
                a.setAttribute("role", "option");
                a.setAttribute("aria-selected", "false");
                a.href = item.url;
                a.addEventListener("click", function () {
                    dialog.close();
                });
                var title = document.createElement("div");
                title.className = "search-result-title";
                title.textContent = item.title;
                var meta = document.createElement("div");
                meta.className = "search-result-meta";
                var kindLabel = item.kind === "section" ? "§ section" : "page";
                meta.textContent = kindLabel + " · " + item.group + " · " + item.url;
                a.appendChild(title);
                a.appendChild(meta);
                results.appendChild(a);
                renderedLinks.push(a);
            });
            setActive(0);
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
        input.addEventListener("keydown", function (ev) {
            if (ev.key === "ArrowDown") {
                ev.preventDefault();
                setActive(activeIdx + 1);
            } else if (ev.key === "ArrowUp") {
                ev.preventDefault();
                setActive(activeIdx - 1);
            } else if (ev.key === "Enter") {
                ev.preventDefault();
                if (renderedLinks.length === 0) return;
                var href = renderedLinks[activeIdx].href;
                dialog.close();
                window.location.href = href;
            }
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

    function initReleaseReel(root) {
        var video = root.querySelector("#vein-release-reel");
        if (!video) return;
        var overlay = root.querySelector("#reel-poster-overlay");
        var playBtn = root.querySelector("[data-reel-play]");
        var chapters = Array.prototype.slice.call(root.querySelectorAll("[data-reel-seek]"));
        var pendingSeek = null;

        function setActiveChapter(sec) {
            var active = null;
            for (var i = 0; i < chapters.length; i++) {
                var t = parseFloat(chapters[i].getAttribute("data-reel-seek") || "0");
                if (sec >= t) active = chapters[i];
            }
            if (!active && chapters.length > 0) active = chapters[0];
            chapters.forEach(function (btn) {
                var isAct = btn === active;
                btn.classList.toggle("is-active", isAct);
                btn.setAttribute("aria-current", isAct ? "true" : "false");
            });
        }

        function hideOverlay() {
            if (overlay) overlay.hidden = true;
        }

        function applySeek(sec) {
            try {
                video.currentTime = sec;
            } catch (_err) {
                // Ignore seek errors on unsupported browsers.
            }
            setActiveChapter(sec);
        }

        function playFrom(sec) {
            hideOverlay();
            if (typeof sec === "number" && !isNaN(sec)) {
                if (video.readyState >= 1) {
                    pendingSeek = null;
                    applySeek(sec);
                } else {
                    pendingSeek = sec;
                    setActiveChapter(sec);
                }
            }
            var p = video.play();
            if (p && typeof p.catch === "function") {
                p.catch(function () {});
            }
        }

        video.addEventListener("loadedmetadata", function () {
            if (pendingSeek !== null) {
                var target = pendingSeek;
                pendingSeek = null;
                applySeek(target);
            }
        });
        if (playBtn) {
            playBtn.addEventListener("click", function () {
                playFrom(0);
            });
        }
        chapters.forEach(function (btn) {
            btn.addEventListener("click", function () {
                var sec = parseFloat(btn.getAttribute("data-reel-seek") || "0");
                playFrom(sec);
            });
        });
        video.addEventListener("play", hideOverlay);
        video.addEventListener("timeupdate", function () {
            if (pendingSeek === null) {
                setActiveChapter(video.currentTime || 0);
            }
        });
    }

    function boot() {
        initTheme();
        initMobileNav();
        initSearch();
        initTabs(document);
        initFilterNotes(document);
        initCopy(document);
        initReleaseReel(document);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
