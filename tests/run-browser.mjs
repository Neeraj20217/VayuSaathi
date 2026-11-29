import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
socket.close();
await once(socket, "close");

const url = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  stdio: "inherit",
});

try {
  const deadline = Date.now() + 15_000;
  while (true) {
    if (server.exitCode !== null || Date.now() >= deadline) throw new Error("Local production build did not start");
    const response = await fetch(url, { signal: AbortSignal.timeout(500) }).catch(() => null);
    if (response?.ok) break;
    await delay(100);
  }
  for (const suite of ["dashboard", "dashboard-phase1"]) {
    const runner = spawn(process.execPath, ["tests/" + suite + ".browser.mjs"], {
      stdio: "inherit", env: { ...process.env, VAYUSAATHI_BROWSER_URL: url },
    });
    const [code] = await once(runner, "exit");
    if (code !== 0) throw new Error(suite + " browser regression failed");
  }
} finally {
  server.kill();
}
