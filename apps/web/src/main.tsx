import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { SessionProvider } from './components/SessionProvider';
import { takeResetToken } from './lib/auth';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('The application root is missing.');
const resetLink = { token: takeResetToken() };

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App resetLink={resetLink} />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>
);
