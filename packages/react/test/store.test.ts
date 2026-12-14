import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Meeting, Participant } from '@dmeet/core';
import { bindMeetingStore, createMeetingStore } from '../src/store';
import { selectLocalMedia, selectRaisedHandCount, selectSpotlight } from '../src/hooks';

/** Just enough of a Meeting for the store: its fields and its events. */
function person(id: string, extra: Partial<Participant> = {}): Participant {
  return {
    id,
    displayName: id,
    isLocal: false,
    role: 'participant',
    isHost: false,
    canModerate: false,
    joinedAt: 0,
    micMuted: true,
    cameraOff: true,
    screenSharing: false,
    handRaised: false,
    reconnecting: false,
    unmuteAllowed: false,
    speaking: false,
    videoTrack: null,
    stream: null,
    screenStream: null,
    ...extra,
  } as unknown as Participant;
}
function fakeMeeting() {
  const listeners = new Map<string, Set<(d: unknown) => void>>();
  const me = person('me', { isLocal: true, role: 'host' } as Partial<Participant>);
  const m = {
    id: 'room',
    state: 'joined',
    info: { title: 'Room', locked: false },
    local: me,
    allParticipants: [me] as Participant[],
    activeSpeaker: null,
    messages: [] as unknown[],
    waitingRoom: [] as unknown[],
    blockedParticipants: [] as unknown[],
    isMicEnabled: false,
    isCameraEnabled: false,
    isScreenSharing: false,
    canModerate: true,
    on(name: string, fn: (d: unknown) => void) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(fn);
      return () => listeners.get(name)!.delete(fn);
    },
    emit: (name: string, data: unknown) => listeners.get(name)?.forEach((fn) => fn(data)),
  };
  return m;
}

/** Participant changes are committed a microtask later, together. */
const flush = () => new Promise<void>((r) => queueMicrotask(r));

describe('meeting store', () => {
  it('mirrors joins, updates and leaves, keeping other snapshots as they were', async () => {
    const m = fakeMeeting();
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    const meBefore = store.getState().participants.me;

    const ben = person('ben');
    m.allParticipants.push(ben);
    m.emit('participantJoined', ben);
    await flush();
    assert.deepEqual(store.getState().order, ['me', 'ben']);
    assert.equal(store.getState().participants.me, meBefore, 'untouched participants keep their object');

    (ben as { handRaised: boolean }).handRaised = true;
    m.emit('participantUpdated', ben);
    await flush();
    assert.equal(store.getState().participants.ben?.handRaised, true);

    m.emit('activeSpeakerChanged', ben);
    m.allParticipants.pop();
    m.emit('participantLeft', { participant: ben });
    assert.deepEqual(store.getState().order, ['me']);
    assert.equal(store.getState().activeSpeakerId, null, 'a speaker who left is cleared');
    off();
  });

  it('records why the meeting ended, and stops listening when unbound', () => {
    const m = fakeMeeting();
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    m.emit('ended', { reason: 'removed' });
    assert.equal(store.getState().state, 'ended');
    assert.equal(store.getState().endReason, 'removed');
    off();
    m.emit('waitingRoomUpdated', [{ id: 'x' }]);
    assert.equal(store.getState().waitingRoom.length, 0);
  });
});

describe('background effect in the store', () => {
  it('mirrors videoEffectChanged, and is none for SDKs without effects', () => {
    const m = fakeMeeting();
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    assert.deepEqual(store.getState().videoEffect, { type: 'none' }, 'older SDK: no videoEffect field');
    m.emit('videoEffectChanged', { effect: { type: 'background-blur', strength: 0.5 }, previous: { type: 'none' } });
    assert.deepEqual(store.getState().videoEffect, { type: 'background-blur', strength: 0.5 });
    m.emit('videoEffectChanged', { effect: { type: 'none' }, previous: { type: 'background-blur', strength: 0.5 } });
    assert.equal(store.getState().videoEffect.type, 'none', 'the reset after a failure too');
    off();
  });
});

describe('useSpotlight', () => {
  it('lists the spotlighted people who are here, in order, and nobody for older servers', () => {
    const m = fakeMeeting();
    const ben = person('ben');
    m.allParticipants.push(ben);
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    assert.deepEqual(selectSpotlight(store.getState()), [], 'no spotlight field');
    m.emit('meetingUpdated', { title: 'Room', locked: false, spotlight: ['away', 'ben'] });
    assert.deepEqual(
      selectSpotlight(store.getState()).map((p) => p.id),
      ['ben'],
      'someone reconnecting elsewhere is left out',
    );
    off();
  });
});

describe('host controls 2 in the store', () => {
  it('commits 100 participant updates in one tick with one setState', async () => {
    const m = fakeMeeting();
    const people = Array.from({ length: 100 }, (_, i) => person(`p${i}`));
    m.allParticipants.push(...people);
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    let commits = 0;
    const unsub = store.subscribe(() => commits++);
    for (const p of people) {
      (p as { micMuted: boolean }).micMuted = false;
      m.emit('participantUpdated', p);
    }
    assert.equal(commits, 0, 'nothing until the microtask');
    await flush();
    assert.equal(commits, 1);
    assert.ok(people.every((p) => store.getState().participants[p.id]?.micMuted === false));
    unsub();
    off();
  });

  it('does not bring back someone who left before the batch was committed', async () => {
    const m = fakeMeeting();
    const ben = person('ben');
    m.allParticipants.push(ben);
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    m.emit('participantUpdated', ben);
    m.allParticipants.pop();
    m.emit('participantLeft', { participant: ben });
    await flush();
    assert.equal(store.getState().participants.ben, undefined);
    off();
  });

  it('mirrors the blocked list', () => {
    const m = fakeMeeting();
    m.blockedParticipants = [{ id: 'eve', displayName: 'Eve', blockedAt: 1, byId: 'me' }];
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    assert.equal(store.getState().blocked.length, 1);
    m.emit('blockedParticipantsUpdated', []);
    assert.deepEqual(store.getState().blocked, []);
    off();
  });

  it('useLocalMedia says what you may do, by role, features and unmuteAllowed', async () => {
    const m = fakeMeeting();
    (m.local as { role: string }).role = 'participant';
    m.canModerate = false;
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    const media = () => selectLocalMedia(store.getState());
    assert.deepEqual([media().canUnmute, media().canChat, media().canReact, media().canShareScreen], [true, true, true, true], 'older server: everything');
    m.emit('meetingUpdated', { title: 'Room', features: { chat: false, reactions: false, screenShare: 'hosts', selfUnmute: false } });
    assert.deepEqual([media().canUnmute, media().canChat, media().canReact, media().canShareScreen], [false, false, false, false]);
    (m.local as { unmuteAllowed: boolean }).unmuteAllowed = true;
    m.emit('participantUpdated', m.local);
    await flush();
    assert.equal(media().canUnmute, true);
    off();
  });

  it('counts raised hands', async () => {
    const m = fakeMeeting();
    const ben = person('ben', { handRaised: true } as Partial<Participant>);
    m.allParticipants.push(ben, person('cy'));
    const store = createMeetingStore(m as unknown as Meeting);
    assert.equal(selectRaisedHandCount(store.getState()), 1);
  });
});

describe('host controls 3 in the store', () => {
  it('mirrors chatBlocked on participants and in useLocalMedia', async () => {
    const m = fakeMeeting();
    (m.local as { role: string }).role = 'participant';
    m.canModerate = false;
    const ben = person('ben');
    m.allParticipants.push(ben);
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    const media = () => selectLocalMedia(store.getState());
    assert.equal(store.getState().participants.ben?.chatBlocked, false);
    assert.deepEqual([media().canChat, media().chatBlocked], [true, false]);
    (ben as { chatBlocked: boolean }).chatBlocked = true;
    (m.local as { chatBlocked: boolean }).chatBlocked = true;
    m.emit('participantUpdated', ben);
    m.emit('participantUpdated', m.local);
    await flush();
    assert.equal(store.getState().participants.ben?.chatBlocked, true);
    assert.deepEqual([media().canChat, media().chatBlocked], [false, true]);
    off();
  });

  it('takes the server capabilities from the snapshot, none for older SDKs', () => {
    const m = fakeMeeting();
    assert.deepEqual(createMeetingStore(m as unknown as Meeting).getState().capabilities, []);
    const store = createMeetingStore({ ...m, capabilities: ['request-video', 'chat-block'] } as unknown as Meeting);
    assert.deepEqual(store.getState().capabilities, ['request-video', 'chat-block']);
  });
});
