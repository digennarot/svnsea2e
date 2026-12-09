import { applyBuild, buildCatalog, buildItemData } from './catalog.js';
import { ARCHETYPE_IDS, ARCHETYPE_TEXT, SUGGEST_NATIONS, suggest, buildApplyPlan, inferArchetype } from './suggest.js';
import { TRAITS, SKILLS, ADVANTAGE_POINTS } from './rules.js';

const loc = (key) => game.i18n.localize(key);
const fmt = (key, data) => game.i18n.format(key, data);
const T = 'systems/svnsea2e/templates/apps/suggest-preview.hbs';

const ownedOf = (actor, type) =>
  actor.items.filter((i) => i.type === type).map((i) => ({ id: i.id, name: i.name, system: i.toObject().system }));

const validNation = (nation) => (nation && nation !== 'none' && nation in CONFIG.SVNSEA2E.nations ? nation : '');

/** Quick picker: the archetype (always, defaulting to the one the Backgrounds suggest) and the nation if the sheet lacks it. */
function askBasics({ askNation, nation, defaultArchetype }) {
  const cfg = CONFIG.SVNSEA2E;
  const archetypes = ARCHETYPE_IDS.map(
    (id) => `<label class="suggest-archetype"><input type="radio" name="archetype" value="${id}"${id === defaultArchetype ? ' checked' : ''}>
      <span><strong>${loc(ARCHETYPE_TEXT[id].name)}</strong> <small>${loc(ARCHETYPE_TEXT[id].desc)}</small></span></label>`,
  ).join('');
  const nations = askNation
    ? `<div class="form-group"><label for="suggest-nation">${loc('SVNSEA2E.Nation')}</label>
      <select id="suggest-nation" name="nation">${SUGGEST_NATIONS.map(
        (n) => `<option value="${n}">${loc(cfg.nations[n])}</option>`,
      ).join('')}</select></div>`
    : '';
  return foundry.applications.api.DialogV2.wait({
    window: { title: loc('SVNSEA2E.Suggest.Title'), icon: 'fa-solid fa-wand-magic-sparkles' },
    classes: ['svnsea2e', 'dialog', 'suggest-dialog'],
    content: `<p class="hint">${loc('SVNSEA2E.Suggest.PickHint')}</p>${nations}
      <fieldset class="suggest-archetypes"><legend>${loc('SVNSEA2E.Suggest.ArchetypeLabel')}</legend>${archetypes}</fieldset>`,
    buttons: [
      {
        action: 'next',
        icon: 'fa-solid fa-arrow-right',
        label: loc('SVNSEA2E.Suggest.Continue'),
        default: true,
        callback: (event, button) => ({
          archetype: button.form.elements.archetype.value,
          nation: button.form.elements.nation?.value ?? nation,
        }),
      },
    ],
    rejectClose: false,
  });
}

function previewContext(actor, s) {
  const cfg = CONFIG.SVNSEA2E;
  const rows = (keys, labels, now, next) =>
    keys.map((k) => ({ label: loc(labels[k]), current: now[k]?.value ?? 0, next: next[k] })).filter((r) => r.current || r.next);
  return {
    archetype: loc(ARCHETYPE_TEXT[s.archetype].name),
    nation: s.draft.nation ? loc(cfg.nations[s.draft.nation]) : '',
    bonusTrait: s.bonusTrait ? loc(cfg.traits[s.bonusTrait]) : '',
    traits: rows(TRAITS, cfg.traits, actor.system.traits, s.traits),
    skills: rows(SKILLS, cfg.skills, actor.system.skills, s.skills),
    backgrounds: s.backgrounds.map((b) => ({ name: b.name, owned: b.owned })),
    free: s.free.map((a) => a.name),
    bought: s.bought.map((a) => a.name),
    budget: { used: s.spent.advantages + s.spent.held, max: ADVANTAGE_POINTS },
    noBackgrounds: !s.backgrounds.length,
    blockingErrors: s.blockingErrors.map(loc),
  };
}

async function preview(actor, s, { variants }) {
  const content = await foundry.applications.handlebars.renderTemplate(T, previewContext(actor, s));
  // Variants stay hidden until asked for, unless the build is blocked and needs another one.
  const showRegenerate = variants || s.blockingErrors.length > 0;
  return foundry.applications.api.DialogV2.wait({
    window: { title: loc('SVNSEA2E.Suggest.Title'), icon: 'fa-solid fa-wand-magic-sparkles' },
    classes: ['svnsea2e', 'dialog', 'suggest-dialog'],
    position: { width: 520 },
    content,
    buttons: [
      ...(!s.blockingErrors.length
        ? [{ action: 'apply', icon: 'fa-solid fa-check', label: loc('SVNSEA2E.Suggest.Apply'), default: true }]
        : []),
      ...(showRegenerate
        ? [{ action: 'regenerate', icon: 'fa-solid fa-dice', label: loc('SVNSEA2E.Suggest.Regenerate'), default: !!s.blockingErrors.length }]
        : [{ action: 'variants', icon: 'fa-solid fa-dice', label: loc('SVNSEA2E.Suggest.ShowVariants') }]),
    ],
    rejectClose: false,
  });
}

async function applySuggestion(actor, s, owned, setNation) {
  const { system, items } = buildApplyPlan(s, owned, { setNation });
  await applyBuild(actor, await buildItemData(items), { system: foundry.utils.expandObject(system) });
}

/**
 * Suggest a legal build for the sheet: ask for what is missing, preview it, apply it only on confirm.
 * Traits and Skills are overwritten; Backgrounds and Advantages are only added, never removed.
 */
export async function suggestBuild(actor) {
  const catalog = await buildCatalog();
  const owned = { backgrounds: ownedOf(actor, 'background'), advantages: ownedOf(actor, 'advantage') };
  let nation = validNation(actor.system.nation);
  const basics = await askBasics({
    askNation: !nation,
    nation,
    defaultArchetype: owned.backgrounds.length ? inferArchetype(owned.backgrounds.slice(0, 2)) : undefined,
  });
  if (!basics) return;
  const { archetype } = basics;
  ({ nation } = basics);
  const setNation = !validNation(actor.system.nation);
  if (!catalog.background.length || !catalog.advantage.length)
    ui.notifications.warn(loc('SVNSEA2E.Suggest.WarnNoContent'));

  let seed = 0;
  let variants = false;
  for (;;) {
    const suggestion = suggest({ nation, archetype, seed, catalog, owned });
    const choice = await preview(actor, suggestion, { variants });
    if (choice === 'variants') {
      variants = true;
      continue;
    }
    if (choice === 'regenerate') {
      seed += 1;
      continue;
    }
    if (choice !== 'apply' || suggestion.blockingErrors.length) return;
    try {
      await applySuggestion(actor, suggestion, owned, setNation);
      ui.notifications.info(loc('SVNSEA2E.Suggest.Applied'));
    } catch (err) {
      console.error('svnsea2e | build suggester', err);
      ui.notifications.error(fmt('SVNSEA2E.Suggest.ErrApply', { error: err.message }));
    }
    return;
  }
}
