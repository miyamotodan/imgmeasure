# Studio dei valori Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aggiungere a imgmeasure una vista di studio dei valori (Originale / Grigi / Livelli, sfocatura, auto-contrasto) e una modalità "Valore" che legge la luminosità di un punto.

**Architecture:** La parte matematica (luminosità, sfocatura, auto-contrasto, quantizzazione) vive in un nuovo file puro `value-study.js`, testabile in Node senza browser. `main.js` costruisce un canvas nascosto con il risultato, in cache, e `drawCanvas()` lo disegna al posto di `img` nello stesso rettangolo. La lettura del valore è una nuova `drawingMode` (`'value'`).

**Tech Stack:** HTML/CSS/JS vanilla, Bootstrap 5 (già presente). Test: `node:test` integrato in Node 20 (solo sviluppo, nessuna dipendenza, nessuna build).

**Spec:** [docs/superpowers/specs/2026-12-03-studio-valori-design.md](../specs/2026-12-03-studio-valori-design.md)

## Global Constraints

- App vanilla HTML/CSS/JS client-side, nessuna build, nessuna nuova dipendenza nell'app.
- Non usare `ctx.filter` (Safari/iOS non lo supporta): la sfocatura è un box blur scritto a mano.
- Lato lungo dell'immagine elaborata: massimo **1600 px**, mai ingrandire.
- Luminanza: `0.2126·R + 0.7152·G + 0.0722·B` sui valori non linearizzati; trasparenza composta su **bianco**.
- Livelli da **2 a 7**. N = 2: soglia regolabile, default **50 %**. N ≥ 3: livelli equidistanti, default **4**.
- Auto-contrasto: stiramento tra **1° e 99° percentile**.
- Sfocatura: raggio in **% della diagonale**, scala del cursore **0–5 %**.
- Debounce dei cursori: **100 ms**. Nessun ricalcolo durante zoom, pan, rotazione o resize.
- La vista filtrata occupa **esattamente** il rettangolo `(imgX, imgY, img.width*scaleFactor, img.height*scaleFactor)`.
- Il valore letto è la luminosità del pixel **originale**, in 0–100 %; il livello mostrato (solo in vista Livelli) è quello del pixel elaborato.
- Il filtro e la lettura del valore **non** toccano `segments[]`, history undo/redo, `imgmeasure-state` in localStorage né il file originale.
- Parametri non persistenti. Testi UI in italiano, con gli accenti corretti.

## Review Focus

- **Immagine con trasparenza (PNG)**: i pixel trasparenti diventano bianchi, non neri né NaN. Test in Task 1.
- **Immagine tutta di un colore** (istogramma piatto) con auto-contrasto: nessuna divisione per zero, il risultato resta definito. Test in Task 1.
- **Immagine molto piccola (1×1, 2×2) o con sfocatura più grande dell'immagine**: nessun errore e nessun indice fuori dai limiti. Test in Task 1.
- **Cambio immagine con la vista attiva**: la cache viene invalidata, non resta l'immagine precedente. Verifica manuale in Task 2.
- **Lettura del valore sul bordo o fuori dall'immagine, con immagine ruotata**: nessuna lettura fuori dai limiti e nessuna eccezione. Test in Task 1 (`valueAt`), verifica manuale in Task 3.

---

## File Structure

| File | Responsabilità |
|---|---|
| `value-study.js` (nuovo) | Funzioni pure sui pixel. Esporta `window.ValueStudy` e, se esiste `module`, `module.exports`. |
| `tests/value-study.test.js` (nuovo) | Test `node:test` delle funzioni pure. |
| `main.js` | Stato, cache `valueCanvas`, integrazione in `drawCanvas()`, controlli, modalità `'value'`. |
| `index.html` | Pulsante in barra, bottone modalità, sezione nel pannello, riga in barra di stato, voce nella guida, tag `<script>`. |
| `main.css` | Stili del marcatore e della sezione. |
| `CLAUDE.md` | Variabili, funzioni, checklist. |

---

### Task 1: Funzioni pure `value-study.js` (con test)

**Files:**
- Create: `value-study.js`
- Create: `tests/value-study.test.js`

**Interfaces:**
- Produces (tutte su `ValueStudy`):
  - `pixelLuminance(r, g, b, a) -> number` — 0..1, `a` in 0..255, composto su bianco.
  - `fitSize(width, height, maxSide = 1600) -> { width, height }` — interi ≥ 1, nessun ingrandimento.
  - `computeLuminance(rgba: Uint8ClampedArray, width, height) -> Float32Array` — lunghezza `width*height`.
  - `blurRadiusPx(percent, width, height) -> number` — intero ≥ 0, `round(percent/100 · diagonale)`.
  - `boxBlur(lum: Float32Array, width, height, radius) -> Float32Array` — 3 passate separabili, bordi replicati; `radius <= 0` restituisce una copia.
  - `autoContrast(lum: Float32Array) -> Float32Array` — stira 1°–99° percentile su 0..1; se `hi - lo < 1e-3` restituisce una copia invariata.
  - `quantizeLevel(value, levels, threshold) -> number` — indice 0-based; `levels === 2` usa `value >= threshold ? 1 : 0`; altrimenti `min(levels-1, floor(value*levels))`.
  - `levelToGray(index, levels) -> number` — `round(index/(levels-1)*255)`.
  - `valueAt(rgba, width, height, x, y) -> number | null` — luminosità del pixel `(floor(x), floor(y))`; `null` se fuori dai limiti.
  - `processValueImage(rgba, width, height, opts) -> { rgba: Uint8ClampedArray, levelIndex: Uint8Array | null }` con `opts = { mode: 'gray' | 'levels', levels, threshold, blurPercent, autoContrast }`. Ordine: luminosità → sfocatura (se raggio > 0) → auto-contrasto (se attivo) → scrittura. `levelIndex` è `null` in modalità `'gray'`. Alpha di uscita sempre 255.

- [ ] **Step 1: Scrivere i test che falliscono** in `tests/value-study.test.js` (`require('node:test')`, `require('node:assert/strict')`, `require('../value-study.js')`). Casi, con le asserzioni sui valori esatti della spec:
  - `pixelLuminance(255,255,255,255) === 1`, `(0,0,0,255) === 0`, `(255,0,0,255)` ≈ 0.2126 (±1e-6).
  - `pixelLuminance(0,0,0,0) === 1` (trasparente = bianco) e `(0,0,0,128)` ≈ `1 - 128/255` (±1e-6).
  - `fitSize(4000, 2000)` → `{ width: 1600, height: 800 }`; `fitSize(800, 600)` invariato; `fitSize(1, 1)` → `{1,1}`; `fitSize(5000, 1)` ha `height >= 1`.
  - `blurRadiusPx(0, 100, 100) === 0`; `blurRadiusPx(5, 300, 400)` (diagonale 500) `=== 25`.
  - `boxBlur`: un array costante resta costante; un'immagine 5×1 `[0,0,1,0,0]` con `radius 1` ha somma ≈ 1 (±1e-5) e il massimo non più nel solo pixel centrale; `radius 0` restituisce valori uguali ma **un array diverso** (`!==`); immagine 1×1 con `radius 50` non lancia e restituisce il valore originale.
  - `autoContrast`: `[0.2, 0.4, 0.6]` ripetuto su 100 pixel → minimo ≈ 0 e massimo ≈ 1 dopo la chiamata; array costante `Float32Array(50).fill(0.5)` → restituito invariato e senza `NaN`.
  - `quantizeLevel(0.49, 2, 0.5) === 0`, `(0.5, 2, 0.5) === 1`, `(0.3, 2, 0.25) === 1`; con 4 livelli: `(0, 4) === 0`, `(0.26, 4) === 1`, `(0.99, 4) === 3`, `(1, 4) === 3` (il valore 1 non esce dai limiti); con 7 livelli `(1, 7) === 6`.
  - `levelToGray(0, 4) === 0`, `(3, 4) === 255`, `(1, 3) === 128`.
  - `valueAt`: su RGBA 2×2 noto restituisce il valore corretto per `(1, 0)`; `null` per `(-0.1, 0)`, `(2, 0)`, `(0, 2)`.
  - `processValueImage` su 2×1 `[nero, bianco]`: modalità `'gray'` → rgba `[0,0,0,255, 255,255,255,255]`, `levelIndex === null`; modalità `'levels'` con 3 livelli → grigi `[0, 255]` e `levelIndex` `[0, 2]`; alpha sempre 255; con immagine 1×1 e `blurPercent: 50` non lancia.

- [ ] **Step 2: Eseguire i test e verificare il fallimento**

Run: `node --test tests/`
Expected: FAIL con `Cannot find module '../value-study.js'`.

- [ ] **Step 3: Implementare `value-study.js`** con le firme dell'Interface. Pattern di esportazione: IIFE che costruisce l'oggetto `ValueStudy`, poi `if (typeof module !== 'undefined' && module.exports) module.exports = ValueStudy; else window.ValueStudy = ValueStudy;`. Box blur: per ogni passata applicare prima le righe poi le colonne con somma scorrevole (O(n)), indici clampati ai bordi; ripetere 3 volte. Percentili di `autoContrast` da un istogramma a 256 bin (non ordinare l'intero array).

- [ ] **Step 4: Eseguire i test e verificare il successo**

Run: `node --test tests/`
Expected: tutti i test PASS, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add value-study.js tests/value-study.test.js
git commit -m "feat: funzioni pure per lo studio dei valori"
```

---

### Task 2: Vista dei valori (cache, disegno, controlli)

**Files:**
- Modify: `index.html` (tag `<script src="value-study.js">` prima di `main.js` alla riga ~829; pulsante in barra nel gruppo "VISUALIZZAZIONE" ~riga 72–79; nuova card "Studio dei valori" nell'offcanvas dopo la card "Griglia di Riferimento" ~riga 272)
- Modify: `main.js` (stato vicino a `imageRotation` riga 59; `drawCanvas()` riga 290; `loadImage()` riga 189; listener nella sezione che inizializza i controlli, vicino a "Rotazione immagine" ~riga 2753)
- Modify: `main.css` (solo se servono classi per la card)

**Interfaces:**
- Consumes: `ValueStudy.fitSize`, `ValueStudy.processValueImage` (Task 1).
- Produces in `main.js` (globali):
  - Stato: `valueView: 'original' | 'gray' | 'levels'` (default `'original'`), `valueLastView: 'gray' | 'levels'` (default `'gray'`), `valueLevels` (4), `valueThreshold` (0.5), `valueBlurPct` (0), `valueAutoContrast` (false), `valueCanvas: HTMLCanvasElement | null`, `valueLevelIndex: Uint8Array | null`, `valueScale: number` (rapporto tra larghezza di `valueCanvas` e `img.width`), `valueDirty: boolean`.
  - `ensureValueCanvas() -> boolean` — se `valueView === 'original'` o `!img.complete` restituisce `false`; ricostruisce `valueCanvas` solo se `valueDirty`; restituisce `true` se `valueCanvas` è pronto.
  - `invalidateValueCanvas() -> void` — `valueDirty = true`.
  - `scheduleValueRebuild() -> void` — `invalidateValueCanvas()`, poi `drawCanvas()` con debounce 100 ms.
  - `setValueView(view: 'original' | 'gray' | 'levels') -> void` — aggiorna stato, radio, pulsante in barra (classe `active`), visibilità della riga soglia (`#value-threshold-wrap`, visibile solo con `valueLevels === 2` e vista Livelli), invalida e chiama `drawCanvas()`.
- Id HTML: `#toggle-values` (pulsante in barra), `#value-view-original`, `#value-view-gray`, `#value-view-levels` (radio `name="value-view"`, in `btn-group` con `btn-check`), `#value-levels` + `#value-levels-label`, `#value-threshold` + `#value-threshold-label` dentro `#value-threshold-wrap`, `#value-blur` + `#value-blur-label`, `#value-autocontrast`.

- [ ] **Step 1: Aggiungere markup e script.** Tag `<script src="value-study.js"></script>` subito prima di `main.js`. Pulsante `#toggle-values` (icona `fa-adjust`, title "Vista valori") nel gruppo Visualizzazione. Card "Studio dei valori" con i controlli e i range: livelli `min=2 max=7 step=1 value=4`; soglia `min=5 max=95 step=1 value=50`; sfocatura `min=0 max=5 step=0.1 value=0`; checkbox auto-contrasto. Nessun JS ancora.

- [ ] **Step 2: Verifica manuale del markup.** Aprire `index.html` nel browser: il pulsante è nel gruppo Visualizzazione e la card appare nel pannello Impostazioni, senza errori in console.
  Expected: nessun errore 404 per `value-study.js`, `typeof ValueStudy === 'object'` in console.

- [ ] **Step 3: Implementare in `main.js`** lo stato, `ensureValueCanvas()`, `invalidateValueCanvas()`, `scheduleValueRebuild()`, `setValueView()`. `ensureValueCanvas()`: `ValueStudy.fitSize(img.width, img.height)`; canvas nascosto `document.createElement('canvas')` con `getContext('2d', { willReadFrequently: true })`; `drawImage(img, 0, 0, w, h)`; `getImageData` → `ValueStudy.processValueImage` con le opzioni correnti (`mode` = `valueView`) → `putImageData`; memorizzare `valueLevelIndex` e `valueScale = w / img.width`.

- [ ] **Step 4: Integrare in `drawCanvas()`** sostituendo la sorgente di `ctx.drawImage` alla riga 290: `const source = ensureValueCanvas() ? valueCanvas : img;` con **la stessa destinazione** `(imgX, imgY, img.width * scaleFactor, img.height * scaleFactor)`. In `loadImage()` (dentro `img.onload`, prima di `drawCanvas()`) chiamare `invalidateValueCanvas()`.

- [ ] **Step 5: Collegare i controlli** (nel blocco dei listener, vicino a "Rotazione immagine"): radio e `#toggle-values` → `setValueView` (il pulsante alterna tra `'original'` e `valueLastView`; ogni volta che la vista diventa `'gray'` o `'levels'` aggiornare `valueLastView`); `#value-levels` e `#value-threshold` aggiornano stato ed etichetta (soglia in %) e chiamano `scheduleValueRebuild()`; `#value-blur` e `#value-autocontrast` idem. `valueThreshold` = valore del range / 100.

- [ ] **Step 6: Verifica manuale** in browser (desktop):
  1. Caricare una foto: la vista è identica a prima (Originale).
  2. Passare a Grigi, poi a Livelli con 2, 3, 4 e 7 livelli: i grigi cambiano; con 2 livelli compare la soglia e si muove; con più livelli scompare.
  3. Alzare la sfocatura: l'immagine si "strizza" e lo zoom/pan restano fluidi (nessun ricalcolo durante il trascinamento).
  4. Disegnare un segmento, poi attivare Livelli, zoomare, ruotare di 30° e attivare la griglia: segmento e griglia restano allineati agli stessi punti dell'immagine in tutte le viste.
  5. Caricare una seconda immagine con la vista Livelli attiva: si vede la nuova immagine filtrata, non la vecchia.
  6. Ricaricare la pagina: tornano i segmenti salvati ma la vista è Originale.
  Expected: tutti i punti confermati, nessun errore in console; `node --test tests/` ancora verde.

- [ ] **Step 7: Commit**

```bash
git add index.html main.js main.css
git commit -m "feat: vista dei valori con livelli, sfocatura e auto-contrasto"
```

---

### Task 3: Modalità "Valore" (lettura del punto)

**Files:**
- Modify: `index.html` (nuovo `#mode-value` nel gruppo Modalità riga ~42–58; nuovo `<span id="value-reading">` nella barra di stato dopo `#current-measurement` riga ~333)
- Modify: `main.js` (`drawingMode` riga 46; `handlePointCreation()` riga 849; `drawCanvas()` per il marcatore; i cinque listener dei bottoni modalità ~righe 2386–2480; `handleMouseMove`/touch move per lo snap; listener ESC riga 2611)
- Modify: `main.css` (stile minimo del testo di lettura, solo se serve)

**Interfaces:**
- Consumes: `ValueStudy.valueAt`, `ValueStudy.levelToGray`; `valueLevelIndex`, `valueScale`, `valueView`, `valueLevels` (Task 2); `getCanvasCoordinates(clientX, clientY) -> { x, y }` (coordinate immagine originale).
- Produces in `main.js`:
  - `drawingMode` accetta anche `'value'`.
  - `valueMarker: { x: number, y: number } | null` — punto in coordinate immagine, non salvato.
  - `readValueAt(x, y) -> boolean` — legge il pixel originale con un canvas a piena risoluzione creato **in modo lazy** alla prima lettura (e invalidato in `loadImage()`); se fuori dai limiti imposta `valueMarker = null` e restituisce `false`; altrimenti imposta `valueMarker`, scrive `Valore: NN%` (e ` · livello k/N` se `valueView === 'levels'` e `valueLevelIndex` disponibile, `k = indice + 1`) in `#value-reading`, restituisce `true`.
  - `clearValueMarker() -> void` — azzera `valueMarker` e svuota `#value-reading`; non ridisegna.
  - `drawValueMarker() -> void` — disegna il marcatore (cerchio con anello contrastante) alla posizione di `valueMarker` nello stesso sistema usato da `drawSegment` (`x*scaleFactor + imgX`), dentro il contesto ruotato.

- [ ] **Step 1: Aggiungere il markup**: bottone `#mode-value` (icona `fa-eye-dropper`, title "Modalità Valore") come ultimo del gruppo Modalità; `<span id="value-reading" class="ms-3"></span>` nella barra di stato.

- [ ] **Step 2: Implementare `readValueAt`, `clearValueMarker`, `drawValueMarker`** con le firme sopra. Il livello letto deve venire da `valueLevelIndex[floor(y*valueScale) * valueCanvas.width + floor(x*valueScale)]` (con indici clampati); il valore % da `ValueStudy.valueAt` sul canvas a piena risoluzione, arrotondato all'intero.

- [ ] **Step 3: Integrare la modalità.**
  - Nuovo listener su `#mode-value`: stesso schema degli altri cinque (imposta `drawingMode = 'value'`, `active` solo su di sé, azzera `points`, `previewPoint`, `snapPreviewPoint`, stato di drag, `drawCanvas()`, toast "Modalità Valore attivata - tocca un punto per leggere il valore").
  - Nei cinque listener esistenti aggiungere `modeValueBtn?.classList.remove('active');` e `clearValueMarker();`.
  - In `handlePointCreation()` aggiungere, subito dopo `showTouchFeedback(clientX, clientY)`, un ramo `if (drawingMode === 'value') { readValueAt(coords.x, coords.y); drawCanvas(); return true; }`.
  - In `drawCanvas()` chiamare `drawValueMarker()` dentro il contesto ruotato, dopo i segmenti e **fuori** dal blocco `if (showSegments)`.
  - In `handleMouseMove` (ramo `else` finale riga ~1030) e nel touch move equivalente (riga ~1215) non calcolare né mostrare lo snap quando `drawingMode === 'value'`.
  - Listener ESC (riga 2611): se `drawingMode === 'value'` e `valueMarker`, chiamare `clearValueMarker()` e `drawCanvas()`.
  - In `loadImage()`: `clearValueMarker()` e invalidare il canvas lazy a piena risoluzione.

- [ ] **Step 4: Verifica manuale** in browser:
  1. In modalità Valore un clic su un punto nero dà un valore vicino a 0 %, su un punto bianco vicino a 100 %; il marcatore compare sul punto.
  2. In vista Livelli con 4 livelli la barra mostra anche `livello k/4`, coerente con il grigio mostrato in quel punto; in vista Grigi/Originale non compare il livello.
  3. Zoom 3x, rotazione 40°, pan: il valore letto corrisponde al punto sotto il cursore e il marcatore resta sul punto.
  4. Clic fuori dall'immagine (nella zona vuota del canvas) e sui bordi esatti: nessuna eccezione, nessuna lettura, il marcatore sparisce.
  5. ESC, cambio modalità e caricamento di una nuova immagine rimuovono marcatore e testo.
  6. Dopo molte letture: `segments`, la lista misure e il pulsante annulla/ripristina non cambiano; ricaricando la pagina nessun marcatore è salvato.
  7. Su un dispositivo touch (o emulazione): un tap legge il valore, il pan a un dito e il pinch continuano a funzionare.
  Expected: tutti i punti confermati, nessun errore in console; `node --test tests/` verde.

- [ ] **Step 5: Commit**

```bash
git add index.html main.js main.css
git commit -m "feat: modalità Valore per leggere la luminosità di un punto"
```

---

### Task 4: Documentazione e verifica finale

**Files:**
- Modify: `index.html` (modale Help, nuova voce "Studio dei valori")
- Modify: `CLAUDE.md` (Key Variables, Function Reference, Feature Checklist, descrizione file)

- [ ] **Step 1: Aggiungere nella guida (modale Help) una sezione breve** "Studio dei valori": cosa fanno le tre viste, i livelli 2–7 (notan con soglia), la sfocatura "strizza gli occhi", l'auto-contrasto e la modalità Valore. Italiano, stesso stile delle voci esistenti.

- [ ] **Step 2: Aggiornare `CLAUDE.md`**: aggiungere `value-study.js` e `tests/` alla struttura dei file; le variabili `value*` e `valueMarker`; le funzioni `ensureValueCanvas`, `invalidateValueCanvas`, `scheduleValueRebuild`, `setValueView`, `readValueAt`, `clearValueMarker`, `drawValueMarker` e il modulo `ValueStudy`; le voci della Feature Checklist; il comando `node --test tests/`.

- [ ] **Step 3: Verifica finale.**
  Run: `node --test tests/`
  Expected: tutti PASS.
  Poi ripetere in browser i punti 1–6 di Task 2 e 1–6 di Task 3 su una foto reale grande (≥ 12 MP) e su un PNG con trasparenza: i pixel trasparenti appaiono bianchi nelle viste Grigi e Livelli.

- [ ] **Step 4: Commit**

```bash
git add index.html CLAUDE.md
git commit -m "docs: guida e CLAUDE.md per lo studio dei valori"
```
