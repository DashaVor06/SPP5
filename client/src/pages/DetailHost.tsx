import type { Detail } from '../components/DetailContext';
import { Modal } from '../components/Modal';
import { CountryDetails } from './CountryDetails';
import { ShowDetails } from './ShowDetails';
import { UniversityDetails } from './UniversityDetails';

interface DetailHostProps {
  stack: Detail[];
  onBack: () => void;
  onClose: () => void;
}

const TITLES: Record<Detail['kind'], string> = {
  show: 'Сериал',
  country: 'Страна',
  university: 'Университет',
};

/** Стек карточек: переход по связям (сериал → страна → университет → …) с возможностью вернуться назад. */
export function DetailHost({ stack, onBack, onClose }: DetailHostProps) {
  const current = stack[stack.length - 1];
  if (!current) return null;
  return (
    <Modal title={TITLES[current.kind]} onClose={onClose} onBack={stack.length > 1 ? onBack : undefined}>
      {current.kind === 'show' && <ShowDetails key={current.id} id={current.id} />}
      {current.kind === 'country' && <CountryDetails key={current.code} code={current.code} />}
      {current.kind === 'university' && <UniversityDetails key={current.id} id={current.id} />}
    </Modal>
  );
}
