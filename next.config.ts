import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Лаунчер (start.sh / start.bat) збирає і запускає production в окремій теці,
  // щоб не конфліктувати з dev-сервером, який використовує .next
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
