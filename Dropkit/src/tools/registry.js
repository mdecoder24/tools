import { lazy, createElement } from 'react';
import MANIFEST from './manifest.json';

// Hand-built tools (below) plus declarative engine tools (manifest.json, generated from defs/*).
// Pre-rendered pages hold a placeholder: tools need a browser, and the visitor's browser loads the real one.
const Placeholder = ({ tool }) => createElement('div', { className: 'loading', role: 'status' }, `Opening ${tool.name}…`);
const lazyTool = import.meta.env.SSR ? () => Placeholder : lazy;
const t = (loader, opts = {}) => ({ Component: lazyTool(loader), ...opts });
const img = () => import('./ImageTools.jsx');
const pdf = () => import('./PdfTools.jsx');
const dev = () => import('./DevTools.jsx');
const txt = () => import('./TextTools.jsx');
const misc = () => import('./MiscTools.jsx');
const pv = () => import('./PdfView.jsx');
const pw = () => import('./PdfWorkspace.jsx');
const live = () => import('./LiveTools.jsx');
const biz = () => import('./BizDoc.jsx');
const media = () => import('./MediaTools.jsx');
const dstudio = () => import('./DataStudio.jsx');
const pick = (loader, name) => () => loader().then((m) => ({ default: m[name] }));

export const IMPLEMENTED = {
  'image-compress': t(pick(img, 'ImageCompress')),
  'image-convert': t(pick(img, 'ImageConvert')),
  'image-resize': t(pick(img, 'ImageResize')),
  'image-rotate': t(pick(img, 'ImageRotate')),
  'image-to-base64': t(pick(img, 'ImageToBase64')),
  'pdf-merge': t(pick(pdf, 'PdfMerge')),
  'pdf-split': t(pick(pdf, 'PdfSplit')),
  'images-to-pdf': t(pick(pdf, 'ImagesToPdf')),
  'pdf-rotate': t(pick(pdf, 'PdfRotate')),
  'json-formatter': t(pick(dev, 'JsonFormatter'), { wide: true }),
  'json-validator': t(pick(dev, 'JsonFormatter'), { wide: true }),
  'uuid-generator': t(pick(dev, 'UuidGenerator')),
  'base64': t(pick(dev, 'Base64Encode'), { wide: true }),
  'base64-decode': t(pick(dev, 'Base64Decode'), { wide: true }),
  'url-encoder': t(pick(dev, 'UrlEncode'), { wide: true }),
  'url-decoder': t(pick(dev, 'UrlDecode'), { wide: true }),
  'timestamp-converter': t(pick(dev, 'Timestamp')),
  'unix-timestamp': t(pick(dev, 'Timestamp')),
  'regex-tester': t(pick(dev, 'RegexTester'), { wide: true }),
  'diff-checker': t(pick(dev, 'DiffChecker'), { wide: true }),
  'text-diff': t(pick(dev, 'DiffChecker'), { wide: true }),
  'hash-generator': t(pick(dev, 'HashGenerator')),
  'word-counter': t(pick(txt, 'WordCounter'), { wide: true }),
  'case-converter': t(pick(txt, 'CaseConverter'), { wide: true }),
  'lorem-ipsum': t(pick(txt, 'LoremIpsum')),
  'password-generator': t(pick(misc, 'PasswordGenerator')),
  'qr-generator': t(pick(misc, 'QrGenerator')),
  'unit-converter': t(pick(misc, 'UnitConverter')),
  'zip-create': t(pick(misc, 'ZipCreate')),
  'pdf-viewer': t(pick(pv, 'PdfViewer'), { wide: true }),
  'pdf-presentation': t(pick(pv, 'PdfPresentation'), { wide: true }),
  'pdf-organizer': t(pick(pv, 'PdfOrganizer'), { wide: true }),
  'pdf-reorder': t(pick(pv, 'PdfOrganizer'), { wide: true }),
  'pdf-screenshot': t(pick(pv, 'PdfScreenshot'), { wide: true }),
  'pdf-compare': t(pick(pv, 'PdfCompare'), { wide: true }),
  'pdf-annotate': t(pick(pw, 'PdfAnnotate'), { wide: true }),
  'pdf-sign': t(pick(pw, 'PdfSign'), { wide: true }),
  'pdf-redact': t(pick(pw, 'PdfRedact'), { wide: true }),
  'pdf-editor': t(pick(pw, 'PdfEditor'), { wide: true }),
  'pdf-studio': t(pick(pw, 'PdfStudio'), { wide: true }),
  'scientific-calculator': t(pick(live, 'ScientificCalculator'), { wide: true }),
  'scientific-calculator-pro': t(pick(live, 'ScientificCalculatorPro'), { wide: true }),
  'world-clock': t(pick(live, 'WorldClock'), { wide: true }),
  'countdown-timer': t(pick(live, 'CountdownTimer')),
  stopwatch: t(pick(live, 'Stopwatch')),
  timer: t(pick(live, 'Timer')),
  'pomodoro-timer': t(pick(live, 'Pomodoro')),
  'qr-scanner': t(pick(live, 'QrScanner')),
  'totp-generator': t(pick(live, 'TotpGenerator'), { wide: true }),
  'keyboard-tester': t(pick(live, 'KeyboardTester'), { wide: true }),
  metronome: t(pick(live, 'Metronome')),
  'invoice-generator': t(pick(biz, 'Invoice'), { wide: true }),
  'receipt-generator': t(pick(biz, 'Receipt'), { wide: true }),
  'quote-generator': t(pick(biz, 'Quote'), { wide: true }),
  'bill-generator': t(pick(biz, 'Bill'), { wide: true }),
  'expense-report': t(pick(biz, 'Expense'), { wide: true }),
  'packing-slip': t(pick(biz, 'PackingSlip'), { wide: true }),
  'invoice-hours': t(pick(biz, 'InvoiceHours'), { wide: true }),
  'purchase-order': t(pick(biz, 'PurchaseOrder'), { wide: true }),
  'proforma-invoice': t(pick(biz, 'Proforma'), { wide: true }),
  'credit-note': t(pick(biz, 'CreditNote'), { wide: true }),
  'video-trim': t(pick(media, 'VideoTrim')),
  'video-crop': t(pick(media, 'VideoCrop')),
  'video-resize': t(pick(media, 'VideoResize')),
  'video-compress': t(pick(media, 'VideoCompress')),
  'mute-video': t(pick(media, 'MuteVideo')),
  'video-rotate': t(pick(media, 'VideoRotate')),
  'video-speed': t(pick(media, 'VideoSpeed')),
  'video-converter': t(pick(media, 'VideoConverter')),
  'photo-editor': t(() => import('./PhotoEditor.jsx'), { wide: true }),
  'csv-studio': t(pick(dstudio, 'CsvStudio'), { wide: true }),
  'json-studio': t(pick(dstudio, 'JsonStudio'), { wide: true }),
  'code-to-image': t(() => import('./CodeImage.jsx'), { wide: true }),
  'latex-editor': t(() => import('./LatexEditor.jsx'), { wide: true }),
  'screen-recorder': t(pick(media, 'ScreenRecorder')),
  'webcam-recorder': t(pick(media, 'WebcamRecorder')),
  'voice-recorder': t(pick(media, 'VoiceRecorder')),
  'webcam-photo': t(pick(media, 'WebcamPhoto')),
};

/* Declarative tools: defs/<group>.js supplies the definition, an engine renders it. */
const ENGINE = {
  text: () => import('./engine/Transform.jsx'), dev: () => import('./engine/Transform.jsx'), data: () => import('./engine/Transform.jsx'),
  security: () => import('./engine/Transform.jsx'), imginfo: () => import('./engine/Transform.jsx'), calc: () => import('./engine/Calc.jsx'), image: () => import('./engine/ImageFx.jsx'), pdf: () => import('./engine/PdfOps.jsx'), pdfmake: () => import('./engine/Transform.jsx'), design: () => import('./engine/Transform.jsx'), designimg: () => import('./engine/ImageFx.jsx'), social: () => import('./engine/Transform.jsx'), socialimg: () => import('./engine/ImageFx.jsx'),
  util: () => import('./engine/Transform.jsx'), media: () => import('./engine/Transform.jsx'), files: () => import('./engine/Transform.jsx'),
};
const DEFS = import.meta.glob('./defs/*.js');
const NARROW = new Set(['calc', 'image', 'pdf', 'designimg', 'socialimg', 'util']);
const groupComponents = {};
function groupComponent(group) {
  return (groupComponents[group] ??= lazyTool(async () => {
    const [{ default: Engine }, { defs }] = await Promise.all([ENGINE[group](), DEFS[`./defs/${group}.js`]()]);
    return { default: ({ tool }) => createElement(Engine, { key: tool.slug, def: defs[tool.slug] }) };
  }));
}
for (const [slug, group] of Object.entries(MANIFEST)) {
  if (!IMPLEMENTED[slug]) IMPLEMENTED[slug] = { Component: groupComponent(group), wide: !NARROW.has(group) };
}

/* Custom-built tools that need their own UI (studios, live tools, media). */
export function addCustom(map) { Object.assign(IMPLEMENTED, map); }
