import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import nunjucks from 'nunjucks';

/**
 * @typedef Options
 * @property {String} templatesDir - Directory containing nunjucks templates, relative to the Metalsmith directory
 * @property {String} customFilters - Path to custom nunjucks filters file, relative to the Metalsmith directory
 */

const MARKER_PATTERN = /\{#mdn\s*"(.+?)"\s*#\}/g;

/** @type {Options} */
const defaults = {
  templatesDir: 'layouts',
  customFilters: 'nunjucks-filters.js'
};

/**
 * Normalize plugin options
 * @param {Options} [options]
 * @returns {Object}
 */
const normalizeOptions = (options) => {
  return { ...defaults, ...(options || {}) };
};

/**
 * Extract MDN tags from file content
 * @param {object} fileObj - Metalsmith file object
 * @param {string} filename - The file's path, for messages
 * @param {Function} debugFn - Debug function from metalsmith
 * @returns {Array<{marker: string, name: string, props: object}>} One entry per distinct marker
 * @description
 *     Finds every MDN marker in the file content and looks up the component
 *     properties of the same name in the file's frontmatter. The frontmatter
 *     is not modified. A marker that occurs several times is listed once; all
 *     of its occurrences are replaced later.
 */
function getMDNTags(fileObj, filename, debugFn) {
  const mdnTagsArray = [];

  // Guard against files whose contents are missing or not a Buffer
  if (!fileObj || !Buffer.isBuffer(fileObj.contents)) {
    return mdnTagsArray;
  }

  const seen = new Set();

  for (const [marker, name] of fileObj.contents.toString().matchAll(MARKER_PATTERN)) {
    if (seen.has(marker)) {
      continue;
    }
    seen.add(marker);

    const props = Object.hasOwn(fileObj, name) ? fileObj[name] : undefined;

    if (!props || typeof props !== 'object') {
      debugFn.warn('Component named %s could not be found in %s; the marker is left in place', name, filename);
      continue;
    }

    if (typeof props.layout !== 'string' || props.layout === '') {
      throw new Error(`metalsmith-mdn: component "${name}" in ${filename} has no "layout" property`);
    }

    mdnTagsArray.push({ marker, name, props });
  }

  return mdnTagsArray;
}

/**
 * Render a nunjucks template
 * @param {object} env - Nunjucks environment
 * @param {string} template - Template name
 * @param {object} context - Template context
 * @returns {Promise<string>} Rendered template
 */
const renderTemplate = (env, template, context) => {
  return new Promise((resolve, reject) => {
    env.render(template, context, (err, result) => {
      if (err) {
        reject(err);
      } else {
        resolve(result);
      }
    });
  });
};

/**
 * Load the custom filters module and register its function exports
 * @param {object} env - Nunjucks environment
 * @param {object} metalsmith - Metalsmith instance
 * @param {Options} options - Normalized options
 * @param {boolean} explicit - Whether the user set customFilters
 * @param {Function} debug - Debug function from metalsmith
 * @returns {Promise<void>}
 * @description
 *  The default file is optional: a project without nunjucks-filters.js just
 *  has no custom filters. A file the user named must exist. Only named
 *  function exports become filters; a default export is ignored, because
 *  registering it would replace Nunjucks' built-in "default" filter.
 */
const loadCustomFilters = async (env, metalsmith, options, explicit, debug) => {
  if (!options.customFilters) {
    return;
  }

  const filtersPath = metalsmith.path(options.customFilters);

  if (!existsSync(filtersPath)) {
    if (explicit) {
      throw new Error(`metalsmith-mdn: custom filters file not found: ${filtersPath}`);
    }
    debug('No custom filters file at %s', filtersPath);
    return;
  }

  const customFilters = await import(pathToFileURL(filtersPath).href);
  Object.entries(customFilters).forEach(([name, filter]) => {
    if (name !== 'default' && typeof filter === 'function') {
      env.addFilter(name, filter);
    }
  });
};

/**
 * Collapse the whitespace of a rendered component so that Markdown does not
 * read indented HTML as a code block
 * @param {string} rendered - Rendered template
 * @returns {string} Cleaned replacement
 */
const cleanRendered = (rendered) =>
  rendered
    .trim()
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s+/gm, '')
    .replace(/\s+$/gm, '');

/**
 * Process MDN components in Markdown files using Nunjucks templates.
 * Inspired by MDX - plugin to process nunjucks templates in markdown files.
 * MDN enables the use of Nunjucks in Markdown content. Nunjucks components can be
 * embedded within markdown content.
 *
 * @param {Options} options
 * @returns {import('metalsmith').Plugin}
 */
function MDN(options) {
  const explicitFilters = Boolean(options && Object.hasOwn(options, 'customFilters'));
  options = normalizeOptions(options);

  return async function MDN(files, metalsmith, done) {
    const debug = metalsmith.debug('metalsmith-mdn');
    debug('Running with options: %O', options);

    try {
      // Each build gets its own environment, so two instances with different
      // template directories do not overwrite each other's configuration.
      const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(metalsmith.path(options.templatesDir)), {
        autoescape: true
      });

      await loadCustomFilters(env, metalsmith, options, explicitFilters, debug);

      // Collect all files and their MDN tags
      const filesToProcess = Object.entries(files)
        .map(([filename, file]) => ({ filename, MDNTags: getMDNTags(file, filename, debug) }))
        .filter(({ MDNTags }) => MDNTags.length > 0);

      // Render every tag of every file. Rendering is asynchronous, so the
      // files and the tags within a file are resolved concurrently.
      const processedFiles = await Promise.all(
        filesToProcess.map(async ({ filename, MDNTags }) => {
          const resolvedTags = await Promise.all(
            MDNTags.map(async ({ marker, name, props }) => {
              try {
                const rendered = await renderTemplate(env, props.layout, { params: props });
                return { marker, replacement: cleanRendered(rendered) };
              } catch (err) {
                throw new Error(
                  `metalsmith-mdn: rendering component "${name}" (${props.layout}) in ${filename} failed: ${err.message}`,
                  { cause: err }
                );
              }
            })
          );

          return { filename, resolvedTags };
        })
      );

      // Update all file contents. The replacement is passed as a function so
      // that "$" sequences in the rendered HTML are inserted literally, and
      // every occurrence of a marker is replaced.
      processedFiles.forEach(({ filename, resolvedTags }) => {
        const contents = resolvedTags.reduce(
          (text, { marker, replacement }) => text.replaceAll(marker, () => replacement),
          files[filename].contents.toString()
        );
        files[filename].contents = Buffer.from(contents);
      });

      done();
    } catch (error) {
      done(error);
    }
  };
}

export default MDN;
