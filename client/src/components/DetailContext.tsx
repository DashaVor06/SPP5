import { createContext, useContext } from 'react';

export type Detail =
  | { kind: 'show'; id: string }
  | { kind: 'country'; code: string }
  | { kind: 'university'; id: string };

export interface DetailNavigation {
  open: (detail: Detail) => void;
}

export const DetailContext = createContext<DetailNavigation>({ open: () => undefined });

/** Открытие карточки сущности поверх текущей страницы (переходы по вложенным связям графа). */
export function useDetail(): DetailNavigation {
  return useContext(DetailContext);
}
