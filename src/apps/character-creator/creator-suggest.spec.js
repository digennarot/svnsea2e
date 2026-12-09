// shortcut: the button only fills the draft; the action itself is covered by the creator spec harness.
import { suggest, SUGGEST_NATIONS } from './suggest';
import { newDraft } from './rules.js';

test('the suggestion draft carries the fields the creator button copies', () => {
  const catalog = {
    background: [{ uuid: 'bg.a', name: 'A', system: { nation: '', skills: ['aim'], advantages: [] } }],
    advantage: [], virtue: [], hubris: [], secretsociety: [],
  };
  const s = suggest({ nation: SUGGEST_NATIONS[0], archetype: 'duelist', catalog });
  for (const key of ['traitPoints', 'nationTrait', 'backgrounds', 'skillPoints', 'advantages', 'swaps'])
    expect(s.draft).toHaveProperty(key);
  expect(Object.keys(newDraft())).toEqual(expect.arrayContaining(Object.keys(s.draft)));
});
