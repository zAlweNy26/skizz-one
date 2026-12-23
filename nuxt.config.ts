import { voidPlugin } from 'void'
import { version } from './package.json'

const siteTitle = 'SkizzOne – Online drawing and guessing game'
const siteDescription = 'Free multiplayer drawing and guessing game. Create a room, share the link and take turns '
  + 'drawing and guessing with friends. No sign-up, no download.'

export default defineNuxtConfig({
  devtools: { enabled: true },

  modules: [
    '@formkit/auto-animate/nuxt',
    '@nuxt/ui',
    '@nuxt/content',
    '@nuxt/eslint',
    '@nuxt/test-utils',
    '@vueuse/nuxt',
    '@nuxtjs/i18n',
    '@vite-pwa/nuxt',
    '@nuxtjs/seo',
    'nuxt-security',
  ],

  ssr: false,

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      title: siteTitle,
      meta: [
        { property: 'og:title', content: siteTitle },
        { property: 'og:description', content: siteDescription },
        { property: 'og:image', content: 'https://skizz.app/og-image.png' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: 'SkizzOne' },
        { name: 'twitter:card', content: 'summary_large_image' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        { name: 'theme-color', content: '#6e0b22' },
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Shantell+Sans:wght,BNCE,INFM@300..800,-100..100,0..100&display=swap',
        },
      ],
    },
  },

  site: {
    url: 'https://skizz.app',
    name: 'SkizzOne',
    description: siteDescription,
    defaultLocale: 'en',
  },

  robots: {
    disallow: ['/parties/'],
  },

  sitemap: {
    zeroRuntime: true,
  },

  aiReady: false,

  skewProtection: false,

  ogImage: {
    enabled: false,
  },

  schemaOrg: {
    reactive: true,
  },

  icon: {
    provider: 'none',
    serverBundle: false,
    fallbackToApi: false,
    clientBundle: {
      scan: {
        globInclude: ['**/*.{vue,md}', 'app/**/*.ts'],
      },
    },
  },

  content: {
    experimental: {
      sqliteConnector: 'native',
    },
  },

  routeRules: {
    '/room/**': { robots: false },
  },

  future: {
    compatibilityVersion: 4,
  },

  compatibilityDate: '2026-09-11',

  nitro: {
    preset: 'cloudflare-module',
    modules: ['void/nitro'],
    cloudflare: {
      nodeCompat: true,
      dev: { configPath: './.void-wrangler.jsonc' },
    },
  },

  runtimeConfig: {
    /** Read access to the realtime worker's Analytics Engine dataset, set as Worker secrets in production. */
    analytics: {
      accountId: '',
      apiToken: '',
    },
    public: {
      realtimeHost: '',
      version,
    },
  },

  $development: {
    vite: {
      server: {
        allowedHosts: ['.trycloudflare.com'],
      },
    },
    runtimeConfig: {
      public: {
        realtimeHost: 'localhost:8787',
      },
    },
    security: {
      headers: {
        contentSecurityPolicy: {
          'connect-src': ['\'self\'', 'ws://localhost:8787', 'http://localhost:8787'],
        },
      },
    },
  },

  security: {
    rateLimiter: false,
    requestSizeLimiter: false,
    xssValidator: false,
    corsHandler: false,
    removeLoggers: false,
    headers: {
      crossOriginEmbedderPolicy: false,
      referrerPolicy: 'strict-origin-when-cross-origin',
      permissionsPolicy: {
        fullscreen: ['self'],
      },
      strictTransportSecurity: { maxAge: 31536000, includeSubdomains: false },
      contentSecurityPolicy: {
        'default-src': ['\'self\''],
        'script-src': ['\'self\'', '\'nonce-{{nonce}}\'', '\'wasm-unsafe-eval\''],
        'style-src': ['\'self\'', '\'unsafe-inline\'', 'https://fonts.googleapis.com'],
        'font-src': ['\'self\'', 'https://fonts.gstatic.com'],
        'img-src': [
          '\'self\'',
          'data:',
          'blob:',
          'https://api.dicebear.com',
        ],
        'connect-src': ['\'self\''],
        'media-src': ['\'self\''],
        'worker-src': ['\'self\''],
        'manifest-src': ['\'self\''],
        'frame-ancestors': ['\'none\''],
      },
    },
  },

  i18n: {
    strategy: 'no_prefix',
    defaultLocale: 'en',
    locales: [
      {
        code: 'en',
        language: 'en-US',
        name: 'English',
        file: 'en.json',
      },
      {
        code: 'it',
        language: 'it-IT',
        name: 'Italiano',
        file: 'it.json',
      },
    ],
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'locale',
      fallbackLocale: 'en',
    },
  },

  pwa: {
    registerType: 'autoUpdate',
    registerWebManifestInRouteRules: true,
    manifest: {
      name: 'SkizzOne',
      short_name: 'SkizzOne',
      start_url: '/',
      display: 'standalone',
      background_color: '#6e0b22',
      theme_color: '#6e0b22',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        {
          src: '/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    additionalManifestEntries: [
      {
        url: '/',
        // Fixed under Vitest: a value that changes on every run would empty its module cache each time.
        revision: process.env.VITEST
          ? 'test'
          : Date.now().toString(),
      },
    ],
    generateSW: {
      navigateFallback: '/',
      navigateFallbackDenylist: [/^\/parties\//],
      globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,mp3}'],
      globIgnores: ['og-image.png'],
      runtimeCaching: [
        {
          urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/,
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'google-fonts' },
        },
        {
          urlPattern: /^https:\/\/api\.dicebear\.com\/.*/,
          handler: 'CacheFirst',
          options: {
            cacheName: 'avatars',
            expiration: { maxEntries: 200 },
            cacheableResponse: {
              statuses: [0, 200],
            },
          },
        },
      ],
    },
  },

  vite: {
    plugins: [
      voidPlugin(),
    ],
    optimizeDeps: {
      include: [
        '@unhead/schema-org/vue',
        '@vue/devtools-core',
        '@vue/devtools-kit',
        '@vueuse/integrations/useDrauu',
        'drauu',
        'partysocket',
        'roughjs',
        'unique-names-generator',
        'uqr',
      ],
    },
  },
})
