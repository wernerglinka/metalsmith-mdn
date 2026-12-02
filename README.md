<p align="center">
  <img alt="Metalsmith" src="https://www.glinka.co/assets/images/m+n.svg" width="60" />
</p>
<h1 align="center">
  Metalsmith MDN
</h1>

MDN is a Metalsmith plugin that lets you use Nunjucks in your markdown content. It enables the re-use of **section components**, the same components that you use in your page section templates can now be used in long text pages. Simply add the component props to the frontmatter of your markdown file and use the `mdn` tag to include the component in your markdown content.

If you are new to the concept of **section components**, you can read more about it on the [Metalsmith Components Website](https://metalsmith-components.netlify.app/) and in this [blog post](https://glinka.co/blog/building-flexible-page-layouts/).

[![metalsmith:plugin][metalsmith-badge]][metalsmith-url]
[![npm: version][npm-badge]][npm-url]
[![license: MIT][license-badge]][license-url]
[![coverage][coverage-badge]][coverage-url]
[![ESM][modules-badge]][npm-url]

## Features

- Process Nunjucks templates within Markdown content
- Optional custom Nunjucks filters
- **ESM-only**, requires Node >= 22. CommonJS projects on Node 22.12 or newer can still load it; the plugin is the `default` property of the loaded module.
- Files, and the tags within a file, are rendered concurrently
- Errors name the component, its template and the file

## Installation

```
npm install metalsmith-mdn
```

This package is ESM-only and requires Node >= 22. CommonJS projects on Node 22.12 or newer can still load it, because Node can load ES modules from CommonJS there; the plugin is the `default` property of the loaded module.

## Usage

**Note:** This plugin must be run immediately before the markdown plugin.

```js
import Metalsmith from 'metalsmith';
import MDN from 'metalsmith-mdn';
import markdown from '@metalsmith/markdown';

Metalsmith(import.meta.dirname)
  // ...
  .use(
    MDN({
      templatesDir: 'layouts',
      customFilters: 'nunjucks-filters.js'
    })
  )
  .use(markdown());
// ...
```

### Options

| Option          | Default               | Description                                                                             |
| --------------- | --------------------- | --------------------------------------------------------------------------------------- |
| `templatesDir`  | `layouts`             | The directory where your Nunjucks templates are stored, relative to the Metalsmith root. An absolute path is used as it is |
| `customFilters` | `nunjucks-filters.js` | An ES module with custom Nunjucks filters, relative to the Metalsmith root. Set it to `false` to load none |

The filters file is optional as long as you keep the default name: without a `nunjucks-filters.js`
in the Metalsmith root the plugin runs with the built-in Nunjucks filters only. A file you name
yourself must exist, or the build fails. Every named export that is a function becomes a filter of
the same name. A default export is ignored.

```js
// nunjucks-filters.js
export const spaceToDash = (string) => string.replace(/\s+/g, '-');
export const thisYear = () => new Date().getFullYear();
```

### How a marker is processed

A marker has the form `{#mdn "componentName" #}`; the whitespace around the name is optional. The
name must be a key in the frontmatter of the same file, and that object must have a `layout`
property naming a template inside `templatesDir`. The template is rendered with the object as
`params`, with autoescaping on. Leading and trailing whitespace is removed from every line of the
result, so that Markdown does not read indented HTML as a code block, and the result replaces every
occurrence of the marker.

- A marker whose name is not in the frontmatter stays in the output unchanged. The only notice is a
  warning in the debug log.
- A component without a `layout`, a template that does not exist and an error inside a template
  all fail the build, with a message that names the component and the file.

### Examples

To add a section component to your markdown content, use the `mdn` tag and pass unique tag name and props as arguments.

Here is an example of a markdown file with a section component. This example uses the setup that is shown in the Usage section above.

#### `index.md`

```markdown
---
layout: simple.njk
bodyClass: 'home'

seo:
  title: My Awesome Metalsmith Website
  description: 'Fusce Aenean Ridiculus Tristique'

mySectionComponent:
  layout: sections/intro.njk
  text:
    title: Important Information
    header: 'h2'
    subTitle: ''
    prose: |-
      Morbi leo risus, porta ac consectetur ac, vestibulum at eros.
---

# Home page title

Donec id elit non mi porta gravida at eget metus. Donec sed odio dui. Morbi leo risus, porta ac consectetur ac, vestibulum at eros.

{#mdn "mySectionComponent" #}

Curabitur blandit tempus porttitor. Nullam id dolor id nibh ultricies vehicula ut id elit. Vestibulum id ligula porta felis euismod semper.
```

In addition to page related props, the `mySectionComponent` tag is used to include the `intro` section component. The `intro` section component is located in the `layouts/sections` directory and is defined in the `intro.njk` file. Note that the `intro` section component imports the `text` macro.

#### `layouts/sections/intro.njk`

```nunjucks
{% from "../partials/text.njk" import text %}

<section class="section-intro">
  <div class="content">
    {% set info = params %}
    {{ text(info.text) }}
  </div>
</section>
```

#### `layouts/partials/text.njk`

```nunjucks
{% macro text(info) %}

  {% if info.title %}
    {% if info.header === "h1" %}
      <h1>{{ info.title }}</h1>
    {% elif info.header === "h2" %}
      <h2>{{ info.title }}</h2>
    {% else %}
      <h3>{{ info.title }}</h3>
    {% endif %}
  {% endif %}

  {% if info.subTitle %}
    <p class="sub-title">{{ info.subTitle }}</p>
  {% endif %}

  {% if info.prose %}
    <div>{{ info.prose | mdToHTML | safe }}</div>
  {% endif %}

{% endmacro %}
```

#### `index.html`

`index.html` below shows the transformed end result of the file. The `intro` section component, populated with the props from the frontmatter is included in the markdown content.

```html
<h1>Home page title</h1>
<p>
  Donec id elit non mi porta gravida at eget metus. Donec sed odio dui. Morbi leo risus, porta ac consectetur ac,
  vestibulum at eros.
</p>

<section class="section-intro">
  <div class="content">
    <h2>Important Information</h2>
    <div>
      <p>Morbi leo risus, porta ac consectetur ac, vestibulum at eros.</p>
    </div>
  </div>
</section>

<p>
  Curabitur blandit tempus porttitor. Nullam id dolor id nibh ultricies vehicula ut id elit. Vestibulum id ligula porta
  felis euismod semper.
</p>
```

### Debug

To enable debug logs, set the `DEBUG` environment variable to `metalsmith-mdn*`:

```js
metalsmith.env('DEBUG', 'metalsmith-mdn*');
```

Alternatively, you can use the DEBUG environment variable directly:

```bash
DEBUG=metalsmith-mdn* node build.js
```

### CLI usage

To use this plugin with the Metalsmith CLI, add `metalsmith-mdn` to the `plugins` key in your `metalsmith.json` file:

```json
{
  "plugins": [
    {
      "metalsmith-mdn": {}
    }
  ]
}
```

## Test Coverage

This project maintains high statement and line coverage for the source code. Coverage is measured with Node's native test runner (`node --test --experimental-test-coverage`).

## Author

[werner@glinka.co](https://github.com/wernerglinka)

## License

[MIT](LICENSE)

[npm-badge]: https://img.shields.io/npm/v/metalsmith-mdn.svg
[npm-url]: https://www.npmjs.com/package/metalsmith-mdn
[metalsmith-badge]: https://img.shields.io/badge/metalsmith-plugin-green.svg?longCache=true
[metalsmith-url]: https://metalsmith.io
[license-badge]: https://img.shields.io/github/license/wernerglinka/metalsmith-mdn
[license-url]: LICENSE
[coverage-badge]: https://img.shields.io/badge/test%20coverage-95%25-brightgreen
[coverage-url]: #test-coverage
[modules-badge]: https://img.shields.io/badge/module-ESM-blue
