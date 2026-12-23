// Public contact address. Set VITE_CONTACT_EMAIL (see .env.example); while it is empty, links to the contact page are hidden.
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL?.trim() ?? '';

export const KRUDEX_URL = 'https://krudex.in';

export const IS_MAC = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.userAgentData?.platform ?? navigator.platform ?? '');
export const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl';
