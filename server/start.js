import { createApp, seedDemoData, seedDemoUser } from "./index.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
const demoEmail = process.env.DEMO_EMAIL ?? "judge@dxbridge.ai";
const demoPassword = process.env.DEMO_PASSWORD ?? "Tasklist!2026";

const app = createApp();

if (process.env.DEMO_SEED !== "false") {
  const result = await seedDemoUser(app.store, {
    email: demoEmail,
    username: process.env.DEMO_USERNAME ?? "judge",
    password: demoPassword
  });
  if (result.created) {
    await seedDemoData(app.store, result.user.id);
    console.log(`seeded demo account ${demoEmail}`);
  }
}

app.server.listen(port, host, () => {
  console.log(`tasklist server listening on http://${host}:${port}`);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    app.close().then(
      () => process.exit(0),
      () => process.exit(1)
    );
  });
}
