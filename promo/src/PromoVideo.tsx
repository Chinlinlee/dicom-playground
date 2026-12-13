import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

// dicom-playground promotion video — 1920x1080 @ 30fps, 32s (960 frames).
// Claims are pinned to docs/test-fixtures.md + src/content/tools/*.mdx:
// supported transfer syntaxes only as listed there; no MPEG / JPIP claim.

export const PROMO_FPS = 30;
export const PROMO_DURATION = 960; // 32s

const BG = "#070906";
const LIME = "#aee514";
const LIME_SOFT = "#c8f169";
const TEXT = "#f3f6ea";
const MUTED = "#a7b096";
const LINE = "rgba(168,229,20,0.28)";
const FONT =
  '"Microsoft JhengHei UI","Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
const MONO = 'Consolas,"Microsoft JhengHei UI",monospace';

const clamp = {
  extrapolateLeft: "clamp" as const,
  extrapolateRight: "clamp" as const,
};

const fadeWindow = (frame: number, duration: number) =>
  interpolate(frame, [0, 14, duration - 14, duration], [0, 1, 1, 0], clamp);

/** Staggered rise-in for lines inside a scene. */
const Reveal: React.FC<{
  delay: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ delay, children, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 200 } });
  return (
    <div
      style={{
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [26, 0])}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Slow Ken-Burns drift applied to a real product screenshot. */
const Shot: React.FC<{ src: string; focusX?: string }> = ({ src, focusX }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 180], [1.02, 1.1], clamp);
  const x = interpolate(frame, [0, 180], [0, -18], clamp);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        overflow: "hidden",
        borderRadius: 22,
        border: `1px solid ${LINE}`,
        boxShadow: "0 40px 120px rgba(0,0,0,0.65)",
        background: "#000",
      }}
    >
      <Img
        src={staticFile(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: `${focusX ?? "50%"} 0%`,
          transform: `scale(${scale}) translateX(${x}px)`,
        }}
      />
    </div>
  );
};

interface ToolSceneProps {
  index: string;
  kicker: string;
  title: string;
  headline: string;
  bullets: string[];
  shot: string;
  focusX?: string;
  duration: number;
}

const ToolScene: React.FC<ToolSceneProps> = ({
  index,
  kicker,
  title,
  headline,
  bullets,
  shot,
  focusX,
  duration,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shotIn = spring({ frame, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill
      style={{
        opacity: fadeWindow(frame, duration),
        fontFamily: FONT,
        color: TEXT,
        padding: "72px 88px 96px",
        display: "flex",
        flexDirection: "row",
        gap: 64,
      }}
    >
      {/* Left copy column */}
      <div style={{ width: 560, flexShrink: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <Reveal delay={4}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span
              style={{
                fontFamily: MONO,
                fontSize: 26,
                color: "#0b0f06",
                background: LIME,
                padding: "6px 14px",
                borderRadius: 999,
                fontWeight: 700,
              }}
            >
              {index}
            </span>
            <span style={{ fontSize: 26, letterSpacing: 6, color: LIME_SOFT, textTransform: "uppercase" }}>
              {kicker}
            </span>
          </div>
        </Reveal>
        <Reveal delay={12}>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.08, marginTop: 30 }}>{title}</div>
        </Reveal>
        <Reveal delay={20}>
          <div style={{ fontSize: 34, lineHeight: 1.45, color: MUTED, marginTop: 26 }}>{headline}</div>
        </Reveal>
        <div style={{ marginTop: 44, display: "flex", flexDirection: "column", gap: 22 }}>
          {bullets.map((b, i) => (
            <Reveal key={b} delay={30 + i * 14}>
              <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
                <span style={{ color: LIME, fontSize: 30, lineHeight: 1.2 }}>▸</span>
                <span style={{ fontSize: 31, lineHeight: 1.4, color: TEXT }}>{b}</span>
              </div>
            </Reveal>
          ))}
        </div>
      </div>

      {/* Real screenshot */}
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          opacity: shotIn,
          transform: `translateX(${interpolate(shotIn, [0, 1], [70, 0])}px) scale(${interpolate(shotIn, [0, 1], [0.96, 1])})`,
        }}
      >
        <div style={{ width: "100%", height: 640 }}>
          <Shot src={shot} focusX={focusX} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bgScale = interpolate(frame, [0, 150], [1.08, 1.18], clamp);
  const bar = spring({ frame: frame - 16, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ opacity: fadeWindow(frame, 150), fontFamily: FONT, color: TEXT }}>
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <Img
          src={staticFile("shots/home.png")}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "50% 18%",
            transform: `scale(${bgScale})`,
            opacity: 0.2,
            filter: "blur(3px) brightness(0.8)",
          }}
        />
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(7,9,6,0.55), rgba(7,9,6,0.92) 78%)" }} />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "0 180px",
        }}
      >
        <Reveal delay={2}>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 27,
              letterSpacing: 8,
              color: LIME_SOFT,
              border: `1px solid ${LINE}`,
              borderRadius: 999,
              padding: "12px 30px",
              background: "rgba(7,9,6,0.65)",
            }}
          >
            ./playground — browser-only · no upload
          </div>
        </Reveal>
        <Reveal delay={12}>
          <div style={{ fontSize: 138, fontWeight: 800, lineHeight: 1.12, marginTop: 44, letterSpacing: 2 }}>
            DICOM，
            <span style={{ color: LIME }}>輕鬆搞定</span>。
          </div>
        </Reveal>
        <div
          style={{
            width: interpolate(bar, [0, 1], [0, 340]),
            height: 8,
            background: LIME,
            borderRadius: 999,
            marginTop: 40,
          }}
        />
        <Reveal delay={26}>
          <div style={{ fontSize: 42, lineHeight: 1.5, color: TEXT, marginTop: 42 }}>
            看影像、查標籤、匯出截圖、產生假檔 ——
            <br />
            全在瀏覽器裡跑，檔案一步都不出本機。
          </div>
        </Reveal>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Cta: React.FC = () => {
  const frame = useCurrentFrame();
  const tools = ["◉ Viewer", "⌕ 標籤檢視", "⤓ 截圖匯出", "✚ 假檔產生"];
  return (
    <AbsoluteFill
      style={{
        opacity: fadeWindow(frame, 150),
        fontFamily: FONT,
        color: TEXT,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "0 160px",
      }}
    >
      <Reveal delay={2}>
        <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.15 }}>
          拖進來，<span style={{ color: LIME }}>就搞定</span>。
        </div>
      </Reveal>
      <Reveal delay={14}>
        <div style={{ display: "flex", gap: 20, marginTop: 52 }}>
          {tools.map((t) => (
            <span
              key={t}
              style={{
                fontSize: 32,
                padding: "16px 30px",
                borderRadius: 999,
                border: `1px solid ${LINE}`,
                background: "rgba(168,229,20,0.08)",
                color: TEXT,
              }}
            >
              {t}
            </span>
          ))}
        </div>
      </Reveal>
      <Reveal delay={26}>
        <div
          style={{
            marginTop: 60,
            fontFamily: MONO,
            fontSize: 44,
            color: "#0b0f06",
            background: LIME,
            borderRadius: 999,
            padding: "22px 54px",
            fontWeight: 700,
          }}
        >
          dicom-playground.chin0.com
        </div>
      </Reveal>
      <Reveal delay={38}>
        <div style={{ fontSize: 31, color: MUTED, marginTop: 44, lineHeight: 1.5 }}>
          檔案只在你的瀏覽器本機處理，不會上傳。
        </div>
      </Reveal>
      <Reveal delay={48}>
        <div style={{ fontSize: 24, color: "rgba(167,176,150,0.75)", marginTop: 18, lineHeight: 1.6 }}>
          開發與學習工具，非醫療器材，不用於診斷；建議只開啟已去識別化的檔案。
          <br />
          不支援 MPEG-2 / MPEG-4、JPIP；支援格式以各工具頁清單為準。
        </div>
      </Reveal>
    </AbsoluteFill>
  );
};

const ProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = interpolate(frame, [0, durationInFrames], [0, 100], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: 88,
        right: 88,
        bottom: 44,
        height: 5,
        borderRadius: 999,
        background: "rgba(243,246,234,0.14)",
        overflow: "hidden",
      }}
    >
      <div style={{ width: `${p}%`, height: "100%", background: LIME, borderRadius: 999 }} />
    </div>
  );
};

export const PromoVideo: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: BG, fontFamily: FONT }}>
      {/* Ambient glow following the site's black-green identity */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(1100px 620px at 82% -10%, rgba(168,229,20,0.13), transparent 60%), radial-gradient(900px 560px at -10% 110%, rgba(168,229,20,0.07), transparent 60%)",
        }}
      />

      <Sequence from={0} durationInFrames={150}>
        <Hook />
      </Sequence>

      <Sequence from={150} durationInFrames={180}>
        <ToolScene
          duration={180}
          index="01"
          kicker="Viewer"
          title="線上 DICOM Viewer"
          headline="把 DICOM 檔案拖進來直接看，免安裝桌面軟體。第一次載入壓縮解碼器會稍等，之後同一格式就很快。"
          bullets={[
            "拖曳調整窗寬窗位，滾輪縮放，多幀檔案可切換幀號",
            "未壓縮、RLE、JPEG 系列、JPEG-LS、JPEG 2000、HTJ2K",
            "只載入命中格式的解碼器，不會一次載入全部",
          ]}
          shot="shots/viewer.png"
          focusX="58%"
        />
      </Sequence>

      <Sequence from={330} durationInFrames={180}>
        <ToolScene
          duration={180}
          index="02"
          kicker="Tag Inspector"
          title="DICOM 標籤檢視器"
          headline="全部標籤一覽可搜尋：先確認 Transfer Syntax，再決定哪個工具開。"
          bullets={[
            "依 tag 編號、VR 或值關鍵字過濾，例如搜尋 0020 看 UID 系列",
            "Patient / Study / Series / Instance UID 與 Transfer Syntax 會突出顯示",
            "需要哪一列就按複製，貼到 issue 或文件裡",
          ]}
          shot="shots/tags.png"
          focusX="55%"
        />
      </Sequence>

      <Sequence from={510} durationInFrames={150}>
        <ToolScene
          duration={150}
          index="03"
          kicker="Snap"
          title="截圖匯出"
          headline="匯出帶有目前幀與窗寬窗位的畫面，直接貼到文件、簡報或 issue 討論。"
          bullets={[
            "支援 PNG（無損）、JPEG（品質可調）、J2K 三種格式",
            "一次選整個資料夾批次轉檔，結果打包成單一 zip",
            "畫面全黑或全白時會先提醒，避免下載到壞圖",
          ]}
          shot="shots/snap.png"
          focusX="55%"
        />
      </Sequence>

      <Sequence from={660} durationInFrames={150}>
        <ToolScene
          duration={150}
          index="04"
          kicker="Faker"
          title="假 DICOM 產生器"
          headline="還沒有測試檔？先產一份假的再說 —— 全部產出都標示為模擬資料。"
          bullets={[
            "圖形幀、程序隨機彩色圖，或上傳圖片序列（一圖一 Instance）",
            "固定 JPEG Baseline 8-bit，產出單一 zip 下載",
            "zip 內含 StudyUID / SeriesUID / InstanceNumber.dcm 目錄",
          ]}
          shot="shots/faker.png"
          focusX="52%"
        />
      </Sequence>

      <Sequence from={810} durationInFrames={150}>
        <Cta />
      </Sequence>

      <ProgressBar />
    </AbsoluteFill>
  );
};
