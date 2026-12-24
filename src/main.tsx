import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/stix-two-text/latin-400.css';
import '@fontsource/stix-two-text/latin-400-italic.css';
import 'katex/dist/katex.min.css';
import 'uplot/dist/uPlot.min.css';
import './styles.css';
import { App } from './App';

// Waveform axes are drawn on canvas, so their font must be ready before the first paint.
void document.fonts.load("400 12px 'IBM Plex Sans'").finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
