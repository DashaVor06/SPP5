import type { Sort, SortDirection } from '../graphql/common';

interface SortControlProps<F extends string> {
  options: { value: F; label: string }[];
  value: Sort<F>;
  onChange: (sort: Sort<F>) => void;
}

export function SortControl<F extends string>({ options, value, onChange }: SortControlProps<F>) {
  return (
    <div className="sort-control">
      <label className="inline">
        Сортировка
        <select value={value.field} onChange={(event) => onChange({ ...value, field: event.target.value as F })}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        title={value.direction === 'ASC' ? 'По возрастанию' : 'По убыванию'}
        onClick={() => onChange({ ...value, direction: (value.direction === 'ASC' ? 'DESC' : 'ASC') as SortDirection })}
      >
        {value.direction === 'ASC' ? '↑ возр.' : '↓ убыв.'}
      </button>
    </div>
  );
}
