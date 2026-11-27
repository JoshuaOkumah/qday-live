import { createApp } from "./app.js";
import { createAct2Service } from "./act2/service.js";
import { loadConfig } from "./config.js";
import { dianaClient } from "./diana.js";

const config = loadConfig();
const diana = dianaClient(config.rest);
const act2 = createAct2Service({ config: config.act2, chainId: config.chainId, rest: config.rest, diana });

createApp({ corsOrigins: config.corsOrigins, act2 }).listen(config.port, () => {
  console.log(`qday-live server listening on http://localhost:${config.port}`);
  console.log(`act 2: ${config.act2.demoPrivateKey && config.act2.attackerAddress ? "configured" : "NOT configured (set ACT2_* in .env)"}`);
});
