import { useEffect, useState } from "react";
import { StoryProvider } from "./components/Dialogue.js";
import { ActNav, GameFrame, Pill, type ActBanner, type ActId } from "./components/ui.js";

const BANNER: Partial<Record<ActId, ActBanner>> = {
  act1: { kind: "sim", text: "local simulation · toy key" },
  act2: { kind: "live", text: "live · diana testnet" },
  act3: { kind: "live", text: "live · diana testnet" },
};
import { Act1 } from "./screens/Act1.js";
import { Act2 } from "./screens/Act2.js";
import { Intro } from "./screens/Intro.js";
import { Act3 } from "./screens/Act3.js";
import { pingHealth } from "./lib/api.js";

const META: Record<ActId, JSX.Element | undefined> = {
  intro: undefined,
  act1: (
    <>
      <span>act 1/3</span>
      <Pill tone="muted">local simulation</Pill>
    </>
  ),
  act2: (
    <>
      <span>act 2/3</span>
      <Pill tone="teal">diana testnet</Pill>
    </>
  ),
  act3: (
    <>
      <span>act 3/3</span>
      <Pill tone="teal">diana testnet</Pill>
    </>
  ),
};

export function App(): JSX.Element {
  const [screen, setScreen] = useState<ActId>("intro");
  const [recordedMode, setRecordedMode] = useState(false);

  // Free hosts sleep: start waking the server while the visitor reads Act 1.
  useEffect(() => {
    void pingHealth();
  }, []);

  return (
    <StoryProvider>
      <a className="skip-link px" href="#content">
        skip to content
      </a>
      <GameFrame meta={META[screen]} banner={screen === "act3" && recordedMode ? { kind: "recorded", text: "recorded run · diana testnet · nothing live" } : BANNER[screen]}>
        <div id="content">
          {screen === "intro" && <Intro onStart={() => setScreen("act1")} />}
          {screen === "act1" && <Act1 onNext={() => setScreen("act2")} />}
          {screen === "act2" && <Act2 onNext={() => setScreen("act3")} />}
          {screen === "act3" && <Act3 onRestart={() => setScreen("act1")} onRecordedMode={setRecordedMode} />}
        </div>
      </GameFrame>
      {screen !== "intro" && <ActNav current={screen} onSelect={setScreen} />}
    </StoryProvider>
  );
}
