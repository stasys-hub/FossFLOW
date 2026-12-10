import { createEmptyDiagram, type DiagramDocument } from '@fossflow/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingToolDock } from '@/components/hud/FloatingToolDock';
import { RightInspector } from '@/components/hud/RightInspector';
import { ZoomPill } from '@/components/hud/ZoomPill';
import { CollapsibleSidebar } from '@/components/sidebar/CollapsibleSidebar';
import { useEditorStore } from '@/store/editorStore';

const buildSampleDocument = (): DiagramDocument => {
  const base = createEmptyDiagram('Payment Architecture', 'payment-arch');
  return {
    ...base,
    items: [
      {
        id: 'api-gw',
        name: 'API Gateway',
        icon: 'core:gateway',
        description: '**Edge** ingress'
      },
      {
        id: 'payments-db',
        name: 'Payments DB',
        icon: 'core:database'
      }
    ],
    views: [
      {
        id: 'main',
        name: 'Main',
        items: [
          { id: 'api-gw', tile: { x: 2, y: 4 } },
          { id: 'payments-db', tile: { x: 6, y: 4 } }
        ],
        zones: [
          {
            id: 'vpc-prod',
            from: { x: 0, y: 0 },
            to: { x: 8, y: 8 },
            color: 'blue',
            label: 'Production VPC'
          }
        ],
        connectors: [],
        textBoxes: []
      }
    ]
  };
};

describe('Wave 3 UI Shell', () => {
  const initialSnapshot = useEditorStore.getState();

  beforeEach(() => {
    useEditorStore.setState({
      ...initialSnapshot,
      diagramId: 'payment-arch',
      revision: 3,
      document: buildSampleDocument(),
      activeViewId: 'main',
      past: [],
      future: [],
      dirty: false,
      tool: 'select',
      activeIconId: 'core:server',
      selection: { nodeIds: [], zoneIds: [], connectorIds: [], textBoxIds: [] },
      viewport: { panX: 0, panY: 0, zoom: 1 },
      activePanel: null,
      commandPaletteOpen: false,
      shortcutsOpen: false,
      syncMode: 'local',
      validationIssues: [],
      settings: {
        theme: 'dark',
        showGrid: true,
        projectFlatIcons: true,
        showNodeDescriptions: true,
        emptyDragBehavior: 'marquee',
        sidebarCollapsed: false
      }
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('CollapsibleSidebar', () => {
    it('toggles collapsed state, supports inline title editing, shows validation badge, and toggles panels', () => {
      const executeCommand = vi.fn();
      const togglePanel = vi.fn();
      const setCommandPaletteOpen = vi.fn();
      const toggleSidebar = vi.fn(() => {
        useEditorStore.setState((state) => ({
          settings: {
            ...state.settings,
            sidebarCollapsed: !state.settings.sidebarCollapsed
          }
        }));
      });

      useEditorStore.setState({
        executeCommand,
        togglePanel,
        setCommandPaletteOpen,
        toggleSidebar,
        dirty: true,
        syncMode: 'server-connected',
        validationIssues: [
          {
            code: 'UNKNOWN_ICON',
            severity: 'warning',
            message: 'Missing icon',
            elementId: 'api-gw'
          },
          { code: 'NODE_TILE_COLLISION', severity: 'error', message: 'Tile collision' }
        ]
      });

      render(<CollapsibleSidebar />);

      const sidebar = screen.getByLabelText('Workspace sidebar');
      expect(sidebar).toHaveAttribute('data-collapsed', 'false');
      expect(screen.getByText('Server Live')).toBeInTheDocument();
      expect(screen.getByText('rev #3')).toBeInTheDocument();
      expect(screen.getByText('Modified')).toBeInTheDocument();
      expect(screen.getByText('2')).toBeInTheDocument();

      // Inline title edit
      fireEvent.click(screen.getByRole('button', { name: 'Payment Architecture' }));
      const titleInput = screen.getByLabelText('Diagram title');
      fireEvent.change(titleInput, { target: { value: 'Core Platform v2' } });
      fireEvent.keyDown(titleInput, { key: 'Enter' });

      expect(executeCommand).toHaveBeenCalledWith({
        type: 'setTitle',
        title: 'Core Platform v2'
      });

      // Panel toggling & search
      fireEvent.click(screen.getByRole('button', { name: 'Icons & Assets' }));
      expect(togglePanel).toHaveBeenCalledWith('icons');

      fireEvent.click(screen.getByRole('button', { name: 'Search & Commands' }));
      expect(setCommandPaletteOpen).toHaveBeenCalledWith(true);

      // Collapse sidebar
      fireEvent.click(screen.getByRole('button', { name: 'Toggle sidebar' }));
      expect(toggleSidebar).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Workspace sidebar')).toHaveAttribute('data-collapsed', 'true');
      expect(screen.getByRole('button', { name: 'Toggle sidebar' })).toBeInTheDocument();
    });
  });

  describe('FloatingToolDock', () => {
    it('switches tools and respects Undo/Redo disabled states', () => {
      const setTool = vi.fn((nextTool) => useEditorStore.setState({ tool: nextTool }));
      const undo = vi.fn();
      const redo = vi.fn();

      useEditorStore.setState({ setTool, undo, redo, past: [], future: [] });

      render(<FloatingToolDock />);

      const selectBtn = screen.getByRole('button', { name: 'Select tool' });
      const nodeBtn = screen.getByRole('button', { name: 'Node tool' });
      const undoBtn = screen.getByRole('button', { name: 'Undo' });
      const redoBtn = screen.getByRole('button', { name: 'Redo' });

      expect(selectBtn).toHaveAttribute('aria-pressed', 'true');
      expect(undoBtn).toBeDisabled();
      expect(redoBtn).toBeDisabled();

      fireEvent.click(nodeBtn);
      expect(setTool).toHaveBeenCalledWith('node');
      expect(nodeBtn).toHaveAttribute('aria-pressed', 'true');

      act(() => {
        useEditorStore.setState({
          past: [buildSampleDocument()],
          future: [buildSampleDocument()]
        });
      });

      expect(undoBtn).not.toBeDisabled();
      expect(redoBtn).not.toBeDisabled();

      fireEvent.click(undoBtn);
      fireEvent.click(redoBtn);
      expect(undo).toHaveBeenCalledTimes(1);
      expect(redo).toHaveBeenCalledTimes(1);
    });
  });

  describe('RightInspector', () => {
    it('stays hidden when nothing is selected and renders node controls when a node is selected', () => {
      const executeCommand = vi.fn();
      const deleteSelection = vi.fn();
      const duplicateSelection = vi.fn();

      useEditorStore.setState({
        executeCommand,
        deleteSelection,
        duplicateSelection,
        selection: { nodeIds: [], zoneIds: [], connectorIds: [], textBoxIds: [] }
      });

      const { container } = render(<RightInspector />);
      expect(container).toBeEmptyDOMElement();

      act(() => {
        useEditorStore.setState({
          selection: { nodeIds: ['api-gw'], zoneIds: [], connectorIds: [], textBoxIds: [] }
        });
      });

      expect(screen.getByLabelText('Selection inspector')).toBeInTheDocument();
      expect(screen.getByText('Node Properties')).toBeInTheDocument();

      const nameInput = screen.getByLabelText('Name') as HTMLInputElement;
      expect(nameInput.value).toBe('API Gateway');

      fireEvent.change(nameInput, { target: { value: 'Edge Gateway' } });
      fireEvent.keyDown(nameInput, { key: 'Enter' });

      expect(executeCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'upsertNode',
          id: 'api-gw',
          name: 'Edge Gateway'
        })
      );

      // Markdown preview sanitizes untrusted HTML
      const descInput = screen.getByLabelText('Node description');
      fireEvent.change(descInput, { target: { value: '**Safe**<script>alert(1)</script>' } });
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

      const preview = screen.getByTestId('node-description-preview');
      expect(preview.innerHTML).toContain('<strong>Safe</strong>');
      expect(preview.innerHTML).not.toContain('<script>');

      fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
      expect(duplicateSelection).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      expect(deleteSelection).toHaveBeenCalledTimes(1);
    });

    it('renders multi-selection summary when multiple items are selected', () => {
      useEditorStore.setState({
        selection: {
          nodeIds: ['api-gw', 'payments-db'],
          zoneIds: ['vpc-prod'],
          connectorIds: [],
          textBoxIds: []
        }
      });

      render(<RightInspector />);
      expect(screen.getByText('3 items selected')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Duplicate Selection' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete Selection' })).toBeInTheDocument();
    });
  });

  describe('ZoomPill', () => {
    it('renders current zoom percentage and dispatches zoom actions', () => {
      const zoomAtScreenPoint = vi.fn();
      const zoomToFit = vi.fn();

      useEditorStore.setState({
        viewport: { panX: 0, panY: 0, zoom: 1.25 },
        zoomAtScreenPoint,
        zoomToFit
      });

      render(<ZoomPill />);

      expect(screen.getByText('125%')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(zoomAtScreenPoint).toHaveBeenCalledWith(
        1.4,
        expect.any(Number),
        expect.any(Number),
        expect.any(Number),
        expect.any(Number)
      );

      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      expect(zoomAtScreenPoint).toHaveBeenCalledWith(
        1.1,
        expect.any(Number),
        expect.any(Number),
        expect.any(Number),
        expect.any(Number)
      );

      fireEvent.click(screen.getByRole('button', { name: 'Reset zoom to 100%' }));
      expect(zoomAtScreenPoint).toHaveBeenCalledWith(
        1,
        expect.any(Number),
        expect.any(Number),
        expect.any(Number),
        expect.any(Number)
      );

      fireEvent.click(screen.getByRole('button', { name: 'Zoom to fit' }));
      expect(zoomToFit).toHaveBeenCalledWith(expect.any(Number), expect.any(Number));
    });
  });
});
