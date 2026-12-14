import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { existsSync } from 'node:fs';
import { SECTIONS, CASE_STUDY_TABS, PROFILE } from '../src/data/content.js';

test('every portfolio building has content, and ids match the city config', () => {
  assert.deepEqual(Object.keys(SECTIONS).sort(), CONFIG.buildings.map((b) => b.id).sort());
  for (const b of CONFIG.buildings) assert.ok(SECTIONS[b.id].title, b.id);
});

test('required building labels / identity text from the brief', () => {
  assert.deepEqual(CONFIG.buildings.map((b) => b.label).sort(), ['ABOUT ME', 'CONTACT', 'PROJECTS', 'WORK']);
  assert.equal(PROFILE.name, 'SUNAINA');
  assert.equal(PROFILE.role, 'PRODUCT DESIGNER');
  assert.equal(PROFILE.role2, 'HUMAN–AI INTERACTION DESIGNER');
  assert.equal(PROFILE.welcome, 'Welcome to my world. Explore my work through the city.');
});

test('every project links to a full case study that exists, or has all seven case-study sections', () => {
  const want = ['overview', 'problem', 'research', 'process', 'wireframes', 'finalInterface', 'outcomes'];
  assert.deepEqual(CASE_STUDY_TABS.map((t) => t[0]), want);
  assert.ok(SECTIONS.projects.items.length >= 6);
  for (const p of SECTIONS.projects.items) {
    assert.ok(p.id && p.title && p.tagline && p.kind, p.id);
    if (p.href) {
      assert.ok(existsSync(new URL(`../public${p.href}`, import.meta.url)), `${p.id}: ${p.href} is missing`);
      if (p.cover) assert.ok(existsSync(new URL(`../public${p.cover}`, import.meta.url)), `${p.id}: ${p.cover} is missing`);
      assert.ok(p.summary, `${p.id} needs a summary`);
    } else for (const k of want) assert.ok(p.caseStudy[k], `${p.id}.${k}`);
  }
});

test('no invented content: every placeholder is flagged todo, and todo text says TODO', () => {
  const walk = (o, path, f) => { if (o && typeof o === 'object') { f(o, path); for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`, f); } };
  let todos = 0;
  walk(SECTIONS, 'SECTIONS', (o, path) => {
    if (typeof o.text === 'string' && /^TODO/.test(o.text)) { assert.equal(o.todo, true, `${path} text says TODO but isn't flagged`); todos++; }
    if (o.todo === true) assert.match(o.text, /^TODO/, path);
  });
});

test('contact details are exactly the ones Sunaina supplied', () => {
  const c = SECTIONS.contact;
  assert.equal(c.email, 'sunainapunj1318@gmail.com');
  assert.equal(c.phone, '9888117812');
  assert.equal(c.linkedin.href, 'https://www.linkedin.com/in/sunaina1218');
  for (const l of c.links) assert.match(l.href, /^https:\/\/www\.linkedin\.com\/in\/sunaina1218$/);
});

test('statuses use only DOCUMENTED / PROPOSED / SIMULATED, and the Antarctic prototype is labelled simulated', () => {
  const ok = new Set(['DOCUMENTED', 'PROPOSED', 'SIMULATED']);
  const seen = new Set();
  const walk = (o) => { if (o && typeof o === 'object') { if (o.status) { assert.ok(ok.has(o.status), o.status); seen.add(o.status); } Object.values(o).forEach(walk); } };
  walk(SECTIONS);
  const ant = SECTIONS.projects.items.find((p) => p.id === 'antarctic-digital-twin');
  assert.match(JSON.stringify(ant.facts), /simulated telemetry, not live data/);
});
