import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { RetryLink } from '@apollo/client/link/retry';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { getMainDefinition } from '@apollo/client/utilities';
import { Kind, OperationTypeNode, type DocumentNode } from 'graphql';
import { createClient } from 'graphql-ws';

function operationType(query: DocumentNode): OperationTypeNode | null {
  const definition = getMainDefinition(query);
  return definition.kind === Kind.OPERATION_DEFINITION ? definition.operation : null;
}

const wsProtocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
export const wsClient = createClient({
  url: `${wsProtocol}://${window.location.host}/subscriptions`,
  retryAttempts: Infinity,
  shouldRetry: () => true,
  lazy: true,
});

/** Повтор запросов на чтение при сетевых сбоях / 503 (мутации не повторяем). */
const retryLink = new RetryLink({
  delay: { initial: 300, max: 3000, jitter: true },
  attempts: { max: 3, retryIf: (error, operation) => !!error && operationType(operation.query) === OperationTypeNode.QUERY },
});

const httpChain = ApolloLink.from([retryLink, new HttpLink({ uri: '/graphql' })]);

export const apolloClient = new ApolloClient({
  link: ApolloLink.split(
    ({ query }) => operationType(query) === OperationTypeNode.SUBSCRIPTION,
    new GraphQLWsLink(wsClient),
    httpChain,
  ),
  cache: new InMemoryCache({
    typePolicies: {
      Country: { keyFields: ['code'] },
    },
  }),
  // Ошибки не скрывают данные: при ошибке в одном поле остальной ответ всё равно показывается.
  defaultOptions: {
    watchQuery: { errorPolicy: 'all' },
    query: { errorPolicy: 'all' },
  } as unknown as ApolloClient.DefaultOptions,
});
