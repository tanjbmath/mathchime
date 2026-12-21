import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { CoopCross } from './components/CoopCross';
import { loadPreferences } from './game/storage';
import './index.css';
import './components/StartScreen.css';
import './arcade.css';

const root = document.getElementById('root')!;
const intro = document.getElementById('studio-intro');
const coop = new URLSearchParams(location.search).get('coop') === '1';

// Entering a co-op room from the title screen shouldn't replay the intro.
if (intro && !coop) {
  const reduced = loadPreferences().reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.inert = true;
  if (!reduced) intro.classList.add('playing');

  const timer = window.setTimeout(dismiss, reduced ? 800 : 1550);
  function dismiss() {
    window.clearTimeout(timer);
    window.removeEventListener('keydown', skip, true);
    intro?.remove();
    root.inert = false;
  }
  function skip(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.key === 'Shift') return;
    // The skip key must not also start a round or change a setting.
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  }
  intro.addEventListener('click', dismiss, { once: true });
  window.addEventListener('keydown', skip, true);
} else {
  intro?.remove();
}

createRoot(root).render(coop ? <CoopCross /> : <App />);
