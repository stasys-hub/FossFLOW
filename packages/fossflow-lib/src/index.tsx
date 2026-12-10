// This is an entry point for running the app in dev mode.

import { createTheme, ThemeProvider } from '@mui/material';
import GlobalStyles from '@mui/material/GlobalStyles';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Examples } from './examples';
import { themeConfig } from './styles/theme';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

root.render(
  <React.StrictMode>
    <GlobalStyles
      styles={{
        body: {
          margin: 0
        }
      }}
    />
    <ThemeProvider theme={createTheme({ ...themeConfig, palette: {} })}>
      <Examples />
    </ThemeProvider>
  </React.StrictMode>
);
