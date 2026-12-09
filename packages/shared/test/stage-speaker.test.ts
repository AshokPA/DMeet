import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONFIRM_MS, INITIAL_SPEAKER, MIN_HOLD_MS, nextStageSpeaker, type SpeakerInput, type SpeakerState } from '../src/lib/stage-speaker';

const base: SpeakerInput = {
  localId: 'me',
  present: new Set(['me', 'ana', 'ben', 'cy']),
  activeId: null,
  activeSpeaking: false,
  activeSince: 0,
  firstWithVideo: 'ben',
  firstRemote: 'ana',
};
const step = (state: SpeakerState, now: number, extra: Partial<SpeakerInput> = {}) => nextStageSpeaker(state, { ...base, ...extra }, now);
const talking = (id: string, since: number) => ({ activeId: id, activeSpeaking: true, activeSince: since });

describe('nextStageSpeaker', () => {
  it('before anyone speaks: the first person with video, else the first person', () => {
    assert.equal(step(INITIAL_SPEAKER, 0).state.shownId, 'ben');
    assert.equal(step(INITIAL_SPEAKER, 0, { firstWithVideo: null }).state.shownId, 'ana');
  });

  it('never shows you, even when you talk', () => {
    const { state } = step(INITIAL_SPEAKER, 0, talking('me', 0));
    assert.equal(state.shownId, 'ben');
  });

  it('shows the first speaker at once', () => {
    let { state } = step(INITIAL_SPEAKER, 0);
    ({ state } = step(state, 100, talking('cy', 100)));
    assert.equal(state.shownId, 'cy');
  });

  it('switches only after CONFIRM_MS of speech and MIN_HOLD_MS on screen, and says when to look again', () => {
    let { state } = step(INITIAL_SPEAKER, 0, talking('ana', 0)); // ana shown at 0
    // ben starts at 1000: wait for his speech to be confirmed…
    let r = step(state, 1000, talking('ben', 1000));
    assert.equal(r.state.shownId, 'ana');
    assert.equal(r.recheckAt, 1000 + CONFIRM_MS);
    // …then for ana's hold to end.
    r = step(r.state, 1500, talking('ben', 1000));
    assert.equal(r.state.shownId, 'ana');
    assert.equal(r.recheckAt, MIN_HOLD_MS);
    // Ben paused meanwhile: confirmed speech still counts.
    r = step(r.state, MIN_HOLD_MS, { activeId: 'ben', activeSpeaking: false });
    assert.equal(r.state.shownId, 'ben');
    assert.equal(r.recheckAt, null);
    state = r.state;
    assert.deepEqual(state.history, ['ben', 'ana']);
  });

  it('a short blip does not switch', () => {
    let { state } = step(INITIAL_SPEAKER, 0, talking('ana', 0));
    let r = step(state, 5000, talking('ben', 5000));
    assert.equal(r.recheckAt, 5000 + CONFIRM_MS);
    r = step(r.state, 5200, { activeId: 'ben', activeSpeaking: false }); // stopped after 200 ms
    assert.equal(r.recheckAt, null);
    ({ state } = r);
    assert.equal(step(state, 6000, { activeId: 'ben', activeSpeaking: false }).state.shownId, 'ana');
  });

  it('silence keeps the last speaker', () => {
    const { state } = step(INITIAL_SPEAKER, 0, talking('cy', 0));
    const r = step(state, 60_000, { activeId: 'cy', activeSpeaking: false });
    assert.equal(r.state.shownId, 'cy');
    assert.equal(r.state, state, 'nothing changed: the same object');
  });

  it('when the shown person leaves: the last speaker still here, then a stand-in', () => {
    let { state } = step(INITIAL_SPEAKER, 0, talking('ana', 0));
    ({ state } = step(state, 5000, talking('cy', 4000))); // cy shown, ana in history
    assert.equal(state.shownId, 'cy');
    const withoutCy = new Set(['me', 'ana', 'ben']);
    ({ state } = step(state, 6000, { present: withoutCy }));
    assert.equal(state.shownId, 'ana');
    const onlyBen = new Set(['me', 'ben']);
    ({ state } = step(state, 7000, { present: onlyBen, firstRemote: 'ben' }));
    assert.equal(state.shownId, 'ben', 'first with video');
    ({ state } = step(INITIAL_SPEAKER, 0, talking('ana', 0)));
    ({ state } = step(state, 1000, { present: new Set(['me', 'cy']), firstWithVideo: null, firstRemote: 'cy' }));
    assert.equal(state.shownId, 'cy', 'first remote');
  });
});
