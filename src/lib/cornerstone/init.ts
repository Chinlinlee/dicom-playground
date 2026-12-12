// Cornerstone3D 初始化與 viewport 封裝（僅瀏覽器執行）。
// 動態 import 例外：static import 會在 SSG/build 圖中執行瀏覽器專屬模組（window/WebGL），
// 且無法達成 codec 依格式 lazily 載入（spec Code Style 明定 client 動態載入）。

/** Snap 匯出用的當前幀像素（純資料，無 DOM/GL 依賴）。 */
export interface CurrentFrame {
  pixels: ArrayLike<number>;
  rows: number;
  columns: number;
  samplesPerPixel: number;
  photometricMonochrome1: boolean;
  voiRange: { lower: number; upper: number } | null;
  /** 影像自身 WindowCenter/Width 換算（與 viewport 手拉值無關）；無有效 tag 時為 null。批次轉檔用此基準。 */
  imageVoiRange: { lower: number; upper: number } | null;
  rescaleSlope: number;
  rescaleIntercept: number;
  frameIndex: number;
}

export interface ViewerHandle {
  setFile: (file: File) => Promise<void>;
  setWindowLevel: (width: number, level: number) => void;
  getWindowLevel: () => { width: number; level: number } | null;
  getFrameCount: () => number;
  setFrameIndex: (index: number) => Promise<void>;
  getCurrentFrame: () => Promise<CurrentFrame>;
  /** 清除 Cornerstone 影像快取（批次逐檔結束時呼叫，避免記憶體累積）。 */
  purgeCache: () => void;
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
    // dicom-parser 的 deflated 路徑要求全域 `pako`（typeof pako !== 'undefined'），
    // 缺少時 parseDicom 直接 throw「no inflater available」。
    const pakoModule = await import('pako');
    (globalThis as { pako?: unknown }).pako ??= pakoModule.default ?? pakoModule;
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
    getCurrentImageId?: (index?: number) => string;
    getCurrentImageIdIndex?: () => number;
    render: () => void;
  };

  let frameCount = 1;
  let currentImageIds: string[] = [];
  let currentFrameIndex = 0;
  let currentObjectUrl: string | null = null;
  let destroyed = false;

  const handle: ViewerHandle = {
    onWindowLevelChange: null,

    async setFile(file: File): Promise<void> {
      const metadata = await import('@cornerstonejs/metadata');
      const imageLoader = core.imageLoader;

      // Deflated 檔案先 inflate 並改寫 TS UID（見 src/lib/dicom/inflateDeflated.ts），
      // 其餘格式原樣回傳同一 Blob。
      const { inflateDeflatedPart10 } = await import('../dicom/inflateDeflated');
      const effectiveFile = await inflateDeflatedPart10(file);

      const objectUrl = URL.createObjectURL(effectiveFile);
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
      currentImageIds = imageIds;
      currentFrameIndex = 0;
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
      currentFrameIndex = clamped;
      await viewport.setImageIdIndex(clamped);
    },

    async getCurrentFrame(): Promise<CurrentFrame> {
      if (destroyed) throw new Error('Viewer 已銷毀，無法匯出當前幀');
      // StackScrollTool 滾輪切幀不會經 setFrameIndex，優先以 viewport 實際狀態為準
      const viewportIndex = viewport.getCurrentImageIdIndex?.();
      if (typeof viewportIndex === 'number' && Number.isFinite(viewportIndex)) {
        currentFrameIndex = Math.min(Math.max(Math.trunc(viewportIndex), 0), Math.max(frameCount - 1, 0));
      }
      const imageId =
        viewport.getCurrentImageId?.() ?? currentImageIds[currentFrameIndex] ?? currentImageIds[0];
      if (!imageId) throw new Error('尚未載入影像，無法匯出當前幀');

      const image = (await core.imageLoader.loadAndCacheImage(imageId)) as unknown as {
        getPixelData: () => ArrayLike<number>;
        rows: number;
        columns: number;
        numberOfComponents?: number;
        color?: boolean;
        photometricInterpretation?: string;
        slope?: number;
        intercept?: number;
        windowWidth?: number | number[];
        windowCenter?: number | number[];
        imageFrame?: {
          samplesPerPixel?: number;
          photometricInterpretation?: string;
          rows?: number;
          columns?: number;
        };
      };

      // 影像自身窗寬窗位：陣列取首元素，width 須 > 0；與 viewport 當下手拉 voiRange 互不影響。
      const imageWidthRaw = Array.isArray(image.windowWidth) ? image.windowWidth[0] : image.windowWidth;
      const imageCenterRaw = Array.isArray(image.windowCenter) ? image.windowCenter[0] : image.windowCenter;
      const imageVoiRange: { lower: number; upper: number } | null =
        typeof imageWidthRaw === 'number' &&
        typeof imageCenterRaw === 'number' &&
        Number.isFinite(imageWidthRaw) &&
        Number.isFinite(imageCenterRaw) &&
        imageWidthRaw > 0
          ? { lower: imageCenterRaw - imageWidthRaw / 2, upper: imageCenterRaw + imageWidthRaw / 2 }
          : null;

      const { voiRange } = viewport.getProperties();
      const resolvedVoiRange: { lower: number; upper: number } | null = voiRange ?? imageVoiRange;

      const photometric = (
        image.photometricInterpretation ??
        image.imageFrame?.photometricInterpretation ??
        ''
      ).toUpperCase();

      return {
        pixels: image.getPixelData(),
        rows: image.rows ?? image.imageFrame?.rows ?? 0,
        columns: image.columns ?? image.imageFrame?.columns ?? 0,
        samplesPerPixel:
          image.imageFrame?.samplesPerPixel ?? image.numberOfComponents ?? (image.color ? 3 : 1),
        photometricMonochrome1: photometric === 'MONOCHROME1',
        voiRange: resolvedVoiRange,
        imageVoiRange,
        rescaleSlope: image.slope ?? 1,
        rescaleIntercept: image.intercept ?? 0,
        frameIndex: currentFrameIndex,
      };
    },

    purgeCache(): void {
      // core.cache 為 Cornerstone singleton 快取；缺失或版本差異時靜默跳過，不中斷批次流程。
      try {
        core.cache?.purgeCache?.();
      } catch {
        // 快取清除失敗不影響後續轉檔，吞掉錯誤即可。
      }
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
