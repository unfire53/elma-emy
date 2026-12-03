// Astro's bundled HTML types do not yet include the stable HTML-in-Canvas attributes.
declare namespace astroHTML.JSX {
  interface HTMLAttributes { drawable?: boolean; }
  interface CanvasHTMLAttributes { content?: 'drawable'; }
}
