import Game from "@/components/Game";
import { outline } from "@/game/ui/outline";

/** The loader and the shape of the circuit are drawn on the server, so they are on screen before any script runs. */
export default function Page() {
  return (
    <main>
      <h1 className="sr">MONSOON GP, a 3D motorbike race</h1>
      <Game map={outline()} />
      <noscript><p className="noscript">MONSOON GP needs JavaScript to run. Turn it on and reload the page.</p></noscript>
    </main>
  );
}
