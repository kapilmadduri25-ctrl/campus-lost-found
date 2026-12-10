#!/usr/bin/env node
/**
 * Static checks for a project with no bundler and no ESLint dependency.
 *
 * It parses every JavaScript file (CommonJS and ES modules), then applies the rules this
 * codebase actually cares about: no stray console calls in server code, no debugger, no
 * leftover TODO/FIXME, no committed secret, and every asset referenced by a page exists.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const problems = [];
const warnings = [];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'uploads'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(ROOT).filter((f) => !f.includes(`${path.sep}docs${path.sep}`));
const js = files.filter((f) => f.endsWith('.js'));

// 1. every file must parse, with the right module system
for (const file of js) {
  const isModule = file.includes(`${path.sep}public${path.sep}`);
  const tmp = `/tmp/lint-${path.basename(file)}.${isModule ? 'mjs' : 'cjs'}`;
  fs.copyFileSync(file, tmp);
  try {
    execFileSync('node', ['--check', tmp], { stdio: 'pipe' });
  } catch (err) {
    problems.push(`${path.relative(ROOT, file)}: does not parse - ${String(err.stderr).split('\n')[0]}`);
  }
  fs.unlinkSync(tmp);
}

// 2. server code logs through the logger, not the console
for (const file of js) {
  const rel = path.relative(ROOT, file);
  if (!rel.startsWith('src') && rel !== 'server.js') continue;
  if (rel === path.join('src', 'seed.js')) continue; // a CLI: its output is the interface
  const text = fs.readFileSync(file, 'utf8');
  text.split('\n').forEach((line, i) => {
    if (/console\.(log|error|warn|debug)\(/.test(line) && !line.trim().startsWith('*') && !line.trim().startsWith('//')) {
      problems.push(`${rel}:${i + 1}: console call in server code - use src/utils/logger`);
    }
    if (/\bdebugger\b/.test(line)) problems.push(`${rel}:${i + 1}: debugger statement`);
    if (/\b(TODO|FIXME|XXX)\b/.test(line)) warnings.push(`${rel}:${i + 1}: leftover ${line.match(/TODO|FIXME|XXX/)[0]}`);
  });
}

// 3. no secret material
const SECRET_PATTERNS = [
  [/re_[A-Za-z0-9]{20,}/, 'a Resend key'],
  [/xkeysib-[a-f0-9]{20,}/, 'a Brevo key'],
  [/AKIA[0-9A-Z]{16}/, 'an AWS key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/postgres:\/\/[^\s'"]*:[^\s'"@]+@/, 'a database URL with a password'],
];
// the postgres service in CI uses a throwaway password that only exists inside the job
const CI_PLACEHOLDERS = /lostly_ci_password/g;

for (const file of files) {
  if (file.endsWith('.png') || file.endsWith('.jpg') || file.endsWith('.docx') || file.endsWith('.pdf')) continue;
  const text = fs.readFileSync(file, 'utf8').replace(CI_PLACEHOLDERS, 'ci-placeholder');
  for (const [re, what] of SECRET_PATTERNS) {
    if (re.test(text)) problems.push(`${path.relative(ROOT, file)}: looks like it contains ${what}`);
  }
}

// 4. every asset a page references must exist
const pages = files.filter((f) => f.endsWith('.html'));
for (const page of pages) {
  const text = fs.readFileSync(page, 'utf8');
  const refs = [...text.matchAll(/(?:href|src)="(\/[^"#?]+)"/g)].map((m) => m[1]);
  for (const ref of new Set(refs)) {
    if (ref.startsWith('/api/')) continue;
    const target = path.join(ROOT, 'public', ref.replace(/^\//, ''));
    if (!fs.existsSync(target)) {
      problems.push(`${path.relative(ROOT, page)}: references ${ref}, which does not exist`);
    }
  }
}

// 5. every page loads the shared stylesheets and the theme bootstrap
const SHEETS = ['/css/tokens.css', '/css/base.css', '/css/layout.css', '/css/components.css', '/css/depth.css', '/css/expressive.css'];
for (const page of pages) {
  const text = fs.readFileSync(page, 'utf8');
  for (const sheet of SHEETS) {
    if (!text.includes(sheet)) warnings.push(`${path.relative(ROOT, page)}: does not load ${sheet}`);
  }
}

const report = [];
report.push(`files scanned: ${files.length} (${js.length} JavaScript, ${pages.length} HTML)`);
report.push(`problems: ${problems.length}`);
problems.slice(0, 40).forEach((p) => report.push(`  ERROR ${p}`));
report.push(`warnings: ${warnings.length}`);
warnings.slice(0, 20).forEach((w) => report.push(`  WARN  ${w}`));
console.log(report.join('\n'));

process.exit(problems.length ? 1 : 0);
