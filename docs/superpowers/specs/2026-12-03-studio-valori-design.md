# Studio dei valori — design

Data: 2026-12-03 · Stato: in attesa di approvazione

## Intento e perché

Chi disegna o dipinge copiando un riferimento ha bisogno di capire come si distribuisce la luminosità prima di entrare nei dettagli: dove sono le zone molto scure, dove sono le transizioni di tono, come non appiattire i volumi. Due pratiche diffuse tra i disegnatori:

1. **Strizzare gli occhi**: perdere i dettagli e vedere solo le grandi masse e le transizioni principali.
2. **Raggruppare i valori**: ridurre il riferimento a pochi livelli di grigio (notan a 2, studio a 3, 5 o 7 valori; la scala completa di riferimento è 9–10 gradini).

Esistono app dedicate (See Value, Palette Checker, Value Study, Artist Reference & Value Study). Hanno quasi tutte: livelli 2/3/4/7, grigio continuo, griglia, lettura del grigio di un punto, confronto. imgmeasure ha già zoom, pan, rotazione e griglia sull'immagine: la vista dei valori si aggiunge a questi strumenti.

## Obiettivi

- Una **vista di studio** dell'immagine con tre modalità: *Originale*, *Grigi*, *Livelli*.
- **Sfocatura regolabile** ("strizza gli occhi"), combinabile con Grigi e Livelli.
- **Livelli da 2 a 7**. Con 2 livelli (notan) c'è una **soglia regolabile**; da 3 in su i livelli sono equidistanti.
- **Auto-contrasto opzionale**, per riferimenti piatti.
- **Lettura del valore di un punto** (0–100 %, con il livello di appartenenza quando la vista è *Livelli*).
- Zoom, pan, rotazione, griglia e segmenti continuano a funzionare identici sopra la vista filtrata.

## Non-obiettivi

- Esportare o salvare l'immagine filtrata.
- Posterizzazione a colori, palette, istogramma (eventualmente in seguito).
- Persistenza dei parametri tra sessioni.
- Filtri in tempo reale su camera, WebGL.

## Anti-obiettivi (sarebbe un fallimento anche se "funziona")

- La vista **cambia misure, coordinate o segmenti**. Il filtro è solo visivo.
- **Zoom e pan diventano lenti**: il filtro non va mai ricalcolato durante pan, zoom, rotazione o ridimensionamento della finestra.
- Il file originale o lo stato salvato (`imgmeasure-state`, history undo/redo) vengono toccati dal filtro o dalla lettura dei valori.

## Vincoli

- App vanilla HTML/CSS/JS client-side, nessuna build, nessuna nuova dipendenza.
- Mobile-first: deve funzionare su iOS/Safari. **`ctx.filter` non è supportato da Safari**, quindi non si usa.
- Il canvas è già ridotto a `scaleFactor` e disegna l'immagine in un solo punto: `ctx.drawImage(img, imgX, imgY, img.width*scaleFactor, img.height*scaleFactor)` in `drawCanvas()` ([main.js:290](../../../main.js#L290)).
- I segmenti sono salvati in coordinate dell'immagine originale: la vista filtrata deve occupare **esattamente lo stesso rettangolo** dell'originale.

## Approcci considerati

| | Approccio | Pro | Contro |
|---|---|---|---|
| A | Solo `ctx.filter` (`grayscale`, `blur`, `contrast`) | Poco codice | Niente livelli veri; non funziona su Safari/iOS |
| **B** | **Elaborazione dei pixel su canvas nascosto, con cache** | Funziona ovunque; livelli veri; ricalcolo solo al cambio di parametri | Più codice (sfocatura e quantizzazione scritte a mano) |
| C | Shader WebGL | Cursori in tempo reale su immagini enormi | Eccessivo per l'app, molta complessità |

**Scelta (concordata): B.** Il web conferma che i livelli sono lo strumento centrale per i disegnatori e che la sfocatura da sola ("strizzare") non basta: serve poi dividere in gruppi di valore.

## Design

### Pipeline (approccio B)

Un canvas nascosto `valueCanvas` contiene il risultato già filtrato. `drawCanvas()` disegna `valueCanvas` al posto di `img` quando la vista non è *Originale*, **con la stessa destinazione** `(imgX, imgY, img.width*scaleFactor, img.height*scaleFactor)`. Tutto il resto (rotazione, griglia, segmenti) è invariato.

Calcolo, in ordine, solo quando cambia un parametro o l'immagine:

1. Ridurre l'immagine a un massimo di **1600 px** sul lato lungo (mai ingrandire).
2. Luminosità per pixel: `0.2126·R + 0.7152·G + 0.0722·B` sui valori così come sono (non linearizzati), che corrisponde a come appare il grigio negli editor. Trasparenza composta su bianco.
3. **Sfocatura** (se > 0): box blur separabile a 3 passate sull'array di luminosità, senza `ctx.filter`. Il raggio è espresso in % della diagonale, così "strizza" dà lo stesso effetto a qualunque risoluzione.
4. **Auto-contrasto** (se attivo): stira l'istogramma tra 1° e 99° percentile → 0–1.
5. Vista **Grigi**: scrive la luminosità come grigio. Vista **Livelli**:
   - N = 2: soglia regolabile (default 50 %), sopra = bianco, sotto = nero.
   - N = 3…7: livello `i = min(N-1, floor(L·N))`, grigio di uscita `i/(N-1)·255`.
6. Scrive il risultato su `valueCanvas`.

Il ricalcolo dai cursori è **debounced (~100 ms)**, poi `drawCanvas()`. Su `loadImage()` la cache viene invalidata e ricalcolata se la vista è attiva.

### Interfaccia

- **Pulsante in barra** (gruppo "Visualizzazione", icona tipo `fa-adjust`): attiva/disattiva rapidamente la vista di studio (ultima modalità scelta tra Grigi/Livelli).
- **Nuova sezione "Studio dei valori"** nel pannello Impostazioni (offcanvas, accanto a Rotazione e Griglia):
  ```
  Vista:       ( ) Originale  (•) Grigi  ( ) Livelli
  Livelli:     [——•———]  4          (2–7)
  Soglia:      [——•———]  50%        (solo con 2 livelli)
  Sfocatura:   [•———]    "strizza gli occhi"
  [x] Auto-contrasto
  ```
- **Nuova modalità "Valore"** (contagocce) nel gruppo Modalità, accanto a Selezione/Segmento/ecc.

### Lettura del valore

- In modalità *Valore* un tocco/clic **non crea segmenti**. Legge il pixel nel punto (coordinate immagine da `getCanvasCoordinates()`, che già gestisce zoom, pan e rotazione).
- Mostra un piccolo marcatore sul punto e il valore in **barra di stato**: `Valore: 37%` e, in vista *Livelli*, `Valore: 37% · livello 2/4`.
- Il marcatore resta finché non si tocca un altro punto, si cambia modalità o si preme ESC. **Non** entra in `segments[]`, nella history undo/redo né in localStorage.
- Fuori dall'immagine: nessuna lettura.

### Cosa viene toccato

- `main.js`: stato (`valueView`, `valueLevels`, `valueThreshold`, `valueBlur`, `valueAutoContrast`, `valueCanvas`), funzioni di calcolo e di cache, modifica di `drawCanvas()` (una riga), nuovo ramo in `handlePointCreation()` per la modalità `value`, listener dei controlli.
- `index.html`: pulsante in barra, bottone modalità, sezione nel pannello, riga nella barra di stato, voce nella guida (modale Help).
- `main.css`: stili minimi per marcatore e sezione.
- `CLAUDE.md`: aggiornare Key Variables, Function Reference e Feature Checklist.

## Scelte mie, da controllare

- Lettura del valore come **modalità dedicata** (non clic su qualunque modalità), per non confliggere con i clic che creano segmenti.
- Il valore letto è la luminosità del pixel **originale** (non sfocato), espressa in 0–100 %. Il livello mostrato è quello della vista *Livelli* corrente.
- Lato massimo 1600 px, sfocatura in % della diagonale, debounce 100 ms.
- Luminanza Rec. 709 sui valori non linearizzati; trasparenza composta su bianco.
- Parametri non persistenti; restano quando si carica una nuova immagine, ma la vista si ricalcola.
- Il pannello vive nell'offcanvas Impostazioni; in barra c'è solo il pulsante di attivazione.

## Lasciato a chi costruisce

- Raggio massimo della sfocatura e scala del cursore (consiglio: 0–5 % della diagonale).
- Icone, testi esatti in italiano, dimensioni e colore del marcatore (usare le variabili CSS dei temi).
- Se un test visivo suggerisce un default migliore di 4 livelli o 50 % di soglia.
- Verifica: l'app non ha test automatici; si verifica a mano in browser (desktop e mobile), controllando soprattutto che segmenti e griglia restino allineati con zoom, pan e rotazione in tutte le viste.
