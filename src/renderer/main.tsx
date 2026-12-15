import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { registerBuiltInModules } from './modules';
import './styles/index.css';

// Register modular extensions before mounting UI
registerBuiltInModules();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
