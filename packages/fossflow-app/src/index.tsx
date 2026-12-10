import React from 'react';
import ReactDOM from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import App from './App';
import ErrorBoundaryFallbackUI from './components/ErrorBoundary';
import './index.css';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Missing #root mount element.');
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <ErrorBoundary FallbackComponent={ErrorBoundaryFallbackUI}>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

serviceWorkerRegistration.register({});
