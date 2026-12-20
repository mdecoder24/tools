import TOOLS from './tools.json';
import { ICONS } from './icons.js';

export const CATEGORIES = [
  { id: 'images', name: 'Images', title: 'Image tools', icon: 'Image', desc: 'Edit, convert, optimize and transform images locally.' },
  { id: 'pdf', name: 'PDF', title: 'PDF tools', icon: 'FileText', desc: 'Work with PDFs privately. Merge, split, organize, sign and convert.' },
  { id: 'data', name: 'Data', title: 'Data tools', icon: 'Database', desc: 'Explore, clean, chart and convert CSV and JSON.' },
  { id: 'developer', name: 'Developer', title: 'Developer tools', icon: 'Braces', desc: 'Formatters, encoders, decoders, generators and references.' },
  { id: 'text', name: 'Text', title: 'Text tools', icon: 'Type', desc: 'Count, convert, clean and compare any text.' },
  { id: 'design', name: 'Design', title: 'Design tools', icon: 'Palette', desc: 'Colors, gradients, SVG and layout helpers for designers.' },
  { id: 'files', name: 'Files', title: 'File tools', icon: 'FolderOpen', desc: 'Inspect, archive and convert files of any kind.' },
  { id: 'utilities', name: 'Utilities', title: 'Utilities', icon: 'Calculator', desc: 'Calculators, converters, QR codes and everyday helpers.' },
  { id: 'business', name: 'Business', title: 'Business tools', icon: 'Briefcase', desc: 'Invoices, receipts, quotes and financial calculators.' },
  { id: 'social', name: 'Social', title: 'Social tools', icon: 'Megaphone', desc: 'Captions, character counters and social images.' },
  { id: 'security', name: 'Security', title: 'Security tools', icon: 'ShieldCheck', desc: 'Passwords, hashes, encryption and redaction, all offline.' },
  { id: 'media', name: 'Media', title: 'Media tools', icon: 'Film', desc: 'Trim, convert and inspect audio and video in your browser.' },
];

export const TOOLS_LIST = TOOLS;
export const TOOL_BY_SLUG = Object.fromEntries(TOOLS.map((t) => [t.slug, t]));
export const CAT_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
for (const c of CATEGORIES) c.tools = TOOLS.filter((t) => t.cat === c.id);
export const TOTAL = TOOLS.length;

export function getIcon(name) {
  return ICONS[name] || ICONS.Wrench;
}

export const QUICK = ['photo-editor', 'image-compress', 'image-convert', 'pdf-merge', 'pdf-split', 'pdf-compress',
  'csv-studio', 'json-formatter', 'password-generator', 'unit-converter', 'zip-create', 'word-counter'];

export const MOST_USED = ['photo-editor', 'image-compress', 'image-convert', 'pdf-merge', 'pdf-editor', 'pdf-compress',
  'pdf-split', 'pdf-unlock', 'json-formatter', 'regex-tester', 'diff-checker', 'qr-generator', 'password-generator',
  'uuid-generator', 'base64', 'timestamp-converter'];
