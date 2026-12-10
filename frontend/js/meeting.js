/* DMeet web app: a reference UI built on @dmeet/core.
 *
 * Everything meeting-related goes through the SDK; this file only renders.
 * URL options: ?m=<meeting code> (default "demo", which only works if the API made it), ?t=<join ticket>, ?debug=true (SDK logs + window.meeting).
 *
 * Meetings exist only once the DMeet API made them (the portal, or POST /api/v1/meetings): a made-up
 * code is refused with 'meeting-not-found'. Join a meeting that is open to anyone with just its code;
 * otherwise pass a join ticket from POST /api/v1/meetings/by-code/<code>/join-ticket as ?t= (it says
 * who you are, for example the host).
 */
import { DMeet } from '/sdk/index.js';

const params = new URLSearchParams(location.search);
const MEETING_ID = params.get('m') || 'demo';
const TICKET = params.get('t') || undefined;
const DEBUG = params.get('debug') === 'true';

const dmeet = new DMeet({
	serverUrl: window.server,
	iceServers: window.iceServers || undefined,
	logLevel: DEBUG ? 'debug' : 'warn',
});

let meeting = null;
let panelView = null;             // 'people' | 'chat' | null
const tiles = new Map();          // `${participantId}:camera|screen` -> tile element
let knownWaiting = new Set();
const waitingToasts = new Map();  // waiting participant id -> "wants to join" toast

const $ = (id) => document.getElementById(id);

/** Tiny DOM helper: el('div', { class: 'x', text: 'hi', onclick }, [children]) */
function el(tag, props = {}, children = []) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(props)) {
		if (value === undefined || value === null || value === false) continue;
		if (key === 'class') node.className = value;
		else if (key === 'text') node.textContent = value;
		else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
		else node.setAttribute(key, value === true ? '' : value);
	}
	for (const child of children) if (child) node.append(child);
	return node;
}

// ================================================================ start

document.addEventListener('DOMContentLoaded', init);
if (document.readyState !== 'loading') init();

function init() {
	if (init.done) return;
	init.done = true;
	$('lobby-room-name').textContent = MEETING_ID;
	$('room-name').textContent = MEETING_ID;
	$('display-name').value = localStorage.getItem('dmeet.name') || '';
	$('display-name').focus();
	$('join-form').addEventListener('submit', onJoinSubmit);
	$('rejoin-btn').addEventListener('click', () => location.reload());
	$('cancel-wait-btn').addEventListener('click', () => meeting?.leave());
	bindControls();
	window.addEventListener('resize', layoutGrid);
	startClock();
	if (!DMeet.isSupported()) showJoinError('This browser does not support video calls.');
}

async function onJoinSubmit(event) {
	event.preventDefault();
	const name = $('display-name').value.trim();
	if (!name) return showJoinError('Enter your name to join.');
	showJoinError('');
	setJoinBusy(true);
	localStorage.setItem('dmeet.name', name);

	meeting = dmeet.meeting(MEETING_ID);
	if (DEBUG) window.meeting = meeting;
	wireMeetingEvents(meeting);
	try {
		await meeting.join({ displayName: name, token: TICKET });
	} catch (err) {
		if (meeting.state === 'ended' && err.code !== 'denied') {
			// Back to the lobby so they can try again.
			showScreen('lobby');
			showJoinError(withErrorId(joinErrorText(err), err));
			setJoinBusy(false);
		}
	}
}

function joinErrorText(err) {
	switch (err.code) {
		case 'meeting-locked': return 'This meeting is locked.';
		case 'meeting-ended': return 'This meeting has ended.';
		case 'meeting-not-found': return 'There is no meeting with this code. Check the link.';
		case 'service-unavailable': return 'The meeting can\x27t be checked right now. Try again in a moment.';
		case 'ticket-required': return 'This meeting needs a join ticket (?t=).';
		case 'connection-failed': return 'Could not reach the meeting server.';
		case 'media-server-error': return 'The meeting server is having trouble. Try again in a moment.';
		default: return err.message || 'Could not join the meeting.';
	}
}

// ================================================================ SDK events

function wireMeetingEvents(m) {
	m.on('stateChanged', ({ state }) => {
		if (state === 'waiting') showScreen('waiting');
		if (state === 'joined') {
			showScreen('meeting');
			$('banner').classList.add('hide');
			for (const p of m.allParticipants) renderParticipant(p);
			renderAll();
		}
		if (state === 'reconnecting') $('banner').classList.remove('hide');
	});

	m.on('ended', ({ reason }) => {
		$('banner').classList.add('hide');
		if (reason === 'join-failed') return; // handled in onJoinSubmit
		const texts = {
			'left': ['You left the meeting', ''],
			'ended-by-host': ['The meeting has ended', 'The host ended the meeting for everyone.'],
			'removed': ['You were removed from the meeting', 'Someone in the meeting removed you.'],
			'denied': ["You weren't let in", 'Someone in the meeting declined your request to join.'],
			'connection-lost': ['Connection lost', 'We could not reconnect you to the meeting.'],
		};
		const [title, text] = texts[reason] || ['The meeting has ended', ''];
		$('ended-title').textContent = title;
		$('ended-text').textContent = text;
		showScreen('ended');
	});

	m.on('participantJoined', (p) => {
		renderParticipant(p);
		renderAll();
		if (m.isJoined) toast(`${p.displayName} joined`);
	});

	m.on('participantLeft', ({ participant, reason }) => {
		removeTiles(participant.id);
		renderAll();
		if (reason !== 'disconnected') toast(`${participant.displayName} left`);
	});

	m.on('participantUpdated', (p) => {
		renderParticipant(p);
		renderAll();
	});

	m.on('meetingUpdated', () => renderAll());
	m.on('chatMessage', (message) => {
		renderChat();
		if (message.fromId !== m.local?.id && panelView !== 'chat') {
			$('chat-dot').classList.remove('hide');
			toast(`${message.fromName}: ${message.text}`);
		}
	});
	m.on('reaction', ({ participantId, emoji }) => floatEmoji(participantId, emoji));
	m.on('mutedByHost', ({ by }) => toast(`${by?.displayName ?? 'A host'} muted you`));
	m.on('videoStoppedByHost', ({ by }) => toast(`${by?.displayName ?? 'A host'} turned off your camera`));
	m.on('unmuteRequested', ({ by }) =>
		toast(`${by?.displayName ?? 'A host'} is asking you to unmute`, { action: 'Unmute', onAction: () => run(() => m.setMicEnabled(true)) }),
	);
	m.on('waitingRoomUpdated', (waiting) => {
		const ids = new Set(waiting.map((w) => w.id));
		for (const w of waiting) {
			if (!knownWaiting.has(w.id)) {
				const node = toast(`${w.displayName} wants to join`, { action: 'Admit', onAction: () => run(() => m.admit(w.id)) });
				waitingToasts.set(w.id, node);
			}
		}
		// Drop prompts for people who were admitted, denied or gave up.
		for (const [id, node] of waitingToasts) {
			if (!ids.has(id)) {
				node.remove();
				waitingToasts.delete(id);
			}
		}
		knownWaiting = ids;
		renderAll();
	});
	m.on('mediaError', (err) => toast(withErrorId(err.message, err), { error: true }));
}

// ================================================================ tiles

function renderParticipant(p) {
	const camera = ensureTile(p.id + ':camera', p, false);
	camera.querySelector('.tile-name').textContent = p.isLocal ? `${p.displayName} (You)` : p.displayName;
	camera.querySelector('.avatar').textContent = p.displayName.trim()[0] || '?';
	camera.classList.toggle('muted', p.micMuted);
	camera.classList.toggle('cam-off', p.cameraOff || !p.videoTrack);
	camera.classList.toggle('has-video', !!p.videoTrack);
	camera.classList.toggle('speaking', p.speaking && !p.micMuted);
	camera.classList.toggle('hand', p.handRaised);
	setStream(camera.querySelector('video'), p.stream);
	if (!p.isLocal) setAudio(camera.querySelector('audio'), p.audioTrack);

	if (p.screenStream) {
		const screen = ensureTile(p.id + ':screen', p, true);
		screen.querySelector('.tile-name').textContent = p.isLocal ? 'Your screen' : `${p.displayName} is presenting`;
		screen.classList.add('has-video');
		setStream(screen.querySelector('video'), p.screenStream);
	} else {
		removeTile(p.id + ':screen');
	}
}

function ensureTile(key, p, isScreen) {
	let tile = tiles.get(key);
	if (tile) return tile;
	tile = $('tile-template').content.firstElementChild.cloneNode(true);
	tile.dataset.participant = p.id;
	if (p.isLocal) tile.classList.add('local');
	// Camera tiles show video only. A remote person's microphone gets its own <audio>: inside the
	// <video> it would only play once camera frames arrive, so people with the camera off were silent.
	if (!isScreen) tile.querySelector('video').muted = true;
	if (!isScreen && !p.isLocal) tile.append(el('audio', { autoplay: true }));
	if (isScreen && p.isLocal) tile.querySelector('video').muted = true;   // never play your own audio
	if (isScreen) tile.classList.add('screen');
	tiles.set(key, tile);
	// Screens first, then you, then everyone else.
	if (isScreen) $('grid').prepend(tile);
	else if (p.isLocal) $('grid').querySelector('.tile:not(.screen)') ? $('grid').querySelector('.tile:not(.screen)').before(tile) : $('grid').append(tile);
	else $('grid').append(tile);
	layoutGrid();
	return tile;
}

function setStream(video, stream) {
	if (video.srcObject !== stream) video.srcObject = stream;
}

/** Plays one microphone track; a new stream only when the track changes. */
const audioTracks = new WeakMap();
function setAudio(audio, track) {
	if (audioTracks.get(audio) === track) return;
	audioTracks.set(audio, track);
	audio.srcObject = track ? new MediaStream([track]) : null;
	if (track) audio.play().catch(() => document.addEventListener('pointerdown', () => audio.play().catch(() => {}), { once: true }));
}

function removeTile(key) {
	const tile = tiles.get(key);
	if (!tile) return;
	tile.remove();
	tiles.delete(key);
	layoutGrid();
}

function removeTiles(participantId) {
	removeTile(participantId + ':camera');
	removeTile(participantId + ':screen');
}

function floatEmoji(participantId, emoji) {
	const tile = tiles.get(participantId + ':camera');
	if (!tile) return;
	const node = el('span', { class: 'floating-emoji', text: emoji });
	tile.append(node);
	setTimeout(() => node.remove(), 2500);
}

/** Columns so tiles stay as large as possible: 1, 2, 2×2, 3×2, … */
function layoutGrid() {
	const grid = $('grid');
	const count = grid.children.length || 1;
	const narrow = window.matchMedia('(max-width: 640px)').matches;
	let cols;
	if (narrow) cols = count <= 2 ? 1 : 2;
	else cols = count === 1 ? 1 : count <= 4 ? 2 : Math.ceil(Math.sqrt(count));
	// minmax(0, 1fr): rows/cols must not grow to the video's natural size.
	grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
	grid.style.gridTemplateRows = `repeat(${Math.ceil(count / cols)}, minmax(0, 1fr))`;
}

// ================================================================ controls

function bindControls() {
	$('mic-btn').onclick = () => run(() => meeting.setMicEnabled(!meeting.isMicEnabled));
	$('cam-btn').onclick = () => run(() => meeting.setCameraEnabled(!meeting.isCameraEnabled));
	$('screen-btn').onclick = () =>
		run(() => (meeting.isScreenSharing ? meeting.stopScreenShare() : meeting.startScreenShare()));
	$('hand-btn').onclick = () => run(() => (meeting.local.handRaised ? meeting.lowerHand() : meeting.raiseHand()));
	$('react-btn').onclick = () => $('react-menu').classList.toggle('hide');
	for (const button of $('react-menu').querySelectorAll('button')) {
		button.onclick = () => {
			$('react-menu').classList.add('hide');
			run(() => meeting.sendReaction(button.textContent));
		};
	}
	$('leave-btn').onclick = () => meeting.leave();
	$('end-btn').onclick = () => {
		if (confirm('End the meeting for everyone?')) run(() => meeting.endForAll());
	};

	$('people-btn').onclick = () => togglePanel('people');
	$('chat-btn').onclick = () => togglePanel('chat');
	$('panel-close').onclick = () => togglePanel(null);

	$('mute-all-btn').onclick = () => run(async () => { await meeting.muteAll(); toast('Everyone else is muted'); });
	$('lock-toggle').onchange = (e) => run(() => (e.target.checked ? meeting.lock() : meeting.unlock()));
	$('waiting-toggle').onchange = (e) => run(() => meeting.setWaitingRoomEnabled(e.target.checked));
	$('admit-all-btn').onclick = () => run(() => meeting.admitAll());

	$('chat-form').addEventListener('submit', (event) => {
		event.preventDefault();
		const input = $('chat-input');
		const text = input.value.trim();
		if (!text) return;
		input.value = '';
		const toId = $('chat-to').value || undefined;
		run(() => meeting.sendMessage(text, { toId }));
	});
}

/** Run an SDK call and show its error, if any, as a toast. */
async function run(fn) {
	try {
		await fn();
	} catch (err) {
		toast(withErrorId(err.message || String(err), err), { error: true });
	} finally {
		renderControls();
	}
}

function renderAll() {
	renderControls();
	renderPeople();
	renderChat();
}

function renderControls() {
	if (!meeting?.local) return;
	setRoundButton($('mic-btn'), !meeting.isMicEnabled, 'microphone', 'fa-microphone', 'fa-microphone-slash');
	setRoundButton($('cam-btn'), !meeting.isCameraEnabled, 'camera', 'fa-video', 'fa-video-slash');
	$('screen-btn').classList.toggle('active', meeting.isScreenSharing);
	$('screen-btn').title = meeting.isScreenSharing ? 'Stop presenting' : 'Present your screen';
	const hand = meeting.local.handRaised;
	$('hand-btn').classList.toggle('active', hand);
	$('hand-btn').classList.toggle('hand-on', hand);
	$('hand-btn').title = hand ? 'Lower hand' : 'Raise hand';
	$('people-count').textContent = String(meeting.allParticipants.length);
	$('lock-icon').classList.toggle('hide', !meeting.info?.locked);
	$('end-btn').classList.toggle('hide', meeting.local.role !== 'host');
	$('waiting-dot').classList.toggle('hide', !(meeting.canModerate && meeting.waitingRoom.length));
	$('people-btn').classList.toggle('active', panelView === 'people');
	$('chat-btn').classList.toggle('active', panelView === 'chat');
}

function setRoundButton(button, off, what, iconOn, iconOff) {
	button.classList.toggle('off', off);
	button.title = (off ? 'Turn on ' : 'Turn off ') + what;
	const icon = button.querySelector('i');
	icon.classList.toggle(iconOn, !off);
	icon.classList.toggle(iconOff, off);
}

// ================================================================ side panel

function togglePanel(view) {
	panelView = panelView === view ? null : view;
	$('panel').classList.toggle('hide', !panelView);
	$('people-panel').classList.toggle('hide', panelView !== 'people');
	$('chat-panel').classList.toggle('hide', panelView !== 'chat');
	$('panel-title').textContent = panelView === 'chat' ? 'In-call messages' : 'People';
	if (panelView === 'chat') {
		$('chat-dot').classList.add('hide');
		$('chat-input').focus();
	}
	renderAll();
}

function renderPeople() {
	if (!meeting?.local || panelView !== 'people') return;
	const mod = meeting.canModerate;
	const isHost = meeting.local.role === 'host';

	$('moderation').classList.toggle('hide', !mod);
	$('lock-toggle').checked = !!meeting.info?.locked;
	$('waiting-toggle').checked = !!meeting.info?.waitingRoomEnabled;

	$('waiting-section').classList.toggle('hide', !(mod && meeting.waitingRoom.length));
	$('waiting-list').replaceChildren(
		...meeting.waitingRoom.map((w) =>
			el('li', {}, [
				el('div', { class: 'avatar-sm', text: w.displayName[0] }),
				el('div', { class: 'who' }, [el('div', { class: 'name', text: w.displayName })]),
				el('div', { class: 'actions' }, [
					el('button', { class: 'link-btn', text: 'Admit', onclick: () => run(() => meeting.admit(w.id)) }),
					el('button', { class: 'link-btn', text: 'Deny', onclick: () => run(() => meeting.deny(w.id)) }),
				]),
			]),
		),
	);

	const roleLabel = { host: 'Meeting host', cohost: 'Co-host', participant: '' };
	$('people-list').replaceChildren(
		...meeting.allParticipants.map((p) => {
			const actions = [];
			if (mod && !p.isLocal) {
				if (!p.micMuted) actions.push(iconButton('fa-microphone-slash', 'Mute', () => meeting.muteParticipant(p.id)));
				else actions.push(iconButton('fa-microphone', 'Ask to unmute', () => meeting.requestUnmute(p.id)));
				if (!p.cameraOff) actions.push(iconButton('fa-video-slash', 'Turn off camera', () => meeting.stopParticipantVideo(p.id)));
				if (p.handRaised) actions.push(iconButton('fa-hand', 'Lower hand', () => meeting.lowerParticipantHand(p.id)));
				if (isHost && p.role === 'participant') actions.push(iconButton('fa-user-shield', 'Make co-host', () => meeting.setRole(p.id, 'cohost')));
				if (isHost && p.role === 'cohost') actions.push(iconButton('fa-user', 'Remove co-host', () => meeting.setRole(p.id, 'participant')));
				if (isHost) actions.push(iconButton('fa-crown', 'Make host', () => meeting.setRole(p.id, 'host')));
				if (isHost || p.role !== 'host') {
					actions.push(iconButton('fa-user-minus', 'Remove from meeting', () => meeting.removeParticipant(p.id), true));
				}
			}
			return el('li', {}, [
				el('div', { class: 'avatar-sm', text: p.displayName[0] }),
				el('div', { class: 'who' }, [
					el('div', { class: 'name', text: p.isLocal ? `${p.displayName} (You)` : p.displayName }),
					roleLabel[p.role] ? el('div', { class: 'role', text: roleLabel[p.role] }) : null,
				]),
				el('div', { class: 'state' }, [
					p.handRaised ? el('i', { class: 'fa-solid fa-hand', title: 'Hand raised' }) : null,
					p.micMuted ? el('i', { class: 'fa-solid fa-microphone-slash', title: 'Muted' }) : null,
				]),
				el('div', { class: 'actions' }, actions),
			]);
		}),
	);
}

function iconButton(icon, title, action, danger = false) {
	return el('button', { class: 'icon-btn' + (danger ? ' danger' : ''), title, onclick: () => run(action) }, [
		el('i', { class: 'fa-solid ' + icon }),
	]);
}

function renderChat() {
	if (!meeting?.local) return;
	// Recipient picker
	const select = $('chat-to');
	const current = select.value;
	select.replaceChildren(
		el('option', { value: '', text: 'Everyone' }),
		...meeting.participants.map((p) => el('option', { value: p.id, text: `${p.displayName} (private)` })),
	);
	select.value = meeting.getParticipant(current) ? current : '';

	if (panelView !== 'chat') return;
	const list = $('chat-list');
	if (!meeting.messages.length) {
		list.replaceChildren(el('li', { class: 'chat-empty', text: 'Messages can only be seen by people in the call.' }));
		return;
	}
	const nameOf = (id) => (id === meeting.local.id ? 'You' : meeting.getParticipant(id)?.displayName ?? 'someone');
	list.replaceChildren(
		...meeting.messages.map((m) =>
			el('li', {}, [
				el('div', { class: 'meta' }, [
					el('strong', { text: m.fromId === meeting.local.id ? 'You' : m.fromName }),
					document.createTextNode(new Date(m.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
					m.toId ? el('span', { class: 'private', text: `privately to ${nameOf(m.toId)}` }) : null,
				]),
				el('div', { class: 'text', text: m.text }),
			]),
		),
	);
	list.scrollTop = list.scrollHeight;
}

// ================================================================ screens & helpers

function showScreen(name) {
	for (const id of ['lobby', 'waiting', 'meeting', 'ended']) $(id).classList.toggle('hide', id !== name);
	if (name === 'meeting') layoutGrid();
}

/** Adds the error id support asks for, when the SDK gave one: "This meeting is locked. (Error 20005)". */
function withErrorId(text, err) {
	return err && err.errorId ? `${text} (Error ${err.errorId})` : text;
}

function showJoinError(text) {
	$('join-error').textContent = text;
}

function setJoinBusy(busy) {
	$('display-name').disabled = busy;
	$('join-btn').disabled = busy;
	$('join-btn').textContent = busy ? 'Joining…' : 'Join now';
}

function toast(text, { error = false, action, onAction } = {}) {
	const node = el('div', { class: 'toast' + (error ? ' error' : '') }, [el('span', { text })]);
	if (action) {
		node.append(el('button', { text: action, onclick: () => { node.remove(); onAction(); } }));
	}
	$('toasts').append(node);
	setTimeout(() => node.remove(), action ? 8000 : error ? 6000 : 3500);
	return node;
}

function startClock() {
	const tick = () => {
		$('clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	};
	tick();
	setInterval(tick, 10000);
}
