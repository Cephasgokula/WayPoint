import type { NextConfig } from "next";
const config: NextConfig = { devIndicators: false, output: process.env.STANDALONE ? "standalone" : undefined };
export default config;
