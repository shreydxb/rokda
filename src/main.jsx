import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
// The fonts come with the site: asking Google for them held up the first
// paint, and told it of every visit.
import '@fontsource-variable/geist/index.css';
import '@fontsource-variable/geist-mono/index.css';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './lib/AuthContext';
import { ThemeProvider } from './lib/ThemeContext';
import { ScopeProvider } from './lib/ScopeContext';
import { CurrencyProvider } from './lib/CurrencyContext';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <ScopeProvider>
          <CurrencyProvider>
            <BrowserRouter basename={import.meta.env.BASE_URL}>
              <App />
            </BrowserRouter>
          </CurrencyProvider>
        </ScopeProvider>
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>
);
