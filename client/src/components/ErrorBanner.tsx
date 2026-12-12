import { CombinedGraphQLErrors } from '@apollo/client';

interface ErrorBannerProps {
  error: unknown;
}

/** Ошибки GraphQL показываются рядом с данными, которые всё же удалось получить. */
export function ErrorBanner({ error }: ErrorBannerProps) {
  if (!error) return null;
  const messages = CombinedGraphQLErrors.is(error)
    ? error.errors.map((item) => {
        const code = item.extensions?.code ? ` [${String(item.extensions.code)}]` : '';
        const path = item.path ? ` (${item.path.join('.')})` : '';
        return `${item.message}${code}${path}`;
      })
    : [error instanceof Error ? error.message : String(error)];
  const unique = [...new Set(messages)].slice(0, 5);
  return (
    <div className="error-banner" role="alert">
      <strong>Ошибка GraphQL</strong>
      <ul>
        {unique.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    </div>
  );
}
