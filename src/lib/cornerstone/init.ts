// Cornerstone3D 初始化與 viewport 封裝（僅瀏覽器執行）。
// 動態 import 例外：static import 會在 SSG/build 圖中執行瀏覽器專屬模組（window/WebGL），
// 且無法達成 codec 依格式 lazily 載入（spec Code Style 明定 client 動態載入）。

export interface ViewerHandle {
  setFile: (file: File) => Promise<void>;
  setWindowLevel: (width: number, level: number) => void;
  getWindowLevel: () => { width: number; level: number } | null;
  getFrameCount: () => number;
  setFrameIndex: (index: number) => Promise<void>;
  onWindowLevelChange: ((wl: { width: number; level: number }) => void) | null;
  destroy: () => void;
}

const ENGINE_ID = 'dicom-playground-engine';
const VIEWPORT_ID = 'dicom-playground-viewport';
const TOOL_GROUP_ID = 'dicom-playground-tools';

// dicomImageLoader.init() 每次呼叫都會清cache，必須用模組層 promise 守門只跑一次。
let initPromise: Promise<void> | undefined;
let toolsRegistered = false;

async function initCornerstoneOnce(): Promise<void> {
  initPromise ??= (async () => {
    const [core, dicomLoader, tools] = await Promise.all([
      import('@cornerstonejs/core'),
      import('@cornerstonejs/dicom-image-loader'),
      import('@cornerstonejs/tools'),
    ]);
    dicomLoader.init({
      wasmBasePath: new URL('cs-wasm/', document.baseURI).href,
    });
    core.init();
    tools.init();
  })();
  return initPromise;
}

export async function createViewer(element: HTMLDivElement): Promise<ViewerHandle> {
  await initCornerstoneOnce();

  const core = await import('@cornerstonejs/core');
  const tools = await import('@cornerstonejs/tools');

  if (!toolsRegistered) {
    tools.addTool(tools.WindowLevelTool);
    tools.addTool(tools.PanTool);
    tools.addTool(tools.ZoomTool);
    tools.addTool(tools.StackScrollTool);
    toolsRegistered = true;
  }

  const engine = new core.RenderingEngine(ENGINE_ID);
  engine.enableElement({
    viewportId: VIEWPORT_ID,
    type: core.Enums.ViewportType.STACK,
    element,
    defaultOptions: { background: [0, 0, 0] as [number, number, number] },
  });

  let toolGroup = tools.ToolGroupManager.getToolGroup(TOOL_GROUP_ID);
  if (!toolGroup) {
    toolGroup = tools.ToolGroupManager.createToolGroup(TOOL_GROUP_ID);
  }
  if (toolGroup) {
    if (!toolGroup.hasTool(tools.WindowLevelTool.toolName)) {
      toolGroup.addTool(tools.WindowLevelTool.toolName);
      toolGroup.setToolActive(tools.WindowLevelTool.toolName, {
        bindings: [{ mouseButton: tools.Enums.MouseBindings.Primary }],
      });
    }
    if (!toolGroup.hasTool(tools.PanTool.toolName)) {
      toolGroup.addTool(tools.PanTool.toolName);
      toolGroup.setToolActive(tools.PanTool.toolName, {
        bindings: [{ mouseButton: tools.Enums.MouseBindings.Auxiliary }],
      });
    }
    if (!toolGroup.hasTool(tools.ZoomTool.toolName)) {
      toolGroup.addTool(tools.ZoomTool.toolName);
      toolGroup.setToolActive(tools.ZoomTool.toolName, {
        bindings: [{ mouseButton: tools.Enums.MouseBindings.Secondary }],
      });
    }
    toolGroup.addViewport(VIEWPORT_ID);
  }
  element.oncontextmenu = (event) => event.preventDefault();

  const viewport = engine.getViewport(VIEWPORT_ID) as unknown as {
    setStack: (imageIds: string[], index?: number) => Promise<string>;
    setImageIdIndex: (index: number) => Promise<string>;
    setProperties: (props: { voiRange: { lower: number; upper: number } }) => void;
    getProperties: () => { voiRange?: { lower: number; upper: number } };
    render: () => void;
  };

  let frameCount = 1;
  let currentObjectUrl: string | null = null;
  let destroyed = false;

  const handle: ViewerHandle = {
    onWindowLevelChange: null,

    async setFile(file: File): Promise<void> {
      const metadata = await import('@cornerstonejs/metadata');
      const imageLoader = core.imageLoader;

      const objectUrl = URL.createObjectURL(file);
      const baseImageId = `wadouri:${objectUrl}`;

      try {
        await imageLoader.loadAndCacheImage(baseImageId);
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        throw error;
      }

      const { metaData } = metadata;
      const frameIdsRaw: unknown = metaData.getTyped(
        core.Enums.MetadataModules.FRAME_IMAGE_IDS,
        baseImageId,
      );
      let imageIds: string[] = [baseImageId];
      if (frameIdsRaw instanceof Set && frameIdsRaw.size > 1) {
        imageIds = [...frameIdsRaw].map(String);
      } else if (Array.isArray(frameIdsRaw) && frameIdsRaw.length > 1) {
        imageIds = frameIdsRaw.map(String);
      }
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
      }
      currentObjectUrl = objectUrl;

      frameCount = imageIds.length;
      await viewport.setStack(imageIds, 0);
      viewport.render();
      handle.onWindowLevelChange?.(handle.getWindowLevel() ?? { width: 0, level: 0 });
    },

    setWindowLevel(width: number, level: number): void {
      if (destroyed) return;
      viewport.setProperties({
        voiRange: { lower: level - width / 2, upper: level + width / 2 },
      });
      viewport.render();
    },

    getFrameCount(): number {
      return frameCount;
    },

    async setFrameIndex(index: number): Promise<void> {
      if (destroyed || frameCount <= 1) return;
      const clamped = Math.min(Math.max(index, 0), frameCount - 1);
      await viewport.setImageIdIndex(clamped);
    },

    getWindowLevel(): { width: number; level: number } | null {
      const { voiRange } = viewport.getProperties();
      if (!voiRange) return null;
      return {
        width: voiRange.upper - voiRange.lower,
        level: (voiRange.upper + voiRange.lower) / 2,
      };
    },

    destroy(): void {
      destroyed = true;
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
        currentObjectUrl = null;
      }
      element.oncontextmenu = null;
      engine.destroy();
    },
  };

  return handle;
}
