<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { applyScoreAction, type ScoreHistoryRow } from '$lib/score-history.js';
	import type { MatchState, DesignTemplate, Team, SetTimeline, TimelineEvent } from '$lib/types.js';
	import QRCode from 'qrcode';
	import MatchLayoutOverride from '$lib/components/MatchLayoutOverride.svelte';
	import ScoreboardPreview from '$lib/components/ScoreboardPreview.svelte';
	import Logo from '$lib/components/brand/Logo.svelte';
	import Trophy from 'lucide-svelte/icons/trophy';
	import { KButton } from '$lib/components/k/index.js';
	import LineupCard from '$lib/components/lineup/LineupCard.svelte';
	import { createHttpLineupApi } from '$lib/lineup-client.js';
	import { toLineupMatchInfo } from '$lib/lineup.js';
	import { matchOverlayPath } from '$lib/overlay-url.js';

	let { data } = $props();

	const matchId = $derived(parseInt(page.params.matchId ?? '0'));
	const lineupApi = $derived(createHttpLineupApi(`/api/matches/${matchId}/lineup`));
	let starting = $state(false);
	let startError = $state<string | null>(null);
	let match = $state<MatchState | null>(null);
	let matchTimeouts = $state({ home: 0, guest: 0 });
	// Kept locally after score actions so a point redraws only what changed, see applyScoreAction.
	let scoreHistory = $state<ScoreHistoryRow[]>([]);
	let loading = $state(false);
	let activeTimeout = $state<{ team: Team; teamName: string; secondsLeft: number } | null>(null);
	let timeoutInterval: ReturnType<typeof setInterval> | null = null;

	// Dialog state
	let advancedOpen = $state(false);
	let advancedDialogEl = $state<HTMLDialogElement | null>(null);
	let settingsOpen = $state(false);
	let settingsDialogEl = $state<HTMLDialogElement | null>(null);

	// Settings edit state
	let editHomeName = $state('');
	let editGuestName = $state('');
	let editHomeJersey = $state('#000000');
	let editGuestJersey = $state('#000000');
	let editShowJerseyColors = $state(false);
	let editHomeLogo = $state('');
	let editGuestLogo = $state('');

	// Design template selection
	let designTemplates = $state<DesignTemplate[]>(untrack(() => data.designTemplates ?? []));
	let selectedTemplateId = $state<number | null>(null);

	let settingsDirty = $derived(
		editHomeName !== (match?.homeTeamName ?? '') ||
			editGuestName !== (match?.guestTeamName ?? '') ||
			editHomeJersey !== (match?.homeJerseyColor ?? '#000000') ||
			editGuestJersey !== (match?.guestJerseyColor ?? '#000000') ||
			editShowJerseyColors !== (match?.showJerseyColors ?? false) ||
			editHomeLogo !== (match?.homeTeamLogo ?? '') ||
			editGuestLogo !== (match?.guestTeamLogo ?? '') ||
			selectedTemplateId !== (match?.designTemplateId ?? null)
	);

	$effect(() => {
		match = data.activeMatch;
		matchTimeouts = data.timeouts;
		scoreHistory = data.scoreHistory;
	});

	$effect(() => {
		if (advancedDialogEl) {
			if (advancedOpen) advancedDialogEl.showModal();
			else advancedDialogEl.close();
		}
	});

	$effect(() => {
		if (settingsDialogEl) {
			if (settingsOpen) settingsDialogEl.showModal();
			else settingsDialogEl.close();
		}
	});

	async function startScoring() {
		starting = true;
		startError = null;
		try {
			const res = await fetch(`/api/matches/${matchId}/activate`, { method: 'POST' });
			if (res.ok) await invalidateAll();
			else startError = 'Scoring konnte nicht gestartet werden, bitte nochmals versuchen';
		} catch (error) {
			if (!(error instanceof TypeError)) throw error;
			startError = 'Keine Verbindung, Scoring nicht gestartet';
		} finally {
			starting = false;
		}
	}

	async function api(body: Record<string, unknown>) {
		if (loading) return;
		loading = true;
		try {
			const res = await fetch(`/api/matches/${matchId}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const updated = await res.json();
			if (res.ok) {
				const previous = match;
				match = updated;
				const history =
					typeof body.action === 'string' && previous
						? applyScoreAction(scoreHistory, data.timeoutHistory, body.action, previous, updated)
						: null;
				if (history) scoreHistory = history;
				else invalidateAll();
			}
		} finally {
			loading = false;
		}
	}

	function addPoint(team: Team) {
		if (!match) return;
		api({ action: 'addPoint', team });
	}

	function removePoint(team: Team) {
		if (!match) return;
		api({ action: 'removePoint', team });
	}

	function addSet(team: Team) {
		if (!match) return;
		api({ action: 'addSet', team });
	}

	function removeSet(team: Team) {
		if (!match) return;
		api({ action: 'removeSet', team });
	}

	function switchService() {
		if (!match) return;
		api({ action: 'switchService' });
	}

	function resetMatch() {
		if (!match) return;
		if (!confirm('Match wirklich zurücksetzen?')) return;
		api({ action: 'reset' });
	}

	function undo() {
		if (!match) return;
		api({ action: 'undo' });
	}

	async function callTimeout(team: Team) {
		if (!match || activeTimeout) return;
		const res = await fetch(`/api/matches/${matchId}/timeout`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ team })
		});
		if (res.ok) {
			matchTimeouts = {
				...matchTimeouts,
				[team]: matchTimeouts[team] + 1
			};
			invalidateAll();
			const teamName = team === 'home' ? match.homeTeamName : match.guestTeamName;
			activeTimeout = { team, teamName, secondsLeft: 30 };
			if (timeoutInterval) clearInterval(timeoutInterval);
			timeoutInterval = setInterval(() => {
				if (!activeTimeout) return;
				activeTimeout = { ...activeTimeout, secondsLeft: activeTimeout.secondsLeft - 1 };
				if (activeTimeout.secondsLeft <= 0) {
					if (timeoutInterval) clearInterval(timeoutInterval);
					timeoutInterval = null;
					activeTimeout = null;
				}
			}, 1000);
		}
	}

	async function updateSettings(field: string, value: unknown) {
		if (!match) return;
		await api({ [field]: value });
	}

	async function cancelTimeout() {
		if (!match || !activeTimeout) return;
		if (!confirm('Auszeit falsch eingegeben?')) return;
		const res = await fetch(`/api/matches/${matchId}/timeout`, {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ team: activeTimeout.team })
		});
		if (res.ok) {
			matchTimeouts = {
				...matchTimeouts,
				[activeTimeout.team]: Math.max(0, matchTimeouts[activeTimeout.team] - 1)
			};
			if (timeoutInterval) clearInterval(timeoutInterval);
			timeoutInterval = null;
			activeTimeout = null;
			invalidateAll();
		}
	}

	function copyOverlayLink() {
		navigator.clipboard.writeText(`${window.location.origin}${matchOverlayPath(matchId, data.overlayDesign.overlayToken)}`);
	}

	function lightenHex(hex: string, amount = 16): string {
		const r = Math.min(255, parseInt(hex.slice(1, 3), 16) + amount);
		const g = Math.min(255, parseInt(hex.slice(3, 5), 16) + amount);
		const b = Math.min(255, parseInt(hex.slice(5, 7), 16) + amount);
		return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
	}

	function openSettings() {
		editHomeName = match?.homeTeamName ?? '';
		editGuestName = match?.guestTeamName ?? '';
		editHomeJersey = match?.homeJerseyColor ?? '#000000';
		editGuestJersey = match?.guestJerseyColor ?? '#000000';
		editShowJerseyColors = match?.showJerseyColors ?? false;
		editHomeLogo = match?.homeTeamLogo ?? '';
		editGuestLogo = match?.guestTeamLogo ?? '';
		selectedTemplateId = match?.designTemplateId ?? null;
		settingsOpen = true;
	}

	async function saveSettings() {
		if (!match || !settingsDirty) return;
		const payload: Record<string, unknown> = {
			homeTeamName: editHomeName,
			guestTeamName: editGuestName,
			homeJerseyColor: editHomeJersey,
			guestJerseyColor: editGuestJersey,
			showJerseyColors: editShowJerseyColors,
			homeTeamLogo: editHomeLogo || null,
			guestTeamLogo: editGuestLogo || null
		};
		if (selectedTemplateId !== (match.designTemplateId ?? null)) {
			payload.designTemplateId = selectedTemplateId;
		}
		await api(payload);
		settingsOpen = false;
	}

	const homeWon = $derived(match?.status === 'finished' && (match?.homeSets ?? 0) > (match?.guestSets ?? 0));
	const guestWon = $derived(match?.status === 'finished' && (match?.guestSets ?? 0) > (match?.homeSets ?? 0));

	// Share control token
	let controlToken = $state<string | null>(null);
	let controlTokenLoading = $state(false);
	let controlTokenCopied = $state(false);
	let showQr = $state(false);
	let qrDataUrl = $state<string | null>(null);

	$effect(() => {
		if (showQr && controlToken && typeof window !== 'undefined') {
			const url = `${window.location.origin}/c/${controlToken}`;
			const css = getComputedStyle(document.documentElement);
			QRCode.toDataURL(url, { width: 200, margin: 2, color: { dark: css.getPropertyValue('--paper').trim(), light: css.getPropertyValue('--ink').trim() } })
				.then(d => { qrDataUrl = d; });
		} else if (!showQr) {
			qrDataUrl = null;
		}
	});

	$effect(() => {
		controlToken = data.controlToken ?? null;
	});

	async function generateControlToken() {
		controlTokenLoading = true;
		try {
			const res = await fetch(`/api/matches/${matchId}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'generateControlToken' })
			});
			if (res.ok) {
				const result = await res.json();
				controlToken = result.controlToken;
			}
		} finally {
			controlTokenLoading = false;
		}
	}

	function copyControlLink() {
		if (!controlToken) return;
		navigator.clipboard.writeText(`${window.location.origin}/c/${controlToken}`);
		controlTokenCopied = true;
		setTimeout(() => { controlTokenCopied = false; }, 2000);
	}

	// Permalink overlay
	let permalinkMatchId = $state<number | null>(null);
	let permalinkHome = $state<string | null>(null);
	let permalinkGuest = $state<string | null>(null);
	let permalinkLoading = $state(false);
	let showPermalinkConfirm = $state(false);

	$effect(() => {
		permalinkMatchId = data.permalinkOverlayMatchId ?? null;
	});

	const isPermalinked = $derived(permalinkMatchId === matchId);
	const permalinkUrl = $derived(`${page.url.origin}/overlay/${data.overlaySlug}`);

	async function setPermalink(enable: boolean) {
		permalinkLoading = true;
		try {
			const res = await fetch('/api/overlay/permalink', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ matchId: enable ? matchId : null })
			});
			if (res.ok) {
				const result = await res.json();
				permalinkMatchId = result.matchId;
				permalinkHome = result.homeTeamName;
				permalinkGuest = result.guestTeamName;
			}
		} finally {
			permalinkLoading = false;
			showPermalinkConfirm = false;
		}
	}

	async function handlePermalinkToggle() {
		if (isPermalinked) {
			await setPermalink(false);
			return;
		}
		// Check if another match is currently on permalink
		if (permalinkMatchId !== null && permalinkMatchId !== matchId) {
			// Fetch current permalink info
			const res = await fetch('/api/overlay/permalink');
			if (res.ok) {
				const result = await res.json();
				permalinkHome = result.homeTeamName;
				permalinkGuest = result.guestTeamName;
			}
			showPermalinkConfirm = true;
			return;
		}
		await setPermalink(true);
	}

	let setScoresExpanded = $derived(match?.showSetScores || match?.status === 'finished' || !!activeTimeout);

	let templateEdited = $derived(settingsOpen && selectedTemplateId !== (match?.designTemplateId ?? null));
	let previewTemplateId = $derived(templateEdited ? selectedTemplateId : data.overlayDesign.templateId);
	let previewHasCustomCode = $derived(
		templateEdited
			? !!designTemplates.find((t) => t.id === selectedTemplateId)?.customCode
			: data.overlayDesign.hasCustomCode
	);

	let setTimelines = $derived.by((): SetTimeline[] => {
		const history = scoreHistory;
		const tHistory = data.timeoutHistory;
		if (!history.length) return [];

		const setMap = new Map<number, typeof history>();
		for (const row of history) {
			const arr = setMap.get(row.currentSet) ?? [];
			arr.push(row);
			setMap.set(row.currentSet, arr);
		}

		const timelines: SetTimeline[] = [];
		for (const [setNum, rows] of setMap) {
			const events: TimelineEvent[] = [];
			const setTimeouts = tHistory.filter((t) => t.set === setNum);
			let tIdx = 0;

			for (let i = 1; i < rows.length; i++) {
				const prev = rows[i - 1];
				const curr = rows[i];

				while (tIdx < setTimeouts.length && setTimeouts[tIdx].createdAt < curr.createdAt) {
					events.push({
						type: 'timeout',
						team: setTimeouts[tIdx].team as Team,
						homePoints: prev.homePoints,
						guestPoints: prev.guestPoints
					});
					tIdx++;
				}

				if (curr.homePoints > prev.homePoints) {
					events.push({ type: 'point', team: 'home', homePoints: curr.homePoints, guestPoints: curr.guestPoints });
				} else if (curr.guestPoints > prev.guestPoints) {
					events.push({ type: 'point', team: 'guest', homePoints: curr.homePoints, guestPoints: curr.guestPoints });
				}
			}

			while (tIdx < setTimeouts.length) {
				const lastRow = rows[rows.length - 1];
				events.push({
					type: 'timeout',
					team: setTimeouts[tIdx].team as Team,
					homePoints: lastRow.homePoints,
					guestPoints: lastRow.guestPoints
				});
				tIdx++;
			}

			const setScores = match?.setScores ?? [];
			const finalScore = setNum <= setScores.length ? setScores[setNum - 1] : null;

			if (finalScore) {
				const winner: Team = finalScore.home > finalScore.guest ? 'home' : 'guest';
				events.push({ type: 'point', team: winner, homePoints: finalScore.home, guestPoints: finalScore.guest });
			}

			timelines.push({ set: setNum, events, finalScore });
		}

		return timelines;
	});
</script>

<svelte:head>
	<title>Match #{matchId} Scoring Control</title>
</svelte:head>

<div class="control">
	<header class="bar">
		<Logo variant="mark" heavy class="bar-mark" />
		<span class="k-mono kicker">/ {(match?.homeTeamName ?? `Match #${matchId}`).toUpperCase()}</span>
		{#if match?.status === 'live'}
			<span class="live-badge k-pill"><span class="live-dot k-live-dot"></span>LIVE</span>
		{/if}
	</header>

	<div class="nav-bar">
		{#if data.teamId}
			<a href="/teams/{data.teamId}" class="nav-link">&larr; Team</a>
		{:else}
			<a href="/teams" class="nav-link">&larr; Teams</a>
		{/if}
		<button onclick={copyOverlayLink} class="nav-link" title="Overlay-Link kopieren">Overlay-Link</button>
		<button onclick={openSettings} class="nav-link nav-link-right">Einstellungen</button>
	</div>

	{#if !match}
		{#if data.preMatch}
			<div class="grid-layout">
				<div class="card col-span-full">
					<div class="card-header">
						<h2>Scoring</h2>
					</div>
					<div class="card-body">
						<p class="text-gray-400">Das Spiel hat noch nicht begonnen.</p>
						<KButton variant="primary" onclick={startScoring} disabled={starting}>Scoring starten</KButton>
						{#if startError}
							<p class="start-error">{startError}</p>
						{/if}
					</div>
				</div>
				<!-- A lineup error must never take the scoring controls down with it. -->
				<svelte:boundary onerror={(error) => console.error('[lineup] card failed to render:', error)}>
					<LineupCard match={data.preMatch} api={lineupApi} />
					{#snippet failed()}{/snippet}
				</svelte:boundary>
			</div>
		{:else}
			<div class="start-screen">
				<p class="text-gray-400">Match nicht gefunden</p>
			</div>
		{/if}
	{:else}
		<div class="grid-layout">
			<!-- Scoring Card (merged: preview + scoring) -->
			<div class="card col-span-full">
				<div class="card-header">
					<h2>Scoring</h2>
					<label class="toggle-label">
						Satzresultate
						<button
							class="toggle"
							class:active={match.showSetScores}
							onclick={() => updateSettings('showSetScores', !match?.showSetScores)}
							aria-label="Satzresultate anzeigen"
						>
							<span class="toggle-knob"></span>
						</button>
					</label>
				</div>
				<div class="card-body flex items-center justify-center">
					<ScoreboardPreview
						{match}
						homeTimeoutsUsed={matchTimeouts.home}
						guestTimeoutsUsed={matchTimeouts.guest}
						timeoutTeam={activeTimeout?.team ?? null}
						hasCustomCode={previewHasCustomCode}
						templateId={previewTemplateId}
						overlayToken={data.overlayDesign.overlayToken}
						layoutId={data.overlayDesign.scoreboardLayout}
						options={data.overlayDesign.scoreboardOptions}
					/>
				</div>

				{#if match.setScores.length > 0}
					<div class="set-scores">
						{#each match.setScores as s, i}
							<span class="set-badge" style:border-color={s.home > s.guest ? match.homeJerseyColor : match.guestJerseyColor}>S{i + 1}: {s.home}-{s.guest}</span>
						{/each}
					</div>
				{/if}

				<div class="timeout-info">
					<span class="timeout-info-team">{match.homeTeamName}: {matchTimeouts.home}/2 Auszeiten</span>
					<span class="timeout-info-team">{match.guestTeamName}: {matchTimeouts.guest}/2 Auszeiten</span>
				</div>

				<div class="scoring-grid">
					<div class="scoring-team">
						<div class="scoring-team-header">
							<span class="font-bold">{match.homeTeamName}</span>
							{#if match.serviceTeam === 'home'}<span class="serve-dot" aria-label="Aufschlag"></span>{/if}
						</div>
						<div class="points k-mono">{match.homePoints}</div>
						<div class="team-meta k-mono">
							<span>SETS {match.homeSets}</span>
							<span class="to">TO
								<span class="to-dot" class:used={matchTimeouts.home >= 1}></span>
								<span class="to-dot" class:used={matchTimeouts.home >= 2}></span>
							</span>
						</div>
						{#if match?.status === 'finished'}
							<div class="finished-banner {homeWon ? 'banner-winner' : 'banner-loser'}">
								<div class="banner-icon">{#if homeWon}<Trophy size="28" strokeWidth="1.5" />{/if}</div>
								<div class="banner-result">{homeWon ? 'Sieger' : 'Verlierer'}</div>
								<div class="banner-sets">{match.homeSets} {match.homeSets === 1 ? 'Satz' : 'Sätze'}</div>
							</div>
						{:else}
							<div class="scoring-team-btns">
								<button onclick={() => addPoint('home')} disabled={!!activeTimeout} class="btn-point">+ Punkt</button>
								<button onclick={() => removePoint('home')} disabled={!!activeTimeout} class="btn-action btn-minus">&minus; Punkt</button>
								<div class="scoring-secondary">
									<button onclick={() => callTimeout('home')} disabled={matchTimeouts.home >= 2 || !!activeTimeout} class="btn-action">Timeout</button>
									<button onclick={() => { if (match?.serviceTeam !== 'home') switchService(); }} class="btn-service" class:btn-service-active={match?.serviceTeam === 'home'} disabled={match?.serviceTeam === 'home'}>
										Service
									</button>
								</div>
							</div>
						{/if}
					</div>
					<div class="scoring-team">
						<div class="scoring-team-header">
							<span class="font-bold">{match.guestTeamName}</span>
							{#if match.serviceTeam === 'guest'}<span class="serve-dot" aria-label="Aufschlag"></span>{/if}
						</div>
						<div class="points k-mono">{match.guestPoints}</div>
						<div class="team-meta k-mono">
							<span>SETS {match.guestSets}</span>
							<span class="to">TO
								<span class="to-dot" class:used={matchTimeouts.guest >= 1}></span>
								<span class="to-dot" class:used={matchTimeouts.guest >= 2}></span>
							</span>
						</div>
						{#if match?.status === 'finished'}
							<div class="finished-banner {guestWon ? 'banner-winner' : 'banner-loser'}">
								<div class="banner-icon">{#if guestWon}<Trophy size="28" strokeWidth="1.5" />{/if}</div>
								<div class="banner-result">{guestWon ? 'Sieger' : 'Verlierer'}</div>
								<div class="banner-sets">{match.guestSets} {match.guestSets === 1 ? 'Satz' : 'Sätze'}</div>
							</div>
						{:else}
							<div class="scoring-team-btns">
								<button onclick={() => addPoint('guest')} disabled={!!activeTimeout} class="btn-point">+ Punkt</button>
								<button onclick={() => removePoint('guest')} disabled={!!activeTimeout} class="btn-action btn-minus">&minus; Punkt</button>
								<div class="scoring-secondary">
									<button onclick={() => callTimeout('guest')} disabled={matchTimeouts.guest >= 2 || !!activeTimeout} class="btn-action">Timeout</button>
									<button onclick={() => { if (match?.serviceTeam !== 'guest') switchService(); }} class="btn-service" class:btn-service-active={match?.serviceTeam === 'guest'} disabled={match?.serviceTeam === 'guest'}>
										Service
									</button>
								</div>
							</div>
						{/if}
					</div>
				</div>

				{#if activeTimeout}
					<div class="timeout-banner">
						Auszeit {activeTimeout.teamName}: {activeTimeout.secondsLeft}s
						<button onclick={cancelTimeout} class="btn-timeout-cancel">Abbrechen</button>
					</div>
				{/if}

				<div class="scoring-actions">
					<button onclick={() => advancedOpen = true} class="btn-action">Erweitert</button>
					<button onclick={undo} class="btn-action">Rückgängig</button>
				</div>
			</div>

			<!-- A lineup error must never take the scoring controls down with it. -->
			<svelte:boundary onerror={(error) => console.error('[lineup] card failed to render:', error)}>
				<LineupCard match={toLineupMatchInfo(match)} api={lineupApi} />
				{#snippet failed()}{/snippet}
			</svelte:boundary>

			<!-- Spielverlauf Card -->
			{#if setTimelines.length > 0}
				<div class="card col-span-full">
					<div class="card-header">
						<h2>Spielverlauf</h2>
					</div>
					<div class="card-body">
						{#each setTimelines.toReversed() as timeline (timeline.set)}
							{#each timeline.events.toReversed() as evt, i (timeline.events.length - 1 - i)}
								<div class="history-row k-mono">
									<span class="history-set">S{timeline.set}</span>
									<span class="history-score">{evt.type === 'point' ? `${evt.homePoints}:${evt.guestPoints}` : 'TO'}</span>
									<span class="history-team">{evt.type === 'timeout' ? 'TIMEOUT ' : ''}{evt.team === 'home' ? match?.homeTeamName : match?.guestTeamName}</span>
								</div>
							{/each}
						{/each}
					</div>
				</div>
			{/if}

			<div class="card col-span-full">
			<div class="card-header">
				<h2>Link teilen</h2>
			</div>
			<div class="card-body">
				{#if controlToken}
					<p class="text-sm text-gray-400">Freigabe-Link für dieses Spiel:</p>
					<div class="share-link-row">
						<input
							type="text"
							readonly
							value="{typeof window !== 'undefined' ? window.location.origin : ''}/c/{controlToken}"
							class="field-input share-link-input"
						/>
						<button onclick={copyControlLink} class="btn-action btn-copy">
							{controlTokenCopied ? 'Kopiert' : 'Kopieren'}
						</button>
					</div>
					<button onclick={() => showQr = !showQr} class="btn-action" style="margin-top: 8px;">
						{showQr ? 'QR verbergen' : 'QR-Code'}
					</button>
					{#if showQr && qrDataUrl}
						<img src={qrDataUrl} alt="QR-Code für Freigabe-Link" class="qr-image" />
					{/if}
				{:else}
					<p class="text-sm text-gray-400">Erstelle einen Link, mit dem andere ohne Login dieses Spiel steuern können.</p>
					<button onclick={generateControlToken} disabled={controlTokenLoading} class="btn-action">
						{controlTokenLoading ? 'Wird erstellt…' : 'Freigabe-Link erstellen'}
					</button>
				{/if}
			</div>
		</div>

	{#if page.data.isAdmin}
			<div class="card col-span-full">
				<div class="card-header">
					<h2>Permalink-Overlay</h2>
				</div>
				<div class="card-body">
					<div class="permalink-row">
						<div>
							<p class="text-sm text-gray-400">Auf <code class="permalink-code">{permalinkUrl}</code> anzeigen</p>
							{#if isPermalinked}
								<p class="permalink-status permalink-active">Dieses Spiel wird aktuell auf dem Permalink angezeigt</p>
							{:else if permalinkMatchId !== null}
								<p class="permalink-status">Anderes Spiel aktiv auf dem Permalink</p>
							{/if}
						</div>
						<button
							onclick={handlePermalinkToggle}
							disabled={permalinkLoading}
							class="toggle {isPermalinked ? 'active' : ''}"
							aria-label="Auf Permalink anzeigen"
						>
							<span class="toggle-knob"></span>
						</button>
					</div>

					{#if showPermalinkConfirm}
						<div class="permalink-confirm">
							<p>
								{permalinkHome ?? '?'} vs {permalinkGuest ?? '?'} wird gerade auf dem Permalink angezeigt. Ersetzen?
							</p>
							<div class="permalink-confirm-actions">
								<button onclick={() => setPermalink(true)} disabled={permalinkLoading} class="btn-primary">
									Ersetzen
								</button>
								<button onclick={() => { showPermalinkConfirm = false; }} class="btn-action">
									Abbrechen
								</button>
							</div>
						</div>
					{/if}
				</div>
			</div>
		{/if}
		</div>

			<!-- Advanced Dialog -->
		<dialog bind:this={advancedDialogEl} class="dialog" onclose={() => advancedOpen = false} onclick={(e) => { if (e.target === e.currentTarget) advancedOpen = false; }}>
			<div class="dialog-header">
				<h3>Erweitert</h3>
				<button class="dialog-close" onclick={() => advancedOpen = false}>&times;</button>
			</div>
			<div class="dialog-body">
				<div class="advanced-grid">
					<div class="advanced-team">
						<div class="advanced-team-header">{match?.homeTeamName}</div>
						<button onclick={() => removePoint('home')} class="btn-action">&minus; Punkt</button>
						<button onclick={() => addSet('home')} class="btn-action">+ Satz</button>
						<button onclick={() => removeSet('home')} class="btn-action">&minus; Satz</button>
					</div>
					<div class="advanced-team">
						<div class="advanced-team-header">{match?.guestTeamName}</div>
						<button onclick={() => removePoint('guest')} class="btn-action">&minus; Punkt</button>
						<button onclick={() => addSet('guest')} class="btn-action">+ Satz</button>
						<button onclick={() => removeSet('guest')} class="btn-action">&minus; Satz</button>
					</div>
				</div>
			</div>
			<div class="dialog-footer">
				<button onclick={resetMatch} class="btn-action btn-action-danger">Reset</button>
			</div>
		</dialog>

		<!-- Settings Dialog -->
		<dialog bind:this={settingsDialogEl} class="dialog" onclose={() => settingsOpen = false} onclick={(e) => { if (e.target === e.currentTarget) settingsOpen = false; }}>
			<div class="dialog-header">
				<h3>Einstellungen</h3>
				<button class="dialog-close" onclick={() => settingsOpen = false}>&times;</button>
			</div>
			<div class="dialog-body">
				<div class="dialog-section">
					<h4 class="dialog-section-title">Teamnamen</h4>
					<label class="field-label">
						Heimteam
						<input type="text" bind:value={editHomeName} class="field-input" />
					</label>
					<label class="field-label">
						Gastteam
						<input type="text" bind:value={editGuestName} class="field-input" />
					</label>
				</div>
				<div class="dialog-section">
					<div class="dialog-section-row">
						<h4 class="dialog-section-title">Trikotfarben</h4>
						<label class="toggle-label toggle-label-start">
							Sichtbar
							<button class="toggle" class:active={editShowJerseyColors} onclick={() => editShowJerseyColors = !editShowJerseyColors} aria-label="Trikotfarben sichtbar">
								<span class="toggle-knob"></span>
							</button>
						</label>
					</div>
					<div class="color-row-compact">
						<div class="color-field-inline">
							<input type="color" bind:value={editHomeJersey} class="color-picker" />
							<span class="text-sm text-gray-400">Heim</span>
						</div>
						<div class="color-field-inline">
							<input type="color" bind:value={editGuestJersey} class="color-picker" />
							<span class="text-sm text-gray-400">Gast</span>
						</div>
					</div>
				</div>
				<div class="dialog-section">
					<h4 class="dialog-section-title">Team-Logos</h4>
					<label class="field-label">
						Heim-Logo (URL)
						<input type="text" bind:value={editHomeLogo} class="field-input" placeholder="https://…" />
					</label>
					{#if editHomeLogo}
						<img src="/api/image-proxy?url={encodeURIComponent(editHomeLogo)}" alt="" class="logo-preview" />
					{/if}
					<label class="field-label">
						Gast-Logo (URL)
						<input type="text" bind:value={editGuestLogo} class="field-input" placeholder="https://…" />
					</label>
					{#if editGuestLogo}
						<img src="/api/image-proxy?url={encodeURIComponent(editGuestLogo)}" alt="" class="logo-preview" />
					{/if}
				</div>
				{#if designTemplates.length > 0}
				<div class="dialog-section">
					<h4 class="dialog-section-title">Overlay-Design</h4>
					<select
						class="field-input"
						value={selectedTemplateId ?? ''}
						onchange={(e) => { const v = (e.target as HTMLSelectElement).value; selectedTemplateId = v ? parseInt(v) : null; }}
					>
						<option value="">Kein Template</option>
						{#each designTemplates as template}
							<option value={template.id}>{template.name}{template.isDefault ? ' (Standard)' : ''}</option>
						{/each}
					</select>
				</div>
				{/if}
				<div class="dialog-section">
					<MatchLayoutOverride
						matchId={parseInt(page.params.matchId ?? '0')}
						current={data.scoreboardLayout ?? null}
						currentOptions={data.scoreboardOptions ?? null}
						orgDefault={data.orgDefaultLayout ?? null}
						onSaved={() => invalidateAll()}
					/>
				</div>
			</div>
			<div class="dialog-footer">
				<button onclick={() => settingsOpen = false} class="btn-action">
					{settingsDirty ? 'Abbrechen' : 'Schliessen'}
				</button>
				<button onclick={saveSettings} disabled={!settingsDirty} class="btn-primary">
					Speichern
				</button>
			</div>
		</dialog>
	{/if}
</div>

<style>
	.control {
		min-height: 100vh;
		background: var(--k-surface);
		color: var(--k-text);
		padding: 20px;
		font-family: var(--font-sans);
	}

	.bar {
		display: flex;
		align-items: center;
		gap: 12px;
		max-width: 1100px;
		margin: 0 auto 12px;
	}

	:global(.bar-mark) { height: 24px; width: auto; flex-shrink: 0; color: var(--k-text); }

	.kicker {
		margin: 0;
		font-size: 11px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--k-text-dim);
	}

	.live-badge {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 12px;
		background: var(--pulse);
		color: var(--ink);
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: var(--type-wght-bold);
		letter-spacing: 0.08em;
	}

	.live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--paper); }

	.serve-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--pulse); flex-shrink: 0; }

	.points {
		font-size: 96px;
		line-height: 1;
		font-weight: var(--type-wght-bold);
		letter-spacing: -0.04em;
		padding: 4px 0 12px;
		border-bottom: 1px solid var(--k-line);
	}

	.team-meta {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin: 8px 0 16px;
		font-size: 10px;
		letter-spacing: 0.08em;
		color: var(--k-text-dim);
	}

	.to { display: inline-flex; align-items: center; gap: 4px; }
	.to-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--k-text); border: 1px solid var(--k-text); }
	.to-dot.used { background: transparent; border-color: var(--k-text-dim); }

	.history-row {
		display: grid;
		grid-template-columns: 36px 64px 1fr;
		gap: 8px;
		padding: 8px 0;
		border-bottom: 1px solid var(--k-line);
		font-size: 12px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--k-text-mute);
	}

	.history-set { color: var(--k-text-dim); }
	.history-score { color: var(--k-text); font-weight: var(--type-wght-bold); }
	.history-team { text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	.nav-bar {
		display: flex;
		align-items: center;
		gap: 16px;
		max-width: 1100px;
		margin: 0 auto 16px;
	}

	.nav-link {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--k-text-dim);
		text-decoration: none;
		background: none;
		border: none;
		cursor: pointer;
		padding: 6px 0;
		transition: color var(--dur-fast) var(--ease-snap);
	}

	.nav-link:hover { color: var(--k-text); }
	.nav-link-right { margin-left: auto; }

	.start-error { margin: 0; font-size: 13px; color: var(--color-error); }

	.start-screen {
		display: flex;
		justify-content: center;
		align-items: center;
		min-height: 80vh;
	}

	.grid-layout {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
		max-width: 1100px;
		margin: 0 auto;
	}

	.col-span-full { grid-column: 1 / -1; }

	.card {
		background: var(--k-surface-alt);
		border: 1px solid var(--k-line);
		border-radius: 0;
		overflow: hidden;
	}

	.card-header {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 14px 20px;
		border-bottom: 1px solid var(--k-line);
		font-family: var(--font-display);
		font-weight: var(--type-wght-bold);
		font-size: 15px;
		letter-spacing: -0.01em;
	}

	.card-header h2 { margin: 0; font-size: 15px; letter-spacing: -0.01em; }

	.card-body {
		padding: 16px 20px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	/* Toggle */
	.toggle-label {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		color: var(--k-text-mute);
		font-weight: 400;
	}

	.toggle-label-start { margin-left: 0; }

	.toggle {
		position: relative;
		width: 44px;
		height: 24px;
		background: var(--k-line);
		border: none;
		border-radius: 0;
		cursor: pointer;
		transition: background var(--dur-fast) var(--ease-snap);
	}

	.toggle.active { background: var(--k-text); }

	.toggle-knob {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 20px;
		height: 20px;
		background: var(--k-surface);
		border-radius: 0;
		transition: transform var(--dur-fast) var(--ease-snap);
	}

	.toggle.active .toggle-knob { transform: translateX(20px); }

	/* Scoreboard preview */
	.logo-preview { height: 40px; margin: 4px 0; object-fit: contain; border-radius: 0; background: var(--grey-900); }

	.set-scores { display: flex; justify-content: center; gap: 8px; padding: 0 20px 16px; }

	.set-badge {
		background: var(--k-surface);
		color: var(--k-text-mute);
		padding: 4px 10px;
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.06em;
		font-variant-numeric: tabular-nums;
		border: 2px solid transparent;
	}

	.timeout-info {
		display: flex;
		justify-content: center;
		gap: 24px;
		padding: 8px 20px 16px;
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.06em;
		color: var(--k-text-mute);
		font-variant-numeric: tabular-nums;
	}

	.timeout-info-team { background: var(--k-surface); padding: 4px 12px; border: 1px solid var(--k-line); }

	/* Scoring grid */
	.scoring-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0;
		border-top: 1px solid var(--k-line);
	}

	.scoring-team { padding: 20px 24px; }
	.scoring-team:first-child { border-right: 1px solid var(--k-line); }

	.scoring-team-header {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 16px;
		font-size: 16px;
	}

	.btn-point {
		width: 100%;
		height: 72px;
		border: 1px solid var(--k-text);
		background: var(--k-text);
		color: var(--k-surface);
		font-family: var(--font-sans);
		font-size: 16px;
		font-weight: var(--type-wght-bold);
		border-radius: 0;
		cursor: pointer;
		margin-bottom: 8px;
	}

	.btn-point:disabled { opacity: 0.4; cursor: not-allowed; }

	.btn-point,
	.btn-action,
	.btn-service {
		transition: transform var(--dur-mid) var(--ease-glide), border-color var(--dur-fast) var(--ease-snap), background var(--dur-fast) var(--ease-snap);
	}

	.btn-point:active:not(:disabled),
	.btn-action:active:not(:disabled),
	.btn-service:active:not(:disabled) {
		transform: scale(0.94);
		transition-duration: var(--dur-fast);
		transition-timing-function: var(--ease-snap);
	}

	.scoring-team-btns .btn-minus { width: 100%; margin-bottom: 8px; }

	.scoring-secondary { display: flex; gap: 8px; }
	.scoring-secondary .btn-action,
	.scoring-secondary .btn-service { flex: 1; text-align: center; }

	.timeout-banner {
		background: color-mix(in srgb, var(--color-warning) 15%, transparent);
		border-top: 1px solid color-mix(in srgb, var(--color-warning) 40%, transparent);
		border-bottom: 1px solid color-mix(in srgb, var(--color-warning) 40%, transparent);
		color: var(--color-warning);
		text-align: center;
		padding: 10px 20px;
		font-weight: 700;
		font-size: 14px;
		letter-spacing: 0.04em;
		font-variant-numeric: tabular-nums;
	}

	.btn-timeout-cancel {
		margin-left: 16px;
		padding: 4px 12px;
		background: transparent;
		border: 1px solid color-mix(in srgb, var(--color-error) 50%, transparent);
		color: var(--color-error);
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		font-weight: 600;
		cursor: pointer;
		transition: background var(--dur-fast) var(--ease-snap), border-color var(--dur-fast) var(--ease-snap);
	}

	.btn-timeout-cancel:hover { background: color-mix(in srgb, var(--color-error) 15%, transparent); border-color: var(--color-error); }

	.scoring-actions {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: 16px 24px;
		border-top: 1px solid var(--k-line);
	}

	/* Buttons */
	.btn-action {
		padding: 9px 18px;
		border: 1px solid var(--k-line);
		background: transparent;
		color: var(--k-text);
		border-radius: 0;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		transition: border-color var(--dur-fast) var(--ease-snap), background var(--dur-fast) var(--ease-snap), color var(--dur-fast) var(--ease-snap);
	}

	.btn-action:hover { background: color-mix(in srgb, var(--k-text) 4%, transparent); border-color: var(--k-text-mute); color: var(--k-text); }
	.btn-action:disabled { opacity: 0.4; cursor: not-allowed; }

	.btn-action-danger { border-color: color-mix(in srgb, var(--color-error) 40%, transparent); background: transparent; color: var(--color-error); }
	.btn-action-danger:hover { background: color-mix(in srgb, var(--color-error) 12%, transparent); border-color: var(--color-error); color: var(--color-error); }

	.btn-service {
		padding: 9px 16px;
		border: 1px solid var(--k-line);
		background: transparent;
		color: var(--k-text-mute);
		border-radius: 0;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		transition: border-color var(--dur-fast) var(--ease-snap), color var(--dur-fast) var(--ease-snap), background var(--dur-fast) var(--ease-snap);
	}

	.btn-service:hover:not(:disabled) { border-color: var(--k-text-mute); color: var(--k-text); }

	.btn-service-active {
		background: var(--k-text);
		border-color: var(--k-text);
		color: var(--k-surface);
		cursor: default;
	}
	.btn-service-active:hover { background: var(--k-text); border-color: var(--k-text); color: var(--k-surface); }

	.btn-primary {
		padding: 10px 22px;
		background: var(--k-text);
		color: var(--k-surface);
		border: 1px solid var(--k-text);
		border-radius: 0;
		font-weight: 600;
		font-size: 13px;
		cursor: pointer;
		transition: background var(--dur-fast) var(--ease-snap), border-color var(--dur-fast) var(--ease-snap);
		text-align: center;
	}

	.btn-primary:hover { background: var(--k-text-mute); border-color: var(--k-text-mute); }
	.btn-primary:disabled { opacity: 0.4; cursor: not-allowed; }

	/* Dialogs */
	.dialog {
		background: var(--k-surface-alt);
		color: var(--k-text);
		border: 1px solid var(--k-line);
		border-radius: 0;
		padding: 0;
		max-width: 480px;
		width: 90vw;
		margin: auto;
	}

	.dialog::backdrop { background: color-mix(in srgb, var(--ink) 70%, transparent); }

	.dialog-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 16px 20px;
		border-bottom: 1px solid var(--k-line);
	}

	.dialog-header h3 {
		margin: 0;
		font-family: var(--font-display);
		font-weight: var(--type-wght-bold);
		font-size: 16px;
		letter-spacing: -0.01em;
	}

	.dialog-close {
		background: none;
		border: none;
		color: var(--k-text-dim);
		font-size: 24px;
		cursor: pointer;
		padding: 0;
		line-height: 1;
		transition: color var(--dur-fast) var(--ease-snap);
	}

	.dialog-close:hover { color: var(--k-text); }

	.dialog-body {
		padding: 16px 20px;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}

	.dialog-section {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.dialog-section-title {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--k-text-dim);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.16em;
	}

	.advanced-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0; }
	.advanced-team { display: flex; flex-direction: column; gap: 8px; padding: 0 12px; }
	.advanced-team:first-child { border-right: 1px solid var(--k-line); }
	.advanced-team-header { font-family: var(--font-display); font-size: 14px; font-weight: 700; margin-bottom: 4px; }
	.advanced-team .btn-action { width: 100%; text-align: center; }

	.dialog-footer {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
		padding: 16px 20px;
		border-top: 1px solid var(--k-line);
	}

	/* Form fields */
	.field-label {
		display: block;
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--k-text-mute);
	}

	.field-input {
		display: block;
		width: 100%;
		margin-top: 6px;
		padding: 10px 12px;
		background: var(--k-surface);
		border: 1px solid var(--k-line);
		border-radius: 0;
		color: var(--k-text);
		font-family: var(--font-sans);
		font-size: 14px;
		outline: none;
		transition: border-color var(--dur-fast) var(--ease-snap);
	}

	.field-input:focus { border-color: var(--color-focus); }

	.dialog-section-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
	.color-row-compact { display: flex; align-items: center; gap: 16px; }
	.color-field-inline { display: flex; align-items: center; gap: 8px; }
	.color-picker { width: 40px; height: 40px; border: none; border-radius: 0; cursor: pointer; padding: 0; }

	/* Share link */
	.share-link-row { display: flex; gap: 8px; align-items: center; }
	.share-link-input { flex: 1; font-size: 13px; font-family: monospace; }
	.btn-copy { white-space: nowrap; flex-shrink: 0; }

	/* Finished banners */
	.finished-banner {
		display: flex; flex-direction: column; align-items: center; justify-content: center;
		gap: 6px; padding: 24px 16px; border-radius: 0; text-align: center; min-height: 120px;
	}
	.banner-winner { background: transparent; border: 1px solid var(--k-text); color: var(--k-text); }
	.banner-loser  { background: color-mix(in srgb, var(--k-text) 6%, transparent); border: 1px solid var(--k-line); color: var(--k-text-mute); }
	.banner-icon   { font-size: 1.5rem; line-height: 1; }
	.banner-result { font-size: 1.1rem; font-weight: 700; }
	.banner-sets   { font-size: 0.85rem; opacity: 0.8; }

	/* QR code */
	.qr-image { display: block; margin: 12px 0; width: 160px; height: 160px; border-radius: 0; }

	/* Utilities */
	.font-bold { font-weight: 700; }
	.text-sm { font-size: 13px; }
	.text-gray-400 { color: var(--k-text-mute); }
	.flex { display: flex; }
	.items-center { align-items: center; }
	.justify-center { justify-content: center; }

	/* Permalink */
	.permalink-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
	.permalink-code { font-family: var(--font-mono); color: var(--k-text); font-size: 12px; }
	.permalink-status { font-size: 11px; margin-top: 4px; color: var(--k-text-dim); }
	.permalink-status.permalink-active { color: var(--k-text); }
	.permalink-confirm {
		margin-top: 12px;
		padding: 12px;
		background: var(--k-surface);
		border: 1px solid var(--k-line);
		font-size: 13px;
	}
	.permalink-confirm p { margin: 0 0 10px; color: var(--k-text); }
	.permalink-confirm-actions { display: flex; gap: 8px; }
	.permalink-confirm-actions .btn-primary,
	.permalink-confirm-actions .btn-action { padding: 6px 14px; font-size: 12px; }

	/* Mobile bottom-sheet dialogs */
	@media (max-width: 600px) {
		.dialog {
			width: 100vw;
			max-width: 100vw;
			margin: auto 0 0;
			max-height: 90vh;
			border-left: none;
			border-right: none;
			border-bottom: none;
			animation: sheet-up var(--dur-mid) var(--ease-snap);
		}
		.dialog[open] {
			top: auto;
			bottom: 0;
		}
		.dialog::backdrop {
			animation: backdrop-fade var(--dur-mid) var(--ease-snap);
		}
	}

	@keyframes sheet-up {
		from { transform: translateY(100%); }
		to { transform: translateY(0); }
	}
	@keyframes backdrop-fade {
		from { opacity: 0; }
		to { opacity: 1; }
	}

	@media (max-width: 480px) {
		.control { padding: 8px; }
		.nav-bar { margin-bottom: 8px; }
		.card-header { padding: 10px 12px; }
		.card-body { padding: 10px 12px; }


		.scoring-team { padding: 10px 12px; }
		.scoring-team-header { font-size: 13px; margin-bottom: 8px; overflow: hidden; }
		.scoring-team-header .font-bold { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.points { font-size: 96px; }

		.scoring-secondary { flex-direction: column; gap: 6px; }
		.btn-action { padding: 8px 12px; font-size: 12px; }
		.btn-service { padding: 8px 12px; font-size: 12px; }
		.scoring-actions { padding: 10px 12px; gap: 8px; }
	}

	@media (max-height: 480px) and (orientation: landscape) {
		.control { padding: 4px 8px; }
		.nav-bar { margin-bottom: 4px; }
		.card-header { padding: 6px 12px; }
		.card-body { padding: 6px 10px; }


		.timeout-info { display: none; }

		.set-scores { padding: 0 10px 6px; gap: 6px; }
		.scoring-actions { padding: 6px 12px; gap: 8px; }
		.timeout-banner { padding: 6px 12px; font-size: 13px; }

		.scoring-team {
			display: flex;
			flex-direction: row;
			align-items: stretch;
			padding: 6px 8px;
			gap: 6px;
		}
		.scoring-team-header {
			writing-mode: vertical-rl;
			transform: rotate(180deg);
			margin-bottom: 0;
			font-size: 11px;
			align-self: stretch;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 0;
			overflow: hidden;
			max-width: 18px;
		}
		.scoring-team-header .font-bold {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			max-height: 100px;
		}
		.scoring-team-btns {
			display: flex;
			flex-direction: column;
			gap: 4px;
			flex: 1;
		}
		.btn-point { height: 42px; font-size: 14px; margin-bottom: 0; }
		.points,
		.team-meta { display: none; }
		.scoring-secondary { flex-direction: column; gap: 4px; }
		.btn-action { padding: 5px 8px; font-size: 11px; }
		.btn-service { padding: 5px 8px; font-size: 11px; }
	}
</style>
