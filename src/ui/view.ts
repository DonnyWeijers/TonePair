// Which layout the page has. The 900 px is the same as in src/style.css: a media query cannot read a custom property.

/** Two panes (search and songs left, the tone right) rather than one column. */
export const wide = (): boolean => matchMedia('(min-width: 900px)').matches;
