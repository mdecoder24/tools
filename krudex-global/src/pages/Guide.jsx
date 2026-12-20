// Visitor manual: how to find, open and use tools, what stays private, and what to do when something goes wrong.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Search, Star, Download, Copy, Play, ShieldCheck, LifeBuoy, ArrowRight } from 'lucide-react';
import { CATEGORIES, TOOL_BY_SLUG, TOTAL } from '../data/catalog.js';
import { CatChip } from '../components/ui.jsx';
import { Topbar } from '../components/Layout.jsx';
import { ADS_ON } from '../components/AdSlot.jsx';

const T = ({ s, children }) => <Link to={`/tools/${s}/`}>{children ?? TOOL_BY_SLUG[s]?.name ?? s}</Link>;
const Kbd = ({ children }) => <span className="kbd">{children}</span>;

const SECTIONS = [
  ['start', 'Start here'],
  ['find', 'Find a tool'],
  ['open', 'Open your file'],
  ['use', 'Use a tool'],
  ['example', 'Example: compress a photo'],
  ['yours', 'Favorites, history and theme'],
  ['privacy', 'Your privacy'],
  ['tips', 'Tips by category'],
  ['trouble', 'Troubleshooting'],
  ['faq', 'Questions'],
];

// Mirrors routeForFile() in lib/handoff.js: where the home page "Universal drop" sends each kind of file.
const DROP_ROUTES = [
  ['Images (JPG, PNG, WebP, GIF…)', 'image-compress'],
  ['PDF', 'pdf-merge'],
  ['JSON', 'json-formatter'],
  ['CSV or TSV spreadsheets', 'csv-studio'],
  ['ZIP archives', 'zip-tool'],
  ['Audio', 'audio-inspector'],
  ['Video', 'video-frames'],
  ['Fonts (TTF, OTF, WOFF)', 'file-inspector'],
  ['Text (TXT, MD, LOG…)', 'word-counter'],
  ['Anything else', 'hash-generator'],
];

const TROUBLE = [
  ['A tool says “This tool hit an error”', <>Press <b>Try again</b>. If it happens again, reload the page. The rest of the site keeps working; only that tool stopped.</>],
  ['Nothing happens when I drop a file', <>Check the file type: each drop zone lists what it accepts. A PDF tool ignores images, for example. Try <b>Choose file</b> instead of dragging.</>],
  ['“This PDF is encrypted”', <>The PDF has a password. Open it with <T s="pdf-unlock" /> first (you need the password), then use the other tool on the unlocked copy.</>],
  ['Copy doesn’t work', <>Your browser blocked clipboard access. Allow it for this site, or select the text and press <Kbd>⌘</Kbd> <Kbd>C</Kbd> / <Kbd>Ctrl</Kbd> <Kbd>C</Kbd>.</>],
  ['Camera, microphone or screen recording fails', <>Your browser asks for permission the first time. If you said no, allow it again in the site settings (the icon to the left of the address bar).</>],
  ['A big file is slow or the tab crashes', <>Everything runs on your device, so very large files (long videos, PDFs with hundreds of pages) depend on your computer’s memory. Close other tabs, or split the job into smaller parts.</>],
  ['A download didn’t start', <>Your browser may have blocked it as a pop-up or “multiple downloads”. Allow downloads for this site, or use <b>Download all as ZIP</b> when there are several files.</>],
  ['A tool looks broken or unsupported', <>Use the latest Chrome, Edge, Firefox or Safari. A few tools need newer browser features (for example, video encoding or certain key types).</>],
];

export default function Guide() {
  useEffect(() => { document.title = 'Guide: how to use Krudex Global | Krudex Global'; }, []);
  return (
    <>
      <Topbar />
      <div className="content guide">
        <div className="eyebrow" style={{ marginBottom: 8 }}>Guide</div>
        <h1 className="guide-title">How to use Krudex Global</h1>
        <p className="guide-lead">{TOTAL} free tools for images, PDFs, data, code, files and more. Everything runs inside your browser: your files are never uploaded, and you don’t need an account. This page takes about five minutes to read.</p>

        <nav className="panel guide-toc" aria-label="On this page">
          <span className="label">On this page</span>
          <ol>{SECTIONS.map(([id, name]) => <li key={id}><a href={`#${id}`}>{name}</a></li>)}</ol>
        </nav>

        <section id="start" className="panel prose">
          <h2>Start here</h2>
          <p>Using a tool takes three steps:</p>
          <ol>
            <li><b>Find the tool.</b> Press <Kbd>⌘</Kbd> <Kbd>K</Kbd> (Mac) or <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> (Windows, Linux) and type what you want to do, like “merge pdf” or “resize image”.</li>
            <li><b>Give it your file or text.</b> Drop a file on the page, press <b>Choose file</b>, or type and paste into the box.</li>
            <li><b>Get the result.</b> Press <b>Copy</b> or <b>Download</b>. Nothing was sent anywhere: the work happened on your device.</li>
          </ol>
          <p>Not sure where to start? Drop any file on the <Link to="/">home page</Link> and the site opens a tool that fits it.</p>
        </section>

        <section id="find" className="panel prose">
          <h2><Search size={18} /> Find a tool</h2>
          <ul>
            <li><b>Search.</b> Press <Kbd>⌘</Kbd> <Kbd>K</Kbd> / <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> anywhere, or click <b>Search everything</b> at the top of the sidebar. Use <Kbd>↑</Kbd> <Kbd>↓</Kbd> to move, <Kbd>↵</Kbd> to open and <Kbd>esc</Kbd> to close.</li>
            <li><b>Browse by category.</b> The sidebar lists every category with its number of tools. Each category page has a filter box at the top.</li>
            <li><b>Home page shortcuts.</b> <i>Quick actions</i> and <i>Most used</i> hold the tools people reach for most often.</li>
            <li><b>Related tools.</b> The bottom of every tool page suggests similar tools, and the <b>Related</b> link in the header jumps there.</li>
          </ul>
          <ul className="guide-cats">
            {CATEGORIES.map((c) => (
              <li key={c.id}><Link to={`/${c.id}/`} data-cat={c.id}><CatChip cat={c.id} icon={c.icon} size={14} /><b>{c.name}</b><span className="muted">{c.tools.length} tools · {c.desc}</span></Link></li>
            ))}
          </ul>
        </section>

        <section id="open" className="panel prose">
          <h2>Open your file</h2>
          <h3>Inside a tool</h3>
          <p>Drag your file onto the dashed box, or press <b>Choose file</b>. Tools that work on many files at once (merging PDFs, converting a batch of images) let you add several, and some also take a whole folder with <b>Choose folder</b>. Where order matters, use the arrows next to each file to reorder.</p>
          <h3>From the home page</h3>
          <p>The <b>Universal drop</b> box on the <Link to="/">home page</Link> works out what your file is and opens a tool for it:</p>
          <table>
            <thead><tr><th>You drop</th><th>It opens</th></tr></thead>
            <tbody>{DROP_ROUTES.map(([k, s]) => <tr key={s}><td>{k}</td><td><T s={s} /></td></tr>)}</tbody>
          </table>
          <p>The <b>Paste</b> button next to it reads your clipboard: a copied image opens in the <T s="image-compress" />, JSON opens in the <T s="json-formatter" />, and any other text opens in the <T s="word-counter" />. Your browser may ask for permission first.</p>
          <p>Not the tool you wanted? Your file is only loaded into that first tool. Open the right tool and drop the file again.</p>
        </section>

        <section id="use" className="panel prose">
          <h2>Use a tool</h2>
          <ul>
            <li><b>Options</b> sit in a panel above the result: sliders, dropdowns and checkboxes such as quality, size or format.</li>
            <li><b>Most tools update as you type</b> or change an option, so the result is always current.</li>
            <li><b>Some tools have a <Play size={13} /> Run button</b> (for example merging PDFs or extracting video frames), because the work takes a moment. Press it when your files and options are ready.</li>
            <li><b><Copy size={13} /> Copy</b> puts a text result on your clipboard. <b><Download size={13} /> Download</b> saves a file. When a tool makes several files, <b>Download all as ZIP</b> saves them in one go.</li>
            <li><b>Sample</b> and <b>Clear</b> buttons above text boxes fill in example input or empty the box.</li>
            <li>The <b>Local</b> badge in the top bar and the status line at the bottom of each tool are a reminder that the work happens on this device.</li>
          </ul>
        </section>

        <section id="example" className="panel prose">
          <h2>Example: compress a photo</h2>
          <ol>
            <li>Open the <T s="image-compress" /> (it is in <i>Quick actions</i> on the home page).</li>
            <li>Drop your photo on the page.</li>
            <li>Pick an output format and move the <b>Quality</b> slider. The size saving updates live, so you can see how much smaller the file gets.</li>
            <li>Press <b>Download</b>. Your original file is not changed.</li>
          </ol>
          <p>Most tools work the same way. For a whole PDF workflow, try <T s="pdf-merge" />, <T s="pdf-split" /> or the <T s="pdf-editor" />.</p>
        </section>

        <section id="yours" className="panel prose">
          <h2><Star size={18} /> Favorites, history and theme</h2>
          <ul>
            <li><b>Favorites.</b> Press the star next to a tool’s name. Starred tools appear under <i>Your tools</i> on the home page and on the <Link to="/favorites/">Favorites</Link> page.</li>
            <li><b>Recent.</b> The last 30 tools you opened are listed on the <Link to="/recent/">Recent</Link> page and on the home page.</li>
            <li><b>Theme.</b> The sun/moon button in the top bar switches between light and dark. In <Link to="/settings/">Settings</Link> you can also follow your system’s setting.</li>
            <li><b>Clearing data.</b> <Link to="/settings/">Settings</Link> has buttons to clear favorites and history, and to clear saved drafts and tool settings.</li>
          </ul>
        </section>

        <section id="privacy" className="panel prose">
          <h2><ShieldCheck size={18} /> Your privacy</h2>
          <ul>
            <li><b>Your files stay on your device.</b> They are opened and processed by your browser and never uploaded.</li>
            <li><b>No account.</b> There is nothing to sign up for.</li>
            <li><b>What is remembered.</b> Your favorites, recent tools, drafts of business documents (invoices, receipts, quotes…), your LaTeX draft and a few tool settings are saved in this browser only, so they are still there next time. Use another browser or a private window and they won’t be there. You can delete them in <Link to="/settings/">Settings</Link>.</li>
            <li><b>Permissions.</b> Tools that use your camera, microphone, screen or clipboard ask through your browser first, and only use it while the tool is open.</li>
            {ADS_ON && <li><b>Ads.</b> The site shows ads from Google AdSense, which uses cookies. Ads never see your files or the text you type into tools.</li>}
          </ul>
          <p>Read the full <Link to="/privacy/">privacy page</Link>.</p>
        </section>

        <section id="tips" className="panel prose">
          <h2>Tips by category</h2>
          <ul>
            <li><b>Images.</b> JPG has no transparency, so converting to JPG fills transparent areas with a background color (white unless you pick another). Use PNG or WebP to keep transparency. Batch tools take many images and return a ZIP.</li>
            <li><b>PDF.</b> Password-protected PDFs need <T s="pdf-unlock" /> first. In <T s="pdf-merge" />, the order of the list is the order of the pages in the result.</li>
            <li><b>Data.</b> <T s="csv-studio" /> and <T s="json-studio" /> are full workspaces: filter, sort, clean, chart and convert, with undo.</li>
            <li><b>Developer and text.</b> Most of these tools update as you type. Paste your input and copy the result.</li>
            <li><b>Business.</b> The <T s="invoice-generator" /> and the other document tools save your draft automatically in this browser. <b>Save draft (.json)</b> keeps a copy you can load again later or on another computer. To get a PDF, choose <b>Print</b> and pick “Save as PDF”.</li>
            <li><b>Security.</b> If you lose the password to something you encrypted with <T s="encrypt-file" />, it cannot be recovered by anyone, including us. Keep it somewhere safe.</li>
            <li><b>Media.</b> Recorders (<T s="screen-recorder" />, <T s="webcam-recorder" />, <T s="voice-recorder" />) need permission and keep recording only while the tab stays open.</li>
          </ul>
        </section>

        <section id="trouble" className="panel prose">
          <h2><LifeBuoy size={18} /> Troubleshooting</h2>
          <table>
            <thead><tr><th>Problem</th><th>What to do</th></tr></thead>
            <tbody>{TROUBLE.map(([p, a]) => <tr key={p}><td><b>{p}</b></td><td>{a}</td></tr>)}</tbody>
          </table>
        </section>

        <section id="faq" className="panel prose">
          <h2>Questions</h2>
          <h3>Is it really free?</h3>
          <p>Yes. Every tool is free, with no sign-up, no limits behind a paywall and no watermarks.</p>
          <h3>Does it work offline?</h3>
          <p>A tool that is already open keeps working if your connection drops. Opening a different tool, or reloading the page, needs a connection.</p>
          <h3>Does it work on my phone?</h3>
          <p>Yes. Tap the menu button at the top left to open the sidebar. Heavy jobs such as long videos or very large PDFs run faster on a computer.</p>
          <h3>A tool I need is missing, or something is wrong</h3>
          <p>Tell us on the <Link to="/contact/">contact page</Link>. Requests and bug reports help decide what gets built next.</p>
        </section>

        <div className="row" style={{ marginTop: 24 }}>
          <Link to="/" className="btn btn-lg btn-primary">Start using the tools <ArrowRight size={16} /></Link>
        </div>
      </div>
    </>
  );
}
