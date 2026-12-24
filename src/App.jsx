import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppShell } from './components/AppShell.jsx';
import { CueInspector } from './components/CueInspector.jsx';
import { GlobalPanel } from './components/GlobalPanel.jsx';
import { PresetLibrary } from './components/PresetLibrary.jsx';
import { RecentSessions } from './components/RecentSessions.jsx';
import { Timeline } from './components/Timeline.jsx';
import { PlaybackBar } from './components/PlaybackBar.jsx';
import { TimerPanel } from './components/TimerPanel.jsx';
import { cueInstruction, cueName, localizeCue, presetName } from './domain/content.js';
import {
  DEFAULT_CUES,
  clampCueTime,
  createCue,
  duplicateCue,
  getActiveInstructionCue,
  getCueById,
  getLastStartedCue,
  removeCue,
  updateCue,
} from './domain/cues.js';
import { normalizeCues, normalizeDuration, normalizeSettings } from './domain/normalize.js';
import { CuePlayer } from './domain/player.js';
import { createSessionState, elapsedAt, sessionReducer, sessionDisplay } from './domain/session.js';
import {
  STORAGE_KEYS,
  deletePreset,
  deleteSession,
  mergeLibrary,
  onWriteError,
  openLibrary,
  readJson,
  savePreset,
  saveSession,
  writeJson,
} from './domain/storage.js';
import { startTicker } from './domain/ticker.js';
import { DEFAULT_PRESETS } from './domain/presets.js';
import { useT } from './i18n/useT.js';
import { useWakeLock } from './useWakeLock.js';

const SESSION_DURATION_SECONDS = 24 * 60;
const CUE_NAME_SECONDS = 3;
const UNDO_LIMIT = 50;

// The session being edited, saved or not, so that closing the page does not lose it.
function readDraft() {
  const draft = readJson(window.localStorage, STORAGE_KEYS.draft, null) ?? {};
  const durationSeconds = normalizeDuration(draft.durationSeconds, SESSION_DURATION_SECONDS);
  const cues = normalizeCues(draft.cues, durationSeconds);
  if (!cues.length) return { cues: DEFAULT_CUES, durationSeconds: SESSION_DURATION_SECONDS, preset: null };
  const { id, name } = draft.preset ?? {};
  return { cues, durationSeconds, preset: typeof name === 'string' ? { id: typeof id === 'string' ? id : null, name } : null };
}

export function App() {
  const t = useT();
  const [draft] = useState(readDraft);
  const [library] = useState(() => openLibrary(window.localStorage, DEFAULT_PRESETS));
  const [activeMode, setActiveMode] = useState('practice');
  const [activePanel, setActivePanel] = useState(null);
  const [settings, setSettings] = useState(() => normalizeSettings(readJson(window.localStorage, STORAGE_KEYS.settings, {})));
  const { theme, accentColor, masterVolume, muted } = settings;
  const [cues, setCues] = useState(draft.cues);
  const [selectedCueId, setSelectedCueId] = useState(draft.cues[0].id);
  const [presets, setPresets] = useState(library.presets);
  const [sessions, setSessions] = useState(library.sessions);
  const [loadedPreset, setLoadedPreset] = useState(draft.preset);
  const [notice, setNotice] = useState('');
  const [zenMode, setZenMode] = useState(false);
  const [cuesVisible, setCuesVisible] = useState(true);
  const [showSoundNames, setShowSoundNames] = useState(
    () => readJson(window.localStorage, STORAGE_KEYS.showSoundNames, true) !== false
  );
  const [session, dispatchSession] = useReducer(
    sessionReducer,
    createSessionState({ durationSeconds: draft.durationSeconds })
  );
  const [player] = useState(() => new CuePlayer());
  const cueHistory = useRef([]);
  const lastEdit = useRef({ key: null, at: 0 });
  const lastPanelTrigger = useRef(null);
  // What the clock and the keyboard need at any moment, always from the last render.
  const latest = useRef({});

  const selectedCue = useMemo(() => getCueById(cues, selectedCueId), [cues, selectedCueId]);
  const running = session.status === 'running';

  useWakeLock(running);

  useEffect(() => {
    player.onError = (reason, sound) => latest.current.notify(
      reason === 'blocked' ? 'notices.soundBlocked' : 'notices.soundMissing', { sound: sound.split('/').pop() }
    );
    onWriteError(() => latest.current.notify('notices.storageFull'));
    return () => { player.stop(); player.stopPreview(); };
  }, [player]);

  useEffect(() => {
    if (session.status === 'paused') player.pause();
    if (session.status === 'idle' || session.status === 'complete') player.stop();
    if (!running) return undefined;
    let beats = 0;
    const beat = () => {
      const { cues: currentCues, session: current } = latest.current;
      if (current.status !== 'running') return;
      const now = Date.now();
      const elapsed = elapsedAt(current, now);
      if (elapsed < current.durationSeconds) player.update(currentCues, elapsed);
      beats += 1;
      if (beats % 5 === 0) dispatchSession({ type: 'tick', now });
    };
    beat();
    return startTicker(beat, 50);
  }, [player, running, session.status]);

  useEffect(() => {
    if (!notice) return undefined;
    const id = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(id);
  }, [notice]);

  useEffect(() => {
    player.setOutput(masterVolume / 100, muted);
  }, [player, masterVolume, muted]);

  useEffect(() => {
    writeJson(window.localStorage, STORAGE_KEYS.settings, settings);
  }, [settings]);

  useEffect(() => {
    const save = () => writeJson(window.localStorage, STORAGE_KEYS.draft, {
      cues, durationSeconds: session.durationSeconds, preset: loadedPreset,
    });
    const id = window.setTimeout(save, 300);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('pagehide', save);
    };
  }, [cues, session.durationSeconds, loadedPreset]);

  useEffect(() => {
    // When any panel closes, return focus to the button that opened it.
    if (activePanel === null && lastPanelTrigger.current) {
      lastPanelTrigger.current.focus();
    }
  }, [activePanel]);

  useEffect(() => {
    const r = parseInt(accentColor.slice(1, 3), 16);
    const g = parseInt(accentColor.slice(3, 5), 16);
    const b = parseInt(accentColor.slice(5, 7), 16);
    const l = (v) => Math.round(v + (255 - v) * 0.28).toString(16).padStart(2, '0');
    const accent2 = `#${l(r)}${l(g)}${l(b)}`;
    document.documentElement.style.setProperty('--accent', accentColor);
    document.documentElement.style.setProperty('--accent-2', accent2);
  }, [accentColor]);

  useEffect(() => {
    // Only the moment it completes: editing afterwards must not save it again.
    if (session.status === 'complete') latest.current.persistSession(session.durationSeconds);
  }, [session.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function handleKey(event) {
      const { session, activeMode, zenMode, activePanel, timerPanelProps, handleNudge } = latest.current;

      // Escape closes an open panel from anywhere, including form controls inside it.
      if (event.key === 'Escape') {
        if (activePanel) { setActivePanel(null); return; }
        if (zenMode) { setZenMode(false); return; }
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target.matches?.('input, textarea, select')) return;
      // A focused control keeps the keys that press it.
      if ((event.key === ' ' || event.key === 'Enter') && event.target.closest?.('button, a, [role="button"]')) return;

      const inPractice = activeMode === 'practice';

      switch (event.key) {
        case ' ':
          if (activeMode !== 'practice' && activeMode !== 'design') return;
          event.preventDefault();
          if (event.repeat) return;
          if (session.status === 'running') timerPanelProps.onPause();
          else if (session.status === 'paused') timerPanelProps.onResume();
          else timerPanelProps.onStart();
          break;
        case 'ArrowLeft':
          if (!inPractice) return;
          event.preventDefault();
          handleNudge(-15);
          break;
        case 'ArrowRight':
          if (!inPractice) return;
          event.preventDefault();
          handleNudge(15);
          break;
        case 'f':
        case 'F':
          if (!inPractice || zenMode) return;
          setZenMode(true);
          break;
        case '1':
          setActiveMode('practice');
          break;
        case '2':
          setActiveMode('design');
          break;
        case '3':
          setActiveMode('remember');
          break;
        default:
          break;
      }
    }
    // A button used with the pointer gives the focus back, so the space bar goes on playing and
    // pausing. Reached with Tab, it keeps it.
    function releaseFocus(event) {
      const button = event.detail > 0 && event.target.closest?.('button');
      if (button && button === document.activeElement) button.blur();
    }
    window.addEventListener('keydown', handleKey);
    document.addEventListener('click', releaseFocus, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('click', releaseFocus, true);
    };
  }, []);

  function changeSettings(updates) {
    setSettings((current) => ({ ...current, ...updates }));
  }

  // One undo step per change. Edits with the same key, one right after another, are the same change:
  // a whole drag, or a name as it is typed.
  function setCuesWithHistory(next, editKey = null) {
    const now = Date.now();
    const same = editKey !== null && lastEdit.current.key === editKey
      && (editKey.startsWith('drag:') || now - lastEdit.current.at < 1000);
    lastEdit.current = { key: editKey, at: now };
    if (!same) cueHistory.current = [cues, ...cueHistory.current].slice(0, UNDO_LIMIT);
    setCues(next);
  }

  function updateSelectedCue(updates) {
    const normalizedUpdates = { ...updates };
    if (typeof updates.time === 'number') {
      normalizedUpdates.time = clampCueTime(updates.time, session.durationSeconds);
    }
    setCuesWithHistory(
      updateCue(cues, selectedCueId, normalizedUpdates),
      `edit:${selectedCueId}:${Object.keys(updates).join()}`
    );
  }

  function persistSession(seconds) {
    const next = saveSession(window.localStorage, {
      id: crypto.randomUUID(),
      cueName: selectedCue ? cueName(selectedCue, t) : null,
      durationSeconds: seconds,             // raw number
      createdAt: new Date().toISOString(),  // raw timestamp
      color: selectedCue?.color ?? '#f6a133',
    });
    setSessions(next);
    setNotice(t('notices.sessionSaved'));
  }

  function handleSavePreset() {
    const id = loadedPreset?.id ?? crypto.randomUUID();
    const name = loadedPreset?.name.trim() || 'Preset Sadhana';
    const next = savePreset(window.localStorage, {
      id,
      name,
      createdAt: new Date().toISOString(),
      durationSeconds: session.durationSeconds,
      cues,
    });
    setPresets(next);
    setLoadedPreset({ id, name });
    setNotice(t('notices.presetSaved'));
  }

  function handleNudge(seconds) {
    if (session.status === 'idle') return;
    dispatchSession({ type: 'nudge', seconds, now: Date.now() });
  }

  function handleAddCue() {
    const cue = createCue({ atTime: session.elapsedSeconds, durationSeconds: session.durationSeconds, name: t('cueDefaults.name') });
    setCuesWithHistory([...cues, cue]);
    setSelectedCueId(cue.id);
    setNotice(t('notices.cueAdded'));
  }

  function handleDuplicateCue() {
    if (!selectedCue) return;
    const source = localizeCue(selectedCue, t);
    const cue = duplicateCue(source, { durationSeconds: session.durationSeconds, name: t('cueDefaults.copy', { name: source.name }) });
    setCuesWithHistory([...cues, cue]);
    setSelectedCueId(cue.id);
    setNotice(t('notices.cueDuplicated'));
  }

  function handleDeleteCue() {
    if (cues.length <= 1) {
      setNotice(t('notices.lastCue'));
      return;
    }
    const result = removeCue(cues, selectedCueId);
    setCuesWithHistory(result.cues);
    setSelectedCueId(result.selectedCueId);
    setNotice(t('notices.cueDeleted'));
  }

  function handleUndoCueChange() {
    const [previous, ...rest] = cueHistory.current;
    if (!previous) return;
    cueHistory.current = rest;
    lastEdit.current = { key: null, at: 0 };
    setCues(previous);
    if (!getCueById(previous, selectedCueId)) {
      setSelectedCueId(previous[0]?.id ?? null);
    }
    setNotice(t('notices.changeUndone'));
  }

  // Ends the session on screen. A minute or more counts as practice and goes to the history.
  function stopSession() {
    if ((running || session.status === 'paused') && session.elapsedSeconds >= 60) {
      persistSession(session.elapsedSeconds);
    }
    dispatchSession({ type: 'stop' });
  }

  function handleLoadPreset(preset) {
    stopSession();
    setCuesWithHistory(preset.cues);
    setSelectedCueId(preset.cues[0].id);
    setLoadedPreset({ id: preset.id, name: preset.name });
    dispatchSession({ type: 'setDuration', durationSeconds: preset.durationSeconds });
    setActiveMode('practice');
    setNotice(t('notices.presetLoaded', { name: presetName(preset, t) }));
  }

  function handleDeletePreset(presetId) {
    setPresets(deletePreset(window.localStorage, presetId));
    // What is on screen stays, but saving it again makes a new preset.
    if (loadedPreset?.id === presetId) setLoadedPreset({ id: null, name: loadedPreset.name });
    setNotice(t('notices.presetDeleted'));
  }

  function handleDeleteSession(sessionId) {
    setSessions(deleteSession(window.localStorage, sessionId));
    setNotice(t('notices.sessionDeleted'));
  }

  function handleRepeatSession(item) {
    const seconds = item.durationSeconds ?? (parseInt(item.duration, 10) || 0) * 60;
    if (seconds > 0) {
      stopSession();
      dispatchSession({ type: 'setDuration', durationSeconds: seconds });
    }
    setActiveMode('practice');
    const { name } = sessionDisplay(item, t, (s) => `${Math.round(s / 60)} min`, () => '');
    setNotice(t('notices.repeat', { name }));
  }

  function handleDurationChange(minutes) {
    dispatchSession({ type: 'setDuration', durationSeconds: minutes * 60 });
    setNotice(t('notices.durationUpdated'));
  }

  async function handleExportData() {
    const payload = JSON.stringify({ presets, sessions }, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      setNotice(t('notices.dataCopied'));
    } catch {
      // No permission for the clipboard: a file, so the data is never only apparently exported.
      const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'sadhana.json' }).click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(t('notices.dataDownloaded'));
    }
  }

  // Adds to what there is. Only an item with the same id is replaced.
  function handleImportData(raw) {
    const result = mergeLibrary(window.localStorage, raw);
    if (!result) {
      setNotice(t('notices.invalidJson'));
      return false;
    }
    setPresets(result.presets);
    setSessions(result.sessions);
    setNotice(t('notices.dataImported', { presets: result.addedPresets, sessions: result.addedSessions }));
    return true;
  }

  function handleShowSoundNamesChange(value) {
    setShowSoundNames(value);
    writeJson(window.localStorage, STORAGE_KEYS.showSoundNames, value);
  }

  function handlePanelChange(next, triggerEl) {
    if (next && triggerEl) lastPanelTrigger.current = triggerEl;
    setActivePanel(next);
  }

  function handleSeek(seconds) {
    dispatchSession({ type: 'nudge', seconds: seconds - session.elapsedSeconds, now: Date.now() });
  }

  function handleMoveCue(cueId, time, drag) {
    setCuesWithHistory(
      updateCue(cues, cueId, { time: clampCueTime(time, session.durationSeconds) }),
      drag ? `drag:${cueId}:${drag}` : `edit:${cueId}:time`
    );
  }

  function handleResizeCue(cueId, newDuration) {
    setCuesWithHistory(cues.map((cue) => {
      if (cue.id !== cueId) return cue;
      // Keep fades within the new duration so audio stays valid.
      const fadeOut = Math.min(cue.fadeOut, newDuration);
      const fadeIn = Math.min(cue.fadeIn, newDuration - fadeOut);
      return { ...cue, duration: newDuration, fadeIn, fadeOut };
    }));
  }

  function handleFadeCue(cueId, updates) {
    setCuesWithHistory(updateCue(cues, cueId, updates));
  }

  // The preview has its own clock and does not depend on the session.
  const stopPreviewClock = useRef(null);
  function handleStopPreview() {
    stopPreviewClock.current?.();
    stopPreviewClock.current = null;
    player.stopPreview();
  }
  function handlePreview(cue) {
    handleStopPreview();
    player.startPreview(cue, performance.now());
    const stop = startTicker(() => {
      player.updatePreview(performance.now());
      if (!player.previewing) stop();
    }, 50);
    stopPreviewClock.current = stop;
  }

  const timerPanelProps = {
    session,
    onStart() { dispatchSession({ type: 'start', now: Date.now() }); },
    onPause() { dispatchSession({ type: 'pause', now: Date.now() }); },
    onResume() { dispatchSession({ type: 'resume', now: Date.now() }); },
    onStop: stopSession,
    onNudge: handleNudge,
  };

  const started = session.status !== 'idle';
  const lastCue = started ? getLastStartedCue(cues, session.elapsedSeconds) : null;
  const playingCueName = lastCue && running && session.elapsedSeconds - lastCue.time < CUE_NAME_SECONDS ? cueName(lastCue, t) : null;
  const activeInstruction = cueInstruction(getActiveInstructionCue(cues, session.elapsedSeconds), t);
  const playingInstruction = started && session.status !== 'complete' ? activeInstruction || null : null;

  latest.current = {
    session, cues, activeMode, zenMode, activePanel, timerPanelProps, handleNudge, persistSession,
    notify: (key, vars) => setNotice(t(key, vars)),
  };

  const timelinePanel = (
    <Timeline
      cues={cues}
      selectedCueId={selectedCueId}
      durationSeconds={session.durationSeconds}
      elapsedSeconds={session.elapsedSeconds}
      onSelectCue={setSelectedCueId}
      onMoveCue={handleMoveCue}
      onResizeCue={handleResizeCue}
      onFadeCue={handleFadeCue}
      onSeek={handleSeek}
      onAddCue={handleAddCue}
      onUndo={handleUndoCueChange}
      canUndo={cueHistory.current.length > 0}
      onDurationChange={handleDurationChange}
    />
  );

  const cueInspector = (
    <CueInspector
      cue={selectedCue}
      durationSeconds={session.durationSeconds}
      onChange={updateSelectedCue}
      onPreview={handlePreview}
      onStopPreview={handleStopPreview}
      onDuplicate={handleDuplicateCue}
      onDelete={handleDeleteCue}
    />
  );

  const presetLibrary = (
    <PresetLibrary
      presets={presets}
      onLoadPreset={handleLoadPreset}
      onDeletePreset={handleDeletePreset}
    />
  );

  const recentSessions = (
    <RecentSessions
      sessions={sessions}
      onRepeatSession={handleRepeatSession}
      onDeleteSession={handleDeleteSession}
    />
  );

  return (
    <AppShell
      activeMode={activeMode}
      onModeChange={setActiveMode}
      activePanel={activePanel}
      onPanelChange={handlePanelChange}
    >
      {notice && <div className="notice" role="status">{notice}</div>}
      <GlobalPanel
        activePanel={activePanel}
        onClose={() => handlePanelChange(null)}
        theme={theme}
        onThemeToggle={() => changeSettings({ theme: theme === 'dim' ? 'contrast' : 'dim' })}
        accentColor={accentColor}
        onAccentColorChange={(value) => changeSettings({ accentColor: value })}
        masterVolume={masterVolume}
        onMasterVolumeChange={(value) => changeSettings({ masterVolume: value })}
        muted={muted}
        onMutedChange={(value) => changeSettings({ muted: value })}
        onStopAudio={() => { handleStopPreview(); player.hush(); }}
        onExportData={handleExportData}
        onImportData={handleImportData}
        showSoundNames={showSoundNames}
        onShowSoundNamesChange={handleShowSoundNamesChange}
      />

      {zenMode && (
        <div className="zen-overlay">
          <TimerPanel
            {...timerPanelProps}
            onZen={() => setZenMode(false)}
            zenMode
            announce
            playingCueName={playingCueName}
            playingInstruction={playingInstruction}
            showSoundNames={showSoundNames}
          />
        </div>
      )}

      <main className={`workspace mode-${activeMode} theme-${theme}`}>
        {activeMode === 'practice' && (
          <section className="practice-workspace">
            <TimerPanel
              {...timerPanelProps}
              onZen={() => setZenMode(true)}
              announce={!zenMode}
              presetName={presetName(loadedPreset, t)}
              playingCueName={playingCueName}
              playingInstruction={playingInstruction}
              showSoundNames={showSoundNames}
              cues={cues}
              playingCueId={lastCue?.id}
              cuesVisible={cuesVisible}
              onToggleCues={() => setCuesVisible((v) => !v)}
              onEditCues={() => setActiveMode('design')}
            />
          </section>
        )}

        {activeMode === 'design' && (
          <section className="design-workspace">
            <div className="preset-name-bar">
              <input
                className="preset-name-input"
                type="text"
                placeholder={t('presetBar.placeholder')}
                value={presetName(loadedPreset, t)}
                onChange={(e) => setLoadedPreset((p) => ({ id: p?.id ?? null, name: e.target.value }))}
                aria-label={t('presetBar.nameAria')}
              />
              <button
                type="button"
                className="preset-name-save"
                title={t('presetBar.saveTitle')}
                onClick={handleSavePreset}
              >
                {t('presetBar.save')}
              </button>
            </div>
            <PlaybackBar
              session={session}
              instruction={activeInstruction}
              onStart={timerPanelProps.onStart}
              onPause={timerPanelProps.onPause}
              onResume={timerPanelProps.onResume}
              onStop={timerPanelProps.onStop}
              onNudge={handleNudge}
            />
            {timelinePanel}
            {cueInspector}
          </section>
        )}

        {activeMode === 'remember' && (
          <section className="remember-workspace">
            {presetLibrary}
            {recentSessions}
          </section>
        )}
      </main>
    </AppShell>
  );
}
