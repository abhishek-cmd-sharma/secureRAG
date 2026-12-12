import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App as CapApp } from '@capacitor/app';

// Configure native mobile environment
if (Capacitor.isNativePlatform()) {
  try {
    const savedSettings = localStorage.getItem('securerag_settings');
    const isDark = savedSettings ? JSON.parse(savedSettings)?.appearance?.theme !== 'light' : true;
    document.documentElement.classList.toggle('dark', isDark);
    StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    StatusBar.setBackgroundColor({ color: isDark ? '#0B1020' : '#F8FAFC' }).catch(() => {});
  } catch (e) {
    console.warn('StatusBar plugin not supported in current environment', e);
  }

  // Handle Android hardware back button
  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      CapApp.exitApp();
    }
  }).catch?.(() => {});
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
