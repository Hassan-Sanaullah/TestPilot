/**
 * Element locators.
 *
 * Each action that targets an element records how to find it again, in
 * Playwright's own order of preference, plus a human-readable description of
 * what the element looked like at the time. This is used to resolve elements
 * during a run and to show, on the run page, exactly what the model acted on.
 */

/** How to find an element, in Playwright's own order of preference. */
export type LocatorCandidate =
  | { by: 'testId'; value: string }
  | { by: 'role'; role: string; name?: string }
  | { by: 'label'; value: string }
  | { by: 'placeholder'; value: string }
  | { by: 'text'; value: string }
  | { by: 'css'; value: string }

/** A locator plus how to disambiguate if it matches more than one element. */
export interface ElementRef {
  candidate: LocatorCandidate
  /** index to use when the candidate matches several elements */
  nth?: number
  /** what this element looked like when recorded, for humans */
  description: string
  /** other locators also verified against this same element when recorded */
  alternates?: { candidate: LocatorCandidate; nth?: number }[]
}

export function describeCandidate(c: LocatorCandidate): string {
  switch (c.by) {
    case 'testId':
      return `getByTestId(${JSON.stringify(c.value)})`
    case 'role':
      return c.name ? `getByRole(${JSON.stringify(c.role)}, { name: ${JSON.stringify(c.name)} })` : `getByRole(${JSON.stringify(c.role)})`
    case 'label':
      return `getByLabel(${JSON.stringify(c.value)})`
    case 'placeholder':
      return `getByPlaceholder(${JSON.stringify(c.value)})`
    case 'text':
      return `getByText(${JSON.stringify(c.value)})`
    case 'css':
      return `locator(${JSON.stringify(c.value)})`
  }
}
