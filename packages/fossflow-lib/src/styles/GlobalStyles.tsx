import { GlobalStyles as MUIGlobalStyles } from '@mui/material';
import React from 'react';
import 'react-quill-new/dist/quill.snow.css';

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
