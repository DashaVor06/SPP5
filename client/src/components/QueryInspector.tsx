import { print, type DocumentNode } from 'graphql';
import { useMemo, useState } from 'react';

interface QueryInspectorProps {
  document: DocumentNode;
  variables: object;
  operationName: string;
}

/** Показывает сформированный GraphQL-запрос и переменные. */
export function QueryInspector({ document, variables, operationName }: QueryInspectorProps) {
  const [open, setOpen] = useState(false);
  const text = useMemo(() => print(document), [document]);

  return (
    <details className="inspector" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        GraphQL-запрос <code>{operationName}</code>
      </summary>
      {open && (
        <div className="inspector-body">
          <pre>{text}</pre>
          <pre>{JSON.stringify(variables, null, 2)}</pre>
        </div>
      )}
    </details>
  );
}
