/** Plain GET form so it works without JavaScript. Historical years stay viewable. */
export function YearPicker({ years, current, path, extra = {} }: { years: number[]; current: number; path: string; extra?: Record<string, string> }) {
  if (years.length < 2) return null;
  return (
    <form action={path} method="get" className="flex items-end gap-2">
      {Object.entries(extra).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div>
        <label className="label" htmlFor="year-picker">Year</label>
        <select id="year-picker" name="year" defaultValue={current} className="input py-1">
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>
      <button className="btn-ghost">View</button>
    </form>
  );
}
