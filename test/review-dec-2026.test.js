import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import Metalsmith from 'metalsmith';
import plugin from '../src/index.js';

// A fixture with its own layouts directory and no nunjucks-filters.js
const reviewDir = resolve(import.meta.dirname, 'fixtures/review');
// A fixture whose filters file also has a default export
const withFiltersDir = resolve(import.meta.dirname, 'fixtures/default');

/**
 * Run the plugin on in-memory files with a real Metalsmith instance
 * @param {Object} files - Metalsmith files object
 * @param {Object} [options] - Plugin options
 * @param {string} [dir] - Metalsmith directory
 * @returns {Promise<Object>} The files object after the plugin ran
 */
const run = (files, options, dir = reviewDir) =>
  new Promise((resolvePromise, reject) => {
    plugin(options)(files, Metalsmith(dir), (error) => (error ? reject(error) : resolvePromise(files)));
  });

const page = (body, frontmatter = {}) => ({ ...frontmatter, contents: Buffer.from(body) });

describe('December 2026 review', () => {
  it('resolves templatesDir against the Metalsmith directory and works without a filters file', async () => {
    const files = await run({
      'a.md': page('{#mdn "price" #}', { price: { layout: 'price.njk', amount: '5' } })
    });

    assert.equal(files['a.md'].contents.toString(), '<p class="price">\nPrice: 5\n</p>');
  });

  it('inserts dollar sequences in the rendered output literally', async () => {
    const files = await run({
      'a.md': page('before {#mdn "price" #} after', { price: { layout: 'price.njk', amount: "$& $1 $$ $'" } })
    });

    assert.ok(files['a.md'].contents.toString().includes('Price: $&amp; $1 $$ $&#39;'));
  });

  it('replaces every occurrence of a marker, whatever its spacing', async () => {
    const files = await run({
      'a.md': page('{#mdn "price" #}\n\n{#mdn "price" #}\n\n{#mdn"price"#}\n\n{#mdn\t"price"\n#}', {
        price: { layout: 'price.njk', amount: '5' }
      })
    });

    const contents = files['a.md'].contents.toString();
    assert.equal(contents.includes('{#mdn'), false);
    assert.equal(contents.match(/Price: 5/g).length, 4);
  });

  it('does not add a marker property to the frontmatter', async () => {
    const files = await run({
      'a.md': page('{#mdn "price" #}', { price: { layout: 'price.njk', amount: '5' } })
    });

    assert.deepEqual(files['a.md'].price, { layout: 'price.njk', amount: '5' });
  });

  it('keeps component names with spaces intact', async () => {
    const files = await run({
      'a.md': page('{#mdn "my price" #}', { 'my price': { layout: 'price.njk', amount: '7' } })
    });

    assert.ok(files['a.md'].contents.toString().includes('Price: 7'));
  });

  it('leaves the marker in place when the component is missing', async () => {
    const files = await run({ 'a.md': page('{#mdn "missing" #} and {#mdn "toString" #}') });

    assert.equal(files['a.md'].contents.toString(), '{#mdn "missing" #} and {#mdn "toString" #}');
  });

  it('names the component and the file when a component has no layout', async () => {
    await assert.rejects(
      run({ 'docs/a.md': page('{#mdn "price" #}', { price: { amount: '5' } }) }),
      /component "price" in docs\/a\.md has no "layout" property/
    );
  });

  it('names the component and the file when rendering fails', async () => {
    await assert.rejects(
      run({ 'docs/a.md': page('{#mdn "price" #}', { price: { layout: 'nope.njk' } }) }),
      /rendering component "price" \(nope\.njk\) in docs\/a\.md failed: .*template not found/
    );
  });

  it('keeps the built-in default filter when the filters file has a default export', async () => {
    const files = await run(
      { 'a.md': page('{#mdn "price" #}', { price: { layout: 'price.njk', amount: '5' } }) },
      { templatesDir: resolve(reviewDir, 'layouts') },
      withFiltersDir
    );

    assert.ok(files['a.md'].contents.toString().includes('Price: 5'));
  });

  it('fails when a filters file the user named does not exist', async () => {
    await assert.rejects(
      run({ 'a.md': page('text') }, { customFilters: 'my-filters.js' }),
      /custom filters file not found: .*my-filters\.js/
    );
  });

  it('skips custom filters when customFilters is false', async () => {
    const files = await run({ 'a.md': page('text') }, { customFilters: false }, withFiltersDir);
    assert.equal(files['a.md'].contents.toString(), 'text');
  });
});
