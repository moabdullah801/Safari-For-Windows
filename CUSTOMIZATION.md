# Advanced Wumbu UI customization (the custom code features are not available until january 31) 

Wumbu lets you personalize its interface with built-in appearance controls,
custom CSS, unrestricted Start Page HTML, and JavaScript. Find these editors in
**Settings → Theme → Wumbu interface customization**. Custom CSS can style
Wumbu's toolbar and UI; custom HTML and JavaScript run on the Start Page. These
options do not change the appearance of websites you visit.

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

There is no Wumbu-imposed size limit. CSS can use imports, external resources,
and any CSS features supported by Chromium. Custom styles can change built-in UI
elements and may interfere with their appearance or usability.

## Add custom Start Page HTML

The **Custom Start Page HTML** editor replaces the built-in Start Page with
your HTML when it is non-empty; it uses the full page area. It supports regular
HTML, including scripts, links, forms, images, media, and embedded content.
Clear the editor to restore Wumbu's default Start Page. For example:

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

There is no Wumbu-imposed size limit. Add JavaScript in **Custom JavaScript**;
it runs on the Start Page after its built-in UI initializes:

```js
document.querySelector('.welcome-card')?.addEventListener('click', () => {
  console.log('Welcome to your customized Start Page!');
});
```

JavaScript only adds behavior; it does not create the elements it targets. For
example, the code above needs matching HTML elements with the `welcome-card`
class. If a selector does not match an element in your custom HTML, that code
will have no visible effect.

External resources and scripts may connect to third-party services. Custom code
runs with the Start Page's access to its browser UI and exposed Start Page
features. Only use code you trust. Incorrect or hostile code can break the Start
Page, interfere with browser controls, or contact external sites.

## Save and reset

Color and CSS changes are previewed in Settings while you edit. Custom HTML and
JavaScript take effect on the Start Page after you click **Save settings**.
Clear any custom editor to remove its content, then save again. Wumbu imposes
no per-editor data limit; very large customizations are still constrained by
available memory and storage.
