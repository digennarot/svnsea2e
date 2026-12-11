---
name: causodes-svnsea2e-adapter
description: Use when working on the optional causodes-shipcombat-core integration inside the svnsea2e system (setting navalSystemMode, src/module/naval-causodes/). Covers the core's real companion API, the dual-mode isolation rules and the 7th Sea 2e mapping of rolls and roles.
---

# Integrazione `causodes-shipcombat-core` dentro `svnsea2e` (dual-mode)

L'integrazione vive **dentro il sistema**, non in un modulo esterno. Il combattimento navale nativo (2e e livello `naval1e`) **non si tocca e non si rimuove**.

## 1. Interruttore e isolamento

- Impostazione del mondo `svnsea2e.navalSystemMode`: `"native"` (default) | `"causodes"`. Solo il GM la cambia e richiede la ricarica (`requiresReload: true`): il core va configurato prima di `init`, quindi non si cambia a caldo.
- La modalità causodes è attiva solo se `navalSystemMode === "causodes"` **e** `game.modules.get("causodes-shipcombat-core")?.active`. Altrimenti il bridge non chiama `ShipCombat.configure` e non registra nulla.
- Tutto il codice del bridge sta in `src/module/naval-causodes/`. `svnsea2e.mjs` lo importa staticamente, ma il bridge è inerte: esporta solo factory e `activateCausodes()`.
- **Ordine di caricamento:** Foundry valuta gli esmodules del sistema prima di quelli dei moduli, e `game` non esiste ancora. Quindi la guardia e `ShipCombat.configure` stanno nella parte sincrona dell'`init` del sistema, dopo `registerSystemSettings()`: quel listener è registrato prima di quello del core e scatta per primo. Un `import()` dinamico lì sarebbe una corsa.
- **Tipi:** il core usa `${moduleId}.ship` ecc. e `moduleId` deve essere `svnsea2e` (scope di flag e impostazioni). Per un sistema i tipi esistono solo se sono in `public/system.json`, quindi sono dichiarati lì con il punto nel nome e ci sono anche in modalità nativa. `createDialog` di `SvnSea2EActor`/`SvnSea2EItem` li nasconde finché la modalità è spenta.
- Con il core attivo e la modalità `native`, il core scrive da solo un `console.error` («configure() was not called»). `naval-combat.e2e.js` va lanciato con il core disattivato.
- Il bridge non importa e non modifica `shipModel.js`, `rules.js`, `naval1e.js`, `naval1e-combat.js`, `wounds-chat.js`, `combat.js` o `combat-hud.js`.
- `causodes-shipcombat-core` (GPL-3.0) non si copia e non si importa con `import` ES: si usa solo a runtime tramite `globalThis.ShipCombat._api`.

## 2. API reale del core (v2.5.x, letta dal sorgente)

- **Handshake.** Il core pubblica `globalThis.ShipCombat` e chiama `Hooks.callAll("shipCombatApiReady", ShipCombat)` quando il suo file viene valutato. Il companion deve chiamare `ShipCombat.configure({ moduleId, adapter })` **prima di `init`**; altrimenti il core scrive un errore e non si attiva. Non esiste `causodes-shipcombat-core.ready`.
- **Un solo adattatore per mondo:** `configure` imposta `MODULE_ID` globale del core e `SystemAdapter.register(adapter)`.
- **Tipi documento** imposti dal core, con `moduleId = "svnsea2e"`:
  - Actor: `svnsea2e.ship`, `svnsea2e.npcShip`, `svnsea2e.shipOrdnance`;
  - Item: `svnsea2e.component`.

  Sono attori **diversi** dal tipo `ship` nativo e usano gli schemi del core (`ShipSchemaMixin`, `NpcShipSchemaMixin`, `OrdnanceSchemaMixin`, `ShipComponentSchemaMixin`) su `TypeDataModel`. Il modello richiede `defineSchema() { return {} }` alla base e `computeBase()`/`computeDerived()` in `prepareBaseData`/`prepareDerivedData`.
- **Schede:** `ShipSheetMixin`, `NpcShipSheetMixin`, `OrdnanceSheetMixin`, `ShipComponentSheetMixin`, registrate con `DocumentSheetConfig.registerSheet` sui tipi sopra.
- **Ruoli/postazioni del core:** `captain`, `pilot`, `gunner`, `engineer`, `sensors`, `ordnance`. Non si inventano altre postazioni.
- **Socket:** il core usa `socketlib.registerModule("causodes-shipcombat-core")`. `socketlib` è un requisito del core.
- **Effetti globali del core quando è configurato:**
  - patch di `Token#_refreshVisibility` e `Token#_canControl`;
  - `CONFIG.Combat.initiative.decimals = 2`;
  - wrapper di `Combat#rollInitiative`, che passa all'originale ogni combattente che non è una nave del core.
- **Personalizzazione:** `ShipCombat.registerPartialOverride(name, path)` e `ShipCombat.registerPopupOverride(key, Class)`, da chiamare in `init`.
- **Riferimento funzionante:** `../wildsea-foundry/modules/wildsea-shipcombat/` (stesso autore), con `WildseaAdapter`, `models.js` e `sheets.js`.

## 3. `SvnSea2eAdapter extends SystemAdapter`

Metodi obbligatori (lanciano «Not implemented»):
- `moduleId`, `systemName`;
- `SheetBaseClass`, `ItemSheetBaseClass`, `ActorModelBaseClass`, `ItemModelBaseClass`;
- `resolveSkill`, `rollSkillTest`;
- `rollShipInitiative`, `rollShipInitiativeFromAttribute`;
- `resolveHitRoll`.

Il core ragiona in **success level (SL)**. In 2e: `SL = numero di Incrementi` (gruppi 10+, oppure 15+ = 2 se l'Abilità è ≥ 4). Si usano `findBestPartition` e `roll` di `src/roll/`, senza duplicarli.

| Ruolo core | Tratto 2e | Abilità 2e |
| :--- | :--- | :--- |
| `captain` | `wits` | `warfare` |
| `pilot` | `finesse` | `sailing` |
| `gunner` | `finesse` | `aim` |
| `engineer` | `wits` | `scholarship` |
| `sensors` | `wits` | `notice` |
| `ordnance` | `brawn` | `athletics` |

Le uniche Abilità 2e sono: `aim athletics brawl convince empathy hide intimidate notice perform ride sailing scholarship tempt theft warfare weaponry`. Non esiste `craft`.

- **Equipaggio idoneo:** `isCrewActorEligible(actor)` → `playerCharacter` o `hero`.
- **Iniziativa:** il totale è il numero di Incrementi (a parità decide la somma dei dadi / 100), non un d20.

## 4. Meccaniche adattate (dal PDF, solo modalità causodes)

Valgono solo nel bridge, applicate tramite i punti di estensione dell'adattatore e dei componenti. Non entrano mai nelle regole native.
- **Costo di una bordata in Incrementi:** `max(1, 1 + floor(distanza/3) + modBersaglio + modMunizioni + modVento)`.
  - `modBersaglio`: scafo 0, sartiame +1, ponte +2;
  - `modMunizioni`: palla 0, catena +1, mitraglia +1;
  - `modVento`: sopravvento −1, controvento +1.
- **Scafo squarciato:** i 10 non esplodono.
- **Incendi:** 1 Colpo per incendio all'inizio del Round. Con 10 su 1d10 l'incendio si propaga: sartiame → ponte → scafo → +1.

Se una meccanica non si aggancia a un punto di estensione reale del core, non si forza: si segnala.

**Stato (core 2.5.3): nessuna delle tre è scritta.** Il core non chiama mai `resolveHitRoll`. Ogni colpo è un `new Roll(getRollFormula())` valutato da `isHit(roll, accuracy, targetAC)`, che non riceve distanza, munizioni o parte bersaglio. Il core non ha vento né un hook di inizio Round per gli incendi. `src/module/naval-causodes/rules.js` contiene solo le regole agganciate: ruoli → Tratto/Abilità, Incrementi del pool, iniziativa, «1d10 + valore, ogni 10 pieno è un Incremento» per colpi singoli e attributi delle navi PNG.

## 5. Checklist di verifica

1. Con `navalSystemMode = "native"` (o core assente):
   - zero chiamate a `ShipCombat.configure`;
   - tutti i test esistenti e `tests/e2e/naval-combat.e2e.js` passano invariati.
2. Le regole pure del bridge hanno test Jest in `src/module/naval-causodes/*.spec.js`.
3. Niente jQuery, niente `renderChatMessage`, niente `FormApplication`/`Dialog` v1, niente `import` dai file del core.
4. Le scritture di stato passano dal core (che le instrada al GM via socketlib) oppure sono fatte da un GM o dall'Owner dell'attore.
5. `npm run check:design` passa (solo token `--ss-*` per gli stili del bridge).
