/**
 * Fledge design tokens as a Tailwind config.
 *
 * Tailwind v3: use as-is. Tailwind v4: keep this file and add
 *   @config "../tailwind.config.js";
 * to your main CSS file (path relative to that CSS file).
 * If your project is CommonJS, rename to tailwind.config.cjs and swap the
 * import/export for require/module.exports.
 *
 * Fonts to load (index.html or @fontsource):
 *   Nunito 600/700/800/900 and Inter 500/600/700/800
 */
import plugin from 'tailwindcss/plugin'

export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        // Primary action, progress, selected states
        brand: {
          DEFAULT: '#58CC02', // Feather Green
          lip: '#3F9A00',     // button lip, chart line, up-trend sparkline (3.6:1 on white)
          text: '#2B7A00',    // green text/icons on white (5.4:1)
          tint: '#E4F7CF',    // Sprout Tint: gain bg, active tab, top banner
          ink: '#0F2A06',     // label colour ON brand green (never white)
        },
        // Learning, info, cash
        learn: {
          DEFAULT: '#1CB0F6', // Sky
          lip: '#1899D6',
          tint: '#DDF4FF',
          text: '#0B6A9C',    // text on learn.tint
          ink: '#06293A',     // label colour ON learn
        },
        // XP and rewards
        reward: {
          DEFAULT: '#FFC800', // Sun
          lip: '#D9A900',
          tint: '#FFF1B8',
          text: '#7A5500',    // text on reward.tint
          ink: '#3B2A00',     // label colour ON reward
        },
        ember: '#FF9600',     // streak flame + mascot beak. Icon only, never text
        streak: { tint: '#FFF1DB', text: '#B35F00' },
        // Semantic market colours (always pair with an arrow and a sign)
        gain: { DEFAULT: '#2B7A00', line: '#3F9A00', tint: '#E4F7CF' },
        loss: { DEFAULT: '#B42323', line: '#E5484D', tint: '#FFE3E3' },
        // Neutrals
        ink: { DEFAULT: '#1B2418', soft: '#55604F', muted: '#5E6859' },
        line: { DEFAULT: '#E3E6DD', strong: '#C9CEC0' },
        surface: '#F6F7F2',
      },

      fontFamily: {
        sans: ['Nunito', 'Nunito Fallback', 'system-ui', 'sans-serif'],
        num: ['Inter', 'Inter Fallback', 'system-ui', 'sans-serif'], // use with .num for tabular figures
      },

      fontSize: {
        display: ['3.75rem', { lineHeight: '1.03', letterSpacing: '-0.025em', fontWeight: '900' }],
        hero: ['3rem', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '900' }],
        heading: ['2.25rem', { lineHeight: '1.05', letterSpacing: '-0.02em', fontWeight: '900' }],
        title: ['1.5rem', { lineHeight: '1.2', fontWeight: '900' }],
        body: ['1rem', { lineHeight: '1.55', fontWeight: '600' }],
        caption: ['0.875rem', { lineHeight: '1.4', fontWeight: '700' }],
        eyebrow: ['0.75rem', { lineHeight: '1', letterSpacing: '0.14em', fontWeight: '800' }],
        button: ['0.9375rem', { lineHeight: '1', letterSpacing: '0.06em', fontWeight: '800' }],
        'num-xl': ['3.25rem', { lineHeight: '1', letterSpacing: '-0.03em', fontWeight: '800' }],
        'num-lg': ['2.25rem', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '800' }],
        'num-md': ['1.5rem', { lineHeight: '1.2', fontWeight: '800' }],
        'num-table': ['1rem', { lineHeight: '1.4', fontWeight: '700' }],
      },

      borderRadius: {
        chip: '12px',    // small chips, small buttons
        control: '16px', // buttons, inputs
        card: '20px',    // cards
        // pills / avatars: use rounded-full
      },

      borderWidth: { DEFAULT: '2px' }, // chunky borders everywhere

      boxShadow: {
        // The "lip": a hard 4px shadow under anything pressable. Collapses on :active.
        lip: '0 4px 0 #E3E6DD',        // cards, secondary buttons
        'lip-brand': '0 4px 0 #3F9A00',
        'lip-learn': '0 4px 0 #1899D6',
        'lip-learn-strong': '0 4px 0 #1CB0F6', // lesson card, "why?" callout
        'lip-reward': '0 4px 0 #D9A900',
        'lip-ink': '0 4px 0 #0B120A',  // dark toast
        'lip-sm': '0 3px 0 #1CB0F6',
        halo: '0 0 0 4px #DDF4FF',     // focused text field
      },

      maxWidth: { page: '1280px' },

      transitionDuration: { press: '80ms' },

      keyframes: {
        hop: {
          '0%, 100%': { transform: 'translateY(0)' },
          '40%': { transform: 'translateY(-14px)' },
          '70%': { transform: 'translateY(0)' },
        },
      },
      animation: { hop: 'hop 400ms ease-out 1' }, // lesson complete: Pip hops once
    },
  },

  plugins: [
    plugin(({ addBase, addComponents, theme }) => {
      const c = (p) => theme(`colors.${p}`)
      const num = theme('fontFamily.num').join(', ')

      addBase({
        body: {
          backgroundColor: c('surface'),
          color: c('ink.DEFAULT'),
          fontFamily: theme('fontFamily.sans').join(', '),
          fontWeight: '600',
          '-webkit-font-smoothing': 'antialiased',
        },
        'a:focus-visible, button:focus-visible, summary:focus-visible, textarea:focus-visible, input:focus-visible, select:focus-visible, [tabindex]:focus-visible': {
          outline: `3px solid ${c('learn.DEFAULT')}`,
          outlineOffset: '2px',
        },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            transitionDuration: '0.01ms !important',
          },
        },
      })

      addComponents({
        // ---- Text helpers
        '.eyebrow': {
          fontSize: '12px', fontWeight: '800', letterSpacing: '0.14em',
          textTransform: 'uppercase', color: c('ink.soft'),
        },
        '.num': { fontFamily: num, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' },

        // ---- Buttons
        '.btn': {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
          minHeight: '48px', padding: '0 22px', border: '0', borderRadius: '16px',
          fontSize: '15px', lineHeight: '1', fontWeight: '800', letterSpacing: '0.06em',
          textTransform: 'uppercase', textDecoration: 'none', cursor: 'pointer',
          transitionProperty: 'transform, box-shadow, background-color', transitionDuration: '80ms',
          '&:active': { transform: 'translateY(4px)', boxShadow: 'none' },
        },
        '.btn-primary': {
          backgroundColor: c('brand.DEFAULT'), color: c('brand.ink'), boxShadow: `0 4px 0 ${c('brand.lip')}`,
          '&:hover': { backgroundColor: '#61D90A' },
        },
        '.btn-secondary': {
          backgroundColor: '#fff', color: c('ink.DEFAULT'), border: `2px solid ${c('line.DEFAULT')}`,
          boxShadow: `0 4px 0 ${c('line.DEFAULT')}`,
          '&:hover': { backgroundColor: c('surface') },
        },
        '.btn-learn': { backgroundColor: c('learn.DEFAULT'), color: c('learn.ink'), boxShadow: `0 4px 0 ${c('learn.lip')}` },
        '.btn-reward': { backgroundColor: c('reward.DEFAULT'), color: c('reward.ink'), boxShadow: `0 4px 0 ${c('reward.lip')}` },
        '.btn-ghost': {
          backgroundColor: 'transparent', color: c('brand.text'), boxShadow: 'none', padding: '0 12px',
          '&:active': { transform: 'none' },
        },
        '.btn-sm': { minHeight: '36px', padding: '0 14px', borderRadius: '12px', fontSize: '13px' },
        '.btn-lg': { minHeight: '56px', padding: '0 32px', fontSize: '17px' },
        '.btn:disabled, .btn[aria-disabled="true"]': {
          backgroundColor: c('line.DEFAULT'), color: c('ink.muted'), boxShadow: 'none',
          border: '0', cursor: 'not-allowed', transform: 'none',
        },

        // ---- Surfaces
        '.card': {
          backgroundColor: '#fff', border: `2px solid ${c('line.DEFAULT')}`,
          borderRadius: '20px', boxShadow: `0 4px 0 ${c('line.DEFAULT')}`,
        },
        '.card-learn': {
          backgroundColor: c('learn.tint'), borderColor: c('learn.DEFAULT'), boxShadow: `0 4px 0 ${c('learn.DEFAULT')}`,
        },

        // ---- Chips (change chips MUST include ▲/▼ and a sign in their text)
        '.chip': {
          display: 'inline-flex', alignItems: 'center', gap: '4px', height: '28px', padding: '0 10px',
          borderRadius: '9999px', fontFamily: num, fontSize: '13px', fontWeight: '800',
          lineHeight: '1', whiteSpace: 'nowrap',
        },
        '.chip-gain': { backgroundColor: c('gain.tint'), color: c('gain.DEFAULT') },
        '.chip-loss': { backgroundColor: c('loss.tint'), color: c('loss.DEFAULT') },
        '.chip-neutral': { backgroundColor: '#EEF0E8', color: '#44503E' },
        '.chip-learn': { backgroundColor: c('learn.tint'), color: c('learn.text') },
        '.chip-reward': { backgroundColor: c('reward.tint'), color: c('reward.text') },

        // ---- Navigation and toggles
        '.tab': {
          display: 'inline-flex', alignItems: 'center', gap: '8px', height: '44px', padding: '0 12px',
          borderRadius: '14px', border: '2px solid transparent', color: c('ink.soft'),
          fontSize: '15px', fontWeight: '800', letterSpacing: '0.04em', textTransform: 'uppercase',
          textDecoration: 'none',
          '&:hover': { backgroundColor: c('surface') },
        },
        '.tab-active': { backgroundColor: c('brand.tint'), borderColor: c('brand.DEFAULT'), color: c('brand.text') },
        '.pill': {
          height: '36px', padding: '0 14px', borderRadius: '12px', border: `2px solid ${c('line.DEFAULT')}`,
          backgroundColor: '#fff', color: c('ink.soft'), fontSize: '14px', fontWeight: '800', lineHeight: '1', cursor: 'pointer',
          transitionProperty: 'background-color, border-color, color', transitionDuration: '80ms',
        },
        '.pill-active': { backgroundColor: c('learn.tint'), borderColor: c('learn.DEFAULT'), color: c('learn.text') },

        // ---- Form + callout
        '.field': {
          width: '100%', padding: '14px 16px', border: `2px solid ${c('line.DEFAULT')}`, borderRadius: '16px',
          backgroundColor: c('surface'), color: c('ink.DEFAULT'), fontSize: '17px', lineHeight: '1.5', fontWeight: '600',
          '&::placeholder': { color: c('ink.muted') },
          '&:focus': { outline: 'none', borderColor: c('learn.DEFAULT'), backgroundColor: '#fff', boxShadow: '0 0 0 4px #DDF4FF' },
        },
        '.callout': {
          display: 'inline-flex', alignItems: 'center', gap: '6px', height: '36px', padding: '0 12px',
          borderRadius: '12px', border: `2px solid ${c('learn.DEFAULT')}`, backgroundColor: c('learn.tint'),
          color: c('learn.text'), fontSize: '13px', fontWeight: '800', lineHeight: '1', whiteSpace: 'nowrap',
          boxShadow: `0 3px 0 ${c('learn.DEFAULT')}`, cursor: 'pointer',
        },

        // ---- Asset icon circle (ticker letters on a tint; no brand logos)
        '.coin': {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
          width: '48px', height: '48px', borderRadius: '9999px', fontFamily: num, fontSize: '11px', fontWeight: '800', lineHeight: '1', letterSpacing: '-0.02em',
        },
      })
    }),
  ],
}
