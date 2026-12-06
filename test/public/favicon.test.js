// The favicon must be well-formed XML: a browser silently draws nothing for
// a broken SVG icon (it's fetched with a 200, then just not shown). The trap
// that hit both wt2p.us and this file: "--" inside an XML comment.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const xml2js = require('xml2js');

const file = path.join(__dirname, '../../public/favicon.svg');

test('favicon.svg has no "--" inside a comment', () => {
  const svg = fs.readFileSync(file, 'utf8');
  for (const [, body] of svg.matchAll(/<!--([\s\S]*?)-->/g)) {
    assert.ok(!body.includes('--'), `comment contains "--": ${body.trim()}`);
  }
});

test('favicon.svg parses as XML with an <svg> root', async () => {
  const doc = await xml2js.parseStringPromise(fs.readFileSync(file, 'utf8'), { strict: true });
  assert.ok(doc.svg, 'root element is <svg>');
});
