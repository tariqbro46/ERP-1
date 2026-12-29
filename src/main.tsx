import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import App from './App.tsx';
import './index.css';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { SettingsProvider } from './contexts/SettingsContext.tsx';
import { LoaderProvider } from './contexts/LoaderContext.tsx';
import { NotificationProvider } from './contexts/NotificationContext.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { UXMatrixProvider } from './contexts/UXMatrixContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <UXMatrixProvider>
          <ThemeProvider>
            <AuthProvider>
              <SettingsProvider>
                <LoaderProvider>
                  <NotificationProvider>
                    <App />
                  </NotificationProvider>
                </LoaderProvider>
              </SettingsProvider>
            </AuthProvider>
          </ThemeProvider>
        </UXMatrixProvider>
      </MotionConfig>
    </ErrorBoundary>
  </StrictMode>,
);

