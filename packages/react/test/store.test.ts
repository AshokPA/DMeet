import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Meeting, Participant } from '@dmeet/core';
import { bindMeetingStore, createMeetingStore } from '../src/store';
import { selectSpotlight } from '../src/hooks';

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

describe('meeting store', () => {
  it('mirrors joins, updates and leaves, keeping other snapshots as they were', () => {
    const m = fakeMeeting();
    const store = createMeetingStore(m as unknown as Meeting);
    const off = bindMeetingStore(m as unknown as Meeting, store);
    const meBefore = store.getState().participants.me;

    const ben = person('ben');
    m.allParticipants.push(ben);
    m.emit('participantJoined', ben);
    assert.deepEqual(store.getState().order, ['me', 'ben']);
    assert.equal(store.getState().participants.me, meBefore, 'untouched participants keep their object');

    (ben as { handRaised: boolean }).handRaised = true;
    m.emit('participantUpdated', ben);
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
