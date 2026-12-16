import { DotLottieReact, setWasmUrl } from '@lottiefiles/dotlottie-react';
import wasm from '@lottiefiles/dotlottie-web/dotlottie-player.wasm?url';
import { isStill } from '../lib/prefs.js';
import { Mark } from './Brand.jsx';
setWasmUrl(wasm); // served by Radiant itself, not a CDN
export default function Lottie({ name, size = 72, loop = true }) {
  if (isStill()) return <Mark size={size * 0.8} />;
  return <DotLottieReact src={`/animations/${name}.json`} autoplay loop={loop} style={{ width: size, height: size }} aria-hidden="true" />;
}
