import { useId } from 'react';
import './groups.css';
import './Slider.css';

// A figure to drag: its name, what it says now, and a mark where it stands
// today, to come back to. `now` is that figure and `changed` whether this one
// has moved from it; `children` go under the track. The browser's own slider,
// so the arrow keys, Home and End work and a screen reader hears `format`.
export default function Slider({ label, info = null, value, now, min, max, step, format, changed = false, onChange, onReset, children }) {
  const id = useId();
  const at = (v) => (max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0);
  return (
    <div className="ds-slider" data-changed={changed || undefined}>
      <div className="ds-slider-top">
        <span className="ds-slider-label">
          <label htmlFor={id}>{label}</label>
          {info}
        </span>
        <output className="ds-slider-value" htmlFor={id}>
          {format(value)}
        </output>
      </div>
      <div className="ds-slider-track" style={{ '--at': at(value), '--now': at(now) }}>
        <input id={id} type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} aria-valuetext={format(value)} onChange={(e) => onChange(Number(e.target.value))} />
        <i aria-hidden="true" />
      </div>
      <div className="ds-slider-foot">
        <span>{children}</span>
        {changed && (
          <button type="button" className="gr-link" onClick={onReset} aria-label={`${label}: back to ${format(now)}`}>
            {`Back to ${format(now)}`}
          </button>
        )}
      </div>
    </div>
  );
}
