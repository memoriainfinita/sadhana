import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Undo2 } from 'lucide-react';
import { formatClockTime, sortCuesByTime } from '../domain/cues.js';
import { createTimelineTicks } from '../domain/timeline.js';
import { stepFromKey } from '../domain/keyboard.js';
import { cueName } from '../domain/content.js';
import { TrackClip } from './TrackClip.jsx';
import { useT } from '../i18n/useT.js';

export function Timeline({
  cues,
  selectedCueId,
  durationSeconds,
  elapsedSeconds,
  onSelectCue,
  onMoveCue,
  onResizeCue,
  onFadeCue,
  onSeek,
  onAddCue,
  onUndo,
  canUndo,
  onDurationChange,
}) {
  const t = useT();
  const sorted = sortCuesByTime(cues);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draggingId, setDraggingId] = useState(null);
  const [playheadDragging, setPlayheadDragging] = useState(false);
  const mapRef = useRef(null);
  const dragCount = useRef(0);   // tells one drag from the next, so that each is one undo step
  const visibleCues = sorted.filter((cue) => cueName(cue, t).toLowerCase().includes(query.toLowerCase()));
  const ticks = createTimelineTicks(durationSeconds);
  const progress = Math.min(1, elapsedSeconds / durationSeconds) * 100;
  const markerPosition = (cue) => Math.min(100, Math.max(0, (cue.time / durationSeconds) * 100));
  const markerClassName = (cue) => {
    const base = cue.id === draggingId ? 'cue-marker dragging' : 'cue-marker';
    if (cue.time <= 0) return `${base} edge-start`;
    if (cue.time >= durationSeconds) return `${base} edge-end`;
    return cue.id === selectedCueId ? `${base} selected` : base;
  };

  function handleMarkerPointerDown(cue, event) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragCount.current += 1;
    setDraggingId(cue.id);
    onSelectCue(cue.id);
  }

  function handleMarkerPointerMove(cue, event) {
    if (draggingId !== cue.id) return;
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const time = Math.round(ratio * durationSeconds);
    if (time !== cue.time) onMoveCue(cue.id, time, dragCount.current);
  }

  function handleMarkerPointerUp() {
    setDraggingId(null);
  }

  function handleMarkerKeyDown(cue, event) {
    // Space/Enter select the cue. The marker button has no onClick (selection is
    // wired to pointer-down), so call onSelectCue explicitly. stopPropagation keeps
    // the global shortcut handler from also firing play/pause.
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onSelectCue(cue.id);
      return;
    }
    const next = stepFromKey(cue.time, event.key, {
      min: 0,
      max: durationSeconds,
      step: 5,
    });
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    onMoveCue(cue.id, next);
  }

  function handlePlayheadPointerDown(event) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setPlayheadDragging(true);
  }

  function handlePlayheadPointerMove(event) {
    if (!playheadDragging) return;
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * durationSeconds));
  }

  function handlePlayheadPointerUp() {
    setPlayheadDragging(false);
  }

  function handlePlayheadKeyDown(event) {
    const next = stepFromKey(Math.round(elapsedSeconds), event.key, {
      min: 0,
      max: durationSeconds,
      step: 5,
    });
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    onSeek(next);
  }

  return (
    <section className="timeline-panel" aria-label={t('timeline.panelLabel')}>
      <div className="timeline-header">
        <h2>{t('timeline.heading')}</h2>
        <div className="timeline-header-actions">
          <button type="button" title={t('timeline.addTitle')} onClick={onAddCue}><Plus size={16} />{t('timeline.add')}</button>
          <button type="button" className="icon-button small" aria-label={t('timeline.undo')} title={t('timeline.undoTitle')} onClick={onUndo} disabled={!canUndo}><Undo2 size={15} /></button>
          <button type="button" className="icon-button small" aria-label={t('timeline.search')} title={t('timeline.searchTitle')} onClick={() => setSearchOpen((open) => !open)}><Search size={15} /></button>
        </div>
        <label className="duration-control">
          <span>{t('timeline.duration')}</span>
          <DurationInput minutes={Math.round(durationSeconds / 60)} onCommit={onDurationChange} />
          <span>{t('timeline.min')}</span>
        </label>
      </div>

      <div className="scale-lane ruler" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick}>{formatClockTime(tick)}</span>
        ))}
      </div>

      <div className="cue-map" ref={mapRef}>
        <div className="map-line" />
        {visibleCues.map((cue) => (
          <button
            key={cue.id}
            className={markerClassName(cue)}
            style={{ left: `${markerPosition(cue)}%`, '--cue-color': cue.color }}
            type="button"
            aria-label={t('timeline.cueAria', { name: cueName(cue, t) })}
            aria-pressed={cue.id === selectedCueId}
            onPointerDown={(e) => handleMarkerPointerDown(cue, e)}
            onPointerMove={(e) => handleMarkerPointerMove(cue, e)}
            onPointerUp={handleMarkerPointerUp}
            onPointerCancel={handleMarkerPointerUp}
            onKeyDown={(e) => handleMarkerKeyDown(cue, e)}
          >
            <span />
            <strong>{formatClockTime(cue.time)}</strong>
            <em>{cueName(cue, t)}</em>
          </button>
        ))}
        <div
          className={playheadDragging ? 'playhead dragging' : 'playhead'}
          style={{ left: `${progress}%` }}
          role="slider"
          tabIndex={0}
          aria-label={t('timeline.playheadAria')}
          aria-valuemin={0}
          aria-valuemax={durationSeconds}
          aria-valuenow={Math.round(elapsedSeconds)}
          aria-valuetext={formatClockTime(Math.round(elapsedSeconds))}
          onPointerDown={handlePlayheadPointerDown}
          onPointerMove={handlePlayheadPointerMove}
          onPointerUp={handlePlayheadPointerUp}
          onPointerCancel={handlePlayheadPointerUp}
          onKeyDown={handlePlayheadKeyDown}
        >
          <span>{formatClockTime(elapsedSeconds)}</span>
        </div>
      </div>

      {searchOpen && (
        <label className="timeline-search">
          {t('timeline.searchLabel')}
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('timeline.searchPlaceholder')} />
        </label>
      )}

      <div className="tracks">
        {visibleCues.map((cue) => (
          <TrackRow
            key={cue.id}
            cue={cue}
            selected={cue.id === selectedCueId}
            durationSeconds={durationSeconds}
            onSelectCue={onSelectCue}
            onResizeCue={onResizeCue}
            onFadeCue={onFadeCue}
          />
        ))}
      </div>
    </section>
  );
}

// Applied on Enter or on leaving the field: "45" passes through "4", which would end a running session.
function DurationInput({ minutes, onCommit }) {
  const [text, setText] = useState(String(minutes));
  useEffect(() => setText(String(minutes)), [minutes]);

  function commit() {
    const value = Math.min(1440, Math.max(1, Math.round(Number(text))));
    if (!text.trim() || !Number.isFinite(value)) setText(String(minutes));
    else {
      setText(String(value));
      if (value !== minutes) onCommit(value);
    }
  }

  return (
    <input
      type="number"
      min="1"
      max="1440"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => { if (event.key === 'Enter') commit(); }}
    />
  );
}

function TrackRow({ cue, selected, durationSeconds, onSelectCue, onResizeCue, onFadeCue }) {
  const lineRef = useRef(null);

  function handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      onSelectCue(cue.id);
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      className={selected ? 'track-row selected' : 'track-row'}
      onClick={() => onSelectCue(cue.id)}
      onKeyDown={handleKeyDown}
    >
      <div className="track-line" ref={lineRef}>
        <TrackClip
          cue={cue}
          durationSeconds={durationSeconds}
          selected={selected}
          trackLineRef={lineRef}
          onSelect={() => onSelectCue(cue.id)}
          onResizeCue={onResizeCue}
          onFadeCue={onFadeCue}
        />
      </div>
    </div>
  );
}
