// Original DriftKing vinyl sets. Keep these plain CarView patches so the garage and story cars
// can use the same palettes. Only the decal key and the three colours need to travel over the wire.
export const LIVERIES = Object.freeze({
    ember:   { decal: 'ember',   paint: '#ff5a12', rims: '#232634', neon: '#ff7a1a' },
    voltage: { decal: 'voltage', paint: '#1437bd', rims: '#dce4ff', neon: '#29e7ff' },
    steel:   { decal: 'steel',   paint: '#252732', rims: '#adb7c9', neon: '#ff4040' },
    tsuru:   { decal: 'tsuru',   paint: '#f9f4e9', rims: '#a17149', neon: '#ff4040' },
    koi:     { decal: 'koi',     paint: '#075551', rims: '#dcad5b', neon: '#3ef08a' },
    kasumi:  { decal: 'kasumi',  paint: '#48137e', rims: '#f8d7ff', neon: '#ff2e88' },
});

const WHITE = '#faffff';
const INK = '#0a0c19';
const GOLD = '#ffc758';
const ACCENTS = { ember: '#ff5914', voltage: '#51eaff', steel: '#fc233a', tsuru: '#e01e31', koi: GOLD, kasumi: '#ff499b' };

function fill(c, colour, d) {
    c.fillStyle = colour;
    c.fill(new Path2D(d));
}

function line(c, colour, width, d) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.stroke(new Path2D(d));
}

function gradient(c, from, to, colours) {
    const g = c.createLinearGradient(0, from, 0, to);
    colours.forEach((v, i) => g.addColorStop(i / (colours.length - 1), v));
    return g;
}

function disc(c, colour, x, y, radius) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fillStyle = colour;
    c.fill();
}

// Artwork follows the car nose to tail. Lettering and numbers always face the spectator.
function label(c, text, x, y, size, colour, reverse, maxWidth) {
    c.save();
    c.translate(x, y);
    if (reverse) c.scale(-1, 1);
    c.transform(1, 0, -0.14, 1, 0, 0);
    c.font = size > 19 ? size + 'px Anton, Impact, sans-serif' : '900 ' + size + 'px Inter, Arial, sans-serif';
    c.fillStyle = colour;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 0, 0, maxWidth);
    c.restore();
}

function chrome(c) {
    return gradient(c, 15, 154, ['#434d67', '#a8bed6', WHITE, '#657183', '#293143', '#f4fcff', '#8890a0']);
}

function ember(c) {
    // Layered aluminium folds, exposed black sill and fine fluorescent keylines.
    fill(c, INK, 'M-25 119L193 34 449 103 797 -4 624 79 1050 5 763 118 1050 101V186H-25Z');
    fill(c, chrome(c), 'M-12 103L154 40 400 103 723 20 558 89 977 23 594 132 430 140 166 62Z');
    fill(c, '#303744', 'M342 92L455 125 574 85 486 127 399 135Z M546 116L807 59 736 94Z');
    fill(c, '#ff6110', 'M126 41L464 103 782 1 556 103 904 49 511 137 593 93 465 119Z');
    line(c, WHITE, 3.2, 'M30 116L153 31 450 90 730 5 M485 138L976 37');
    line(c, '#ff8b16', 3, 'M65 136H425L189 73 M700 119L1030 76');
    for (let i = 0; i < 10; i++) {
        c.save();
        c.translate(i * 16, -i * 3);
        fill(c, '#272738', 'M717 111L738 82 749 80 728 109Z');
        c.restore();
    }
}

function voltage(c) {
    fill(c, gradient(c, 20, 171, ['#0f147800', '#041c7a', '#0b0b36', '#140b48']),
        'M-24 0Q306 48 510 21T1048 -4V187H-24Z');
    // A branching discharge. A few successively narrower strokes keep the luminous core sharp in the mipmaps.
    const bolts = [
        'M-12 137L76 96 41 93 203 38 339 68 309 54 478 86 580 48 562 71 731 23 694 42 890 14 850 37 1031 10',
        'M490 81L568 104 541 105 674 124 659 110 750 94 785 54 813 61 928 33',
        'M569 52L616 19 606 32 684 10 M770 33L720 79 731 60 678 85 683 72 621 92',
        'M172 51L291 110 305 88 372 143 M904 28L942 42 929 49 1030 82',
    ];
    for (const [width, tint] of [[37, '#1743ff88'], [19, '#198bff9a'], [9, '#1deaff'], [4.5, WHITE]]) {
        bolts.forEach((path, i) => line(c, tint, width * [1, 0.62, 0.4, 0.5][i], path));
    }
    fill(c, '#54ddff', 'M404 142L696 116 595 143 763 131 527 168H326Z');
    fill(c, '#2145ff', 'M329 143L578 126 486 144 682 133 573 163H320Z');
}

function steel(c) {
    // Swept, machined feathers with a hairline of red between the vanes.
    const silver = chrome(c);
    fill(c, INK, 'M4 123L163 49 402 119Q540 75 807 6L738 45 1008 14V188H4Z');
    fill(c, silver, 'M8 123L176 37 392 111 716 16 534 96 840 14 604 111 947 28 675 126 1040 61 838 146 386 156 185 60Z');
    fill(c, '#465469', 'M466 100L716 16 533 86Z M542 103L840 14 587 98Z M635 112L947 28 662 114Z');
    line(c, WHITE, 2.8, 'M126 35L388 111 716 14 M577 102L838 12 M642 110L939 29');
    line(c, '#fc233a', 5, 'M2 142L181 34 434 108 657 26 M493 141L920 71');
    line(c, INK, 7, 'M412 122L659 40 M485 131L751 53 M576 133L842 68');
    for (let i = 0; i < 7; i++) {
        c.save();
        c.translate(i * 20, 0);
        fill(c, i === 6 ? '#fc233a' : WHITE, 'M103 35L130 7 141 7 114 35Z');
        c.restore();
    }
}

function crane(c) {
    // Folded paper crane, facing left, over the vermilion sun.
    disc(c, '#df1121', 17, -3, 60);
    fill(c, INK, 'M-104 -5L-74 -23 -64 -18 -46 18 -12 24 99 -41 37 21 18 42 -35 40 -72 -11Z');
    fill(c, '#374861', 'M-63 25L-5 17 96 -53 39 15 -2 41Z');
    fill(c, '#ffffec', 'M-50 24L-62 -54 8 15 105 -46 40 23 -6 33Z');
    fill(c, '#b8c2c7', 'M-50 24L-62 -54 -9 29Z M-6 33L105 -46 40 23Z');
    fill(c, '#2b3348', 'M-50 24L-33 -42 8 16 -10 28Z');
    fill(c, '#ffdd91', 'M-32 -36L-7 24 -12 29Z M-96 -8L-76 -19 -79 -12Z');
}

function tsuru(c) {
    fill(c, '#9d9faa', 'M-8 85L96 55 178 79 307 58 420 110 720 30 807 68 915 18 1030 50V180H-8Z');
    fill(c, '#323c51', 'M0 130L127 58 264 86 316 66 501 150 759 45 790 79 939 20 1040 104V180H0Z');
    fill(c, INK, 'M10 155L240 90 415 110 611 130 861 49 934 82 1050 67V190H10Z');
    fill(c, '#ed2140', 'M69 94L350 114 741 68 644 106 902 45 609 161H69Z');
    line(c, '#d69d42', 4, 'M65 102Q439 126 792 29 M501 146Q774 133 923 33');
    for (let i = 0; i < 5; i++) line(c, '#ecd8ad', 2, 'M120 ' + (40 + 4 * i) + 'h' + (i % 2 ? 214 : 272));
    c.save();
    c.translate(545, 74);
    crane(c);
    c.restore();
}

function fish(c) {
    // A koi with overlapping scales, swept fins and a split tail.
    fill(c, '#ffa62b', 'M48 -14Q95 -56 129 -52Q106 -28 86 -14Q116 -13 128 8Q79 5 48 -5Z M-33 10Q-35 42 -11 54L14 17Z M-41 -22L-9 -54 30 -22Z');
    fill(c, gradient(c, -37, 36, ['#fff0ab', GOLD, '#fe6b1a', '#ffbc30', '#fff8c6']),
        'M-93 -6C-81 -45 -23 -52 63 -18Q91 -10 68 -5C-3 45 -68 43 -93 7Q-98 2 -93 -6Z');
    for (let row = -2; row <= 2; row++) {
        const n = 7 - Math.abs(row) * 2;
        for (let i = 0; i < n; i++) {
            c.beginPath();
            c.arc(-37 + i * 13 + Math.abs(row % 2) * 6, row * 10 - 5, 9.5, -0.95, 0.95);
            c.strokeStyle = '#9b3d1c';
            c.lineWidth = 2;
            c.stroke();
        }
    }
    fill(c, '#ff4725', 'M-86 -8Q-72 -31 -52 -28Q-53 -6 -68 -5Z M31 -19L54 -13 26 1Z');
    line(c, '#9b3d1c', 3, 'M-61 -30Q-30 4 -61 24 M67 -11Q98 -34 119 -45 M72 -8Q105 -6 118 1');
    disc(c, INK, -72, -8, 6);
    disc(c, WHITE, -74, -10, 2);
    line(c, GOLD, 2, 'M-92 0Q-129 -17 -125 -31 M-91 4Q-121 18 -116 32');
}

function koi(c) {
    fill(c, '#082936', 'M0 115Q231 3 490 99T1030 -11V180H0Z');
    for (let y = 52; y <= 172; y += 20) {
        for (let x = (y % 40) - 7; x < 1040; x += 40) {
            for (let r = 6; r <= 20; r += 7) {
                c.beginPath();
                c.arc(x, y, r, Math.PI, 2 * Math.PI);
                c.strokeStyle = '#21968e';
                c.lineWidth = 2;
                c.stroke();
            }
        }
    }
    const wave = 'M0 86Q195 5 384 90T718 64Q839 -4 1017 36';
    line(c, INK, 44, wave);
    line(c, '#007070', 33, wave);
    line(c, GOLD, 11, wave);
    line(c, WHITE, 4, wave);
    c.save();
    c.translate(550, 74);
    c.scale(0.91, 0.91);
    c.rotate(-0.15);
    fish(c);
    c.restore();
}

function blossom(c, x, y, r, colour) {
    c.save();
    c.translate(x, y);
    c.scale(r / 18, r / 18);
    c.fillStyle = colour;
    for (let i = 0; i < 5; i++) {
        c.rotate(2 * Math.PI / 5);
        c.fill(new Path2D('M0 1Q-13 -6 -4 -18L0 -14 4 -18Q13 -6 0 1Z'));
    }
    disc(c, '#ffcd79', 0, 0, 4);
    c.restore();
}

function dusk(c) {
    const sun = gradient(c, -62, 59, ['#ffe195', '#ff7782', '#ff2988']);
    disc(c, sun, 0, 0, 64);
    c.fillStyle = '#511061';
    for (let i = 0; i < 5; i++) c.fillRect(-62, -5 + i * 11, 124, 2 + i);
    fill(c, '#0f0b37', 'M-112 47L-53 24 -41 26 7 -8 19 -8 58 18 105 24 82 52 -53 67Z');
    fill(c, '#ffb0ca', 'M-21 11L7 -8H19L44 9 23 4 25 10 5 2 -2 8Z');
    line(c, '#57d8ff', 2.5, 'M-92 46L-40 29 11 -7');
}

function kasumi(c) {
    fill(c, gradient(c, 25, 170, ['#6929d4', '#d21a8f', '#3e1778', '#191035']),
        'M0 104Q155 -6 293 54T704 60Q869 -7 1040 27V180H0Z');
    c.save();
    c.translate(550, 76);
    dusk(c);
    c.restore();
    line(c, '#23d0ff', 5, 'M62 115Q181 -2 332 91T794 56');
    line(c, '#190d34', 14, 'M135 130Q311 83 389 148 M569 157Q670 69 932 48');
    for (let i = 0; i < 16; i++) {
        const x = i < 6 ? 150 + 33 * i : 432 + 32 * i;
        const y = (i < 6 ? 60 : 54) + Math.sin(i * 4.1) * 24;
        blossom(c, x, y, 7 + (i * 13 % 15), i % 3 ? '#ff4a99' : '#ffdeea');
    }
    blossom(c, 624, 107, 24, '#ff69af');
    blossom(c, 649, 87, 16, '#ffd0f8');
}

const ART = { ember, voltage, steel, tsuru, koi, kasumi };

// Hand-drawn 峠 ("mountain pass"). Keeping the strokes as paths avoids a system CJK font dependency.
function passMark(c, x, y, colour, reverse = false) {
    c.save();
    c.translate(x, y);
    c.transform(reverse ? -1 : 1, 0, reverse ? 0.1 : -0.1, 1, 0, 0);
    line(c, colour, 5, 'M-17 -9V12L-3 10V-9 M-10 -18V10 M10 -21V-1 M10 -13L19 -15 M0 -2L23 -4 M11 -3V21 M11 3L22 11');
    c.restore();
}

function stickers(c, decal, number, reverse) {
    const accent = ACCENTS[decal];
    const classic = decal === 'tsuru' || decal === 'koi' || decal === 'kasumi';
    // Narrow front-fender sponsor stack and a sill tape. The fictitious marks also appear on the bonnet.
    fill(c, INK, 'M316 67H366L360 112H310Z');
    label(c, 'KIRI', 339, 76, 15, WHITE, reverse, 36);
    label(c, 'DKX', 338, 90, 14, accent, reverse, 34);
    label(c, '77 / LAB', 336, 103, 10, WHITE, reverse, 42);
    fill(c, INK, 'M304 129H716L690 157H284Z');
    line(c, accent, 3.2, 'M301 129H715M297 154H699');
    for (const [i, brand] of ['KAIDO', 'DK WORKS', null, 'T-77', 'NAGI'].entries()) {
        const x = 363 + 68 * i;
        if (brand) label(c, brand, x, 142, i === 1 ? 10 : 13, WHITE, reverse, 56);
        else {
            for (let k = -1; k <= 1; k++) {
                c.save();
                c.translate(x + 11 * k, 142);
                fill(c, accent, 'M-8 7L0 -7H8L0 7Z');
                c.restore();
            }
        }
    }

    // A compact number panel on the front door. Include the number even on dark base colours.
    c.save();
    c.translate(405, 86);
    if (classic) {
        disc(c, INK, 0, 0, 37);
        disc(c, accent, 0, 0, 34);
        disc(c, INK, 0, 0, 31);
        label(c, String(number), 0, 1, 46, WHITE, reverse, 45);
    } else {
        fill(c, INK, 'M-32 -38H48L33 38H-46Z');
        fill(c, WHITE, 'M-30 -25H42L31 35H-42Z');
        fill(c, accent, 'M-30 -35H43L42 -25H-32Z');
        label(c, 'DRIFTKING', 6, -29, 9.5, INK, reverse, 63);
        label(c, String(number).padStart(2, '0'), 0, 7, 51, INK, reverse, 53);
    }
    c.restore();
    // On the rear quarter, clear of the arch.
    c.save();
    c.translate(829, 23);
    c.scale(0.78, 0.78);
    fill(c, INK, 'M-26 -24H32L24 25H-33Z');
    passMark(c, 0, 1, WHITE, reverse);
    c.restore();
}

function hood(c, decal) {
    const accent = ACCENTS[decal];
    if (decal === 'ember' || decal === 'steel') {
        fill(c, gradient(c, -150, 150, ['#333744', '#0d0e17', '#222534']), 'M-161 -148H161L128 147H-128Z');
        const silver = chrome(c);
        for (const side of [-1, 1]) {
            c.save();
            c.scale(side, 1);
            fill(c, silver, 'M151 -124L130 12 50 98 92 15 37 47Z M127 38L124 114 28 134Z');
            fill(c, '#181d2b', 'M149 -103L103 27 119 14 67 83 92 15 44 43Z');
            fill(c, accent, 'M147 -101L90 22 107 12 69 56 94 13 61 30Z M127 76L51 129 116 101Z');
            line(c, WHITE, 2.4, 'M146 -129L39 35M110 109L45 132');
            c.restore();
        }
        c.save();
        c.scale(1.7, 1.7);
        passMark(c, 0, -6, WHITE);
        c.restore();
        label(c, decal.toUpperCase(), 0, 49, 22, accent, false, 91);
    } else if (decal === 'voltage') {
        fill(c, '#070c47', 'M-150 -133L-59 -97 152 -147 73 59 -115 153 -96 26Z');
        const flash = 'M148 -130L24 -86 76 -94 -32 -12 32 -18 -99 76 -54 65 -161 136';
        const branches = 'M-20 1L-122 -10 -90 -30 -141 -71 M16 -4L74 43 53 51 115 108 M-68 75L-28 91 -37 98 -24 141';
        for (const [w, colour] of [[56, '#1233e7'], [33, '#2384fc'], [15, '#1ee7ff'], [6, WHITE]]) {
            line(c, colour, w, flash);
            line(c, colour, w * 0.55, branches);
        }
    } else {
        c.save();
        c.scale(1.16, 1.16);
        if (decal === 'tsuru') crane(c);
        if (decal === 'koi') {
            disc(c, INK, 0, 0, 94);
            line(c, GOLD, 3, 'M0 -90A90 90 0 1 1 -0.1 -90');
            c.rotate(-0.88);
            fish(c);
        }
        if (decal === 'kasumi') {
            dusk(c);
            for (let k = 0; k < 5; k++) blossom(c, 66 + 11 * k, 30 - k * 18, 8 + k * 2, k % 2 ? WHITE : '#ff57ab');
        }
        c.restore();
    }
    label(c, 'DK   /   WORKS', 0, 115, 13, decal === 'tsuru' ? INK : WHITE, false, 104);
}

/**
 * Full side wraps in a 1024 × 168 drawing space, centred on the door height in the livery atlas.
 * The top artwork runs along +z so the bonnet can be read from in front of the car.
 */
export function drawWrap(c, layout, px, scale, decal, number) {
    const k = scale / 230;
    const centre = layout.sideT((layout.door.y0 + layout.door.y1) / 2);
    for (const side of [1, -1]) {
        c.save();
        c.setTransform(-k, 0, 0, -side * k, ...px(0, side * centre));
        c.translate(-512, -84);
        c.beginPath();
        c.rect(0, 0, 1024, 168);
        c.clip();
        ART[decal](c);
        stickers(c, decal, number, side < 0);
        c.restore();
    }
    c.save();
    c.setTransform(0, -k, k, 0, ...px(0, 0));
    for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        fill(c, INK, 'M96 -560H128L110 40 158 170 142 175 103 55Z');
        line(c, ACCENTS[decal], 6, 'M104 -559L100 41 143 163');
        line(c, WHITE, 2, 'M130 -559L112 13');
        c.restore();
    }
    c.save();
    c.translate(0, 310);
    hood(c, decal);
    c.restore();
    // Roof crest and rear deck wordmark, aligned to the chase camera.
    c.rotate(Math.PI);
    disc(c, INK, 0, 83, 54);
    disc(c, ACCENTS[decal], 0, 83, 50);
    disc(c, INK, 0, 83, 45);
    c.save();
    c.scale(1.52, 1.52);
    passMark(c, 0, 55, WHITE);
    c.restore();
    fill(c, INK, 'M-98 395H107L96 437H-109Z');
    label(c, 'DK / ' + decal.toUpperCase(), 0, 417, 30, WHITE, false, 168);
    c.restore();
}

/** The garage shows a crop of each actual design. The number remains the driver's own. */
export function drawLiverySample(canvas, decal) {
    const c = canvas.getContext('2d');
    c.fillStyle = LIVERIES[decal].paint;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.save();
    c.scale(canvas.width / 415, canvas.height / 150);
    c.translate(-325, -4);
    ART[decal](c);
    c.restore();
}
