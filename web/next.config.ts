import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';

const nextConfig: NextConfig = {};

export default withSentryConfig(nextConfig, {
  org: 'hilal-nur-isik',
  project: 'bookshelf-web',

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // Pass the auth token for production source map uploads in CI/CD
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Upload a larger set of source maps for prettier stack traces
  widenClientFileUpload: true,
});
