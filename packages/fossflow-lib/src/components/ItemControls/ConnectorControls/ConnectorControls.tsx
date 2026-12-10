import { Close as CloseIcon } from '@mui/icons-material';
import {
  Box,
  FormControlLabel,
  MenuItem,
  IconButton as MUIIconButton,
  Select,
  Slider,
  Switch,
  TextField
} from '@mui/material';
import React from 'react';
import { ColorSelector } from 'src/components/ColorSelector/ColorSelector';
import { useConnector } from 'src/hooks/useConnector';
import { useScene } from 'src/hooks/useScene';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { type Connector, connectorStyleOptions } from 'src/types';
import { ControlsContainer } from '../components/ControlsContainer';
import { DeleteButton } from '../components/DeleteButton';
import { Section } from '../components/Section';

interface Props {
  id: string;
}

export const ConnectorControls = ({ id }: Props) => {
  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const connector = useConnector(id);
  const { updateConnector, deleteConnector } = useScene();

  // If connector doesn't exist, return null
  if (!connector) {
    return null;
  }

  return (
    <ControlsContainer>
      <Box sx={{ position: 'relative', paddingTop: '24px' }}>
        {/* Close button */}
        <MUIIconButton
          aria-label="Close"
          onClick={() => {
            return uiStateActions.setItemControls(null);
          }}
          sx={{
            position: 'absolute',
            top: 16,
            right: 16,
            zIndex: 2
          }}
          size="small"
        >
          <CloseIcon />
        </MUIIconButton>
        <Section>
          <TextField
            label="Description"
            value={connector.description}
            onChange={(e) => {
              updateConnector(connector.id, {
                description: e.target.value as string
              });
            }}
          />
        </Section>
        <Section>
          <ColorSelector
            onChange={(color) => {
              return updateConnector(connector.id, { color });
            }}
            activeColor={connector.color}
          />
        </Section>
        <Section title="Width">
          <Slider
            marks
            step={10}
            min={10}
            max={30}
            value={connector.width}
            onChange={(e, newWidth) => {
              updateConnector(connector.id, { width: newWidth as number });
            }}
          />
        </Section>
        <Section title="Style">
          <Select
            value={connector.style}
            onChange={(e) => {
              updateConnector(connector.id, {
                style: e.target.value as Connector['style']
              });
            }}
          >
            {Object.values(connectorStyleOptions).map((style) => {
              return (
                <MenuItem key={style} value={style}>
                  {style}
                </MenuItem>
              );
            })}
          </Select>
        </Section>
        <Section>
          <FormControlLabel
            control={
              <Switch
                checked={connector.showArrow !== false}
                onChange={(e) => {
                  updateConnector(connector.id, {
                    showArrow: e.target.checked
                  });
                }}
              />
            }
            label="Show Arrow"
          />
        </Section>
        <Section>
          <Box>
            <DeleteButton
              onClick={() => {
                uiStateActions.setItemControls(null);
                deleteConnector(connector.id);
              }}
            />
          </Box>
        </Section>
      </Box>
    </ControlsContainer>
  );
};
