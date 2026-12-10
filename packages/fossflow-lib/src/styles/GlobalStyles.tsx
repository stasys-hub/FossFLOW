import { GlobalStyles as MUIGlobalStyles } from '@mui/material';
import React from 'react';

export const GlobalStyles = () => {
  return (
    <MUIGlobalStyles
      styles={{
        div: {
          boxSizing: 'border-box'
        }
      }}
    />
  );
};
