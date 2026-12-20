import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { CoopCross } from './components/CoopCross';
import './index.css';
import './components/StartScreen.css';
import './arcade.css';

createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).get('coop') === '1' ? <CoopCross /> : <App />,
);
