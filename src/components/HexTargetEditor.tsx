import { HEX_AXES, rankOf, type HexAxis, type HexScores } from '../lib/hex';

type Props = {
  scores: HexScores;
  onChange: (axis: HexAxis, value: number) => void;
};

/** Les 6 curseurs de l'hexagone cible (onboarding et profil). */
export default function HexTargetEditor({ scores, onChange }: Props) {
  return (
    <div className="hex-sliders">
      {HEX_AXES.map((axis) => {
        const value = scores[axis.key];
        const r = rankOf(value);
        return (
          <label key={axis.key} className="hex-slider">
            <span className="hex-slider-label">{axis.label}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={value}
              onChange={(e) => onChange(axis.key, Number(e.target.value))}
              aria-label={`Cible ${axis.label}`}
            />
            <span className="hex-slider-val">
              {value}
              <em className={`rank-pill rank-${r.toLowerCase()}`}>{r}</em>
            </span>
          </label>
        );
      })}
    </div>
  );
}
