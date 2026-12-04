import React from "react";
import { Composition } from "remotion";
import {
  ReelComposition,
  type ReelCompositionProps,
} from "./ReelComposition";
import {
  createDefaultComposition,
  getCompositionDuration,
} from "@/lib/studio/compositionTypes";

const DEFAULT_COMP = createDefaultComposition("Chron_0V4 Reel", []);

const RemotionReelWrapper: React.FC<Record<string, unknown>> = (props) => {
  const typed = props as unknown as ReelCompositionProps;
  return (
    <ReelComposition
      composition={typed.composition ?? DEFAULT_COMP}
      mediaBaseUrl={typed.mediaBaseUrl}
      shareToken={typed.shareToken ?? null}
      watermarkAssetId={typed.watermarkAssetId ?? null}
      isServerRender={typed.isServerRender ?? true}
    />
  );
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Chron0v4Reel"
      component={RemotionReelWrapper}
      durationInFrames={150}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{
        composition: DEFAULT_COMP,
        mediaBaseUrl: "http://127.0.0.1:3100",
        shareToken: null,
        watermarkAssetId: null,
        isServerRender: true,
      }}
      calculateMetadata={({ props }) => {
        const typed = props as unknown as ReelCompositionProps;
        const comp = typed.composition ?? DEFAULT_COMP;
        const fps = comp.meta.fps || 30;
        const durationSec = Math.max(2, getCompositionDuration(comp));
        return {
          fps,
          width: comp.meta.width || 1080,
          height: comp.meta.height || 1920,
          durationInFrames: Math.max(30, Math.round(durationSec * fps)),
        };
      }}
    />
  );
};
