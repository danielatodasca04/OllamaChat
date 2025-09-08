import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import AuthWrapper from './AuthWrapper.jsx'; // schimbat din App

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthWrapper />
  </StrictMode>
);
