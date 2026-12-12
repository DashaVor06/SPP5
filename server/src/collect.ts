// Ручной запуск сбора данных по всем источникам: npm run collect
import { createApplication } from './createApplication';

async function main(): Promise<void> {
  const app = createApplication();
  let failed = 0;
  // Источники опрашиваются последовательно, чтобы не создавать лишнюю нагрузку на внешние API.
  for (const tracker of app.trackers) {
    const info = await tracker.run();
    console.log(JSON.stringify(info, null, 2));
    if (info.status !== 'OK') failed += 1;
  }
  app.db.close();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
