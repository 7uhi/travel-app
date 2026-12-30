import { ImageResponse } from "next/og";

import { roadR } from "@/lib/logo";
import { STARTUP_BACKGROUND, STARTUP_IMAGES } from "@/lib/startup-images";

// All of them are drawn during the build; any other name is a 404.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return STARTUP_IMAGES.map(({ file }) => ({ image: file }));
}

/** The size of the logo's 100 units, in points. Its R takes up about two thirds. */
const LOGO_SIZE = 200;

export async function GET(_request: Request, { params }: { params: Promise<{ image: string }> }) {
  const { image } = await params;
  const { width, height, scale } = STARTUP_IMAGES.find(({ file }) => file === image)!;
  const unit = (LOGO_SIZE * scale) / 100;
  const [w, h] = [width / unit, height / unit];
  // The logo's square in the middle, with the road going on to the screen's edge.
  const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${50 - w / 2} ${50 - h / 2} ${w} ${h}">
    <path d="${roadR(50 + w)}" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: STARTUP_BACKGROUND }}>
        <img
          src={`data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}`}
          width={width}
          height={height}
          alt=""
        />
      </div>
    ),
    { width, height },
  );
}
