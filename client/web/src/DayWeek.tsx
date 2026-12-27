import { offsetDate, weekStart } from "./daily-navigation.js";

export function DayWeek({ day, today, onDay }: { day: string; today: string; onDay: (day: string) => void }) {
  const start = weekStart(day),
    previous = offsetDate(day, -7),
    next = offsetDate(day, 7);
  return (
    <>
      <div className="panel-actions">
        <button
          type="button"
          className="secondary"
          disabled={previous < "0002-01-01"}
          onClick={() => onDay(previous)}
        >
          上一周
        </button>
        <button
          type="button"
          className="secondary"
          disabled={offsetDate(start, 7) > today}
          onClick={() => onDay(next > today ? today : next)}
        >
          下一周
        </button>
        <button type="button" className="secondary" disabled={day === today} onClick={() => onDay(today)}>
          回到今天
        </button>
      </div>
      <div className="diary-week" aria-label="这一周">
        {Array.from({ length: 7 }, (_, index) => {
          const date = offsetDate(start, index);
          return (
            <button
              type="button"
              key={date}
              disabled={date > today || date < "0002-01-01"}
              className="secondary"
              aria-label={date}
              aria-pressed={day === date}
              onClick={() => onDay(date)}
            >
              <span>{"一二三四五六日"[index]}</span>
              {Number(date.slice(-2))}
            </button>
          );
        })}
      </div>
    </>
  );
}
