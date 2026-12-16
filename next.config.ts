import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 数据库驱动与 WASM 运行时不要被打包器处理，交给 Node 直接 require
  serverExternalPackages: ["pg", "@electric-sql/pglite", "nodemailer"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
