import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import 'katex/dist/katex.min.css';
import './guide.css';
import { Guide } from './Guide';

createRoot(document.getElementById('root')!).render(<Guide />);
