import { useState } from "react";
import { ActNav, type ActId } from "./components/ui.js";
import { Act1 } from "./screens/Act1.js";
import { Intro } from "./screens/Intro.js";
import { NotBuiltYet } from "./screens/NotBuiltYet.js";

export function App(): JSX.Element {
  const [screen, setScreen] = useState<ActId>("intro");

  return (
    <>
      <a className="skip-link" href="#content">
        skip to content
      </a>
      <div id="content">
        {screen === "intro" && <Intro onStart={() => setScreen("act1")} />}
        {screen === "act1" && <Act1 onNext={() => setScreen("act2")} />}
        {screen === "act2" && <NotBuiltYet act="act2" />}
        {screen === "act3" && <NotBuiltYet act="act3" />}
      </div>
      {screen !== "intro" && <ActNav current={screen} onSelect={setScreen} />}
    </>
  );
}
