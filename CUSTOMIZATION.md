# Advanced Wumbu UI customization

Wumbu lets you personalize its own interface with built-in appearance controls,
custom CSS, and a small block of custom HTML for the Start Page. These options
are in **Settings → Theme → Wumbu interface customization**. They do not change
the appearance of websites you visit.

## Start with the built-in controls

Use the color pickers to set the toolbar, controls and panels, text, secondary
text, accent, and border colors. **Start Page size** adjusts its overall scale.
The theme, background, wallpaper, and Liquid Glass controls elsewhere in the
Theme settings can complement these choices. Click **Save settings** to apply
your changes.

## Add custom CSS

Enter CSS in **Custom CSS** to adjust Wumbu's toolbar, tabs, Settings, or Start
Page. For example, this rounds the address field and gives the toolbar buttons
a slightly softer hover:

```css
#address {
  border-radius: 12px;
}

.toolbar .icon-btn:hover {
  border-radius: 10px;
}
```

CSS is limited to 12 KB. Imports, external resources such as `url(...)`, and
executable CSS features are rejected. CSS changes only Wumbu's own UI; built-in
markup is managed by the app so its controls keep working. To remove custom
styles, clear the editor and save.

## Add custom Start Page HTML

The **Custom Start Page HTML** editor adds a content block below the built-in
Start Page. For example:

```html
<section class="welcome-card">
  <h2>My workspace</h2>
  <p>A short note or reminder for your Start Page.</p>
  <ul>
    <li>Plan the day</li>
    <li>Review saved favorites</li>
  </ul>
</section>
```

Style your content by adding CSS that targets your class:

```css
.custom-ui-html .welcome-card {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
}

.custom-ui-html .welcome-card h2 {
  margin-top: 0;
  color: var(--accent);
}
```

HTML is limited to 12 KB. Supported tags are `div`, `section`, `span`, `p`,
`strong`, `em`, `b`, `i`, `small`, `h1`–`h4`, `ul`, `ol`, `li`, `br`, `hr`,
`blockquote`, and `code`. Only `class` and `title` attributes are retained.
Scripts, links, forms, buttons, images, media, and embedded content are not
supported; do not rely on custom HTML for interactive controls or navigation.

## Save and reset

Color and CSS changes are previewed in Settings while you edit. Click **Save
settings** to keep your changes. Clear the Custom CSS or Custom Start Page HTML
editor to remove that customization, then save again.
