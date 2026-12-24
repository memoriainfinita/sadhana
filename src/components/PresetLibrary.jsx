import { presetName } from '../domain/content.js';
import { useT } from '../i18n/useT.js';

export function PresetLibrary({ presets, onLoadPreset, onDeletePreset }) {
  const t = useT();
  return (
    <section className="preset-library" aria-label={t('library.heading')}>
      <div className="section-header">
        <h2>{t('library.heading')}</h2>
        <span>{presets.length}</span>
      </div>
      {presets.length === 0 ? (
        <p className="empty-state">{t('library.empty')}</p>
      ) : (
        <div className="preset-list">
          {presets.map((preset) => {
            const name = presetName(preset, t);
            return (
              <article key={preset.id} className="preset-card">
                <div>
                  <h3>{name}</h3>
                  <p>{t('library.cueCount', { n: preset.cues.length })} · {t('library.durationMin', { min: Math.round(preset.durationSeconds / 60) })}</p>
                </div>
                <button type="button" title={t('library.loadTitle', { name })} onClick={() => onLoadPreset(preset)}>{t('library.load')}</button>
                <button type="button" title={t('library.deleteTitle', { name })} onClick={() => onDeletePreset(preset.id)}>{t('library.delete')}</button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
