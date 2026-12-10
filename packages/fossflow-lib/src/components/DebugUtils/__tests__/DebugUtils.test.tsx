import { ThemeProvider } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import type React from 'react';
import { ModelProvider } from 'src/stores/modelStore';
import { SceneProvider } from 'src/stores/sceneStore';
import { UiStateProvider } from 'src/stores/uiStateStore';
import { theme } from 'src/styles/theme';
import { DebugUtils } from '../DebugUtils';

const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <ThemeProvider theme={theme}>
      <ModelProvider>
        <SceneProvider>
          <UiStateProvider>{children}</UiStateProvider>
        </SceneProvider>
      </ModelProvider>
    </ThemeProvider>
  );
};

describe('DebugUtils', () => {
  it('renders without crashing', () => {
    render(
      <Providers>
        <DebugUtils />
      </Providers>
    );
    expect(screen.getByText('Mouse')).toBeInTheDocument();
  });

  it('matches snapshot', () => {
    const { asFragment } = render(
      <Providers>
        <DebugUtils />
      </Providers>
    );
    expect(asFragment()).toMatchSnapshot();
  });
});
