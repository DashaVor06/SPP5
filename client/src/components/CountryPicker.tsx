import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { COUNTRY_SEARCH, type CountrySearchData } from '../graphql/countries';
import type { CountryRef } from '../graphql/common';
import { flagEmoji } from '../format';
import { useDebounce } from '../hooks/useDebounce';

interface CountryPickerProps {
  selected: CountryRef[];
  onChange: (selected: CountryRef[]) => void;
}

/** Автодополнение стран: поиск идёт запросом countries к GraphQL-серверу. */
export function CountryPicker({ selected, onChange }: CountryPickerProps) {
  const [text, setText] = useState('');
  const search = useDebounce(text.trim(), 250);
  const { data } = useQuery<CountrySearchData, { search: string }>(COUNTRY_SEARCH, {
    variables: { search },
    skip: search.length === 0,
  });
  const suggestions = (data?.countries.items ?? []).filter((item) => !selected.some((s) => s.code === item.code));

  return (
    <fieldset className="chip-select">
      <legend>Страны</legend>
      <div className="chips">
        {selected.map((country) => (
          <button
            type="button"
            key={country.code}
            className="chip selected"
            onClick={() => onChange(selected.filter((item) => item.code !== country.code))}
            title="Убрать"
          >
            {flagEmoji(country.code)} {country.name} ✕
          </button>
        ))}
      </div>
      <div className="autocomplete">
        <input value={text} placeholder="Начните вводить страну…" onChange={(event) => setText(event.target.value)} />
        {search.length > 0 && suggestions.length > 0 && (
          <ul>
            {suggestions.map((item) => (
              <li key={item.code}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...selected, item]);
                    setText('');
                  }}
                >
                  {flagEmoji(item.code)} {item.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </fieldset>
  );
}
