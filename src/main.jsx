import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/mona-sans/wdth.css';
import './lib/prefs.js';
import './styles/base.css';
import './styles/browse.css';
import './styles/manage.css';
import App from './App.jsx';
createRoot(document.getElementById('root')).render(<App />);
