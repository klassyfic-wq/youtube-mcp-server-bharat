interface Env {
  COOKIE_ENCRYPTION_KEY: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  HOSTED_DOMAIN: string;
  TOKEN_ENCRYPTION_KEY: string;
  YOUTUBE_API_KEY?: string;
}

declare namespace Cloudflare {
  interface Env {
    COOKIE_ENCRYPTION_KEY: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    HOSTED_DOMAIN: string;
    TOKEN_ENCRYPTION_KEY: string;
    YOUTUBE_API_KEY?: string;
  }
}
