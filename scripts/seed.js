import { createApp, seedDemoData, seedDemoUser } from "../server/index.js";

const app = createApp();
const email = process.env.DEMO_EMAIL ?? "judge@dxbridge.ai";
const password = process.env.DEMO_PASSWORD ?? "Tasklist!2026";

const result = await seedDemoUser(app.store, {
  email,
  username: process.env.DEMO_USERNAME ?? "judge",
  password
});

if (result.created) {
  await seedDemoData(app.store, result.user.id);
  console.log("created the judge account", email);
} else {
  console.log("the judge account already exists", email);
}
await app.close();
