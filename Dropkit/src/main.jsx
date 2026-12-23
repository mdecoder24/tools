import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.jsx';
import { TOOL_BY_SLUG } from './data/catalog.js';
import { LEARN, loadGuide } from './lib/guide.js';
import { startAnalytics } from './lib/analytics.js';

const start = () => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

startAnalytics();

// The page arrives with its content already in the HTML. Load the same content before React takes over, so nothing blinks out.
const path = window.location.pathname;
const content = /^\/learn(\/|$)/.test(path) ? LEARN : TOOL_BY_SLUG[path.match(/^\/tools\/([^/]+)/)?.[1]]?.cat;
if (content) loadGuide(content).catch(() => {}).then(start); else start();
