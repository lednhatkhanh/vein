/* Vein — Hybrid High-Resolution 1-Bit Engraving Animator
 * Composites real Stitch 1-bit stipple engravings at native resolution on <canvas>
 * with smooth mechanical animations (flowing packets, oscillating handwheel, sweeping
 * chronograph hands, levitating core, punched-tape scanner) plus a high-res 380x220
 * Atkinson-dithered duplex conduit engraving for FIG. 03.
 * Matches Obsidian Ink (dark) & Archival Paper (light) palettes.
 */
(function () {
    "use strict";

    var FPS_INTERVAL = 1000 / 24;
    var activeControllers = [];
    var maskCache = {};

    function getPalette() {
        var isLight = document.documentElement.dataset.theme === "light";
        if (isLight) {
            return {
                ink: [17, 17, 17, 255],
                accent: [200, 25, 50, 255],
                inkCss: "#111111",
                accentCss: "#c81932",
                groundCss: "#f5f3ee"
            };
        }
        return {
            ink: [237, 235, 231, 255],
            accent: [220, 31, 58, 255],
            inkCss: "#edebe7",
            accentCss: "#dc1f3a",
            groundCss: "#0a0a0a"
        };
    }

    /* Extract a 1-bit engraving mask (0 = background, 1 = ink) from a Stitch dark PNG */
    function loadEngravingMask(src, cb) {
        if (!src) {
            cb(null);
            return;
        }
        if (maskCache[src]) {
            if (maskCache[src].loaded) {
                cb(maskCache[src].data);
            } else {
                maskCache[src].queue.push(cb);
            }
            return;
        }
        var entry = { loaded: false, data: null, queue: [cb] };
        maskCache[src] = entry;
        var img = new Image();
        img.decoding = "async";
        img.onload = function () {
            var w = img.naturalWidth || img.width;
            var h = img.naturalHeight || img.height;
            var off = document.createElement("canvas");
            off.width = w;
            off.height = h;
            var octx = off.getContext("2d");
            octx.drawImage(img, 0, 0);
            var raw = octx.getImageData(0, 0, w, h).data;
            var mask = new Uint8Array(w * h);
            for (var i = 0; i < w * h; i++) {
                var p = i * 4;
                mask[i] = raw[p + 3] > 64 && raw[p] > 120 ? 1 : 0;
            }
            entry.data = { w: w, h: h, mask: mask };
            entry.loaded = true;
            while (entry.queue.length) {
                entry.queue.shift()(entry.data);
            }
        };
        img.onerror = function () {
            entry.loaded = true;
            entry.data = null;
            while (entry.queue.length) {
                entry.queue.shift()(null);
            }
        };
        img.src = src;
    }

    /* Create reusable RGBA canvas buffer */
    function createFrame(w, h) {
        return {
            w: w,
            h: h,
            state: new Uint8Array(w * h), // 0 = empty, 1 = ink, 2 = accent
            img: null
        };
    }

    function clearFrame(fr) {
        fr.state.fill(0);
    }

    function setPx(fr, x, y, val) {
        var ix = Math.round(x);
        var iy = Math.round(y);
        if (ix < 0 || iy < 0 || ix >= fr.w || iy >= fr.h) return;
        fr.state[iy * fr.w + ix] = val;
    }

    /* Blit a 1-bit mask region onto frame buffer */
    function blitMask(fr, srcMask, ox, oy, sx, sy, sw, sh, val) {
        var mw = srcMask.w;
        var mh = srcMask.h;
        var m = srcMask.mask;
        var x0 = Math.max(0, sx | 0);
        var y0 = Math.max(0, sy | 0);
        var x1 = Math.min(mw, (sx + sw) | 0);
        var y1 = Math.min(mh, (sy + sh) | 0);
        var code = val || 1;
        for (var y = y0; y < y1; y++) {
            var dy = Math.round(oy + y);
            if (dy < 0 || dy >= fr.h) continue;
            var dRow = dy * fr.w;
            var sRow = y * mw;
            for (var x = x0; x < x1; x++) {
                if (m[sRow + x]) {
                    var dx = Math.round(ox + x);
                    if (dx >= 0 && dx < fr.w) {
                        fr.state[dRow + dx] = code;
                    }
                }
            }
        }
    }

    /* Clear a rectangular region in frame state (to replace static sub-sprites) */
    function clearRectState(fr, x0, y0, rw, rh) {
        var sx = Math.max(0, Math.floor(x0));
        var sy = Math.max(0, Math.floor(y0));
        var ex = Math.min(fr.w, Math.ceil(x0 + rw));
        var ey = Math.min(fr.h, Math.ceil(y0 + rh));
        for (var y = sy; y < ey; y++) {
            var row = y * fr.w;
            for (var x = sx; x < ex; x++) {
                fr.state[row + x] = 0;
            }
        }
    }

    /* Crisp 4x4 Bayer ordered threshold for matching 1-bit stipple grain */
    var BAYER4 = [
        0, 8, 2, 10,
        12, 4, 14, 6,
        3, 11, 1, 9,
        15, 7, 13, 5
    ];

    function bayerOn(x, y, intensity) {
        var thr = (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        return intensity > thr;
    }

    function drawStippleRect(fr, x0, y0, rw, rh, val, densityFn) {
        var sx = Math.max(0, Math.floor(x0));
        var sy = Math.max(0, Math.floor(y0));
        var ex = Math.min(fr.w, Math.ceil(x0 + rw));
        var ey = Math.min(fr.h, Math.ceil(y0 + rh));
        for (var y = sy; y < ey; y++) {
            var row = y * fr.w;
            for (var x = sx; x < ex; x++) {
                var d = densityFn ? densityFn(x - x0, y - y0, rw, rh) : 0.78;
                if (bayerOn(x, y, d)) {
                    fr.state[row + x] = val;
                }
            }
        }
    }

    function drawStippleDisc(fr, cx, cy, r, val, density) {
        var sx = Math.max(0, Math.floor(cx - r));
        var sy = Math.max(0, Math.floor(cy - r));
        var ex = Math.min(fr.w - 1, Math.ceil(cx + r));
        var ey = Math.min(fr.h - 1, Math.ceil(cy + r));
        var r2 = r * r;
        for (var y = sy; y <= ey; y++) {
            var dy = y - cy;
            var row = y * fr.w;
            for (var x = sx; x <= ex; x++) {
                var dx = x - cx;
                if (dx * dx + dy * dy <= r2) {
                    var edge = 1 - (dx * dx + dy * dy) / (r2 * 1.35);
                    if (bayerOn(x, y, (density || 0.9) * edge + 0.25)) {
                        fr.state[row + x] = val;
                    }
                }
            }
        }
    }

    function drawLineState(fr, x0, y0, x1, y1, val, thick) {
        var dx = x1 - x0;
        var dy = y1 - y0;
        var steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
        var r = (thick || 1) * 0.5;
        for (var i = 0; i <= steps; i++) {
            var px = x0 + (dx * i) / steps;
            var py = y0 + (dy * i) / steps;
            if (r <= 0.65) {
                setPx(fr, px, py, val);
            } else {
                var rr = Math.ceil(r);
                for (var oy = -rr; oy <= rr; oy++) {
                    for (var ox = -rr; ox <= rr; ox++) {
                        if (ox * ox + oy * oy <= r * r) {
                            setPx(fr, px + ox, py + oy, val);
                        }
                    }
                }
            }
        }
    }

    function flushFrame(fr, ctx, pal) {
        var w = fr.w;
        var h = fr.h;
        if (!fr.img) fr.img = ctx.createImageData(w, h);
        var data = fr.img.data;
        var st = fr.state;
        for (var i = 0; i < w * h; i++) {
            var p = i * 4;
            var s = st[i];
            if (s === 1) {
                data[p] = pal.ink[0];
                data[p + 1] = pal.ink[1];
                data[p + 2] = pal.ink[2];
                data[p + 3] = 255;
            } else if (s === 2) {
                data[p] = pal.accent[0];
                data[p + 1] = pal.accent[1];
                data[p + 2] = pal.accent[2];
                data[p + 3] = 255;
            } else {
                data[p] = 0;
                data[p + 1] = 0;
                data[p + 2] = 0;
                data[p + 3] = 0;
            }
        }
        ctx.putImageData(fr.img, 0, 0);
    }

    /* Scene 1: band-1-lanes (400x320, engraving 342x302 at ox=29, oy=9) */
    function makeLanesRenderer(mask) {
        var ox = 29, oy = 9;
        var baseMask = { w: mask.w, h: mask.h, mask: new Uint8Array(mask.mask) };
        var hwX0 = 104, hwY0 = 15, hwW = 100, hwH = 56;
        // Clear static handwheel & static printed droplets from baseMask
        for (var y = hwY0; y < hwY0 + hwH; y++) {
            for (var x = hwX0; x < hwX0 + hwW; x++) {
                baseMask.mask[y * mask.w + x] = 0;
            }
        }
        for (var dy = 248; dy < mask.h; dy++) {
            for (var dx = 172; dx < 246; dx++) {
                baseMask.mask[dy * mask.w + dx] = 0;
            }
        }
        return function (fr, ctx, t, pal) {
            clearFrame(fr);
            blitMask(fr, baseMask, ox, oy, 0, 0, mask.w, mask.h, 1);

            // Oscillating crisp engraved handwheel + subtle turning rim glint
            var wheelShiftY = Math.round(Math.sin(t * 2.2) * 1.8);
            blitMask(fr, mask, ox, oy + wheelShiftY, hwX0, hwY0, hwW, hwH, 1);
            var glintA = t * 2.4;
            var gx = ox + 151 + Math.cos(glintA) * 32;
            var gy = oy + 40 + wheelShiftY + Math.sin(glintA) * 10;
            drawStippleDisc(fr, gx, gy, 4.5, 2, 0.9);

            // Flowing ink pulses inside upper inline cutaway channel
            for (var p = 0; p < 4; p++) {
                var px = ox + 106 + ((t * 58 + p * 44) % 162);
                drawStippleRect(fr, px, oy + 86, 18, 10, 1, function (lx, ly, rw, rh) {
                    var ny = Math.abs((ly / rh) * 2 - 1);
                    return 0.92 - ny * 0.45;
                });
            }

            // Surging crimson Worker packets inside lower cutaway chamber
            for (var q = 0; q < 4; q++) {
                var qx = ox + 114 + ((t * 42 + q * 42) % 150);
                drawStippleRect(fr, qx, oy + 158, 22, 18, 2, function (lx, ly, rw, rh) {
                    var ny = Math.abs((ly / rh) * 2 - 1);
                    return 0.96 - ny * 0.35;
                });
            }

            // Continuous gravity-falling droplets from OffloadGate relief spout
            for (var d = 0; d < 7; d++) {
                var life = (t * 0.85 + d * 0.142) % 1;
                var rx = ox + 218 - life * 26 + Math.sin(d * 2.3 + t * 2) * 4;
                var ry = oy + 247 + life * life * 48;
                var rad = Math.max(1.2, 3.0 - life * 1.4);
                drawStippleDisc(fr, rx, ry, rad, d % 2 === 0 ? 2 : 1, 0.95);
            }

            flushFrame(fr, ctx, pal);
        };
    }

    /* Scene 2: band-2-query (420x230, engraving 368x172 at ox=26, oy=29) */
    function makeQueryRenderer(mask) {
        var ox = 26, oy = 29;
        var ang = -16.5 * Math.PI / 180;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        return function (fr, ctx, t, pal) {
            clearFrame(fr);
            var glide = Math.sin(t * 1.55) * 5.0;
            var gx = ox + ca * glide;
            var gy = oy + sa * glide;
            blitMask(fr, mask, gx, gy, 0, 0, mask.w, mask.h, 1);

            // Sweeping crimson scan wave masked onto the real engraved capsule ribs
            var scanPos = -48 + ((t * 68) % 168);
            var cx = gx + 168;
            var cy = gy + 82;
            var w = fr.w;
            for (var y = Math.max(0, Math.floor(cy - 64)); y < Math.min(fr.h, Math.ceil(cy + 64)); y++) {
                var dy = y - cy;
                var row = y * w;
                for (var x = Math.max(0, Math.floor(cx - 102)); x < Math.min(w, Math.ceil(cx + 102)); x++) {
                    if (fr.state[row + x] !== 1) continue;
                    var dx = x - cx;
                    var u = dx * ca + dy * sa;
                    var v = -dx * sa + dy * ca;
                    if (Math.abs(v) < 26 && Math.abs(u - scanPos) < 13) {
                        if (bayerOn(x, y, 0.92 - Math.abs(u - scanPos) / 16)) {
                            fr.state[row + x] = 2;
                        }
                    }
                }
            }

            // Crisp animated pneumatic slipstream dashes trailing behind capsule
            for (var s = 0; s < 5; s++) {
                var off = ((t * 64 + s * 22) % 90);
                var sx0 = gx + 20 + ca * (-off - 4);
                var sy0 = gy + 124 + sa * (-off - 4) + (s - 2) * 10;
                drawLineState(fr, sx0, sy0, sx0 + ca * 9, sy0 + sa * 9, s % 2 === 0 ? 2 : 1, 1.3);
            }

            flushFrame(fr, ctx, pal);
        };
    }

    /* Scene 3: duplex-conduit (380x220, native high-res Atkinson error-diffusion engraving) */
    function createAtkinsonBuf(w, h) {
        return {
            w: w,
            h: h,
            lum: new Float32Array(w * h),
            acc: new Uint8Array(w * h),
            img: null
        };
    }

    function ablend(b, x, y, v, isAcc) {
        var ix = x | 0, iy = y | 0;
        if (ix < 0 || iy < 0 || ix >= b.w || iy >= b.h) return;
        var idx = iy * b.w + ix;
        if (v > b.lum[idx]) {
            b.lum[idx] = v > 255 ? 255 : v;
            if (isAcc) b.acc[idx] = 1;
        } else if (isAcc && v > 90) {
            b.acc[idx] = 1;
        }
    }

    function arect(b, x0, y0, rw, rh, val, isAcc) {
        var sx = Math.max(0, Math.floor(x0)), sy = Math.max(0, Math.floor(y0));
        var ex = Math.min(b.w, Math.ceil(x0 + rw)), ey = Math.min(b.h, Math.ceil(y0 + rh));
        for (var y = sy; y < ey; y++) {
            for (var x = sx; x < ex; x++) {
                var v = typeof val === "function" ? val(x - x0, y - y0, rw, rh) : val;
                if (v > 0) ablend(b, x, y, v, isAcc);
            }
        }
    }

    function acircle(b, cx, cy, r, val, isAcc) {
        var sx = Math.max(0, Math.floor(cx - r)), sy = Math.max(0, Math.floor(cy - r));
        var ex = Math.min(b.w - 1, Math.ceil(cx + r)), ey = Math.min(b.h - 1, Math.ceil(cy + r));
        var r2 = r * r;
        for (var y = sy; y <= ey; y++) {
            var dy = y - cy;
            for (var x = sx; x <= ex; x++) {
                var dx = x - cx;
                var d2 = dx * dx + dy * dy;
                if (d2 <= r2) {
                    var v = typeof val === "function" ? val(dx, dy, Math.sqrt(d2), r) : val;
                    if (v > 0) ablend(b, x, y, v, isAcc);
                }
            }
        }
    }

    function aline(b, x0, y0, x1, y1, val, thick, isAcc) {
        var dx = x1 - x0, dy = y1 - y0;
        var steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
        var r = (thick || 1) * 0.5;
        for (var i = 0; i <= steps; i++) {
            var px = x0 + (dx * i) / steps;
            var py = y0 + (dy * i) / steps;
            if (r <= 0.7) ablend(b, px, py, val, isAcc);
            else acircle(b, px, py, r, val, isAcc);
        }
    }

    function aring(b, cx, cy, r, thick, val, isAcc) {
        var segs = Math.max(36, Math.floor(r * 4));
        for (var i = 0; i < segs; i++) {
            var a0 = (i / segs) * Math.PI * 2;
            var a1 = ((i + 1) / segs) * Math.PI * 2;
            aline(b, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, val, thick, isAcc);
        }
    }

    function agear(b, cx, cy, r, teeth, rot, val, isAcc) {
        aring(b, cx, cy, r, 3.0, val, isAcc);
        aring(b, cx, cy, r * 0.62, 1.4, val * 0.72, isAcc);
        acircle(b, cx, cy, r * 0.34, function (dx, dy, d, rr) {
            return val * (0.95 - (d / rr) * 0.35);
        }, isAcc);
        for (var i = 0; i < teeth; i++) {
            var a = rot + (i / teeth) * Math.PI * 2;
            var x0 = cx + Math.cos(a) * (r - 1);
            var y0 = cy + Math.sin(a) * (r - 1);
            var x1 = cx + Math.cos(a) * (r + 5.2);
            var y1 = cy + Math.sin(a) * (r + 5.2);
            aline(b, x0, y0, x1, y1, val, 3.2, isAcc);
            if (i % 2 === 0) {
                aline(b, cx + Math.cos(a) * (r * 0.34), cy + Math.sin(a) * (r * 0.34), x0, y0, val * 0.78, 1.6, isAcc);
            }
        }
        // Clear center bore
        var rBore = r * 0.14;
        for (var y = Math.floor(cy - rBore); y <= Math.ceil(cy + rBore); y++) {
            for (var x = Math.floor(cx - rBore); x <= Math.ceil(cx + rBore); x++) {
                if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= rBore * rBore) {
                    b.lum[y * b.w + x] = 0;
                    b.acc[y * b.w + x] = 0;
                }
            }
        }
    }

    function ditherFlush(b, ctx, pal) {
        var w = b.w, h = b.h;
        if (!b.img) b.img = ctx.createImageData(w, h);
        var data = b.img.data, lum = b.lum, acc = b.acc;
        for (var y = 0; y < h; y++) {
            var row = y * w;
            for (var x = 0; x < w; x++) {
                var idx = row + x;
                var old = lum[idx];
                var on = old >= 128 ? 255 : 0;
                var err = (old - on) * 0.125;
                if (x + 1 < w) lum[idx + 1] += err;
                if (x + 2 < w) lum[idx + 2] += err;
                if (y + 1 < h) {
                    var r1 = idx + w;
                    if (x > 0) lum[r1 - 1] += err;
                    lum[r1] += err;
                    if (x + 1 < w) lum[r1 + 1] += err;
                }
                if (y + 2 < h) lum[idx + w * 2] += err;
                var p = idx * 4;
                if (on === 255) {
                    var c = acc[idx] ? pal.accent : pal.ink;
                    data[p] = c[0];
                    data[p + 1] = c[1];
                    data[p + 2] = c[2];
                    data[p + 3] = 255;
                } else {
                    data[p] = 0;
                    data[p + 1] = 0;
                    data[p + 2] = 0;
                    data[p + 3] = 0;
                }
            }
        }
        ctx.putImageData(b.img, 0, 0);
    }

    function makeDuplexRenderer(w, h) {
        var buf = createAtkinsonBuf(w, h);
        return function (_fr, ctx, t, pal) {
            buf.lum.fill(0);
            buf.acc.fill(0);
            var yTop = 66;
            var yBot = 148;

            // Cast-iron end union flanges + beveled ribs
            arect(buf, 14, 42, 18, 130, function (lx, ly, rw, rh) {
                var ny = Math.abs((ly / rh) * 2 - 1);
                return 225 - (lx / rw) * 95 - ny * 45;
            });
            arect(buf, 348, 42, 18, 130, function (lx, ly, rw, rh) {
                var ny = Math.abs((ly / rh) * 2 - 1);
                return 215 - (1 - lx / rw) * 95 - ny * 45;
            });
            for (var bIdx = 0; bIdx < 3; bIdx++) {
                acircle(buf, 12, 56 + bIdx * 51, 5.0, function (dx, dy, d, r) { return 245 - (d / r) * 90; });
                acircle(buf, 368, 56 + bIdx * 51, 5.0, function (dx, dy, d, r) { return 235 - (d / r) * 90; });
            }

            // Knurled union collars flanking the two cutaway glass barrels
            [86, 286].forEach(function (cx) {
                arect(buf, cx, yTop - 21, 12, 42, function (lx, ly, rw, rh) {
                    var ridge = (Math.floor(ly / 4) % 2 === 0) ? 28 : -18;
                    var ny = Math.abs((ly / rh) * 2 - 1);
                    return 215 - ny * 95 + ridge;
                });
                arect(buf, cx, yBot - 21, 12, 42, function (lx, ly, rw, rh) {
                    var ridge = (Math.floor(ly / 4) % 2 === 0) ? 28 : -18;
                    var ny = Math.abs((ly / rh) * 2 - 1);
                    return 215 - ny * 95 + ridge;
                });
            });

            // Horizontal sight-glass tube walls (top SSE + bottom WS)
            arect(buf, 98, yTop - 16, 188, 5, function (_lx, ly, _rw, rh) { return 240 - (ly / rh) * 110; });
            arect(buf, 98, yTop + 11, 188, 5, function (_lx, ly, _rw, rh) { return 185 - (ly / rh) * 90; });
            arect(buf, 98, yBot - 16, 188, 5, function (_lx, ly, _rw, rh) { return 235 - (ly / rh) * 100; });
            arect(buf, 98, yBot + 11, 188, 5, function (_lx, ly, _rw, rh) { return 180 - (ly / rh) * 85; });

            // Subtle glass highlight streak & tick marks
            for (var tx = 114; tx < 276; tx += 18) {
                aline(buf, tx, yTop - 11, tx, yTop - 7, 130, 1.0);
                aline(buf, tx, yBot - 11, tx, yBot - 7, 130, 1.0);
            }

            // Shaded SSE capsules flowing left -> right
            for (var i = 0; i < 4; i++) {
                var px = 104 + ((t * 58 + i * 48) % 162);
                arect(buf, px, yTop - 7, 22, 14, function (lx, ly, rw, rh) {
                    var ny = (ly / rh) * 2 - 1;
                    return 245 - ny * ny * 165;
                }, false);
                acircle(buf, px + 22, yTop, 7, function (dx, dy) { return dx >= 0 ? 235 - Math.abs(dy) * 18 : 0; }, false);
                acircle(buf, px, yTop, 7, function (dx, dy) { return dx <= 0 ? 225 - Math.abs(dy) * 18 : 0; }, false);
            }

            // Bidirectional WS frames flowing both ways
            for (var j = 0; j < 3; j++) {
                var fx = 106 + ((t * 68 + j * 60) % 156);
                arect(buf, fx, yBot - 9, 20, 7, function (lx, ly, rw, rh) {
                    return 248 - Math.abs((ly / rh) * 2 - 1) * 90;
                }, true);
                var bx = 262 - ((t * 62 + j * 56) % 156);
                arect(buf, bx, yBot + 2, 20, 7, function (lx, ly, rw, rh) {
                    return 242 - Math.abs((ly / rh) * 2 - 1) * 90;
                }, false);
            }

            // Four 12-tooth spoked relay gears smoothly rotating at the union ports
            agear(buf, 58, yTop, 20, 12, t * 1.35, 228, false);
            agear(buf, 322, yTop, 20, 12, -t * 1.35, 228, false);
            agear(buf, 58, yBot, 20, 12, -t * 1.65, 236, true);
            agear(buf, 322, yBot, 20, 12, t * 1.65, 236, true);

            // Center vertical structural tie bar
            arect(buf, 188, yTop + 16, 8, yBot - yTop - 32, function (lx) { return 210 - lx * 16; });
            ditherFlush(buf, ctx, pal);
        };
    }

    /* Scene 4: band-3-traces (440x510, engraving 403x491 at ox=18, oy=10) */
    function makeChronoRenderer(mask) {
        var ox = 18, oy = 10;
        var cx = ox + 201, cy = oy + 289;
        var subCx = ox + 201, subCy = oy + 362;
        return function (fr, ctx, t, pal) {
            clearFrame(fr);
            blitMask(fr, mask, ox, oy, 0, 0, mask.w, mask.h, 1);
            flushFrame(fr, ctx, pal);

            // Crisp vector-sharp crimson split-second chronograph needle
            ctx.save();
            var subA = Math.floor(t * 2) * (Math.PI / 15) - Math.PI / 2;
            ctx.strokeStyle = pal.accentCss;
            ctx.lineWidth = 2.0;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(subCx, subCy);
            ctx.lineTo(subCx + Math.cos(subA) * 26, subCy + Math.sin(subA) * 26);
            ctx.stroke();

            var mainA = t * 1.05 - Math.PI / 2;
            ctx.strokeStyle = pal.accentCss;
            ctx.lineWidth = 3.2;
            ctx.beginPath();
            ctx.moveTo(cx - Math.cos(mainA) * 26, cy - Math.sin(mainA) * 26);
            ctx.lineTo(cx + Math.cos(mainA) * 124, cy + Math.sin(mainA) * 124);
            ctx.stroke();

            // Center jewel cap
            ctx.fillStyle = pal.accentCss;
            ctx.beginPath();
            ctx.arc(cx, cy, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = pal.groundCss;
            ctx.beginPath();
            ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        };
    }

    /* Scene 5: band-4-core (460x490, engraving 415x478 at ox=22, oy=6) */
    function makeCoreRenderer(mask) {
        var ox = 22, oy = 6;
        var baseMask = { w: mask.w, h: mask.h, mask: new Uint8Array(mask.mask) };
        var icoX0 = 122, icoY0 = 176, icoW = 132, icoH = 114;
        // Extract real engraved icosahedron sprite & clear from bell jar interior
        for (var y = icoY0; y < icoY0 + icoH; y++) {
            for (var x = icoX0; x < icoX0 + icoW; x++) {
                baseMask.mask[y * mask.w + x] = 0;
            }
        }
        return function (fr, ctx, t, pal) {
            clearFrame(fr);
            blitMask(fr, baseMask, ox, oy, 0, 0, mask.w, mask.h, 1);

            var bobY = Math.sin(t * 1.65) * 8.0;
            var bobX = Math.sin(t * 0.85) * 1.8;

            // Back half of rotating crimson capability orbital ring
            var ringCx = ox + 188, ringCy = oy + 236 + bobY * 0.45;
            for (var i = 0; i < 42; i++) {
                var a = t * 1.1 + (i / 42) * Math.PI * 2;
                if (Math.sin(a) >= 0) continue;
                var rx = ringCx + Math.cos(a) * 78;
                var ry = ringCy + Math.sin(a) * 24;
                if (i % 2 === 0) drawStippleDisc(fr, rx, ry, 1.8, 2, 0.9);
            }

            // Blit the real engraved icosahedron gently levitating
            blitMask(fr, mask, ox + bobX, oy + bobY, icoX0, icoY0, icoW, icoH, 1);

            // Front half of rotating crimson capability orbital ring
            for (var j = 0; j < 42; j++) {
                var a2 = t * 1.1 + (j / 42) * Math.PI * 2;
                if (Math.sin(a2) < 0) continue;
                var fx = ringCx + Math.cos(a2) * 78;
                var fy = ringCy + Math.sin(a2) * 24;
                if (j % 2 === 0) drawStippleDisc(fr, fx, fy, 2.1, 2, 0.95);
            }

            // Subtle rising vacuum dust motes inside the bell jar
            for (var m = 0; m < 4; m++) {
                var life = (t * 0.35 + m * 0.25) % 1;
                var mx = ox + 148 + m * 28 + Math.sin(t * 2 + m) * 6;
                var my = oy + 292 - life * 116;
                drawStippleDisc(fr, mx, my, 1.5, m % 2 === 0 ? 2 : 1, 0.85 * (1 - life));
            }

            flushFrame(fr, ctx, pal);
        };
    }

    /* Scene 6: band-5-cli (440x260, engraving 385x218 at ox=27, oy=21) */
    function makeCliRenderer(mask) {
        var ox = 27, oy = 21;
        var dialCx = ox + 189, dialCy = oy + 52;
        return function (fr, ctx, t, pal) {
            clearFrame(fr);
            blitMask(fr, mask, ox, oy, 0, 0, mask.w, mask.h, 1);

            // Pulsing crimson optical read-head scan bar across reader throat
            var scanX = ox + 158 + ((t * 50) % 58);
            drawStippleRect(fr, scanX, oy + 92, 6, 18, 2, function () { return 0.92; });

            // Stepping crimson data punches flowing along left incoming & right outgoing tape
            for (var col = 0; col < 5; col++) {
                var lt = (t * 26 + col * 15) % 72;
                var lx = ox + 52 + lt;
                var ly = oy + 92 + (col % 3) * 8 - lt * 0.08;
                drawStippleDisc(fr, lx, ly, 2.2, 2, 0.92);

                var rt = (t * 26 + col * 15) % 72;
                var rx = ox + 252 + rt;
                var ry = oy + 114 + (col % 3) * 8 + rt * 0.16;
                drawStippleDisc(fr, rx, ry, 2.2, 2, 0.92);
            }

            flushFrame(fr, ctx, pal);

            // Crisp oscillating crimson meter needle inside top circular dial
            var needleA = -Math.PI * 0.8 + (Math.sin(t * 2.1) * 0.45 + 0.5) * Math.PI * 0.6;
            ctx.save();
            ctx.strokeStyle = pal.accentCss;
            ctx.lineWidth = 2.4;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(dialCx, dialCy);
            ctx.lineTo(dialCx + Math.cos(needleA) * 20, dialCy + Math.sin(needleA) * 20);
            ctx.stroke();
            ctx.fillStyle = pal.accentCss;
            ctx.beginPath();
            ctx.arc(dialCx, dialCy, 3.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        };
    }

    var FACTORIES = {
        "band-1-lanes": makeLanesRenderer,
        "band-2-query": makeQueryRenderer,
        "band-3-traces": makeChronoRenderer,
        "band-4-core": makeCoreRenderer,
        "band-5-cli": makeCliRenderer
    };

    function stopAll() {
        while (activeControllers.length) {
            activeControllers.pop().stop();
        }
    }

    function startScene(canvas, name, renderFn) {
        var ctx = canvas.getContext("2d");
        if (!ctx) return;
        var stage = canvas.parentElement;
        var fr = createFrame(canvas.width, canvas.height);
        var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        var visible = true;
        var stopped = false;
        var rafId = 0;
        var lastTs = 0;
        var startTs = performance.now();

        function draw(now) {
            renderFn(fr, ctx, (now - startTs) * 0.001, getPalette());
        }

        function tick(now) {
            if (stopped || reduced) return;
            if (visible && now - lastTs >= FPS_INTERVAL) {
                lastTs = now;
                draw(now);
            }
            rafId = requestAnimationFrame(tick);
        }

        var obs = null;
        if ("IntersectionObserver" in window) {
            obs = new IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
            }, { threshold: 0.01 });
            obs.observe(canvas);
        }

        draw(startTs);
        if (stage && (!reduced || name === "duplex-conduit")) {
            stage.classList.add("is-animated");
        }
        if (!reduced) {
            rafId = requestAnimationFrame(tick);
        }

        activeControllers.push({
            repaint: function () { draw(performance.now()); },
            stop: function () {
                stopped = true;
                if (rafId) cancelAnimationFrame(rafId);
                if (obs) obs.disconnect();
            }
        });
    }

    function initCanvas(canvas) {
        var name = canvas.getAttribute("data-dither-scene");
        if (name === "duplex-conduit") {
            startScene(canvas, name, makeDuplexRenderer(canvas.width, canvas.height));
            return;
        }
        var factory = FACTORIES[name];
        if (!factory) return;
        var stage = canvas.parentElement;
        var imgEl = stage ? stage.querySelector("img.fig-img.only-dark") : null;
        var src = imgEl ? imgEl.getAttribute("src") : "";
        loadEngravingMask(src, function (mask) {
            if (!mask) return;
            startScene(canvas, name, factory(mask));
        });
    }

    function mount(root) {
        var list = (root || document).querySelectorAll("canvas[data-dither-scene]");
        for (var i = 0; i < list.length; i++) {
            initCanvas(list[i]);
        }
    }

    function boot() {
        stopAll();
        mount(document);
        var themeObserver = new MutationObserver(function () {
            for (var i = 0; i < activeControllers.length; i++) {
                activeControllers[i].repaint();
            }
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        document.body.addEventListener("htmx:afterSwap", function (ev) {
            if (ev.target && ev.target.querySelectorAll("canvas[data-dither-scene]").length > 0) {
                mount(ev.target);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
