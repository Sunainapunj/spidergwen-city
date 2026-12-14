import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

// Deliberately NOT wrapped in <React.StrictMode>: StrictMode double-mounts effects in dev, which would
// create (and tear down) a second WebGL context and re-download the 70 MB city for no benefit.
createRoot(document.getElementById('root')).render(<App />);
