/* Vein — Live 1-Bit Atkinson-Dithered Mechanical Illustrations
 * Real-time procedural luminance + crimson accent buffers dithered at ~24 FPS
 * on <canvas class="fig-canvas" data-dither-scene="...">.
 * Matches Obsidian Ink (dark) & Archival Paper (light) palettes.
 */
(function () {
    "use strict";

    var FPS_INTERVAL = 1000 / 24;
    var activeControllers = [];

    function getPalette() {
        var isLight = document.documentElement.dataset.theme === "light";
        if (isLight) {
            return {
                bg: [245, 243, 238, 0],
                ink: [17, 17, 17, 255],
                accent: [200, 25, 50, 255],
                lightBg: true
            };
        }
        return {
            bg: [10, 10, 10, 0],
            ink: [237, 235, 231, 255],
            accent: [220, 31, 58, 255],
            lightBg: false
        };
    }

    function createBuffer(w, h) {
        return {
            w: w,
            h: h,
            lum: new Float32Array(w * h),
            acc: new Uint8Array(w * h),
            img: null
        };
    }

    function clearBuf(buf) {
        buf.lum.fill(0);
        buf.acc.fill(0);
    }

    function blendPx(buf, x, y, v, isAcc) {
        var ix = x | 0;
        var iy = y | 0;
        if (ix < 0 || iy < 0 || ix >= buf.w || iy >= buf.h) return;
        var idx = iy * buf.w + ix;
        if (v > buf.lum[idx]) {
            buf.lum[idx] = v > 255 ? 255 : v;
            if (isAcc) buf.acc[idx] = 1;
        } else if (isAcc && v > 80) {
            buf.acc[idx] = 1;
        }
    }

    function fillRect(buf, x0, y0, rw, rh, val, isAcc) {
        var sx = Math.max(0, Math.floor(x0));
        var sy = Math.max(0, Math.floor(y0));
        var ex = Math.min(buf.w, Math.ceil(x0 + rw));
        var ey = Math.min(buf.h, Math.ceil(y0 + rh));
        for (var y = sy; y < ey; y++) {
            for (var x = sx; x < ex; x++) {
                var v = typeof val === "function" ? val(x - x0, y - y0, rw, rh) : val;
                if (v > 0) blendPx(buf, x, y, v, isAcc);
            }
        }
    }

    function drawLine(buf, x0, y0, x1, y1, val, thick, isAcc) {
        var dx = x1 - x0;
        var dy = y1 - y0;
        var steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
        var r = (thick || 1) * 0.5;
        for (var i = 0; i <= steps; i++) {
            var px = x0 + (dx * i) / steps;
            var py = y0 + (dy * i) / steps;
            if (r <= 0.7) {
                blendPx(buf, px, py, val, isAcc);
            } else {
                fillCircle(buf, px, py, r, val, isAcc);
            }
        }
    }

    function fillCircle(buf, cx, cy, r, val, isAcc) {
        var sx = Math.max(0, Math.floor(cx - r));
        var sy = Math.max(0, Math.floor(cy - r));
        var ex = Math.min(buf.w - 1, Math.ceil(cx + r));
        var ey = Math.min(buf.h - 1, Math.ceil(cy + r));
        var r2 = r * r;
        for (var y = sy; y <= ey; y++) {
            var dy = y - cy;
            for (var x = sx; x <= ex; x++) {
                var dx = x - cx;
                var d2 = dx * dx + dy * dy;
                if (d2 <= r2) {
                    var v = typeof val === "function" ? val(dx, dy, Math.sqrt(d2), r) : val;
                    blendPx(buf, x, y, v, isAcc);
                }
            }
        }
    }

    function strokeCircle(buf, cx, cy, r, thick, val, isAcc) {
        var segs = Math.max(24, Math.floor(r * 4));
        for (var i = 0; i < segs; i++) {
            var a0 = (i / segs) * Math.PI * 2;
            var a1 = ((i + 1) / segs) * Math.PI * 2;
            drawLine(
                buf,
                cx + Math.cos(a0) * r,
                cy + Math.sin(a0) * r,
                cx + Math.cos(a1) * r,
                cy + Math.sin(a1) * r,
                val,
                thick,
                isAcc
            );
        }
    }

    function drawEllipse(buf, cx, cy, rx, ry, thick, val, isAcc) {
        var segs = Math.max(32, Math.floor(Math.max(rx, ry) * 4));
        for (var i = 0; i < segs; i++) {
            var a0 = (i / segs) * Math.PI * 2;
            var a1 = ((i + 1) / segs) * Math.PI * 2;
            drawLine(
                buf,
                cx + Math.cos(a0) * rx,
                cy + Math.sin(a0) * ry,
                cx + Math.cos(a1) * rx,
                cy + Math.sin(a1) * ry,
                val,
                thick,
                isAcc
            );
        }
    }

    function drawGear(buf, cx, cy, r, teeth, rot, val, isAcc) {
        strokeCircle(buf, cx, cy, r, 2.2, val, isAcc);
        strokeCircle(buf, cx, cy, r * 0.4, 1.4, val * 0.85, isAcc);
        for (var i = 0; i < teeth; i++) {
            var a = rot + (i / teeth) * Math.PI * 2;
            var x0 = cx + Math.cos(a) * (r - 1);
            var y0 = cy + Math.sin(a) * (r - 1);
            var x1 = cx + Math.cos(a) * (r + 3.2);
            var y1 = cy + Math.sin(a) * (r + 3.2);
            drawLine(buf, x0, y0, x1, y1, val, 2.2, isAcc);
            if (i % 2 === 0) {
                drawLine(buf, cx + Math.cos(a) * (r * 0.38), cy + Math.sin(a) * (r * 0.38), x0, y0, val * 0.78, 1.2, isAcc);
            }
        }
        fillCircle(buf, cx, cy, 2.2, 0, false);
    }

    function fillTriangle(buf, p0, p1, p2, val, isAcc) {
        var minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
        var maxX = Math.min(buf.w - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
        var minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
        var maxY = Math.min(buf.h - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
        var area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
        if (Math.abs(area) < 0.01) return;
        for (var y = minY; y <= maxY; y++) {
            for (var x = minX; x <= maxX; x++) {
                var w0 = ((p1[0] - x) * (p2[1] - y) - (p2[0] - x) * (p1[1] - y)) / area;
                var w1 = ((p2[0] - x) * (p0[1] - y) - (p0[0] - x) * (p2[1] - y)) / area;
                var w2 = 1 - w0 - w1;
                if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
                    blendPx(buf, x, y, val, isAcc);
                }
            }
        }
    }

    /* Atkinson 1-bit error diffusion into RGBA ImageData */
    function ditherToCanvas(buf, ctx, pal) {
        var w = buf.w;
        var h = buf.h;
        if (!buf.img) buf.img = ctx.createImageData(w, h);
        var data = buf.img.data;
        var lum = buf.lum;
        var acc = buf.acc;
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
                    data[p + 3] = c[3];
                } else {
                    data[p] = pal.bg[0];
                    data[p + 1] = pal.bg[1];
                    data[p + 2] = pal.bg[2];
                    data[p + 3] = 0;
                }
            }
        }
        ctx.putImageData(buf.img, 0, 0);
    }

    /* Scene 1: Hydraulic Manifold (rotating handwheel, flowing channels, dripping spout) */
    function renderLanes(buf, t) {
        clearBuf(buf);
        // Left vertical flange
        fillRect(buf, 22, 34, 18, 96, function (lx, ly, rw) {
            return 225 - (lx / rw) * 115 + (ly < 4 ? 25 : 0);
        });
        fillRect(buf, 25, 42, 8, 78, 45);
        for (var b = 0; b < 3; b++) {
            fillCircle(buf, 20, 48 + b * 34, 3.2, 230);
        }
        // Right dual output flanges
        fillRect(buf, 162, 36, 12, 38, function (lx, ly, rw, rh) {
            var ny = (ly / rh) * 2 - 1;
            return 235 - Math.abs(ny) * 135;
        });
        fillRect(buf, 162, 78, 12, 42, function (lx, ly, rw, rh) {
            var ny = (ly / rh) * 2 - 1;
            return 235 - Math.abs(ny) * 135;
        });
        // Top Inline channel cutaway
        fillRect(buf, 40, 46, 122, 4, 220);
        fillRect(buf, 40, 66, 122, 4, 165);
        // Animated Inline flow pulses
        for (var p = 0; p < 5; p++) {
            var px = 42 + ((t * 48 + p * 26) % 118);
            fillRect(buf, px, 52, 13, 12, function (lx, ly, rw, rh) {
                var ny = Math.abs((ly / rh) * 2 - 1);
                return 220 - ny * 120;
            });
        }
        // Bottom .Worker channel cutaway
        fillRect(buf, 40, 82, 122, 5, 225);
        fillRect(buf, 40, 108, 122, 5, 165);
        // Animated crimson Worker packets
        for (var q = 0; q < 4; q++) {
            var qx = 42 + ((t * 36 + q * 31) % 114);
            fillRect(buf, qx, 89, 16, 16, function (lx, ly, rw, rh) {
                var ny = Math.abs((ly / rh) * 2 - 1);
                return 240 - ny * 90;
            }, true);
        }
        // Center valve stem (subtly pulsing)
        var stemShift = Math.sin(t * 2.2) * 2.2;
        fillRect(buf, 90, 32 + stemShift, 10, 56, function (lx) {
            return 230 - lx * 14;
        });
        fillRect(buf, 83, 62 + stemShift, 24, 12, function (lx, ly, rw, rh) {
            return 235 - (ly / rh) * 120;
        });
        // Rotating 3D perspective valve handwheel on top
        var wy = 19 + stemShift;
        drawEllipse(buf, 95, wy, 26, 9, 2.5, 240);
        drawEllipse(buf, 95, wy + 2, 26, 9, 1.3, 135);
        for (var s = 0; s < 5; s++) {
            var a = t * 1.45 + (s / 5) * Math.PI * 2;
            drawLine(buf, 95, wy, 95 + Math.cos(a) * 24, wy + Math.sin(a) * 8, 220, 1.6);
        }
        fillCircle(buf, 95, wy, 3.8, 245);
        // Angled OffloadGate relief spout at bottom
        var sx0 = 132;
        var sy0 = 113;
        drawLine(buf, sx0, sy0, sx0 - 14, sy0 + 26, 225, 4.2);
        drawLine(buf, sx0 + 10, sy0 + 3, sx0 - 4, sy0 + 29, 175, 3.2);
        for (var r = 0; r < 4; r++) {
            var ry = r * 6;
            drawLine(buf, sx0 - 3 - r * 3, sy0 + 5 + ry, sx0 + 9 - r * 3, sy0 + 8 + ry, 235, 1.6);
        }
        // Dripping OffloadGate droplets falling
        for (var d = 0; d < 6; d++) {
            var life = (t * 0.95 + d * 0.17) % 1;
            var dx = 120 - life * 16 + Math.sin(d * 2.1) * 5;
            var dy = 141 + life * life * 22;
            if (dy < buf.h - 2) {
                fillCircle(buf, dx, dy, 1.8 - life * 0.6, 245, d % 2 === 0);
            }
        }
    }

    /* Scene 2: Pneumatic Capsule (sliding shaded capsule inside cutaway tube) */
    function renderQuery(buf, t) {
        clearBuf(buf);
        // Outer ribbed tube
        fillRect(buf, 18, 30, 174, 4, 215);
        fillRect(buf, 18, 76, 174, 4, 155);
        for (var rx = 24; rx <= 184; rx += 16) {
            fillRect(buf, rx, 26, 3, 5, 195);
            fillRect(buf, rx, 79, 3, 5, 145);
        }
        // End caps
        drawEllipse(buf, 20, 55, 7, 25, 2.2, 220);
        drawEllipse(buf, 190, 55, 7, 25, 2.2, 190);
        // Streaming dashed center flow
        for (var fx = 28; fx < 182; fx += 14) {
            var sx = 28 + ((fx + t * 52) % 154);
            drawLine(buf, sx, 55, sx + 6, 55, 130, 1.0);
        }
        // Sliding shaded cylindrical capsule
        var pos = 68 + Math.sin(t * 1.45) * 42;
        fillRect(buf, pos - 24, 39, 48, 32, function (lx, ly, rw, rh) {
            var ny = (ly / rh) * 2 - 1;
            var band = Math.abs(Math.sin(((lx + t * 18) / 14))) > 0.85 ? 40 : 0;
            return Math.max(40, 240 - ny * ny * 185 + band);
        });
        fillCircle(buf, pos - 24, 55, 16, function (dx, dy) {
            return dx <= 0 ? 225 - Math.abs(dy) * 7 : 0;
        });
        fillCircle(buf, pos + 24, 55, 16, function (dx, dy) {
            return dx >= 0 ? 235 - Math.abs(dy) * 6 : 0;
        });
        // Crimson pressure seal band on capsule
        fillRect(buf, pos - 4, 39, 8, 32, function (lx, ly, rw, rh) {
            var ny = (ly / rh) * 2 - 1;
            return 250 - ny * ny * 100;
        }, true);
        // Trailing wake puffs
        var dir = Math.cos(t * 1.45) >= 0 ? -1 : 1;
        for (var w = 0; w < 3; w++) {
            var wx = pos + dir * (34 + w * 11);
            var wr = 3 + ((t * 5 + w) % 3);
            strokeCircle(buf, wx, 55 + Math.sin(t * 4 + w) * 4, wr, 1.1, 185 - w * 40, w === 0);
        }
    }

    /* Scene 3: Duplex Conduit (spinning relay gears + SSE & bidirectional WS frames) */
    function renderDuplex(buf, t) {
        clearBuf(buf);
        // Left & right sprocket gears
        drawGear(buf, 28, 34, 12, 8, t * 1.8, 225, false);
        drawGear(buf, 172, 34, 12, 8, -t * 1.8, 225, false);
        drawGear(buf, 28, 76, 12, 8, -t * 2.2, 235, true);
        drawGear(buf, 172, 76, 12, 8, t * 2.2, 235, true);
        // Top SSE rails (left -> right)
        fillRect(buf, 40, 26, 120, 2, 195);
        fillRect(buf, 40, 40, 120, 2, 155);
        for (var i = 0; i < 4; i++) {
            var px = 42 + ((t * 44 + i * 31) % 112);
            fillRect(buf, px, 29, 10, 10, 240, false);
        }
        // Bottom WS bidirectional rails
        fillRect(buf, 40, 68, 120, 2, 220, true);
        fillRect(buf, 40, 82, 120, 2, 170, true);
        for (var j = 0; j < 3; j++) {
            var fx = 42 + ((t * 52 + j * 42) % 110);
            fillRect(buf, fx, 71, 9, 4, 245, true);
            var bx = 150 - ((t * 46 + j * 38) % 110);
            fillRect(buf, bx, 76, 9, 4, 245, false);
        }
    }

    /* Scene 4: Split-Second Chronograph (sweeping main hand + ticking sub-dial + balance wheel) */
    function renderChrono(buf, t) {
        clearBuf(buf);
        var cx = 90;
        var cy = 112;
        // Top winding crown & pushers
        fillRect(buf, cx - 9, 26, 18, 14, function (lx) {
            return 225 - Math.abs(lx - 9) * 14;
        });
        strokeCircle(buf, cx, 19, 14, 2.2, 220);
        fillRect(buf, 42, 42, 14, 10, 200);
        fillRect(buf, 124, 42, 14, 10, 200);
        // Shaded outer bezel
        fillCircle(buf, cx, cy, 62, function (dx, dy, d, r) {
            if (d < 50) return 0;
            var spec = 1 - Math.abs((dx + dy) / (r * 1.6));
            return 140 + spec * 115;
        });
        strokeCircle(buf, cx, cy, 50, 1.8, 225);
        // 12 radial dial tick marks
        for (var i = 0; i < 12; i++) {
            var a = (i / 12) * Math.PI * 2 - Math.PI / 2;
            var r0 = i % 3 === 0 ? 40 : 44;
            drawLine(
                buf,
                cx + Math.cos(a) * r0,
                cy + Math.sin(a) * r0,
                cx + Math.cos(a) * 48,
                cy + Math.sin(a) * 48,
                235,
                i % 3 === 0 ? 2.2 : 1.1
            );
        }
        // Oscillating inner balance wheel (bottom half)
        var osc = Math.sin(t * 7.5) * 0.9;
        strokeCircle(buf, cx, cy + 20, 13, 1.2, 170);
        drawLine(buf, cx - Math.cos(osc) * 12, cy + 20 - Math.sin(osc) * 12, cx + Math.cos(osc) * 12, cy + 20 + Math.sin(osc) * 12, 205, 1.1);
        // Sub-dial ticking hand (top)
        var subA = Math.floor(t * 2) * (Math.PI / 6) - Math.PI / 2;
        strokeCircle(buf, cx, cy - 22, 11, 1.1, 165);
        drawLine(buf, cx, cy - 22, cx + Math.cos(subA) * 9, cy - 22 + Math.sin(subA) * 9, 240, 1.4);
        // Smoothly sweeping crimson main second hand
        var handA = t * 1.2 - Math.PI / 2;
        drawLine(buf, cx - Math.cos(handA) * 10, cy - Math.sin(handA) * 10, cx + Math.cos(handA) * 43, cy + Math.sin(handA) * 43, 250, 2.4, true);
        fillCircle(buf, cx, cy, 4.2, 245, true);
    }

    /* Scene 5: Vacuum Bell Jar (3D rotating Lambert-shaded octahedron levitating inside dome) */
    function renderCore(buf, t) {
        clearBuf(buf);
        var cx = 92;
        // Machined base plate
        drawEllipse(buf, cx, 152, 62, 16, 2.8, 225);
        fillRect(buf, cx - 62, 152, 124, 14, function (lx, ly, rw, rh) {
            var nx = (lx / rw) * 2 - 1;
            return 220 - nx * nx * 120 - (ly / rh) * 60;
        });
        drawEllipse(buf, cx, 166, 62, 16, 2.0, 170);
        // Glass bell dome outline + subtle specular arc
        drawLine(buf, cx - 52, 148, cx - 52, 68, 200, 1.8);
        drawLine(buf, cx + 52, 148, cx + 52, 68, 175, 1.8);
        for (var i = 0; i < 28; i++) {
            var a0 = Math.PI + (i / 28) * Math.PI;
            var a1 = Math.PI + ((i + 1) / 28) * Math.PI;
            drawLine(buf, cx + Math.cos(a0) * 52, 68 + Math.sin(a0) * 52, cx + Math.cos(a1) * 52, 68 + Math.sin(a1) * 52, 215, 1.8);
        }
        // Specular glass highlight
        drawLine(buf, cx - 42, 128, cx - 42, 74, 210, 1.4);
        fillCircle(buf, cx, 14, 5, 225);
        // Rotating orbital halo
        drawEllipse(buf, cx, 92 + Math.sin(t * 1.9) * 5, 36, 10, 1.2, 210, true);
        // Real 3D rotating octahedron
        var bobY = 92 + Math.sin(t * 1.9) * 5;
        var ry = t * 1.15;
        var rx = 0.45 + Math.sin(t * 0.7) * 0.25;
        var verts = [
            [0, -28, 0],
            [0, 28, 0],
            [24, 0, 0],
            [-24, 0, 0],
            [0, 0, 24],
            [0, 0, -24]
        ];
        var rotV = verts.map(function (v) {
            var x = v[0] * Math.cos(ry) - v[2] * Math.sin(ry);
            var z = v[0] * Math.sin(ry) + v[2] * Math.cos(ry);
            var y = v[1] * Math.cos(rx) - z * Math.sin(rx);
            var z2 = v[1] * Math.sin(rx) + z * Math.cos(rx);
            return [cx + x, bobY + y, z2];
        });
        var faces = [
            [0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2],
            [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5]
        ];
        var sorted = faces.map(function (f) {
            var a = rotV[f[0]], b = rotV[f[1]], c = rotV[f[2]];
            var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            var w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            var nx = u[1] * w[2] - u[2] * w[1];
            var ny = u[2] * w[0] - u[0] * w[2];
            var nz = u[0] * w[1] - u[1] * w[0];
            var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            var dot = (nx * -0.45 + ny * -0.55 + nz * 0.7) / len;
            return { a: a, b: b, c: c, z: (a[2] + b[2] + c[2]) / 3, shade: Math.max(0, dot), nz: nz };
        }).sort(function (p, q) { return p.z - q.z; });
        sorted.forEach(function (fc) {
            if (fc.nz > 0) {
                fillTriangle(buf, fc.a, fc.b, fc.c, 95 + fc.shade * 155, false);
                drawLine(buf, fc.a[0], fc.a[1], fc.b[0], fc.b[1], 240, 1.0);
                drawLine(buf, fc.b[0], fc.b[1], fc.c[0], fc.c[1], 240, 1.0);
                drawLine(buf, fc.c[0], fc.c[1], fc.a[0], fc.a[1], 240, 1.0);
            }
        });
    }

    /* Scene 6: Punched-Tape Reader (spinning sprocket reels + scrolling punched tape + read beam) */
    function renderCli(buf, t) {
        clearBuf(buf);
        // Reader base chassis
        fillRect(buf, 34, 48, 142, 62, function (lx, ly, rw, rh) {
            return (ly < 3 || ly > rh - 4 || lx < 3 || lx > rw - 4) ? 215 : 35;
        });
        // Two spinning spoked reels
        drawGear(buf, 58, 76, 17, 6, t * 2.0, 225, false);
        drawGear(buf, 152, 76, 17, 6, t * 2.0, 225, false);
        // Continuously scrolling punched paper tape between reels
        fillRect(buf, 54, 58, 102, 28, function (lx, ly, rw, rh) {
            return (ly < 2 || ly > rh - 3) ? 235 : 195;
        });
        var scroll = (t * 28) % 10;
        for (var col = 0; col < 10; col++) {
            var px = 58 + col * 10 - scroll;
            if (px < 56 || px > 152) continue;
            var seed = (col + Math.floor((t * 28) / 10)) * 7;
            // Small center feed sprocket hole
            fillCircle(buf, px, 72, 1.1, 0, false);
            // Data punches
            if ((seed & 1) === 0) fillCircle(buf, px, 64, 2.0, 0, false);
            if (((seed >> 1) & 1) === 0) fillCircle(buf, px, 80, 2.0, 0, false);
        }
        // Optical read-head bridge & pulsing crimson beam
        fillRect(buf, 96, 36, 18, 60, function (lx, ly, rw) {
            return (lx < 2 || lx > rw - 3) ? 235 : 70;
        });
        var beamPulse = 190 + Math.sin(t * 7) * 60;
        drawLine(buf, 105, 42, 105, 92, beamPulse, 2.2, true);
        fillCircle(buf, 105, 72, 3.2 + Math.sin(t * 7) * 0.7, 250, true);
    }

    var SCENES = {
        "band-1-lanes": renderLanes,
        "band-2-query": renderQuery,
        "duplex-conduit": renderDuplex,
        "band-3-traces": renderChrono,
        "band-4-core": renderCore,
        "band-5-cli": renderCli
    };

    function stopAll() {
        while (activeControllers.length) {
            var ctrl = activeControllers.pop();
            ctrl.stop();
        }
    }

    function initCanvas(canvas) {
        var name = canvas.getAttribute("data-dither-scene");
        var renderFn = SCENES[name];
        if (!renderFn) return;
        var ctx = canvas.getContext("2d");
        if (!ctx) return;

        var buf = createBuffer(canvas.width, canvas.height);
        var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        var visible = true;
        var stopped = false;
        var rafId = 0;
        var lastTs = 0;
        var startTs = performance.now();

        function drawFrame(now) {
            var t = (now - startTs) * 0.001;
            renderFn(buf, t);
            ditherToCanvas(buf, ctx, getPalette());
        }

        function tick(now) {
            if (stopped || reduced) return;
            if (visible && now - lastTs >= FPS_INTERVAL) {
                lastTs = now;
                drawFrame(now);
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

        drawFrame(startTs);
        if (!reduced) {
            rafId = requestAnimationFrame(tick);
        }

        activeControllers.push({
            repaint: function () { drawFrame(performance.now()); },
            stop: function () {
                stopped = true;
                if (rafId) cancelAnimationFrame(rafId);
                if (obs) obs.disconnect();
            }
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
