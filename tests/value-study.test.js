const test = require('node:test');
const assert = require('node:assert/strict');
const VS = require('../value-study.js');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} non è vicino a ${b}`);

test('pixelLuminance: bianco, nero e rosso', () => {
    assert.equal(VS.pixelLuminance(255, 255, 255, 255), 1);
    assert.equal(VS.pixelLuminance(0, 0, 0, 255), 0);
    near(VS.pixelLuminance(255, 0, 0, 255), 0.2126);
});

test('pixelLuminance: la trasparenza si compone su bianco', () => {
    assert.equal(VS.pixelLuminance(0, 0, 0, 0), 1);
    near(VS.pixelLuminance(0, 0, 0, 128), 1 - 128 / 255);
});

test('fitSize: riduce il lato lungo a 1600 senza mai ingrandire', () => {
    assert.deepEqual(VS.fitSize(4000, 2000), { width: 1600, height: 800 });
    assert.deepEqual(VS.fitSize(800, 600), { width: 800, height: 600 });
    assert.deepEqual(VS.fitSize(1, 1), { width: 1, height: 1 });
    assert.ok(VS.fitSize(5000, 1).height >= 1);
});

test('blurRadiusPx: percentuale della diagonale', () => {
    assert.equal(VS.blurRadiusPx(0, 100, 100), 0);
    assert.equal(VS.blurRadiusPx(5, 300, 400), 25);
});

test('boxBlur: un array costante resta costante', () => {
    const out = VS.boxBlur(new Float32Array(25).fill(0.3), 5, 5, 2);
    for (const v of out) near(v, 0.3, 1e-5);
});

test('boxBlur: diffonde un impulso conservando la somma', () => {
    const out = VS.boxBlur(Float32Array.from([0, 0, 1, 0, 0]), 5, 1, 1);
    near(out.reduce((a, b) => a + b, 0), 1, 1e-5);
    assert.ok(out[2] < 1);
    assert.ok(out[1] > 0);
});

test('boxBlur: raggio 0 restituisce una copia, non lo stesso array', () => {
    const src = Float32Array.from([0.1, 0.9]);
    const out = VS.boxBlur(src, 2, 1, 0);
    assert.notEqual(out, src);
    assert.deepEqual(Array.from(out), Array.from(src));
});

test('boxBlur: immagine 1x1 con raggio enorme non lancia', () => {
    const out = VS.boxBlur(Float32Array.from([0.7]), 1, 1, 50);
    near(out[0], 0.7, 1e-5);
});

test('autoContrast: stira i valori su 0..1', () => {
    const src = new Float32Array(100);
    for (let i = 0; i < 100; i++) src[i] = [0.2, 0.4, 0.6][i % 3];
    const out = VS.autoContrast(src);
    near(Math.min(...out), 0, 0.02);
    near(Math.max(...out), 1, 0.02);
});

test('autoContrast: immagine di un solo colore resta invariata e senza NaN', () => {
    const out = VS.autoContrast(new Float32Array(50).fill(0.5));
    for (const v of out) {
        assert.ok(!Number.isNaN(v));
        near(v, 0.5, 1e-6);
    }
});

test('quantizeLevel: due livelli usano la soglia', () => {
    assert.equal(VS.quantizeLevel(0.49, 2, 0.5), 0);
    assert.equal(VS.quantizeLevel(0.5, 2, 0.5), 1);
    assert.equal(VS.quantizeLevel(0.3, 2, 0.25), 1);
});

test('quantizeLevel: livelli equidistanti e il valore 1 non esce dai limiti', () => {
    assert.equal(VS.quantizeLevel(0, 4, 0.5), 0);
    assert.equal(VS.quantizeLevel(0.26, 4, 0.5), 1);
    assert.equal(VS.quantizeLevel(0.99, 4, 0.5), 3);
    assert.equal(VS.quantizeLevel(1, 4, 0.5), 3);
    assert.equal(VS.quantizeLevel(1, 7, 0.5), 6);
});

test('levelToGray: estremi e livello centrale', () => {
    assert.equal(VS.levelToGray(0, 4), 0);
    assert.equal(VS.levelToGray(3, 4), 255);
    assert.equal(VS.levelToGray(1, 3), 128);
});

test('valueAt: legge il pixel giusto e restituisce null fuori dai limiti', () => {
    // 2x2: nero, bianco / grigio 51, grigio 204
    const rgba = Uint8ClampedArray.from([
        0, 0, 0, 255, 255, 255, 255, 255,
        51, 51, 51, 255, 204, 204, 204, 255,
    ]);
    assert.equal(VS.valueAt(rgba, 2, 2, 1, 0), 1);
    assert.equal(VS.valueAt(rgba, 2, 2, 0, 0), 0);
    near(VS.valueAt(rgba, 2, 2, 1.9, 1.9), 204 / 255, 1e-3);
    assert.equal(VS.valueAt(rgba, 2, 2, -0.1, 0), null);
    assert.equal(VS.valueAt(rgba, 2, 2, 2, 0), null);
    assert.equal(VS.valueAt(rgba, 2, 2, 0, 2), null);
});

test('processValueImage: modalità grigi', () => {
    const rgba = Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255]);
    const out = VS.processValueImage(rgba, 2, 1, { mode: 'gray', levels: 4, threshold: 0.5, blurPercent: 0, autoContrast: false });
    assert.deepEqual(Array.from(out.rgba), [0, 0, 0, 255, 255, 255, 255, 255]);
    assert.equal(out.levelIndex, null);
});

test('processValueImage: modalità livelli con 3 livelli', () => {
    const rgba = Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255]);
    const out = VS.processValueImage(rgba, 2, 1, { mode: 'levels', levels: 3, threshold: 0.5, blurPercent: 0, autoContrast: false });
    assert.deepEqual(Array.from(out.rgba), [0, 0, 0, 255, 255, 255, 255, 255]);
    assert.deepEqual(Array.from(out.levelIndex), [0, 2]);
});

test('processValueImage: pixel trasparente diventa bianco con alpha 255', () => {
    const out = VS.processValueImage(Uint8ClampedArray.from([0, 0, 0, 0]), 1, 1, { mode: 'gray', levels: 4, threshold: 0.5, blurPercent: 0, autoContrast: false });
    assert.deepEqual(Array.from(out.rgba), [255, 255, 255, 255]);
});

test('processValueImage: immagine 1x1 con sfocatura enorme non lancia', () => {
    const out = VS.processValueImage(Uint8ClampedArray.from([100, 100, 100, 255]), 1, 1, { mode: 'levels', levels: 5, threshold: 0.5, blurPercent: 50, autoContrast: true });
    assert.equal(out.rgba.length, 4);
    assert.equal(out.rgba[3], 255);
});
