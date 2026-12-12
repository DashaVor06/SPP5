import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { expressMiddleware } from '@as-integrations/express5';
import { makeExecutableSchema } from '@graphql-tools/schema';
import cors from 'cors';
import express from 'express';
import depthLimit from 'graphql-depth-limit';
import { useServer } from 'graphql-ws/use/ws';
import { WebSocketServer } from 'ws';
import { complexityPlugin } from './complexityPlugin';
import { createApplication } from './createApplication';
import { createContextFactory, type AppContext } from './context';
import { createResolvers } from './resolvers';

const PORT = Number(process.env.PORT ?? 4000);
const MAX_DEPTH = Number(process.env.MAX_QUERY_DEPTH ?? 10);
const MAX_COMPLEXITY = Number(process.env.MAX_QUERY_COMPLEXITY ?? 10_000);
const SYNC_INTERVAL_MIN = Number(process.env.SYNC_INTERVAL_MIN ?? 720);
const SCHEMA_PATH = join(__dirname, 'schema', 'schema.graphql');

async function main(): Promise<void> {
  const app = createApplication();
  const { logger } = app;

  const schema = makeExecutableSchema({
    typeDefs: readFileSync(SCHEMA_PATH, 'utf8'),
    resolvers: createResolvers(app),
  });

  const expressApp = express();
  const httpServer = createServer(expressApp);
  const createContext = createContextFactory(app);

  // Подписки — по WebSocket (graphql-ws) на том же сервере, отдельный путь /subscriptions.
  const wsServer = new WebSocketServer({ server: httpServer, path: '/subscriptions' });
  const wsCleanup = useServer(
    {
      schema,
      context: () => createContext(),
      onSubscribe: (_ctx, _id, payload) => logger.info('subscription started', { operation: payload.operationName }),
      onError: (_ctx, _id, _payload, errors) => logger.warn('subscription error', { errors: errors.map(String) }),
    },
    wsServer,
  );

  const apollo = new ApolloServer<AppContext>({
    schema,
    validationRules: [depthLimit(MAX_DEPTH)],
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      complexityPlugin(MAX_COMPLEXITY),
      {
        async serverWillStart() {
          return {
            async drainServer() {
              await wsCleanup.dispose();
            },
          };
        },
      },
    ],
    includeStacktraceInErrorResponses: false,
  });
  await apollo.start();

  expressApp.disable('x-powered-by');
  expressApp.get('/health', (_request, response) => {
    response.json({ status: 'ok', service: 'lab5', uptimeSeconds: Math.round(process.uptime()) });
  });

  expressApp.use(
    '/graphql',
    cors({ exposedHeaders: ['x-request-id'] }),
    (request, response, next) => {
      // Сквозной идентификатор запроса — для логов.
      const requestId = request.header('x-request-id') ?? randomUUID();
      request.headers['x-request-id'] = requestId;
      response.setHeader('x-request-id', requestId);
      next();
    },
    express.json({ limit: '100kb' }),
    expressMiddleware(apollo, {
      context: async ({ req }) => createContext(String(req.headers['x-request-id'] ?? '') || undefined),
    }),
  );

  await new Promise<void>((resolve) => httpServer.listen(PORT, resolve));
  logger.info(`server ready at http://localhost:${PORT}/graphql`, {
    subscriptions: `ws://localhost:${PORT}/subscriptions`,
    database: process.env.DB_PATH ?? 'data/lab5.db',
    sources: app.trackers.map((tracker) => tracker.snapshot.id),
    maxDepth: MAX_DEPTH,
    maxComplexity: MAX_COMPLEXITY,
  });

  for (const tracker of app.trackers) tracker.startSchedule(SYNC_INTERVAL_MIN);

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`received ${signal}, shutting down gracefully`);
    for (const tracker of app.trackers) tracker.stop();
    await apollo.stop();
    app.db.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error('unhandled rejection', { error: String(reason) }));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
