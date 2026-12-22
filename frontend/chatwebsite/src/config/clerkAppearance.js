// Shared look for Clerk's <SignIn /> and <SignUp />, matching the landing page
// (near-black background, blue → violet → cyan accents).
//
// colorNeutral must be light on a dark card: Clerk derives icon, border and secondary
// text colours from it, so the default (black) makes the password eye, back arrows,
// edit pencil and dividers invisible. Black brand logos (GitHub, Apple, ...) are inverted.
const invert = { filter: 'invert(1)' };

export const clerkAppearance = {
  layout: {
    socialButtonsVariant: 'blockButton',
    socialButtonsPlacement: 'top',
    logoPlacement: 'none',
  },
  variables: {
    colorPrimary: '#7c8cff',
    colorTextOnPrimaryBackground: '#ffffff',
    colorBackground: '#0d1018',
    colorNeutral: '#ffffff',
    colorText: '#f3f4f6',
    colorTextSecondary: '#a3acc2',
    colorInputBackground: 'rgba(255, 255, 255, 0.05)',
    colorInputText: '#f3f4f6',
    colorDanger: '#f87171',
    colorSuccess: '#34d399',
    colorWarning: '#fbbf24',
    colorShimmer: 'rgba(255, 255, 255, 0.36)',
    borderRadius: '12px',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontSize: '0.95rem',
  },
  elements: {
    rootBox: { width: '100%' },
    cardBox: {
      width: '100%',
      boxShadow: '0 30px 80px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.08)',
      borderRadius: '22px',
    },
    card: {
      background: 'rgba(13, 16, 24, 0.92)',
      backdropFilter: 'blur(18px)',
    },
    footer: {
      background: 'rgba(255, 255, 255, 0.03)',
    },
    headerTitle: { fontSize: '1.5rem', fontWeight: 700 },
    socialButtonsBlockButton: {
      borderColor: 'rgba(255, 255, 255, 0.12)',
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
      '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.09)' },
    },
    formButtonPrimary: {
      background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 60%, #06b6d4 100%)',
      border: 'none',
      boxShadow: '0 8px 24px rgba(99, 102, 241, 0.35)',
      fontWeight: 600,
      '&:hover': { filter: 'brightness(1.08)' },
    },
    formFieldInput: {
      borderColor: 'rgba(255, 255, 255, 0.12)',
      '&:focus': { borderColor: '#7c8cff', boxShadow: '0 0 0 3px rgba(124, 140, 255, 0.2)' },
    },
    footerActionLink: {
      color: '#93c5fd',
      fontWeight: 600,
      '&:hover': { color: '#c4b5fd' },
    },
    dividerLine: { backgroundColor: 'rgba(255, 255, 255, 0.1)' },
    socialButtonsProviderIcon__github: invert,
    socialButtonsProviderIcon__apple: invert,
    socialButtonsProviderIcon__x: invert,
    socialButtonsProviderIcon__notion: invert,
    socialButtonsProviderIcon__vercel: invert,
    socialButtonsProviderIcon__tiktok: invert,
    providerIcon__github: invert,
    providerIcon__apple: invert,
    providerIcon__x: invert,
  },
};
