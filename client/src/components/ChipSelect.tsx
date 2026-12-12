import { useState } from 'react';
import type { FacetValue } from '../graphql/common';
import { formatInt } from '../format';

interface ChipSelectProps {
  label: string;
  options: FacetValue[];
  selected: string[];
  onChange: (selected: string[]) => void;
  initialVisible?: number;
  renderLabel?: (value: string) => string;
}

/** Мультивыбор значений фасета (с количеством записей у каждого значения). */
export function ChipSelect({ label, options, selected, onChange, initialVisible = 10, renderLabel }: ChipSelectProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? options : options.slice(0, initialVisible);
  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);

  return (
    <fieldset className="chip-select">
      <legend>
        {label}
        {selected.length > 0 && (
          <button type="button" className="link" onClick={() => onChange([])}>
            сбросить
          </button>
        )}
      </legend>
      <div className="chips">
        {visible.map((option) => (
          <button
            type="button"
            key={option.value}
            className={`chip${selected.includes(option.value) ? ' selected' : ''}`}
            onClick={() => toggle(option.value)}
          >
            {renderLabel ? renderLabel(option.value) : option.value}
            <span className="count">{formatInt(option.count)}</span>
          </button>
        ))}
        {options.length > initialVisible && (
          <button type="button" className="link" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'свернуть' : `ещё ${options.length - initialVisible}`}
          </button>
        )}
      </div>
    </fieldset>
  );
}
