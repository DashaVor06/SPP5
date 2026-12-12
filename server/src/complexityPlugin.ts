import type { ApolloServerPlugin } from '@apollo/server';
import { GraphQLError } from 'graphql';
import { getComplexity, simpleEstimator, type ComplexityEstimator } from 'graphql-query-complexity';

/**
 * Стоимость списочного поля = 1 + стоимость элемента × размер страницы (pageSize/limit).
 * Так вложенный запрос «100 стран × 100 сериалов × ...» быстро упирается в лимит.
 */
const paginationEstimator: ComplexityEstimator = ({ args, childComplexity }) => {
  const size = typeof args.pageSize === 'number' ? args.pageSize : typeof args.limit === 'number' ? args.limit : null;
  if (size === null) return undefined;
  return 1 + childComplexity * Math.max(1, Math.min(size, 100));
};

/** Отклоняет слишком «дорогие» запросы ещё до выполнения резолверов. */
export function complexityPlugin(maxComplexity: number): ApolloServerPlugin {
  return {
    async requestDidStart() {
      return {
        async didResolveOperation({ request, document, schema }) {
          const complexity = getComplexity({
            schema,
            query: document,
            operationName: request.operationName ?? undefined,
            variables: request.variables ?? {},
            estimators: [paginationEstimator, simpleEstimator({ defaultComplexity: 1 })],
          });
          if (complexity > maxComplexity) {
            throw new GraphQLError(`Query is too complex: ${complexity}. Maximum allowed complexity: ${maxComplexity}`, {
              extensions: { code: 'QUERY_TOO_COMPLEX', complexity, maxComplexity },
            });
          }
        },
      };
    },
  };
}
