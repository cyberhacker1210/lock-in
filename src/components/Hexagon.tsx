import { HEX_AXES, averageScore, rankOf, type HexScores } from '../lib/hex';

type Props = {
  current: HexScores;
  target?: HexScores;
  start?: HexScores;
  /** Affiche la lettre de rang de chaque branche à côté de son nom. */
  ranks?: boolean;
};

const CX = 170;
const CY = 152;
const R = 88;
const LABEL_R = 110;

function angleOf(index: number): number {
  return ((-90 + index * 60) * Math.PI) / 180;
}

function pointAt(index: number, value: number, radius = R): [number, number] {
  const a = angleOf(index);
  const r = radius * Math.max(0, Math.min(100, value)) / 100;
  return [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
}

function polygon(scores: HexScores, radius = R): string {
  return HEX_AXES.map((axis, i) => pointAt(i, scores[axis.key], radius).map((n) => n.toFixed(1)).join(',')).join(' ');
}

export default function Hexagon({ current, target, start, ranks = false }: Props) {
  const startFlat = start ? averageScore(start) < 1 : false;

  return (
    <svg className="hex-svg" viewBox="0 0 340 300" role="img" aria-label="Hexagone de profil">
      {/* Grille : 4 anneaux + 6 branches */}
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <polygon key={ratio} className="hex-ring" points={polygon({ regularite: 100, etude: 100, sport: 100, objectifs: 100, equipe: 100, equilibre: 100 }, R * ratio)} />
      ))}
      {HEX_AXES.map((axis, i) => {
        const [x, y] = pointAt(i, 100);
        return <line key={axis.key} className="hex-spoke" x1={CX} y1={CY} x2={x.toFixed(1)} y2={y.toFixed(1)} />;
      })}

      {/* Cible */}
      {target && <polygon className="hex-target" points={polygon(target)} />}

      {/* Départ */}
      {start &&
        (startFlat ? (
          <circle className="hex-start-dot" cx={CX} cy={CY} r={3} />
        ) : (
          <polygon className="hex-start" points={polygon(start)} />
        ))}

      {/* Actuel */}
      <polygon className="hex-current" points={polygon(current)} />
      {HEX_AXES.map((axis, i) => {
        const [x, y] = pointAt(i, current[axis.key]);
        return <circle key={axis.key} className="hex-dot" cx={x.toFixed(1)} cy={y.toFixed(1)} r={2.6} />;
      })}

      {/* Noms des branches + rang actuel */}
      {HEX_AXES.map((axis, i) => {
        const a = angleOf(i);
        const x = CX + Math.cos(a) * LABEL_R;
        const y = CY + Math.sin(a) * LABEL_R;
        const anchor = Math.abs(x - CX) < 8 ? 'middle' : x > CX ? 'start' : 'end';
        const rank = rankOf(current[axis.key]);
        const dyLabel = Math.sin(a) < -0.5 ? -4 : Math.sin(a) > 0.5 ? 10 : 2;
        return (
          <g key={axis.key}>
            <text className="hex-axis-label" x={x.toFixed(1)} y={(y + dyLabel).toFixed(1)} textAnchor={anchor}>
              {axis.label}
            </text>
            {ranks && (
              <text className={`hex-axis-rank rank-${rank.toLowerCase()}`} x={x.toFixed(1)} y={(y + dyLabel + 13).toFixed(1)} textAnchor={anchor}>
                {rank}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
