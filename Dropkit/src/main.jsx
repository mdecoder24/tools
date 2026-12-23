import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.jsx';
import { TOOL_BY_SLUG } from './data/catalog.js';
import { loadGuide } from './lib/guide.js';

const start = () => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// The page arrives with its content already in the HTML. Load the same content before React takes over, so nothing blinks out.
const tool = TOOL_BY_SLUG[window.location.pathname.match(/^\/tools\/([^/]+)/)?.[1]];
if (tool) loadGuide(tool.cat).catch(() => {}).then(start); else start();
