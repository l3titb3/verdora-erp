import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Bản đóng gói Docker dùng chế độ standalone (xem Dockerfile)
  output: process.env.BUILD_STANDALONE === '1' ? 'standalone' : undefined,
  poweredByHeader: false,
  devIndicators: false,
  // Nhập khối lượng dự toán từ tệp Excel (tối đa 4 MB, xem du-toan/actions.ts)
  experimental: { serverActions: { bodySizeLimit: '5mb' } },
}

export default nextConfig
