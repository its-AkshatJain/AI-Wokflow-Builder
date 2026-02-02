import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Fix Turbopack root inference on some Windows setups.
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
