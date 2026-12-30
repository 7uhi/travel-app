import { readFile } from "node:fs/promises";
import path from "node:path";

import { ImageResponse } from "next/og";

import { STARTUP_IMAGES } from "@/lib/startup-images";

// All of them are drawn during the build; any other name is a 404.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return STARTUP_IMAGES.map(({ file }) => ({ image: file }));
}

const LOGO_SIZE = 104;
/** The page background in app/globals.css, so the app opens without a flash. */
const BACKGROUND = { light: "#ffffff", dark: "#141d33" };

export async function GET(_request: Request, { params }: { params: Promise<{ image: string }> }) {
  const { image } = await params;
  const { width, height, scale, theme } = STARTUP_IMAGES.find(({ file }) => file === image)!;
  const logo = await readFile(path.join(process.cwd(), "app/icon.svg"), "base64");
  const size = LOGO_SIZE * scale;

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          alignItems: "center",
          justifyContent: "center",
          background: BACKGROUND[theme],
        }}
      >
        <img src={`data:image/svg+xml;base64,${logo}`} width={size} height={size} alt="" />
      </div>
    ),
    { width, height },
  );
}
