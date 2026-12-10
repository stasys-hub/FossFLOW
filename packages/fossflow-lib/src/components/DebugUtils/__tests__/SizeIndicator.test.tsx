import { ThemeProvider } from '@mui/material/styles';
import { render } from '@testing-library/react';
import type React from 'react';
import { ModelProvider } from 'src/stores/modelStore';
import { SceneProvider } from 'src/stores/sceneStore';
import { UiStateProvider } from 'src/stores/uiStateStore';
import { theme } from 'src/styles/theme';
import { SizeIndicator } from '../SizeIndicator';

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

describe('SizeIndicator', () => {
  it('renders without crashing', () => {
    const { container } = render(
      <Providers>
        <SizeIndicator />
      </Providers>
    );
    const box = container.querySelector('div');
    expect(box).toBeInTheDocument();
    expect(box).toHaveStyle({
      borderWidth: '6px',
      borderStyle: 'solid',
      borderColor: 'rgb(255, 0, 0)'
    });
  });

  it('matches snapshot', () => {
    const { asFragment } = render(
      <Providers>
        <SizeIndicator />
      </Providers>
    );
    expect(asFragment()).toMatchSnapshot();
  });
});
