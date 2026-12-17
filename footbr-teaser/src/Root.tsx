import { Composition } from "remotion";
import { z } from "zod";
import { FootBRTeaser } from "./Composition";
import { ClubTeaser } from "./ClubTeaser";
import { SeasonTeaser } from "./SeasonTeaser";

export const RemotionRoot = () => (
  <>
  <Composition
    id="FootBRTeaser"
    component={FootBRTeaser}
    durationInFrames={900}
    fps={30}
    width={1080}
    height={1350}
    schema={z.object({ release: z.string() })}
    defaultProps={{ release: "MARÇO DE 2027" }}
  />
  <Composition
    id="FootBRCentralDoClube"
    component={ClubTeaser}
    durationInFrames={750}
    fps={30}
    width={1080}
    height={1350}
    schema={z.object({ release: z.string() })}
    defaultProps={{ release: "MARÇO DE 2027" }}
  />
  <Composition
    id="FootBR2027-20s"
    component={SeasonTeaser}
    durationInFrames={600}
    fps={30}
    width={1080}
    height={1350}
  />
  </>
);
