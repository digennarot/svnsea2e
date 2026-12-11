---
name: causodes-svnsea2e-adapter
description: Regole di dominio, mapping dei dati e pattern di sviluppo per il modulo adattatore Foundry VTT v14 tra causodes-shipcombat-core e il system svnsea2e (7th Sea 2ª Edizione).
---

# Skill: `causodes-svnsea2e-adapter` (Foundry VTT v14)

Questa skill fornisce agli agenti di **Everything Claude Code (ECC)** (`architect`, `tdd-guide`, `code-reviewer`, `build-error-resolver`) le specifiche architetturali e meccaniche per sviluppare **`causodes-shipcombat-svnsea2e`** senza mai alterare i file sorgente del system `svnsea2e` o del modulo core `causodes-shipcombat-core`.

---

## 1. Vincoli Architetturali & Foundry VTT v14

1. **Manifest (`module.json` v14):**
   - `id`: `"causodes-shipcombat-svnsea2e"`
   - `compatibility`: `{ "minimum": "14", "verified": "14" }`
   - `esmodules`: `["dist/main.js"]`
   - `relationships.systems`: `[{ "id": "svnsea2e", "type": "system" }]`
   - `relationships.requires`: `[{ "id": "causodes-shipcombat-core", "type": "module" }]`
2. **Isolamento dei Dati (`Adapter Pattern`):**
   - Non sovrascrivere `CONFIG.Actor.dataModels.ship` di `svnsea2e`.
   - Salvare tutto lo stato transitorio e tattico della battaglia navale esclusivamente in `actor.flags["causodes-shipcombat-svnsea2e"]` tramite `actor.setFlag("causodes-shipcombat-svnsea2e", key, value)`.
3. **Standard UI & Codice v14:**
   - ES Modules puri (`import` / `export`), zero variabili globali sporche.
   - Zero jQuery (`$`). Usare esclusivamente API DOM standard (`querySelector`, `addEventListener`) e `foundry.applications.api.ApplicationV2` + `HandlebarsApplicationMixin`.
   - Eventi dei form/pulsanti gestiti tramite `DEFAULT_OPTIONS.actions` statiche.
   - Hook chat v14: usare `Hooks.on("renderChatMessageHTML", (message, html, context) => ...)` (mai il deprecato `renderChatMessage` con oggetto jQuery).

---

## 2. Schema Flags dell'Attore `ship` (`flags.causodes-shipcombat-svnsea2e`)

Ogni nave (`actor.type === "ship"`) espone a `causodes-shipcombat-core` questo contratto dati normalizzato:

```js
{
  // I 5 Tratti della Nave (range 1..5, letti/sincronizzati dall'attore ship)
  traits: {
    cannons: 2,     // Brawn: 15-20 cannoni per punto. Chase guns = Math.ceil(cannons / 2)
    discipline: 3,  // Finesse: addestramento ciurma (usato come Abilità fallback degli Ufficiali PNG)
    sails: 3,       // Wits: velatura e timone (max = crew iniziale)
    hull: 3,        // Resolve: robustezza dello scafo
    crew: 3         // Panache: dimensione ciurma (~25 marinai / 4 Brute Squads per punto)
  },

  // Integrità e Danni Localizzati
  damage: {
    hullHits: 0,          // Colpi assorbibili in attesa di tiro Carpenter
    structuralDamage: 0,  // Danni permanenti; se >= traits.hull -> isHulled = true
    sailHits: 0,          // Ogni 2 non assorbiti -> -1 traits.sails
    crewHits: 0           // Ogni 2 non assorbiti -> -1 traits.crew
  },

  // Risorse & Stato Tattico
  shipHeroPoints: 2,      // Iniziale = Math.min(...Object.values(traits))
  weatherGage: false,     // true = Sopravvento (-1 costo Incrementi), false/against = +1 costo
  distanceRaises: 5,      // Distanza dal bersaglio in Incrementi (1 = abbordaggio, <=4 = corto raggio)
  loadedAmmo: "round",    // "round" | "chain" | "grape"
  rig: "square",          // "square" | "fore-and-aft" | "hermaphrodite"

  // Allocazione Crew alle 4 Postazioni (somma <= traits.crew)
  stations: {
    gunCrews: 1,          // Fuoco & Ricarica
    topmen: 1,            // Difesa Attiva & Riparazione Vele
    workGang: 1,          // Puntella Scafo, Spegni Incendi, Sgombera Detriti
    boardingParty: 0      // Abbordaggio
  },
  crewReassignedThisRound: false,

  // Incendi attivi per sezione (conteggio incendi per area)
  fires: {
    hull: 0,
    deck: 0,
    rigging: 0
  }
}
```

---

## 3. Mapping Postazioni & Ufficiali su `causodes-shipcombat-core`

Quando si registra il provider su `Hooks.once("causodes-shipcombat-core.ready", ...)`, mappare le postazioni nel seguente modo:

| ID Postazione Causodes | Nome UI | Crew Assegnata | Ufficiale & Pool Tiro (`svnsea2e`) | Azioni Disponibili |
| :--- | :--- | :--- | :--- | :--- |
| `helm` | Timone & Vele | `topmen` | **Timoniere:** `ship.sails + hero.sailing` | Manovra, Difesa Attiva (`-50%` dadi danno o annulla *Crossing the T*) |
| `gunnery` | Batterie Cannoni | `gunCrews` | **Capo Cannonieri:** `ship.discipline + hero.aim` | Spara Bordata, Cannoni di Caccia, Ricarica |
| `rigging` | Sartiame & Alberi | `topmen` | **Maestro delle Vele:** `ship.sails + hero.athletics` | Ripara Vele (`1 Incr. = 1 Sail Hit`) |
| `damageControl` | Squadra Riparazioni | `workGang` | **Carpentiere / Nostromo:** `ship.hull + hero.craft` | Puntella Scafo, Spegni Incendi, Tieni la Posizione |
| `boarding` | Squadra d'Abbordaggio | `boardingParty` | **Capitano / Maestro d'Armi:** `ship.discipline + boardingCrew` | Abbordaggio (solo a `distanceRaises === 1`) |
| `command` | Cassero di Comando | *(Nessuna)* | **Capitano:** `hero.wits + hero.warfare` | Ordini Tattici (`+1 dado bonus` per Incremento agli alleati) |

*(Nota: se una postazione è occupata da un Ufficiale PNG anziché da un Eroe, usare `ship.traits.discipline` sia come Tratto che come valore di Abilità).*

---

## 4. Formule Meccaniche di 7th Sea 2e da Implementare

### Calcolo Incrementi (`Raises`)
- Pool base = `Tratto Nave + Abilità Eroe + Bonus`.
- Si tirano `Xd10` usando il roller di `svnsea2e`:
  - Gruppi con somma $\ge 10$ = **1 Incremento** (oppure somma $\ge 15$ = **2 Incrementi** se l'Abilità dell'Eroe è $\ge 4$).
  - **Regola Scafo Squarciato (`isHulled`):** Se `structuralDamage >= traits.hull`, **i dadi con risultato `10` NON esplodono** sui tiri della nave.

### Costo in Incrementi delle Bordate
$$\text{Costo} = \max\Big(1,\; 1 + \lfloor \text{distanceRaises} / 3 \rfloor + \text{ModBersaglio} + \text{ModMunizioni} + \text{ModVento}\Big)$$
- **ModBersaglio:** `hull = 0`, `rigging = +1`, `deck = +2`.
- **ModMunizioni:** `round = 0`, `chain = +1` (max dist. 4, `+2` dadi a Vele, `-3` dadi a Scafo), `grape = +1` (max dist. 4, `+2` dadi a Ciurma, `0` danni a Scafo).
- **ModVento:** `-1` se `weatherGage === true`, `+1` se si spara controvento, `0` altrimenti.

### Vantaggi della Nave (Item `shipAdventure` / `shipAdvantage`)
- **Small Ship (2 pt):** Metà marinai per punto `crew`; `crew` dimezzata (arrotondata per eccesso) negli abbordaggi.
- **Boarding Nets (2 pt):** Nel 1° round d'abbordaggio l'attaccante perde `1` punto `boardingParty` (o `1` Incremento) per tagliare le reti.
- **Swivel Guns (2 pt):** Nel 1° round d'abbordaggio l'attaccante subisce immediatamente `2 crewHits`.
- **Carronades (3 pt):** `+2` dadi a `cannons` se `distanceRaises <= 4`; `-2` dadi se `distanceRaises >= 5`.
- **Marines (3 pt, cumulabile):** `+1` punto `crew` utilizzabile esclusivamente in `boardingParty`.
- **Gun Drill (4 pt):** La batteria può sparare 2 volte nello stesso round (richiede azione di ricarica intermedia e applica `-2` dadi al secondo tiro).
- **Large Ship (4 pt):** `+2` punti `crew` virtuali negli abbordaggi; richiede il doppio dei marinai per punto `crew`.

### Propagazione Incendi (Inizio Round)
- Ogni incendio attivo infligge **1 Hit automatico** alla sua sezione (`hull`, `deck`, `rigging`).
- Tira `1d10` per incendio: con `10`, l'incendio si propaga secondo la priorità **Alto (`rigging`) $\rightarrow$ Centro (`deck`) $\rightarrow$ Basso (`hull`) $\rightarrow$ Aumenta intensità (`+1`)**.
- Spegnere richiede `workGang >= 1` e un costo base di **2 Incrementi** (`+1` Incremento per ogni ulteriore sezione in fiamme).

---

## 5. Checklist di Verifica ECC (`/verify` & `code-reviewer`)

Prima di considerare completata qualsiasi task, verificare:
1. Nessun file dentro `systems/svnsea2e` è stato modificato.
2. Tutti i calcoli puri (costi Incrementi, propagazione incendi, assorbimento danni, effetti Vantaggi) sono coperti da test unitari in `tests/`.
3. Nessun riferimento a `jQuery`, `Hooks.on("renderChatMessage", ...)` o `FormApplication` v1.
4. La sincronizzazione con `causodes-shipcombat-core` gestisce correttamente i permessi utente (solo il GM o l'Owner dell'Attore `ship` può invocare `actor.setFlag`).