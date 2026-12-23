import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// The package picks its native part for this platform at run time, so the build cannot find it by itself.
const platform = `${process.platform}-${process.arch}`
const ptyEntry = createRequire(createRequire(import.meta.url).resolve('@lydell/node-pty')).resolve(`@lydell/node-pty-${platform}`)
const ptyBinary = join(dirname(ptyEntry), `../prebuilds/${platform}/pty.node`)

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-12-21',
  devtools: { enabled: true },

  // The API serves local agent conversations, so keep it off other network interfaces.
  devServer: { host: '127.0.0.1' },

  // ssr: false,
  modules: ['@nuxt/fonts', 'vuetify-nuxt-module', '@nuxt/eslint', '@nuxtjs/i18n'],

  app: {
    head: {
      link: [
        // Declares the layer order, so it must come before every other style, including Vuetify's theme (priority 'critical').
        { rel: 'stylesheet', href: '/layers.css', tagPriority: -100 },
      ],
    },
  },

  nitro: {
    // For the terminals
    experimental: { websocket: true },
    externals: { traceInclude: [ptyEntry, ptyBinary] },
  },

  postcss: {
    plugins: {
      '@tailwindcss/postcss': {},
    },
  },

  css: [
    'assets/styles/tailwind.css',
  ],

  vuetify: {
    moduleOptions: {
      prefixComposables: ['useLayout'],
      styles: { configFile: 'assets/styles/settings.scss' },

      ssrClientHints: {
        reloadOnFirstRequest: false,
        viewportSize: true,
        prefersColorScheme: true,
        prefersReducedMotion: true,

        prefersColorSchemeOptions: {
          useBrowserThemeOnly: false,
        },
      },
    },
    vuetifyOptions: {
      theme: {
        // default 'system' requires `ssr: false` to avoid hydration warnings
        defaultTheme: 'dark',

        themes: {
          light: {},
          dark: {},
        },
      },
      display: {
        mobileBreakpoint: 'md',
        thresholds: {
          xs: 0, sm: 600, md: 960, lg: 1280, xl: 1920, xxl: 2560,
        },
      },
    },
  },

  eslint: {
    config: {
      import: {
        package: 'eslint-plugin-import-lite',
      },
    },
  },

  i18n: {
    defaultLocale: 'ja',
    locales: ['ja', 'en'],
    strategy: 'no_prefix',
    vueI18n: './i18n.config.ts',
  },
})