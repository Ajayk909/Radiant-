import { lazy, Suspense } from 'react';
import { isStill } from '../lib/prefs.js';
import { Logo } from './Brand.jsx';
// The player is only downloaded when an animation is first shown.
const Player = lazy(async () => {
  const [{ DotLottieReact, setWasmUrl }, wasm] = await Promise.all([import('@lottiefiles/dotlottie-react'), import('@lottiefiles/dotlottie-web/dotlottie-player.wasm?url')]);
  setWasmUrl(wasm.default); // served by Radiant itself, not a CDN
  return { default: DotLottieReact };
});
export default function Lottie({ name, size = 72, loop = true }) {
  const face = <Logo size={size * 0.9} />;
  return (
    <span className="lottie" style={{ width: size, height: size }} aria-hidden="true">
      {isStill() ? face : <Suspense fallback={null}><Player src={`/animations/${name}.json`} autoplay loop={loop} style={{ width: size, height: size }} /></Suspense>}
    </span>
  );
}
