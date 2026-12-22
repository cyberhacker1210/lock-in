import { activityCalendar } from '../lib/logic';
import type { Checkin, GoalContribution } from '../types';

type Props = {
  checkins: Checkin[];
  contributions: GoalContribution[];
  weeks?: number;
  label: string;
};

/** Grille d'activité façon GitHub : un carré par jour, de la semaine la plus ancienne à la semaine en cours. */
export default function ActivityCalendar({ checkins, contributions, weeks = 10, label }: Props) {
  const columns = activityCalendar(checkins, contributions, weeks);
  return (
    <div className="cal" aria-label={label}>
      {columns.map((col, index) => (
        <div className="cal-col" key={index}>
          {col.map((cell) => {
            const level = cell.isFuture ? 'future' : `l${Math.min(4, cell.count)}`;
            return (
              <span
                key={cell.date}
                className={`cal-cell ${level}${cell.isToday ? ' today' : ''}`}
                title={`${cell.date} · ${cell.count} activité${cell.count > 1 ? 's' : ''}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
