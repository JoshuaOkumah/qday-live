import { useCallback, useEffect, useState } from "react";
import { StoryProvider } from "./components/Dialogue.js";
import { ActNav, GameFrame, Stepper, type ActBanner, type ActId } from "./components/ui.js";
import { pingHealth } from "./lib/api.js";
import { Act1 } from "./screens/Act1.js";
import { Act2 } from "./screens/Act2.js";
import { Act3 } from "./screens/Act3.js";
import { Intro } from "./screens/Intro.js";

/** What is real on each screen (always visible under the header). */
const BANNER: Partial<Record<ActId, ActBanner>> = {
  act1: { kind: "sim", text: "local simulation · toy key" },
  act2: { kind: "live", text: "live · diana testnet" },
  act3: { kind: "live", text: "live · diana testnet" },
};
const RECORDED_BANNER: ActBanner = { kind: "recorded", text: "recorded run · diana testnet · nothing live" };

type Act = Exclude<ActId, "intro">;

export function App(): JSX.Element {
  const [screen, setScreen] = useState<ActId>("intro");
  const [recordedMode, setRecordedMode] = useState(false);
  /** Acts the visitor really finished (a recorded replay doesn't count). */
  const [done, setDone] = useState<ReadonlySet<Act>>(new Set());
  const finish = useCallback((act: Act) => setDone((d) => (d.has(act) ? d : new Set(d).add(act))), []);

  // Free hosts sleep: start waking the server as soon as the opening screen loads.
  useEffect(() => {
    void pingHealth();
  }, []);

  const banner = screen === "act3" && recordedMode ? RECORDED_BANNER : BANNER[screen];

  return (
    <StoryProvider>
      <a className="skip-link px" href="#content">
        skip to content
      </a>
      <GameFrame meta={screen === "intro" ? undefined : <Stepper current={screen} done={done} />} banner={banner}>
        <div id="content">
          {screen === "intro" && <Intro onStart={() => setScreen("act1")} onProtect={() => setScreen("act3")} />}
          {screen === "act1" && <Act1 onNext={() => setScreen("act2")} onDone={() => finish("act1")} />}
          {screen === "act2" && <Act2 onNext={() => setScreen("act3")} onDone={() => finish("act2")} />}
          {screen === "act3" && (
            <Act3 onRestart={() => setScreen("act1")} onRecordedMode={setRecordedMode} onDone={() => finish("act3")} />
          )}
        </div>
      </GameFrame>
      {screen !== "intro" && <ActNav current={screen} onSelect={setScreen} />}
    </StoryProvider>
  );
}
