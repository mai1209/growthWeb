  import React from 'react';
  import ReactDOM from 'react-dom/client';
  import './index.css';
  import './style/calendario.css';
  import { registerLocale, setDefaultLocale } from 'react-datepicker';
  import { es } from 'date-fns/locale/es';
  import App from './components/App.jsx';
  import ErrorBoundary from './components/ErrorBoundary.jsx';
  import reportWebVitals from './reportWebVitals.js';
  import { BrowserRouter } from 'react-router-dom';


  // Calendarios desplegables en español
  registerLocale('es', es);
  setDefaultLocale('es');

  const root = ReactDOM.createRoot(document.getElementById('root'));
  root.render(
    <React.StrictMode>

        <BrowserRouter>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </BrowserRouter>

    </React.StrictMode>
  );

  reportWebVitals();
